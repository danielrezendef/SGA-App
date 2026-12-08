import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { adminProcedure, protectedProcedure, router } from "../_core/trpc";
import { getAssinaturaConfig, NOME_PLANO, PLANOS } from "./config";
import { atualizarAssinatura, getAssinaturaDoUsuario } from "./db";
import {
  buscarAssinatura,
  cancelarAssinatura,
  criarAssinaturaCartao,
  criarPagamentoAvulso,
} from "./mercadoPago";
import { acessoDoUsuario } from "./service";

/** Endereço público do sistema: APP_URL ou, na falta, o da própria requisição. */
function baseUrl(req: { get(name: string): string | undefined; protocol: string }) {
  const { appUrl } = getAssinaturaConfig();
  if (appUrl) return appUrl;
  const proto = req.get("x-forwarded-proto")?.split(",")[0]?.trim() || req.protocol;
  return `${proto}://${req.get("host")}`;
}

function exigirMercadoPago() {
  const cfg = getAssinaturaConfig();
  if (!cfg.mpAccessToken) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Pagamentos ainda não configurados." });
  }
  return cfg;
}

function erroMercadoPago(error: unknown): never {
  console.error("[Assinatura] Erro no Mercado Pago", error);
  throw new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message: "Não foi possível iniciar o pagamento no Mercado Pago. Tente novamente.",
  });
}

export const assinaturaRouter = router({
  /** Situação da assinatura do usuário logado + preços. */
  status: protectedProcedure.query(async ({ ctx }) => {
    const cfg = getAssinaturaConfig();
    const acesso = acessoDoUsuario(ctx.user);
    return {
      cobrancaAtiva: cfg.ativa,
      pagamentosConfigurados: !!cfg.mpAccessToken,
      precos: cfg.precos,
      testeDias: cfg.testeDias,
      carenciaDias: cfg.carenciaDias,
      status: ctx.user.assinaturaStatus,
      plano: ctx.user.assinaturaPlano,
      forma: ctx.user.assinaturaForma,
      testeAte: ctx.user.testeAte,
      pagoAte: ctx.user.pagoAte,
      temCartaoRecorrente: !!ctx.user.mpPreapprovalId && ctx.user.assinaturaForma === "cartao_recorrente",
      acesso,
    };
  }),

  /** Plano mensal no cartão, renovado automaticamente pelo Mercado Pago. */
  assinarCartao: protectedProcedure.mutation(async ({ ctx }) => {
    const cfg = exigirMercadoPago();
    if (!ctx.user.email) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Cadastre um e-mail no perfil para assinar." });
    }
    try {
      const pre = await criarAssinaturaCartao({
        userId: ctx.user.id,
        email: ctx.user.email,
        valor: cfg.precos.mensal,
        titulo: NOME_PLANO.mensal,
        retornoUrl: `${baseUrl(ctx.req)}/assinatura?retorno=cartao`,
      });
      // Guarda o id para reconhecer os avisos desta assinatura.
      await atualizarAssinatura(ctx.user.id, { mpPreapprovalId: pre.id });
      if (!pre.init_point) throw new Error("Mercado Pago não devolveu o link de pagamento.");
      return { url: pre.init_point };
    } catch (error) {
      if (error instanceof TRPCError) throw error;
      erroMercadoPago(error);
    }
  }),

  /** Pagamento avulso: mensal só no Pix; trimestral, semestral e anual no Pix ou cartão. */
  pagarAvulso: protectedProcedure
    .input(z.object({ plano: z.enum(PLANOS) }))
    .mutation(async ({ ctx, input }) => {
      const cfg = exigirMercadoPago();
      const base = baseUrl(ctx.req);
      const excluirTipos =
        input.plano === "mensal"
          ? ["credit_card", "debit_card", "prepaid_card", "ticket", "atm"] // só Pix
          : ["ticket", "atm"]; // Pix ou cartão
      try {
        // O aviso de pagamento vem pelo webhook configurado no painel do Mercado Pago.
        const order = await criarPagamentoAvulso({
          userId: ctx.user.id,
          plano: input.plano,
          valor: cfg.precos[input.plano],
          titulo: NOME_PLANO[input.plano],
          email: ctx.user.email,
          retornoUrl: `${base}/assinatura?retorno=pagamento`,
          excluirTipos,
        });
        if (!order.checkout_url) throw new Error("Mercado Pago não devolveu o link de pagamento.");
        return { url: order.checkout_url };
      } catch (error) {
        erroMercadoPago(error);
      }
    }),

  /** Cancela a renovação automática no cartão; o acesso segue até o fim do período pago. */
  cancelarCartao: protectedProcedure.mutation(async ({ ctx }) => {
    exigirMercadoPago();
    const atual = await getAssinaturaDoUsuario(ctx.user.id);
    if (!atual?.mpPreapprovalId) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Não há assinatura no cartão para cancelar." });
    }
    try {
      const pre = await buscarAssinatura(atual.mpPreapprovalId);
      if (pre.status !== "cancelled") await cancelarAssinatura(atual.mpPreapprovalId);
    } catch (error) {
      erroMercadoPago(error);
    }
    await atualizarAssinatura(ctx.user.id, {
      assinaturaStatus: atual.assinaturaStatus === "isenta" ? "isenta" : "cancelada",
    });
    return { success: true };
  }),

  /** Admin: isentar ou voltar a cobrar um usuário. */
  definirIsencao: adminProcedure
    .input(z.object({ userId: z.number(), isento: z.boolean() }))
    .mutation(async ({ input }) => {
      const atual = await getAssinaturaDoUsuario(input.userId);
      if (!atual) throw new TRPCError({ code: "NOT_FOUND", message: "Usuário não encontrado." });
      const pagoEmDia = atual.pagoAte && new Date(atual.pagoAte) > new Date();
      await atualizarAssinatura(input.userId, {
        assinaturaStatus: input.isento ? "isenta" : pagoEmDia ? "ativa" : "teste",
      });
      return { success: true };
    }),
});
