import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const oauth = {
  getAccessToken: vi.fn(),
  getToken: vi.fn(),
  verifyIdToken: vi.fn(),
  revokeToken: vi.fn(),
};
vi.mock("google-auth-library", () => ({
  OAuth2Client: class {
    credentials: Record<string, unknown> = {};
    setCredentials(credentials: Record<string, unknown>) {
      this.credentials = credentials;
    }
    getAccessToken = () => {
      this.credentials.expiry_date = Date.now() + 3_600_000;
      return oauth.getAccessToken();
    };
    getToken = oauth.getToken;
    verifyIdToken = oauth.verifyIdToken;
    revokeToken = oauth.revokeToken;
    generateAuthUrl = (opts: unknown) => JSON.stringify(opts);
  },
}));

vi.mock("./db", () => ({
  getAgendamentoById: vi.fn(),
  getCobrancaByAgendamentoId: vi.fn(),
  getUserById: vi.fn(),
  markGoogleCalendarReconnect: vi.fn(),
  removeGoogleCalendarConnection: vi.fn(),
  saveGoogleCalendarConnection: vi.fn(),
  saveGoogleCalendarSelection: vi.fn(),
  updateAgendamentoGoogleCalendarSync: vi.fn(),
  updateGoogleCalendarRefreshToken: vi.fn(),
}));

process.env.GOOGLE_CALENDAR_CLIENT_ID = "cal-client";
process.env.GOOGLE_CALENDAR_CLIENT_SECRET = "cal-secret";

import * as db from "./db";
import { readSessionToken, signSessionToken, getJwtSecret } from "./_core/session";
import {
  buildGoogleCalendarDescription,
  clearGoogleCalendarCache,
  connectGoogleCalendar,
  createGoogleCalendarAuthorizationUrl,
  decryptRefreshToken,
  deleteAgendamentoFromGoogleCalendar,
  encryptRefreshToken,
  getEventDateTimes,
  getEventId,
  GoogleCalendarReconnectError,
  syncAgendamentoToGoogleCalendar,
  verifyGoogleCalendarState,
} from "./googleCalendar";

describe("buildGoogleCalendarDescription", () => {
  const agendamento = {
    id: 27,
    descricao: "Casamento Ana e João",
    valorServico: "3500.00",
    observacoes: "Chegar com 30 minutos de antecedência.",
    dataEvento: "2027-04-10" as any,
    horario: "17:00:00",
    enderecoCerimonia: "Igreja Matriz, Itaúna - MG",
    equipe: [{ instrumento: "Violino", musico: "Ana" }, { instrumento: "Teclado" }],
  };

  it("monta cabeçalho, formação e observações, com o valor do contrato", () => {
    expect(buildGoogleCalendarDescription(agendamento, "4200.00")).toBe(
      [
        "Agendamento SGA #27",
        "CASAMENTO ANA E JOÃO",
        "Data: 10/04/2027",
        "Horário: 17:00",
        "Local: Igreja Matriz, Itaúna - MG",
        "Valor total: R$ 4.200,00",
        "",
        "Formação",
        "Violino - Ana",
        "Teclado",
        "",
        "Observações",
        "Chegar com 30 minutos de antecedência.",
      ].join("\n")
    );
  });

  it("sem equipe nem observações, só o cabeçalho; valor do agendamento como fallback", () => {
    expect(buildGoogleCalendarDescription({ ...agendamento, observacoes: null, equipe: null })).toBe(
      [
        "Agendamento SGA #27",
        "CASAMENTO ANA E JOÃO",
        "Data: 10/04/2027",
        "Horário: 17:00",
        "Local: Igreja Matriz, Itaúna - MG",
        "Valor total: R$ 3.500,00",
      ].join("\n")
    );
  });

  it("omite o valor quando o usuário desativa a opção", () => {
    const texto = buildGoogleCalendarDescription({ ...agendamento, observacoes: "  ", equipe: [] }, "4200.00", {
      incluirValor: false,
    });
    expect(texto).not.toContain("Valor");
    expect(texto.endsWith("Local: Igreja Matriz, Itaúna - MG")).toBe(true);
  });
});

