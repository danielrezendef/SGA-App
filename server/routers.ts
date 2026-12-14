import { TRPCError } from "@trpc/server";
import bcrypt from "bcryptjs";
import { webcrypto } from "node:crypto";
import { z } from "zod";
import type { User } from "../drizzle/schema";
import { clearSessionCookie, issueSessionCookie } from "./_core/session";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { LIMITES_CLAUSULAS, comTitulo, ehTitulo } from "../shared/contratoClausulas";
import {
  EQUIPE_MAX_INSTRUMENTO,
  EQUIPE_MAX_MEMBROS,
  EQUIPE_MAX_MUSICO,
  normalizarEquipe,
} from "../shared/equipe";
import {
  CONDICAO_MAX,
  FORMAS_PAGAMENTO,
  PARCELAS_MAX,
  centavosParaValor,
  descreverParcelamento,
  erroParcelamento,
  lerParcelamento,
  paraCentavos,
  type FormaPagamento,
  type ParcelamentoSalvo,
} from "../shared/pagamento";
import {
  getModeloClausulas,
  salvarModeloClausulas,
  restaurarModeloClausulas,
  getClausulasDoAgendamento,
  salvarClausulasDoAgendamento,
  congelarClausulasDoAgendamento,
} from "./db";
import {
  createAgendamento,
  createCobranca,
  createContrato,
  createUser,
  createUserFromSocial,
  deleteAgendamento,
  deleteContrato,
  getLatestContratoByUserId,
  deleteUser,
  getAgendamentoById,
  getCobrancaByAgendamentoId,
  getDashboardStats,
  getAgendamentosPorAno,
  getContratoById,
  getUserByEmail,
  getUserByGoogleSub,
  getUserById,
  incrementSessionVersion,
  linkGoogleAccount,
  setGoogleCalendarIncluirValor,
  listAgendamentos,
  listContratos,
  setDefaultContrato,
  listUsers,
  updateAgendamento,
  updateCobranca,
  updateContrato,
  updateUserRole,
  updateUserProfile,
  updateUserProfilePhoto,
  updateUserPassword,
} from "./db";
import { storagePut } from "./storage";
import { OAuth2Client } from "google-auth-library";
import {
  createGoogleCalendarAuthorizationUrl,
  deleteAgendamentoFromGoogleCalendar,
  disconnectGoogleCalendar,
  isGoogleCalendarConfigured,
  listGoogleCalendars,
  revokeGoogleCalendarAccess,
  selectGoogleCalendar,
  syncAgendamentoToGoogleCalendar,
} from "./googleCalendar";
import { documentLogoRouter } from "./documentLogoRouter";
import { repertorioRouter } from "./repertorioRouter";
import { assinaturaRouter } from "./assinatura/router";

if (!globalThis.crypto) {
  globalThis.crypto = webcrypto as Crypto;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
/** Só o que o cliente precisa: nunca devolver hash de senha nem tokens do Google. */
function publicUser(user: User) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    profilePhoto: user.profilePhoto,
    documentLogoKey: user.documentLogoKey,
    role: user.role,
    gerarContratoAutomaticamente: user.gerarContratoAutomaticamente,
  };
}

/** Roda fora do ciclo da requisição (Google lento/fora do ar não atrasa a resposta). */
function inBackground(label: string, task: () => Promise<unknown>) {
  void task().catch(error => console.error(label, error));
}

const HORARIO_REGEX = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
const horarioSchema = z.string().regex(HORARIO_REGEX, "Horário inválido (use HH:MM)");

/**
 * Equipe do evento: linhas de instrumento + músico (opcional). Linhas em branco são
 * descartadas; lista vazia vira nulo no banco. Músico sem instrumento é recusado.
 */
const equipeSchema = z
  .array(
    z.object({
      instrumento: z.string().max(EQUIPE_MAX_INSTRUMENTO, `Instrumento com no máximo ${EQUIPE_MAX_INSTRUMENTO} caracteres`),
      musico: z.string().max(EQUIPE_MAX_MUSICO, `Nome do músico com no máximo ${EQUIPE_MAX_MUSICO} caracteres`).optional(),
    })
  )
  .max(EQUIPE_MAX_MEMBROS, `A equipe pode ter no máximo ${EQUIPE_MAX_MEMBROS} instrumentos`)
  .transform(normalizarEquipe)
  .refine(equipe => equipe.every(membro => membro.instrumento), {
    message: "Informe o instrumento de cada músico da equipe",
  })
  .transform(equipe => (equipe.length > 0 ? equipe : null));

