/** Agendamento concluído é só para consulta: o servidor recusa qualquer alteração, mesmo fora da tela. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";

const { banco, linhas } = vi.hoisted(() => {
  const linhas = { atual: [] as unknown[] };
  const escrita = () => {
    throw new Error("não deveria gravar no banco");
  };
  // Só a primeira leitura importa: a trava vem logo depois dela.
  const consulta: Record<string, unknown> = { limit: async () => linhas.atual };
  for (const metodo of ["from", "innerJoin", "where", "orderBy"]) consulta[metodo] = () => consulta;
  const banco = {
    select: () => consulta,
    insert: vi.fn(escrita),
    update: vi.fn(escrita),
    delete: vi.fn(escrita),
    transaction: (fn: (tx: unknown) => unknown) => fn(banco),
  };
  return { banco, linhas };
});

vi.mock("./db", () => ({
  getDb: vi.fn(async () => banco),
  getAgendamentoById: vi.fn(),
  updateAgendamento: vi.fn(),
  deleteAgendamento: vi.fn(),
  getCobrancaByAgendamentoId: vi.fn(),
  createCobranca: vi.fn(),
  updateCobranca: vi.fn(),
  salvarClausulasDoAgendamento: vi.fn(),
  congelarClausulasDoAgendamento: vi.fn(async () => []),
}));

vi.mock("./googleCalendar", () => ({
  deleteAgendamentoFromGoogleCalendar: vi.fn(() => Promise.resolve()),
  syncAgendamentoToGoogleCalendar: vi.fn(() => Promise.resolve()),
  isGoogleCalendarConfigured: vi.fn(() => true),
}));

import { AGENDAMENTO_CONCLUIDO_MSG } from "../shared/agendamentoStatus";
import * as db from "./db";
import { appRouter } from "./routers";

const caller = appRouter.createCaller({
  user: { id: 1, openId: "u1", name: "Usuário", email: "u1@example.com", loginMethod: "local", role: "user" },
  req: { protocol: "https", headers: {} },
  res: {},
} as unknown as TrpcContext);

const clausulas = [{ id: "c1", secao: "Objeto", texto: "Texto da cláusula", ativa: true }];
const cobranca = {
  agendamentoId: 7,
  nomeResponsavel: "João",
  cpf: "529.982.247-25",
  rua: "Rua A",
  numero: "1",
  bairro: "Centro",
  cidade: "Itaúna",
  estado: "MG",
  valor: "100.00",
  condicaoPagamento: "À vista",
  formaPagamento: "pix" as const,
};
const recusado = { code: "BAD_REQUEST", message: AGENDAMENTO_CONCLUIDO_MSG };
const agendamento = (status: string) => ({ id: 7, userId: 1, descricao: "Casamento", status, googleCalendarEventId: null });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(db.getAgendamentoById).mockResolvedValue(agendamento("concluido") as never);
});

describe("agendamento concluído", () => {
  it.each([
    ["editar", () => caller.agendamentos.update({ id: 7, descricao: "Outro" })],
    ["reabrir pela edição", () => caller.agendamentos.update({ id: 7, status: "confirmado" })],
    ["mudar o status", () => caller.agendamentos.updateStatus({ id: 7, status: "confirmado" })],
    ["excluir", () => caller.agendamentos.delete({ id: 7 })],
    ["cadastrar cobrança", () => caller.cobrancas.create(cobranca)],
    ["editar cobrança", () => caller.cobrancas.update({ agendamentoId: 7, valor: "200.00" })],
    ["ajustar cláusulas", () => caller.contratos.clausulas.salvarDoAgendamento({ agendamentoId: 7, clausulas })],
  ])("recusa %s", async (_nome, acao) => {
    await expect(acao()).rejects.toMatchObject(recusado);
    expect(db.updateAgendamento).not.toHaveBeenCalled();
    expect(db.deleteAgendamento).not.toHaveBeenCalled();
    expect(db.createCobranca).not.toHaveBeenCalled();
    expect(db.updateCobranca).not.toHaveBeenCalled();
    expect(db.salvarClausulasDoAgendamento).not.toHaveBeenCalled();
  });

  it("continua abrindo e gerando o contrato", async () => {
    await expect(caller.agendamentos.byId({ id: 7 })).resolves.toMatchObject({ id: 7, status: "concluido" });
    await expect(caller.contratos.clausulas.paraGerar({ agendamentoId: 7 })).resolves.toEqual([]);
  });

  it("um confirmado ainda pode ser concluído", async () => {
    vi.mocked(db.getAgendamentoById).mockResolvedValue(agendamento("confirmado") as never);
    await caller.agendamentos.updateStatus({ id: 7, status: "concluido" });
    expect(db.updateAgendamento).toHaveBeenCalledWith(7, { status: "concluido" });
  });
});

describe("repertório de agendamento concluído", () => {
  const momento = { tipoMomentoId: 1, nome: "Entrada" };
  const musica = { titulo: "Ave Maria" };
  it.each([
    ["criar modelo", true, () => caller.repertorio.criarModeloPadrao({ agendamentoId: 7 })],
    ["criar vazio", true, () => caller.repertorio.criarVazio({ agendamentoId: 7 })],
    ["limpar", true, () => caller.repertorio.limparSemMusicas({ agendamentoId: 7 })],
    ["receber cópia", true, () => caller.repertorio.copiar({ sourceRepertorioId: 3, targetAgendamentoId: 7 })],
    ["finalizar/reabrir", false, () => caller.repertorio.alterarStatus({ repertorioId: 3, status: "EM_DEFINICAO" })],
    ["mudar observações", false, () => caller.repertorio.atualizarObservacoes({ repertorioId: 3, observacoes: "x" })],
    ["criar momento", false, () => caller.repertorio.criarMomento({ repertorioId: 3, ...momento })],
    ["editar momento", false, () => caller.repertorio.atualizarMomento({ momentoId: 4, ...momento })],
    ["duplicar momento", false, () => caller.repertorio.duplicarMomento({ momentoId: 4 })],
    ["remover momento", false, () => caller.repertorio.removerMomento({ momentoId: 4 })],
    ["mover momento", false, () => caller.repertorio.moverMomento({ momentoId: 4, direcao: "cima" })],
    ["criar música", false, () => caller.repertorio.criarMusica({ momentoId: 4, ...musica })],
    ["editar música", false, () => caller.repertorio.atualizarMusica({ musicaId: 5, ...musica })],
    ["remover música", false, () => caller.repertorio.removerMusica({ musicaId: 5 })],
    ["mover música", false, () => caller.repertorio.moverMusica({ musicaId: 5, direcao: "baixo" })],
  ])("recusa %s", async (_nome, lerAgendamento, acao) => {
    const ag = agendamento("concluido");
    linhas.atual = [lerAgendamento ? ag : { agendamento: ag, repertorio: { id: 3, status: "EM_DEFINICAO" }, momento: { id: 4, ordem: 2 }, musica: { id: 5, ordem: 2 } }];
    await expect(acao()).rejects.toMatchObject(recusado);
    expect(banco.insert).not.toHaveBeenCalled();
    expect(banco.update).not.toHaveBeenCalled();
    expect(banco.delete).not.toHaveBeenCalled();
  });
});
