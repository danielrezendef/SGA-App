import {
  int,
  boolean,
  mysqlEnum,
  mysqlTable,
  text,
  mediumtext,
  timestamp,
  varchar,
  decimal,
  date,
  time,
  json,
} from "drizzle-orm/mysql-core";
import type { ClausulaContrato } from "../shared/contratoClausulas";
import type { MembroEquipe } from "../shared/equipe";
import { FORMAS_PAGAMENTO, type ParcelamentoSalvo } from "../shared/pagamento";

// ─── Users ────────────────────────────────────────────────────────────────────
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }).unique(),
  password: varchar("password", { length: 255 }), // bcrypt hash for custom auth
  loginMethod: varchar("loginMethod", { length: 64 }),
  documentLogoKey: varchar("document_logo_key", { length: 255 }),
  documentLogoData: mediumtext("document_logo_data"),
  profilePhoto: text("profilePhoto"), // URL da foto de perfil
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  gerarContratoAutomaticamente: boolean("gerar_contrato_automaticamente")
    .notNull()
    .default(false),
  /** Identificador estável ("sub") da conta Google usada no login. */
  googleSub: varchar("google_sub", { length: 64 }).unique(),
  /** Incrementado para invalidar todas as sessões abertas (ex.: troca de senha). */
  sessionVersion: int("session_version").notNull().default(0),
  googleCalendarRefreshToken: text("google_calendar_refresh_token"),
  googleCalendarConnectedAt: timestamp("google_calendar_connected_at"),
  googleCalendarId: varchar("google_calendar_id", { length: 1024 }),
  googleCalendarName: varchar("google_calendar_name", { length: 255 }),
  /** Conta Google conectada ao Google Agenda (exibida no perfil). */
  googleCalendarEmail: varchar("google_calendar_email", { length: 320 }),
  /** Motivo de a conexão ter caído (ex.: acesso revogado); pede reconexão. */
  googleCalendarError: varchar("google_calendar_error", { length: 255 }),
  /** Se o valor do serviço vai na descrição do evento do Google Agenda. */
  googleCalendarIncluirValor: boolean("google_calendar_incluir_valor").notNull().default(true),
  // ─── Assinatura (cobrança pelo Mercado Pago) ───
  assinaturaStatus: mysqlEnum("assinatura_status", ["teste", "ativa", "cancelada", "isenta"])
    .default("teste")
    .notNull(),
  assinaturaPlano: mysqlEnum("assinatura_plano", ["mensal", "trimestral", "semestral", "anual"]),
  /** Forma da assinatura atual: cartão recorrente ou pagamentos avulsos (Pix/cartão). */
  assinaturaForma: mysqlEnum("assinatura_forma", ["cartao_recorrente", "avulso"]),
  /** Fim do teste grátis; nulo até a cobrança ser ligada para este usuário. */
  testeAte: timestamp("teste_ate"),
  /** Até quando o acesso está pago (sem contar a carência). */
  pagoAte: timestamp("pago_ate"),
  /** Id da assinatura recorrente (preapproval) no Mercado Pago. */
  mpPreapprovalId: varchar("mp_preapproval_id", { length: 64 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

// Image bytes are loaded only by the document-logo query, never by authentication.
export type User = Omit<typeof users.$inferSelect, "documentLogoData">;
export type InsertUser = typeof users.$inferInsert;

// ─── Agendamentos ─────────────────────────────────────────────────────────────
export const agendamentos = mysqlTable("agendamentos", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(), // owner
  descricao: text("descricao").notNull(),
  dataEvento: date("dataEvento").notNull(),
  horario: time("horario").notNull(),
  enderecoCerimonia: text("enderecoCerimonia").notNull(),
  valorServico: decimal("valorServico", { precision: 10, scale: 2 }).notNull(),
  status: mysqlEnum("status", [
    "orcamento",
    "confirmado",
    "cobranca",
    "concluido",
  ])
    .default("orcamento")
    .notNull(),
  observacoes: text("observacoes"),
  /** Equipe do evento por instrumento (instrumento + músico opcional). Nulo = sem equipe. */
  equipe: json("equipe").$type<MembroEquipe[]>(),
  googleCalendarEventId: varchar("google_calendar_event_id", { length: 255 }),
  /** Agenda do Google em que o evento foi gravado (para mover/excluir depois). */
  googleCalendarCalendarId: varchar("google_calendar_calendar_id", { length: 1024 }),
  googleCalendarSyncedAt: timestamp("google_calendar_synced_at"),
  googleCalendarSyncError: text("google_calendar_sync_error"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Agendamento = typeof agendamentos.$inferSelect;
export type InsertAgendamento = typeof agendamentos.$inferInsert;

// Repertórios de agendamentos
export const tiposMomento = mysqlTable("tipos_momento", {
  id: int("id").autoincrement().primaryKey(),
  codigo: varchar("codigo", { length: 64 }).notNull().unique(),
  nome: varchar("nome", { length: 255 }).notNull(),
  ordemPadrao: int("ordemPadrao").notNull(),
  ativo: boolean("ativo").notNull().default(true),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const repertorios = mysqlTable("repertorios", {
  id: int("id").autoincrement().primaryKey(),
  agendamentoId: int("agendamentoId")
    .notNull()
    .unique()
    .references(() => agendamentos.id, { onDelete: "cascade" }),
  status: mysqlEnum("status", ["RASCUNHO", "EM_DEFINICAO", "FINALIZADO"])
    .default("RASCUNHO")
    .notNull(),
  observacoes: text("observacoes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const momentosRepertorio = mysqlTable("momentos_repertorio", {
  id: int("id").autoincrement().primaryKey(),
  repertorioId: int("repertorioId")
    .notNull()
    .references(() => repertorios.id, { onDelete: "cascade" }),
  tipoMomentoId: int("tipoMomentoId")
    .notNull()
    .references(() => tiposMomento.id),
  nome: varchar("nome", { length: 255 }).notNull(),
  ordem: int("ordem").notNull(),
  observacoes: text("observacoes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const musicasMomento = mysqlTable("musicas_momento", {
  id: int("id").autoincrement().primaryKey(),
  momentoId: int("momentoId")
    .notNull()
    .references(() => momentosRepertorio.id, { onDelete: "cascade" }),
  titulo: varchar("titulo", { length: 255 }).notNull(),
  artista: varchar("artista", { length: 255 }),
  tonalidade: varchar("tonalidade", { length: 64 }),
  linkReferencia: text("linkReferencia"),
  observacoes: text("observacoes"),
  ordem: int("ordem").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type TipoMomento = typeof tiposMomento.$inferSelect;
export type Repertorio = typeof repertorios.$inferSelect;
export type MomentoRepertorio = typeof momentosRepertorio.$inferSelect;
export type MusicaMomento = typeof musicasMomento.$inferSelect;

// ─── Cobranças ────────────────────────────────────────────────────────────────
export const cobrancas = mysqlTable("cobrancas", {
  id: int("id").autoincrement().primaryKey(),
  agendamentoId: int("agendamentoId").notNull().unique(), // 1:1 com agendamento
  nomeResponsavel: varchar("nomeResponsavel", { length: 255 }).notNull(),
  /** CPF ou CNPJ, formatado (até 00.000.000/0000-00). */
  cpf: varchar("cpf", { length: 18 }).notNull(),
  cep: varchar("cep", { length: 9 }),
  rua: varchar("rua", { length: 255 }).notNull(),
  numero: varchar("numero", { length: 20 }).notNull(),
  complemento: varchar("complemento", { length: 255 }),
  bairro: varchar("bairro", { length: 100 }).notNull(),
  cidade: varchar("cidade", { length: 100 }).notNull(),
  estado: varchar("estado", { length: 2 }).notNull(),
  valor: decimal("valor", { precision: 10, scale: 2 }).notNull(),
  condicaoPagamento: varchar("condicaoPagamento", { length: 255 }).notNull(),
  formaPagamento: mysqlEnum("formaPagamento", FORMAS_PAGAMENTO).notNull(),
  /** Só na forma "parcelamento": entrada + parcelas (valores em reais). Nulo nas demais formas. */
  parcelamento: json("parcelamento").$type<ParcelamentoSalvo>(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Cobranca = typeof cobrancas.$inferSelect;
export type InsertCobranca = typeof cobrancas.$inferInsert;

// ─── Contratos ────────────────────────────────────────────────────────────────
export const contratos = mysqlTable("contratos", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(), // owner
  nomeCompleto: varchar("nomeCompleto", { length: 255 }).notNull(),
  /** CPF ou CNPJ, formatado (até 00.000.000/0000-00). */
  cpf: varchar("cpf", { length: 18 }).notNull(),
  cep: varchar("cep", { length: 9 }),
  rua: varchar("rua", { length: 255 }).notNull(),
  numero: varchar("numero", { length: 20 }).notNull(),
  complemento: varchar("complemento", { length: 255 }),
  bairro: varchar("bairro", { length: 100 }).notNull(),
  cidade: varchar("cidade", { length: 100 }).notNull(),
  estado: varchar("estado", { length: 2 }).notNull(),
  isDefault: boolean("isDefault").notNull().default(false),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Contrato = typeof contratos.$inferSelect;
export type InsertContrato = typeof contratos.$inferInsert;

// ─── Cláusulas do contrato ────────────────────────────────────────────────────
/** Modelo de cláusulas do usuário (um por usuário). Sem linha aqui = cláusulas padrão. */
export const contratoModelos = mysqlTable("contrato_modelos", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().unique(),
  clausulas: json("clausulas").$type<ClausulaContrato[]>().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/**
 * Cópia das cláusulas usadas no contrato de um agendamento: criada na primeira geração
 * (ou ao ajustar só aquele evento). Mudanças no modelo não alteram contratos já gerados.
 */
export const contratoAgendamentos = mysqlTable("contrato_agendamentos", {
  id: int("id").autoincrement().primaryKey(),
  agendamentoId: int("agendamentoId")
    .notNull()
    .unique()
    .references(() => agendamentos.id, { onDelete: "cascade" }),
  userId: int("userId").notNull(),
  clausulas: json("clausulas").$type<ClausulaContrato[]>().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

// ─── Pagamentos da assinatura (Mercado Pago) ──────────────────────────────────
// Um registro por pagamento aprovado; o id do Mercado Pago é único, então o
// mesmo aviso do webhook nunca libera o período duas vezes.
export const pagamentosAssinatura = mysqlTable("pagamentos_assinatura", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  mpPaymentId: varchar("mp_payment_id", { length: 64 }).notNull().unique(),
  plano: mysqlEnum("plano", ["mensal", "trimestral", "semestral", "anual"]).notNull(),
  forma: mysqlEnum("forma", ["cartao_recorrente", "avulso"]).notNull(),
  metodo: varchar("metodo", { length: 40 }),
  valor: decimal("valor", { precision: 10, scale: 2 }).notNull(),
  pagoEm: timestamp("pago_em").notNull(),
  periodoAte: timestamp("periodo_ate").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type PagamentoAssinatura = typeof pagamentosAssinatura.$inferSelect;
