import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./_core/session", () => ({ getUserFromRequest: vi.fn() }));
vi.mock("./googleCalendar", async () => {
  class GoogleCalendarConnectError extends Error {
    constructor(public code: string, message: string) {
      super(message);
    }
  }
  return {
    GoogleCalendarConnectError,
    connectGoogleCalendar: vi.fn(),
    verifyGoogleCalendarState: vi.fn(),
  };
});

import { getUserFromRequest } from "./_core/session";
import * as googleCalendar from "./googleCalendar";
import { registerGoogleCalendarRoutes } from "./googleCalendarRoutes";

type Handler = (req: any, res: any) => Promise<void>;
let handler: Handler;
registerGoogleCalendarRoutes({ get: (_path: string, h: Handler) => (handler = h) } as any);

async function call(query: Record<string, string>) {
  let location = "";
  const req = { query, protocol: "https", get: (name: string) => (name === "host" ? "sgaapp.com.br" : undefined), headers: {} };
  const res = { set: vi.fn(), redirect: (_status: number, url: string) => (location = url) };
  await handler(req, res);
  return location;
}

describe("callback do Google Agenda", () => {
  beforeEach(() => vi.clearAllMocks());

  it("trata o cancelamento na tela do Google", async () => {
    expect(await call({ error: "access_denied" })).toBe("/perfil?googleCalendar=cancelled");
  });

  it("recusa quando quem conclui não é quem iniciou (CSRF de vinculação)", async () => {
    vi.mocked(googleCalendar.verifyGoogleCalendarState).mockResolvedValue(1);
    vi.mocked(getUserFromRequest).mockResolvedValue({ id: 2 } as any);

    expect(await call({ code: "c", state: "s" })).toBe("/perfil?googleCalendar=mismatch");
    expect(googleCalendar.connectGoogleCalendar).not.toHaveBeenCalled();
  });

  it("pede login quando não há sessão", async () => {
    vi.mocked(googleCalendar.verifyGoogleCalendarState).mockResolvedValue(1);
    vi.mocked(getUserFromRequest).mockResolvedValue(null);
    expect(await call({ code: "c", state: "s" })).toBe("/perfil?googleCalendar=session");
  });

  it("conecta quando sessão e state são do mesmo usuário", async () => {
    vi.mocked(googleCalendar.verifyGoogleCalendarState).mockResolvedValue(1);
    vi.mocked(getUserFromRequest).mockResolvedValue({ id: 1 } as any);

    expect(await call({ code: "c", state: "s" })).toBe("/perfil?googleCalendar=connected");
    expect(googleCalendar.connectGoogleCalendar).toHaveBeenCalledWith(1, "c", "https://sgaapp.com.br");
  });

  it("repassa o motivo de falhas conhecidas", async () => {
    vi.mocked(googleCalendar.verifyGoogleCalendarState).mockResolvedValue(1);
    vi.mocked(getUserFromRequest).mockResolvedValue({ id: 1 } as any);
    vi.mocked(googleCalendar.connectGoogleCalendar).mockRejectedValue(
      new googleCalendar.GoogleCalendarConnectError("missing_scope", "x")
    );
    expect(await call({ code: "c", state: "s" })).toBe("/perfil?googleCalendar=missing_scope");
  });
});