describe("datas e ID do evento", () => {
  it("vira o dia quando o evento termina depois da meia-noite", () => {
    expect(getEventDateTimes({ dataEvento: "2026-12-31" as any, horario: "23:00:00" })).toEqual({
      start: "2026-12-31T23:00:00",
      end: "2027-01-01T01:00:00",
    });
  });

  it("aceita HH:MM e recusa horário inválido", () => {
    expect(getEventDateTimes({ dataEvento: "2026-05-10" as any, horario: "09:30" }).start).toBe(
      "2026-05-10T09:30:00"
    );
    expect(() => getEventDateTimes({ dataEvento: "2026-05-10" as any, horario: "25:00" })).toThrow();
    expect(() => getEventDateTimes({ dataEvento: "2026-05-10" as any, horario: "abc" })).toThrow();
  });

  it("gera ID no formato aceito pelo Google (base32hex, 5+ caracteres)", () => {
    for (const [userId, id] of [[1, 1], [6, 90], [123456, 987654]]) {
      expect(getEventId({ userId, id })).toMatch(/^[a-v0-9]{5,1024}$/);
    }
  });
});

describe("criptografia do refresh token", () => {
  const original = {
    key: process.env.GOOGLE_TOKEN_ENCRYPTION_KEY,
    previous: process.env.GOOGLE_TOKEN_ENCRYPTION_KEY_PREVIOUS,
  };
  afterEach(() => {
    process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = original.key;
    process.env.GOOGLE_TOKEN_ENCRYPTION_KEY_PREVIOUS = original.previous;
    if (original.key === undefined) delete process.env.GOOGLE_TOKEN_ENCRYPTION_KEY;
    if (original.previous === undefined) delete process.env.GOOGLE_TOKEN_ENCRYPTION_KEY_PREVIOUS;
  });

  it("cifra e decifra para o mesmo usuário", () => {
    const value = encryptRefreshToken("1//refresh", 4);
    expect(value.startsWith("v2:")).toBe(true);
    expect(decryptRefreshToken(value, 4)).toEqual({ token: "1//refresh", needsReencrypt: false });
  });

  it("não decifra se o token for copiado para outro usuário ou adulterado", () => {
    const value = encryptRefreshToken("1//refresh", 4);
    expect(() => decryptRefreshToken(value, 5)).toThrow();
    const parts = value.split(":");
    parts[4] = Buffer.from("xxxx").toString("base64url");
    expect(() => decryptRefreshToken(parts.join(":"), 4)).toThrow();
  });

  it("lê tokens v1 legados (chave derivada do JWT_SECRET) e pede recifragem", () => {
    const key = createHash("sha256").update(getJwtSecret()).digest();
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const data = Buffer.concat([cipher.update("1//antigo", "utf8"), cipher.final()]);
    const legacy = `v1:${iv.toString("base64url")}:${cipher.getAuthTag().toString("base64url")}:${data.toString("base64url")}`;
    expect(decryptRefreshToken(legacy, 1)).toEqual({ token: "1//antigo", needsReencrypt: true });
  });

  it("continua lendo após trocar a chave (chave antiga em _PREVIOUS)", () => {
    process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = "chave-antiga";
    const value = encryptRefreshToken("1//refresh", 2);
    process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = "chave-nova";
    process.env.GOOGLE_TOKEN_ENCRYPTION_KEY_PREVIOUS = "chave-antiga";
    expect(decryptRefreshToken(value, 2)).toEqual({ token: "1//refresh", needsReencrypt: true });
  });
});

describe("state do OAuth", () => {
  it("leva o usuário, os escopos e não vale como sessão", async () => {
    const url = JSON.parse(await createGoogleCalendarAuthorizationUrl(3, "https://sgaapp.com.br"));
    expect(url).toMatchObject({ access_type: "offline", prompt: "consent" });
    expect(url.scope).toEqual(expect.arrayContaining(["openid", "email"]));
    await expect(verifyGoogleCalendarState(url.state)).resolves.toBe(3);
    await expect(readSessionToken(url.state)).resolves.toBeNull();
  });

  it("um cookie de sessão não vale como state", async () => {
    const session = await signSessionToken({ id: 3, email: "a@b.com", role: "user", sessionVersion: 0 });
    await expect(verifyGoogleCalendarState(session)).rejects.toThrow();
  });
});