const formaPagamentoSchema = z.enum(FORMAS_PAGAMENTO);
/** Valores das parcelas vindos do formulário ("1000.00"); o servidor confere tudo de novo. */
const parcelamentoSchema = z.object({
  entrada: z.string().max(20),
  parcelas: z.array(z.string().max(20)).max(PARCELAS_MAX),
});

/**
 * Condição de pagamento e parcelamento que vão para o banco. No parcelamento, a condição é
 * gerada a partir da entrada e das parcelas (é ela que aparece no contrato), e a soma precisa
 * fechar o valor total. Nas outras formas vale o texto digitado e o parcelamento fica nulo.
 */
function resolverPagamento(dados: {
  valor: string;
  formaPagamento: FormaPagamento;
  condicaoPagamento?: string | null;
  parcelamento?: { entrada: string; parcelas: string[] } | null;
}): { condicaoPagamento: string; parcelamento: ParcelamentoSalvo | null } {
  if (dados.formaPagamento === "parcelamento") {
    if (!dados.parcelamento) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Informe a entrada e as parcelas do parcelamento" });
    }
    const total = paraCentavos(dados.valor);
    const entrada = paraCentavos(dados.parcelamento.entrada);
    const parcelas = dados.parcelamento.parcelas.map(p => paraCentavos(p));
    const erro = erroParcelamento(total, entrada, parcelas);
    if (erro) throw new TRPCError({ code: "BAD_REQUEST", message: erro });
    const valores = parcelas as number[];
    return {
      condicaoPagamento: descreverParcelamento(entrada as number, valores),
      parcelamento: { entrada: centavosParaValor(entrada as number), parcelas: valores.map(centavosParaValor) },
    };
  }
  const condicao = dados.condicaoPagamento?.trim() ?? "";
  if (!condicao) throw new TRPCError({ code: "BAD_REQUEST", message: "Condição de pagamento obrigatória" });
  if (condicao.length > CONDICAO_MAX) {
    throw new TRPCError({ code: "BAD_REQUEST", message: `Condição de pagamento com no máximo ${CONDICAO_MAX} caracteres` });
  }
  return { condicaoPagamento: condicao, parcelamento: null };
}

export const GOOGLE_LINK_REQUIRES_PASSWORD =
  "Já existe uma conta com este e-mail. Digite a senha dela para vincular o login com Google.";

let googleLoginClient: { client: OAuth2Client; clientId: string } | null = null;
function getGoogleLoginClient() {
  // O client ID vem do servidor, nunca do navegador: é ele que garante que o
  // token foi emitido para o SGA App (e não para outro site).
  const clientId = process.env.GOOGLE_LOGIN_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || "";
  if (!clientId) return null;
  if (googleLoginClient?.clientId !== clientId) {
    // Instância única: reaproveita o cache dos certificados do Google.
    googleLoginClient = { client: new OAuth2Client(clientId), clientId };
  }
  return googleLoginClient;
}

async function verifyGoogleCredential(credential: string) {
  const google = getGoogleLoginClient();
  if (!google) {
    throw new TRPCError({ code: "NOT_IMPLEMENTED", message: "Login com Google não configurado." });
  }
  try {
    const ticket = await google.client.verifyIdToken({ idToken: credential, audience: google.clientId });
    const payload = ticket.getPayload();
    if (payload?.sub && payload.email) return payload;
  } catch (error) {
    console.warn("Google login: token recusado", error instanceof Error ? error.message : error);
  }
  throw new TRPCError({ code: "UNAUTHORIZED", message: "Token Google inválido." });
}

// ─── Admin guard ──────────────────────────────────────────────────────────────
const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Acesso restrito a administradores." });
  }
  return next({ ctx });
});

