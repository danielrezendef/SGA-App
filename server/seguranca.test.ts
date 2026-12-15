/**
 * Segurança das rotas: trocar o id na URL, mandar campos a mais, SQL em campos de busca
 * e vazamento de erro interno.
 */
import { describe, expect, it, beforeEach, vi } from "vitest";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { like } from "drizzle-orm";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { ERRO_INTERNO_MSG } from "./_core/trpc";
import { agendamentos } from "../drizzle/schema";

vi.mock("./db", () => ({
  getUserById: vi.fn(),
  listAgendamentos: vi.fn(),
  contarAgendamentosPorDia: vi.fn(),
  getAgendamentoById: vi.fn(),
  updateAgendamento: vi.fn(),
  deleteAgendamento: vi.fn(),
  getCobrancaByAgendamentoId: vi.fn(),
  createCobranca: vi.fn(),
  updateCobranca: vi.fn(),
  getContratoById: vi.fn(),
  updateContrato: vi.fn(),
  deleteContrato: vi.fn(),
  getClausulasDoAgendamento: vi.fn(),
  getModeloClausulas: vi.fn(),
  congelarClausulasDoAgendamento: vi.fn(),
}));

vi.mock("./googleCalendar", () => ({
  deleteAgendamentoFromGoogleCalendar: vi.fn(() => Promise.resolve()),
  syncAgendamentoToGoogleCalendar: vi.fn(() => Promise.resolve()),
  isGoogleCalendarConfigured: vi.fn(() => true),
}));

import * as db from "./db";

beforeEach(() => vi.clearAllMocks());

function makeCtx(id = 1): TrpcContext {
  return {
    user: {
      id,
      openId: `u${id}`,
      name: "Usuário",
      email: `u${id}@example.com`,
      loginMethod: "local",
      role: "user",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
      password: null,
    },
    req: { protocol: "https", headers: {}, get: () => undefined } as unknown as TrpcContext["req"],
    res: { cookie: () => {}, clearCookie: () => {} } as unknown as TrpcContext["res"],
  } as TrpcContext;
}

/** Agendamento 7 pertence ao usuário 2. */
const deOutroUsuario = { id: 7, userId: 2, descricao: "Casamento de outra pessoa", googleCalendarEventId: null };