// ─── Sincronização (fetch simulado) ───────────────────────────────────────────

type Call = { method: string; url: string; body?: any };
let calls: Call[] = [];
let responder: (call: Call) => { status: number; body?: unknown };

function mockFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const call: Call = {
        method: init.method ?? "GET",
        url: decodeURIComponent(url.replace("https://www.googleapis.com/calendar/v3", "")),
        body: init.body ? JSON.parse(String(init.body)) : undefined,
      };
      calls.push(call);
      const { status, body } = responder(call);
      return new Response(body === undefined ? null : JSON.stringify(body), { status });
    })
  );
}

const user = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  googleCalendarRefreshToken: encryptRefreshToken("1//refresh", 1),
  googleCalendarId: "agenda-b",
  googleCalendarIncluirValor: true,
  ...overrides,
});

const agendamento = (overrides: Record<string, unknown> = {}) =>
  ({
    id: 20,
    userId: 1,
    descricao: "Casamento",
    dataEvento: "2026-06-10",
    horario: "18:00:00",
    enderecoCerimonia: "Igreja",
    valorServico: "1000.00",
    observacoes: null,
    status: "confirmado",
    googleCalendarEventId: null,
    googleCalendarCalendarId: null,
    ...overrides,
  }) as any;

describe("syncAgendamentoToGoogleCalendar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearGoogleCalendarCache();
    calls = [];
    responder = () => ({ status: 200, body: {} });
    oauth.getAccessToken.mockResolvedValue({ token: "access" });
    vi.mocked(db.getCobrancaByAgendamentoId).mockResolvedValue(undefined as any);
    mockFetch();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("atualiza com PUT quando o ID já existe (409) e marca status confirmado", async () => {
    const ag = agendamento();
    vi.mocked(db.getAgendamentoById).mockResolvedValue(ag);
    vi.mocked(db.getUserById).mockResolvedValue(user() as any);
    responder = call => (call.method === "POST" ? { status: 409 } : { status: 200, body: {} });

    await expect(syncAgendamentoToGoogleCalendar(ag)).resolves.toEqual({
      status: "synced",
      eventId: getEventId(ag),
    });
    expect(calls.map(c => c.method)).toEqual(["POST", "PUT"]);
    expect(calls[1].body).toMatchObject({ status: "confirmed", start: { timeZone: "America/Sao_Paulo" } });
    expect(db.updateAgendamentoGoogleCalendarSync).toHaveBeenCalledWith(
      20,
      expect.objectContaining({ calendarId: "agenda-b", error: null })
    );
  });

  it("move o evento quando a agenda escolhida mudou (sem duplicar)", async () => {
    const ag = agendamento({ googleCalendarEventId: "evt1", googleCalendarCalendarId: "agenda-a" });
    vi.mocked(db.getAgendamentoById).mockResolvedValue(ag);
    vi.mocked(db.getUserById).mockResolvedValue(user() as any);

    await syncAgendamentoToGoogleCalendar(ag);
    expect(calls.map(c => `${c.method} ${c.url}`)).toEqual([
      "DELETE /calendars/agenda-a/events/evt1",
      "POST /calendars/agenda-b/events",
    ]);
  });

  it("remove o evento quando o agendamento volta a orçamento", async () => {
    const ag = agendamento({ status: "orcamento", googleCalendarEventId: "evt1", googleCalendarCalendarId: "agenda-b" });
    vi.mocked(db.getAgendamentoById).mockResolvedValue(ag);
    vi.mocked(db.getUserById).mockResolvedValue(user() as any);

    await expect(syncAgendamentoToGoogleCalendar(ag)).resolves.toEqual({ status: "removed" });
    expect(calls.map(c => c.method)).toEqual(["DELETE"]);
    expect(db.updateAgendamentoGoogleCalendarSync).toHaveBeenCalledWith(20, {
      eventId: null,
      calendarId: null,
      syncedAt: null,
      error: null,
    });
  });

  it("marca para reconectar quando o Google responde invalid_grant", async () => {
    const ag = agendamento();
    vi.mocked(db.getAgendamentoById).mockResolvedValue(ag);
    vi.mocked(db.getUserById).mockResolvedValue(user() as any);
    oauth.getAccessToken.mockRejectedValue(
      Object.assign(new Error("invalid_grant"), { response: { data: { error: "invalid_grant" } } })
    );

    await expect(syncAgendamentoToGoogleCalendar(ag)).rejects.toBeInstanceOf(GoogleCalendarReconnectError);
    expect(db.markGoogleCalendarReconnect).toHaveBeenCalledWith(1, expect.any(String));
    expect(calls).toHaveLength(0);
  });

  it("tenta de novo em limite de taxa (429)", async () => {
    const ag = agendamento();
    vi.mocked(db.getAgendamentoById).mockResolvedValue(ag);
    vi.mocked(db.getUserById).mockResolvedValue(user() as any);
    let attempts = 0;
    responder = () => (++attempts === 1 ? { status: 429 } : { status: 200, body: {} });

    await expect(syncAgendamentoToGoogleCalendar(ag)).resolves.toMatchObject({ status: "synced" });
    expect(attempts).toBe(2);
  });

  it("não faz nada sem conexão", async () => {
    const ag = agendamento();
    vi.mocked(db.getAgendamentoById).mockResolvedValue(ag);
    vi.mocked(db.getUserById).mockResolvedValue(user({ googleCalendarRefreshToken: null }) as any);
    await expect(syncAgendamentoToGoogleCalendar(ag)).resolves.toEqual({ status: "skipped" });
    expect(calls).toHaveLength(0);
  });

  it("exclui o evento do agendamento apagado, aceitando 404", async () => {
    vi.mocked(db.getUserById).mockResolvedValue(user() as any);
    responder = () => ({ status: 404 });
    const ag = agendamento({ googleCalendarEventId: "evt1", googleCalendarCalendarId: "agenda-a" });

    await expect(deleteAgendamentoFromGoogleCalendar(ag)).resolves.toEqual({ status: "removed" });
    expect(calls.map(c => `${c.method} ${c.url}`)).toEqual(["DELETE /calendars/agenda-a/events/evt1"]);
  });
});