// ─── Auth Router ──────────────────────────────────────────────────────────────
const authRouter = router({
  me: publicProcedure.query(opts => {
    const user = opts.ctx.user;
    if (!user) return null;
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      profilePhoto: user.profilePhoto,
      documentLogoKey: user.documentLogoKey,
      role: user.role,
      gerarContratoAutomaticamente: user.gerarContratoAutomaticamente,
    };
  }),

  register: publicProcedure
    .input(
      z.object({
        name: z.string().min(2, "Nome deve ter ao menos 2 caracteres"),
        email: z.string().email("E-mail inválido"),
        password: z.string().min(6, "Senha deve ter ao menos 6 caracteres"),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const existing = await getUserByEmail(input.email);
      if (existing) throw new TRPCError({ code: "CONFLICT", message: "E-mail já cadastrado." });

      const hash = await bcrypt.hash(input.password, 12);
      const user = await createUser({ name: input.name, email: input.email, password: hash });
      if (!user) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      await issueSessionCookie(ctx.req, ctx.res, user);

      return { success: true, user: { id: user.id, name: user.name, email: user.email, role: user.role } };
    }),

  login: publicProcedure
    .input(
      z.object({
        email: z.string().email("E-mail inválido"),
        password: z.string().min(1, "Senha obrigatória"),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const user = await getUserByEmail(input.email);
      if (!user || !user.password) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Credenciais inválidas." });
      }

      const valid = await bcrypt.compare(input.password, user.password);
      if (!valid) throw new TRPCError({ code: "UNAUTHORIZED", message: "Credenciais inválidas." });

      await issueSessionCookie(ctx.req, ctx.res, user);

      return { success: true, user: { id: user.id, name: user.name, email: user.email, role: user.role } };
    }),

  logout: publicProcedure.mutation(({ ctx }) => {
    clearSessionCookie(ctx.req, ctx.res);
    return { success: true } as const;
  }),

  updateProfile: protectedProcedure
    .input(
      z.object({
        name: z.string().min(2).optional(),
        email: z.string().email().optional(),
        profilePhoto: z.string().optional(),
        gerarContratoAutomaticamente: z.boolean().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      if (!ctx.user) throw new TRPCError({ code: "UNAUTHORIZED" });
      await updateUserProfile(ctx.user.id, input);
      const updated = await getUserById(ctx.user.id);
      return { success: true, user: updated ? publicUser(updated) : null };
    }),

  updateContratoAutomatico: protectedProcedure
    .input(
      z.object({
        gerarContratoAutomaticamente: z.boolean(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      if (!ctx.user) throw new TRPCError({ code: "UNAUTHORIZED" });
      await updateUserProfile(ctx.user.id, { gerarContratoAutomaticamente: input.gerarContratoAutomaticamente });
      const updated = await getUserById(ctx.user.id);
      return { success: true, user: updated ? publicUser(updated) : null };
    }),

  generateProfilePhotoUploadUrl: protectedProcedure
    .input(
      z.object({
        fileName: z.string().min(1),
        contentType: z.string().min(1),
      })
    )
    .mutation(async ({ input, ctx }) => {
      if (!ctx.user) throw new TRPCError({ code: "UNAUTHORIZED" });
      try {
        const fileKey = `profile-photos/${ctx.user.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const { url } = await storagePut(fileKey, "", input.contentType);
        return { success: true, uploadUrl: url, fileKey };
      } catch (error) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Erro ao gerar URL de upload" });
      }
    }),

  uploadProfilePhoto: protectedProcedure
    .input(
      z.object({
        photoUrl: z.string().url("URL da foto invalida"),
      })
    )
    .mutation(async ({ input, ctx }) => {
      if (!ctx.user) throw new TRPCError({ code: "UNAUTHORIZED" });
      await updateUserProfile(ctx.user.id, { profilePhoto: input.photoUrl });
      const updated = await getUserById(ctx.user.id);
      return { success: true, user: updated ? publicUser(updated) : null };
    }),

  changePassword: protectedProcedure
    .input(
      z.object({
        newPassword: z.string().min(6, "Nova senha deve ter ao menos 6 caracteres"),
        confirmPassword: z.string().min(6, "Confirmação de senha deve ter ao menos 6 caracteres"),
      })
    )
    .mutation(async ({ input, ctx }) => {
      if (!ctx.user) throw new TRPCError({ code: "UNAUTHORIZED" });
      if (input.newPassword !== input.confirmPassword) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "As senhas não coincidem." });
      }

      const user = await getUserById(ctx.user.id);
      if (!user) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Usuário não encontrado." });
      }

      const hash = await bcrypt.hash(input.newPassword, 12);
      await updateUserPassword(ctx.user.id, hash);

      // Derruba as sessões abertas em outros aparelhos e renova a deste.
      const refreshed = await incrementSessionVersion(ctx.user.id);
      if (refreshed) await issueSessionCookie(ctx.req, ctx.res, refreshed);

      return { success: true };
    }),

  // ─── Google OAuth ────────────────────────────────────────────────────────
  googleLogin: publicProcedure
    .input(
      z.object({
        credential: z.string().min(1, "Token Google obrigatório"),
        // Só na primeira vez em que uma conta com senha passa a entrar pelo Google.
        password: z.string().min(1).optional(),
        // `clientId` enviado por versões antigas do cliente é ignorado (removido pelo zod).
      })
    )
    .mutation(async ({ input, ctx }) => {
      const payload = await verifyGoogleCredential(input.credential);
      if (payload.email_verified !== true) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "Confirme o e-mail da sua conta Google antes de entrar com ela.",
        });
      }
      const { sub, email, name, picture } = payload as typeof payload & { sub: string; email: string };

      try {
        // 1) Conta já vinculada: identifica pelo "sub" (estável mesmo se o e-mail mudar).
        let user = await getUserByGoogleSub(sub);

        if (!user) {
          const existing = await getUserByEmail(email);
          if (existing) {
            if (existing.googleSub && existing.googleSub !== sub) {
              throw new TRPCError({
                code: "CONFLICT",
                message: "Este e-mail já está vinculado a outra conta Google.",
              });
            }
            // 2) Conta com senha e sem vínculo: o dono prova que conhece a senha uma vez.
            //    Impede que quem cadastrou o e-mail de outra pessoa (sem confirmação)
            //    passe a compartilhar a conta quando o dono real entrar pelo Google.
            if (existing.password) {
              if (!input.password) {
                throw new TRPCError({ code: "PRECONDITION_FAILED", message: GOOGLE_LINK_REQUIRES_PASSWORD });
              }
              const valid = await bcrypt.compare(input.password, existing.password);
              if (!valid) throw new TRPCError({ code: "UNAUTHORIZED", message: "Senha incorreta." });
            }
            await linkGoogleAccount(existing.id, sub, existing.profilePhoto ? null : picture);
            user = await getUserById(existing.id);
          } else {
            // 3) Primeiro acesso.
            try {
              user = await createUserFromSocial({
                name: name || email.split("@")[0],
                email,
                profilePhoto: picture || undefined,
                loginMethod: "google",
                googleSub: sub,
              });
            } catch (error) {
              // Duplo clique/requisições simultâneas: a outra já criou.
              user = await getUserByGoogleSub(sub);
              if (!user) throw error;
            }
          }
        } else if (!user.profilePhoto && picture) {
          await updateUserProfilePhoto(user.id, picture);
        }

        if (!user) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

        await issueSessionCookie(ctx.req, ctx.res, user);
        return { success: true, user: publicUser(user) };
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        console.error("Google login error:", error);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Falha na autenticação com Google." });
      }
    }),

});

// ─── Agendamentos Router ──────────────────────────────────────────────────────
const agendamentosRouter = router({
  list: protectedProcedure
    .input(
      z.object({
        status: z.enum(["orcamento", "confirmado", "concluido"]).optional(),
        excluirConcluidos: z.boolean().optional(),
        descricao: z.string().optional(),
        dataInicio: z.string().optional(),
        dataFim: z.string().optional(),
        page: z.number().min(1).default(1),
        pageSize: z.number().min(1).max(50).default(10),
      }).optional()
    )
    .query(async ({ ctx, input }) => {
      const filters = {
        ...(input ?? {}),
        userId: ctx.user.id,
      };
      return listAgendamentos(filters);
    }),

  byId: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      try {
        const ag = await getAgendamentoById(input.id);
        if (!ag) throw new TRPCError({ code: "NOT_FOUND", message: `Agendamento ${input.id} não encontrado no banco.` });
        
        if (ag.userId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Você não tem permissão para ver este agendamento." });
        }
        
        let cobranca = null;
        try {
          cobranca = await getCobrancaByAgendamentoId(ag.id);
        } catch (error) {
          console.error("Erro ao buscar cobrança:", error);
          // Se falhar a cobrança por erro de coluna, retornamos o agendamento sem ela para não quebrar a tela
        }
        
        return { ...ag, cobranca: cobranca ?? null };
      } catch (error: any) {
        console.error("Erro no byId:", error);
        if (error instanceof TRPCError) throw error;
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: error.message });
      }
    }),

  create: protectedProcedure
    .input(
      z.object({
        descricao: z.string().min(1, "Descrição do evento obrigatória"),
        dataEvento: z.string().min(1, "Data do evento obrigatória"),
        horario: horarioSchema,
        enderecoCerimonia: z.string().min(1, "Endereço obrigatório"),
        valorServico: z.string().regex(/^\d+(?:\.\d{1,2})?$/, "Valor do serviço deve conter somente números"),
        observacoes: z.string().optional(),
        equipe: equipeSchema.optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const ag = await createAgendamento({
        ...input,
        dataEvento: input.dataEvento, // Passa a string "YYYY-MM-DD" diretamente
        userId: ctx.user.id,
      });
      return ag;
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        descricao: z.string().optional(),
        dataEvento: z.string().optional(),
        horario: horarioSchema.optional(),
        enderecoCerimonia: z.string().optional(),
        valorServico: z.string().regex(/^\d+(?:\.\d{1,2})?$/, "Valor do serviço deve conter somente números").optional(),
        status: z.enum(["orcamento", "confirmado", "concluido"]).optional(),
        observacoes: z.string().optional(),
        equipe: equipeSchema.optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input;
      const ag = await getAgendamentoById(id);
      if (!ag) throw new TRPCError({ code: "NOT_FOUND" });
      if (ag.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      const updated = await updateAgendamento(id, data);
      if (updated && (data.status === "confirmado" || updated.googleCalendarEventId)) {
        // Cria/atualiza, ou remove se voltou a orçamento.
        inBackground("Erro ao atualizar evento no Google Agenda:", () =>
          syncAgendamentoToGoogleCalendar(updated)
        );
      }
      return updated;
    }),

  updateStatus: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        status: z.enum(["orcamento", "confirmado", "concluido"]),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const ag = await getAgendamentoById(input.id);
      if (!ag) throw new TRPCError({ code: "NOT_FOUND" });
      if (ag.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      const updated = await updateAgendamento(input.id, { status: input.status });
      if (updated && (input.status === "confirmado" || updated.googleCalendarEventId)) {
        inBackground("Erro ao sincronizar status com Google Agenda:", () =>
          syncAgendamentoToGoogleCalendar(updated)
        );
      }
      return updated;
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const ag = await getAgendamentoById(input.id);
      if (!ag) throw new TRPCError({ code: "NOT_FOUND" });
      if (ag.userId !== ctx.user.id) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Você não tem permissão para excluir este agendamento.",
        });
      }
      await deleteAgendamento(input.id);
      if (ag.googleCalendarEventId) {
        inBackground("Erro ao excluir evento do Google Agenda:", () =>
          deleteAgendamentoFromGoogleCalendar(ag)
        );
      }
      return { success: true };
    }),
});

// ─── Cobranças Router ─────────────────────────────────────────────────────────
const cobrancasRouter = router({
  byAgendamento: protectedProcedure
    .input(z.object({ agendamentoId: z.number() }))
    .query(async ({ ctx, input }) => {
      const ag = await getAgendamentoById(input.agendamentoId);
      if (!ag) throw new TRPCError({ code: "NOT_FOUND" });
      if (ag.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      return getCobrancaByAgendamentoId(input.agendamentoId);
    }),

  create: protectedProcedure
    .input(
      z.object({
        agendamentoId: z.number(),
        nomeResponsavel: z.string().min(1, "Nome obrigatório"),
        cpf: z.string().min(11, "CPF inválido"),
        cep: z.string().optional(),
        rua: z.string().min(1, "Rua obrigatória"),
        numero: z.string().min(1, "Número obrigatório"),
        complemento: z.string().optional(),
        bairro: z.string().min(1, "Bairro obrigatório"),
        cidade: z.string().min(1, "Cidade obrigatória"),
        estado: z.string().min(2, "Estado obrigatório").max(2),
        valor: z.string().min(1, "Valor total obrigatório"),
        // Obrigatória nas formas comuns; no parcelamento é gerada a partir das parcelas.
        condicaoPagamento: z.string().optional(),
        formaPagamento: formaPagamentoSchema,
        parcelamento: parcelamentoSchema.nullish(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const ag = await getAgendamentoById(input.agendamentoId);
      if (!ag) throw new TRPCError({ code: "NOT_FOUND" });
      if (ag.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      const existing = await getCobrancaByAgendamentoId(input.agendamentoId);
      if (existing) throw new TRPCError({ code: "CONFLICT", message: "Cobrança já cadastrada para este agendamento." });

      const { parcelamento: _parcelamento, condicaoPagamento: _condicao, ...dados } = input;
      const pagamento = resolverPagamento(input);
      const cobranca = await createCobranca({ ...dados, ...pagamento }, "confirmado");

      let googleCalendarSync: "synced" | "skipped" | "failed" = "skipped";
      try {
        // Aguardado: a tela mostra se o evento foi para o Google Agenda.
        const syncResult = await syncAgendamentoToGoogleCalendar(ag);
        googleCalendarSync = syncResult.status === "synced" ? "synced" : "skipped";
      } catch (error) {
        googleCalendarSync = "failed";
        console.error("Erro ao sincronizar agendamento com Google Agenda:", error);
      }

      return cobranca ? { ...cobranca, googleCalendarSync } : cobranca;
    }),

  update: protectedProcedure
    .input(
      z.object({
        agendamentoId: z.number(),
        nomeResponsavel: z.string().min(1).optional(),
        cpf: z.string().optional(),
        cep: z.string().optional(),
        rua: z.string().optional(),
        numero: z.string().optional(),
        complemento: z.string().optional(),
        bairro: z.string().optional(),
        cidade: z.string().optional(),
        estado: z.string().optional(),
        valor: z.string().optional(),
        condicaoPagamento: z.string().optional(),
        formaPagamento: formaPagamentoSchema.optional(),
        parcelamento: parcelamentoSchema.nullish(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const ag = await getAgendamentoById(input.agendamentoId);
      if (!ag) throw new TRPCError({ code: "NOT_FOUND" });
      if (ag.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      const { agendamentoId, parcelamento, condicaoPagamento, ...rest } = input;
      const dados: Record<string, unknown> = { ...rest };
      // Mexeu em valor, forma, condição ou parcelas: recalcula o pagamento com o que já está salvo.
      if (
        rest.valor !== undefined ||
        rest.formaPagamento !== undefined ||
        condicaoPagamento !== undefined ||
        parcelamento !== undefined
      ) {
        const atual = await getCobrancaByAgendamentoId(agendamentoId);
        if (!atual) throw new TRPCError({ code: "NOT_FOUND", message: "Cobrança não encontrada" });
        const salvo = lerParcelamento(atual.parcelamento);
        Object.assign(
          dados,
          resolverPagamento({
            valor: rest.valor ?? String(atual.valor),
            formaPagamento: rest.formaPagamento ?? atual.formaPagamento,
            condicaoPagamento: condicaoPagamento ?? atual.condicaoPagamento,
            parcelamento:
              parcelamento !== undefined
                ? parcelamento
                : salvo && { entrada: centavosParaValor(salvo.entrada), parcelas: salvo.parcelas.map(centavosParaValor) },
          })
        );
      }
      const result = await updateCobranca(agendamentoId, dados);
      // O valor do contrato aparece na descrição do evento.
      if (rest.valor !== undefined && ag.googleCalendarEventId) {
        inBackground("Erro ao atualizar valor no Google Agenda:", () =>
          syncAgendamentoToGoogleCalendar(ag)
        );
      }
      return result;
    }),
});

// ─── Dashboard Router ─────────────────────────────────────────────────────────
const dashboardRouter = router({
  stats: protectedProcedure.query(async ({ ctx }) => {
    return getDashboardStats(ctx.user.id);
  }),
  porAno: protectedProcedure
    .input(z.object({ year: z.number().int().min(2000).max(2100) }))
    .query(async ({ ctx, input }) => {
      return getAgendamentosPorAno(ctx.user.id, input.year);
    }),
});

const googleCalendarRouter = router({
  status: protectedProcedure.query(async ({ ctx }) => {
    const user = await getUserById(ctx.user.id);
    const connected = Boolean(user?.googleCalendarRefreshToken);
    return {
      configured: isGoogleCalendarConfigured(),
      connected,
      // A conexão caiu (acesso revogado/expirado): o perfil pede para reconectar.
      needsReconnect: !connected && Boolean(user?.googleCalendarError),
      error: user?.googleCalendarError ?? null,
      email: user?.googleCalendarEmail ?? null,
      connectedAt: user?.googleCalendarConnectedAt ?? null,
      calendarId: user?.googleCalendarId ?? "primary",
      calendarName: user?.googleCalendarName ?? "Agenda principal",
      incluirValor: user?.googleCalendarIncluirValor ?? true,
    };
  }),

  setIncluirValor: protectedProcedure
    .input(z.object({ incluirValor: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      await setGoogleCalendarIncluirValor(ctx.user.id, input.incluirValor);
      return { success: true, incluirValor: input.incluirValor };
    }),

  calendars: protectedProcedure.query(async ({ ctx }) => {
    return listGoogleCalendars(ctx.user.id);
  }),

  selectCalendar: protectedProcedure
    .input(z.object({ calendarId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      return selectGoogleCalendar(ctx.user.id, input.calendarId);
    }),

  authorizationUrl: protectedProcedure.mutation(async ({ ctx }) => {
    const forwardedProto = ctx.req.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const protocol = forwardedProto || ctx.req.protocol;
    const origin = `${protocol}://${ctx.req.get("host")}`;
    return {
      url: await createGoogleCalendarAuthorizationUrl(ctx.user.id, origin),
    };
  }),

  disconnect: protectedProcedure.mutation(async ({ ctx }) => {
    await disconnectGoogleCalendar(ctx.user.id);
    return { success: true };
  }),
});

// ─── Users Router (Admin only) ────────────────────────────────────────────────
const usersRouter = router({
  list: adminProcedure.query(() => listUsers()),

  updateRole: adminProcedure
    .input(z.object({ userId: z.number(), role: z.enum(["user", "admin"]) }))
    .mutation(async ({ input }) => {
      await updateUserRole(input.userId, input.role);
      return { success: true };
    }),

  delete: adminProcedure
    .input(z.object({ userId: z.number() }))
    .mutation(async ({ input }) => {
      // Remove o acesso do SGA à agenda Google da pessoa antes de apagar a conta.
      await revokeGoogleCalendarAccess(input.userId);
      await deleteUser(input.userId);
      return { success: true };
    }),
});

// ─── Contratos Router ──────────────────────────────────────────────────────────
const clausulasInput = z
  .array(
    z.object({
      id: z.string().min(1).max(LIMITES_CLAUSULAS.id),
      secao: z.string().max(LIMITES_CLAUSULAS.secao, "Título da seção muito longo"),
      texto: z.string().max(LIMITES_CLAUSULAS.texto, "Texto da cláusula muito longo"),
      ativa: z.boolean(),
      tipo: z.literal("titulo").optional(),
    })
  )
  .max(LIMITES_CLAUSULAS.quantidade + 1, "Cláusulas demais")
  .refine(
    cs => cs.every(c => !ehTitulo(c) || c.texto.length <= LIMITES_CLAUSULAS.titulo),
    "Título do contrato muito longo"
  )
  .refine(
    cs => cs.some(c => !ehTitulo(c) && c.ativa && c.texto.trim() !== ""),
    "O contrato precisa de pelo menos uma cláusula ativa com texto."
  )
  // título sempre único e em primeiro, venha como vier
  .transform(comTitulo);

async function assertAgendamentoDoUsuario(userId: number, agendamentoId: number) {
  const ag = await getAgendamentoById(agendamentoId);
  if (!ag) throw new TRPCError({ code: "NOT_FOUND", message: "Agendamento não encontrado" });
  if (ag.userId !== userId) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Você não tem permissão para este agendamento." });
  }
}

const contratosRouter = router({
  get: protectedProcedure
    .query(async ({ ctx }) => {
      const contrato = await getLatestContratoByUserId(ctx.user.id);
      return contrato ?? null;
    }),

  list: protectedProcedure
    .query(async ({ ctx }) => {
      return await listContratos(ctx.user.id);
    }),

  create: protectedProcedure
    .input(
      z.object({
        isDefault: z.boolean().optional(),
        nomeCompleto: z.string().min(1, "Nome completo obrigatório"),
        cpf: z.string().min(1, "CPF obrigatório"),
        cep: z.string().optional(),
        rua: z.string().min(1, "Rua obrigatória"),
        numero: z.string().min(1, "Número obrigatório"),
        complemento: z.string().optional(),
        bairro: z.string().min(1, "Bairro obrigatório"),
        cidade: z.string().min(1, "Cidade obrigatória"),
        estado: z.string().min(2, "Estado obrigatório").max(2),
      })
    )
    .mutation(async ({ ctx, input }) => {
      return await createContrato({
        userId: ctx.user.id,
        ...input
      });
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        nomeCompleto: z.string().optional(),
        cpf: z.string().optional(),
        cep: z.string().optional(),
        rua: z.string().optional(),
        numero: z.string().optional(),
        complemento: z.string().optional(),
        bairro: z.string().optional(),
        cidade: z.string().optional(),
        estado: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const contrato = await getContratoById(ctx.user.id, input.id);
      if (!contrato) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Contrato não encontrado" });
      }

      return await updateContrato(ctx.user.id, input.id, {
        nomeCompleto: input.nomeCompleto ?? contrato.nomeCompleto,
        cpf: input.cpf ?? contrato.cpf,
        cep: input.cep ?? contrato.cep,
        rua: input.rua ?? contrato.rua,
        numero: input.numero ?? contrato.numero,
        complemento: input.complemento ?? contrato.complemento,
        bairro: input.bairro ?? contrato.bairro,
        cidade: input.cidade ?? contrato.cidade,
        estado: input.estado ?? contrato.estado,
      });
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const contrato = await getContratoById(ctx.user.id, input.id);
      if (!contrato) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Contrato não encontrado" });
      }
      
      await deleteContrato(ctx.user.id, input.id);
      return { success: true };
    }),

  setDefault: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const contrato = await getContratoById(ctx.user.id, input.id);
      if (!contrato) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Contrato não encontrado" });
      }
      return await setDefaultContrato(ctx.user.id, input.id);
    }),

  /** Cláusulas editáveis: um modelo por usuário + cópia por agendamento. */
  clausulas: router({
    modelo: protectedProcedure.query(async ({ ctx }) => getModeloClausulas(ctx.user.id)),

    salvarModelo: protectedProcedure
      .input(z.object({ clausulas: clausulasInput }))
      .mutation(async ({ ctx, input }) => {
        await salvarModeloClausulas(ctx.user.id, input.clausulas);
        return getModeloClausulas(ctx.user.id);
      }),

    restaurarModelo: protectedProcedure.mutation(async ({ ctx }) => {
      await restaurarModeloClausulas(ctx.user.id);
      return getModeloClausulas(ctx.user.id);
    }),

    /** Cláusulas do contrato de um agendamento: a cópia dele, ou o modelo se ainda não houver. */
    doAgendamento: protectedProcedure
      .input(z.object({ agendamentoId: z.number() }))
      .query(async ({ ctx, input }) => {
        await assertAgendamentoDoUsuario(ctx.user.id, input.agendamentoId);
        const proprias = await getClausulasDoAgendamento(input.agendamentoId);
        if (proprias) return { clausulas: proprias, origem: "agendamento" as const };
        const { clausulas } = await getModeloClausulas(ctx.user.id);
        return { clausulas, origem: "modelo" as const };
      }),

    /** Ajuste só deste agendamento. */
    salvarDoAgendamento: protectedProcedure
      .input(z.object({ agendamentoId: z.number(), clausulas: clausulasInput }))
      .mutation(async ({ ctx, input }) => {
        await assertAgendamentoDoUsuario(ctx.user.id, input.agendamentoId);
        await salvarClausulasDoAgendamento(ctx.user.id, input.agendamentoId, input.clausulas);
        return { clausulas: input.clausulas, origem: "agendamento" as const };
      }),

    /** Chamado ao gerar o PDF: devolve a cópia do agendamento (criando-a a partir do modelo na 1ª vez). */
    paraGerar: protectedProcedure
      .input(z.object({ agendamentoId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await assertAgendamentoDoUsuario(ctx.user.id, input.agendamentoId);
        return congelarClausulasDoAgendamento(ctx.user.id, input.agendamentoId);
      }),
  }),
});



// ─── App Router ───────────────────────────────────────────────────────────────
export const appRouter = router({
  documentLogo: documentLogoRouter,
  system: systemRouter,
  auth: authRouter,
  agendamentos: agendamentosRouter,
  cobrancas: cobrancasRouter,
  contratos: contratosRouter,
  googleCalendar: googleCalendarRouter,
  repertorio: repertorioRouter,

  dashboard: dashboardRouter,
  users: usersRouter,
  assinatura: assinaturaRouter,
});

export type AppRouter = typeof appRouter;