describe("trocar o id na URL", () => {
  it("agendamento de outro usuário responde igual a inexistente, sem dados", async () => {
    vi.mocked(db.getAgendamentoById).mockResolvedValue(deOutroUsuario as never);
    const caller = appRouter.createCaller(makeCtx(1));
    const erro = await caller.agendamentos.byId({ id: 7 }).catch(e => e);
    expect(erro).toMatchObject({ code: "NOT_FOUND", message: "Agendamento não encontrado." });
    expect(JSON.stringify(erro)).not.toContain("outra pessoa");
    expect(db.getCobrancaByAgendamentoId).not.toHaveBeenCalled();

    vi.mocked(db.getAgendamentoById).mockResolvedValue(undefined as never);
    await expect(caller.agendamentos.byId({ id: 999 })).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Agendamento não encontrado.",
    });
  });

  it("não altera nem apaga agendamento/cobrança de outro usuário", async () => {
    vi.mocked(db.getAgendamentoById).mockResolvedValue(deOutroUsuario as never);
    const caller = appRouter.createCaller(makeCtx(1));
    await expect(caller.agendamentos.update({ id: 7, descricao: "invadido" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller.agendamentos.updateStatus({ id: 7, status: "concluido" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller.agendamentos.delete({ id: 7 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller.cobrancas.byAgendamento({ agendamentoId: 7 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller.cobrancas.update({ agendamentoId: 7, valor: "1.00" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller.contratos.clausulas.paraGerar({ agendamentoId: 7 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(db.updateAgendamento).not.toHaveBeenCalled();
    expect(db.deleteAgendamento).not.toHaveBeenCalled();
    expect(db.updateCobranca).not.toHaveBeenCalled();
    expect(db.congelarClausulasDoAgendamento).not.toHaveBeenCalled();
  });

  it("ids inválidos (negativo, decimal, texto) são recusados antes do banco", async () => {
    const caller = appRouter.createCaller(makeCtx(1));
    for (const id of [-1, 0, 1.5, Number.NaN, "1 OR 1=1" as unknown as number]) {
      await expect(caller.agendamentos.byId({ id })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }
    expect(db.getAgendamentoById).not.toHaveBeenCalled();
  });

  it("a lista usa sempre o usuário logado, mesmo se a tela mandar outro", async () => {
    vi.mocked(db.listAgendamentos).mockResolvedValue({ items: [], total: 0 } as never);
    const caller = appRouter.createCaller(makeCtx(1));
    await caller.agendamentos.list({ userId: 2, page: 1, pageSize: 10 } as never);
    expect(vi.mocked(db.listAgendamentos).mock.calls[0][0]).toMatchObject({ userId: 1 });
  });
});

describe("campos a mais enviados pela tela", () => {
  it("não deixa trocar o dono do agendamento (userId é descartado)", async () => {
    vi.mocked(db.getAgendamentoById).mockResolvedValue({ ...deOutroUsuario, userId: 1 } as never);
    vi.mocked(db.updateAgendamento).mockResolvedValue({ id: 7 } as never);
    const caller = appRouter.createCaller(makeCtx(1));
    await caller.agendamentos.update({ id: 7, descricao: "Novo nome", userId: 2, googleCalendarEventId: "x" } as never);
    const [, dados] = vi.mocked(db.updateAgendamento).mock.calls[0];
    expect(dados).toEqual({ descricao: "Novo nome" });
  });
});

describe("SQL injection", () => {
  it("texto de busca vai como parâmetro, nunca dentro do SQL", () => {
    const malicioso = "x' OR '1'='1'; DROP TABLE agendamentos; -- ";
    const { sql, params } = new MySqlDialect().sqlToQuery(like(agendamentos.descricao, `%${malicioso}%`));
    expect(sql).not.toContain("DROP TABLE");
    expect(sql).toContain("?");
    expect(params).toEqual([`%${malicioso}%`]);
  });
});

describe("erro interno não vaza para o navegador", () => {
  it("troca a mensagem do banco (que traz o SQL) por uma genérica", async () => {
    vi.mocked(db.listAgendamentos).mockRejectedValue(
      new Error("Failed query: select `id`, `userId` from `agendamentos` where `userId` = ? params: 1")
    );
    const erroLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await fetchRequestHandler({
      endpoint: "/api/trpc",
      req: new Request("http://localhost/api/trpc/agendamentos.list"),
      router: appRouter,
      createContext: () => makeCtx(1),
    });
    const corpo = await res.text();
    erroLog.mockRestore();
    expect(res.status).toBe(500);
    expect(corpo).toContain(ERRO_INTERNO_MSG);
    expect(corpo).not.toContain("Failed query");
    expect(corpo).not.toContain("agendamentos`");
  });
});

describe("agendamentos.contagemPorDia", () => {
  it("conta só os eventos do usuário logado, mesmo mandando outro userId", async () => {
    vi.mocked(db.contarAgendamentosPorDia).mockResolvedValue([{ dia: "2027-04-17", total: 2 }]);
    const input = { inicio: "2027-01-01", fim: "2027-12-31", userId: 2 };
    await expect(appRouter.createCaller(makeCtx(1)).agendamentos.contagemPorDia(input)).resolves.toEqual([
      { dia: "2027-04-17", total: 2 },
    ]);
    expect(db.contarAgendamentosPorDia).toHaveBeenCalledWith(1, "2027-01-01", "2027-12-31");
  });

  it("recusa datas fora do formato", async () => {
    const caller = appRouter.createCaller(makeCtx(1));
    await expect(
      caller.agendamentos.contagemPorDia({ inicio: "2027-01-01' OR 1=1", fim: "2027-12-31" })
    ).rejects.toThrow();
    expect(db.contarAgendamentosPorDia).not.toHaveBeenCalled();
  });
});