describe("connectGoogleCalendar", () => {
  beforeEach(() => vi.clearAllMocks());

  it("recusa quando o usuário desmarca a permissão de eventos", async () => {
    oauth.getToken.mockResolvedValue({
      tokens: {
        refresh_token: "1//r",
        scope: "openid https://www.googleapis.com/auth/calendar.calendarlist.readonly",
      },
    });
    await expect(connectGoogleCalendar(1, "code", "https://sgaapp.com.br")).rejects.toMatchObject({
      code: "missing_scope",
    });
    expect(db.saveGoogleCalendarConnection).not.toHaveBeenCalled();
  });

  it("salva o token cifrado e a conta conectada", async () => {
    oauth.getToken.mockResolvedValue({
      tokens: {
        refresh_token: "1//r",
        access_token: "a",
        id_token: "id",
        scope:
          "openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly",
      },
    });
    oauth.verifyIdToken.mockResolvedValue({ getPayload: () => ({ email: "maria@gmail.com" }) });
    vi.mocked(db.getUserById).mockResolvedValue({ id: 1, googleCalendarEmail: "outra@gmail.com" } as any);

    await connectGoogleCalendar(1, "code", "https://sgaapp.com.br");
    const [, saved] = vi.mocked(db.saveGoogleCalendarConnection).mock.calls[0];
    expect(saved).toMatchObject({ email: "maria@gmail.com", resetSelection: true });
    expect(decryptRefreshToken(saved.encryptedRefreshToken, 1).token).toBe("1//r");
  });
});
