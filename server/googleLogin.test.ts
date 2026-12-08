import bcrypt from "bcryptjs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";

const verifyIdToken = vi.fn();
vi.mock("google-auth-library", () => ({
  OAuth2Client: class {
    constructor(public clientId?: string) {}
    verifyIdToken = verifyIdToken;
  },
}));

vi.mock("./db", () => ({
  getUserByEmail: vi.fn(),
  getUserByGoogleSub: vi.fn(),
  getUserById: vi.fn(),
  linkGoogleAccount: vi.fn(),
  createUserFromSocial: vi.fn(),
  updateUserProfilePhoto: vi.fn(),
}));

vi.mock("./googleCalendar", () => ({}));

process.env.VITE_GOOGLE_CLIENT_ID = "sga-client.apps.googleusercontent.com";

import * as db from "./db";
import { appRouter, GOOGLE_LINK_REQUIRES_PASSWORD } from "./routers";

function makeCtx() {
  const cookies: Record<string, unknown> = {};
  const ctx = {
    user: null,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {
      cookie: (name: string, value: unknown) => {
        cookies[name] = value;
      },
    } as TrpcContext["res"],
  } as TrpcContext;
  return { ctx, cookies };
}

function googlePayload(overrides: Record<string, unknown> = {}) {
  verifyIdToken.mockResolvedValue({
    getPayload: () => ({
      sub: "google-sub-1",
      email: "maria@gmail.com",
      email_verified: true,
      name: "Maria",
      picture: "https://foto",
      ...overrides,
    }),
  });
}

const baseUser = {
  id: 10,
  name: "Maria",
  email: "maria@gmail.com",
  role: "user" as const,
  password: null as string | null,
  googleSub: null as string | null,
  profilePhoto: null,
  sessionVersion: 0,
};

describe("auth.googleLogin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(db.getUserByGoogleSub).mockResolvedValue(undefined);
    vi.mocked(db.getUserByEmail).mockResolvedValue(undefined);
  });

  it("verifica o token contra o client ID do servidor, ignorando o enviado pelo navegador", async () => {
    googlePayload();
    vi.mocked(db.getUserByGoogleSub).mockResolvedValue({ ...baseUser, googleSub: "google-sub-1" } as any);
    const { ctx } = makeCtx();

    await appRouter
      .createCaller(ctx)
      .auth.googleLogin({ credential: "tok", clientId: "client-do-atacante" } as any);

    expect(verifyIdToken).toHaveBeenCalledWith({
      idToken: "tok",
      audience: "sga-client.apps.googleusercontent.com",
    });
  });

  it("recusa e-mail não verificado", async () => {
    googlePayload({ email_verified: false });
    const { ctx } = makeCtx();
    await expect(appRouter.createCaller(ctx).auth.googleLogin({ credential: "tok" })).rejects.toThrow(
      /Confirme o e-mail/
    );
  });

  it("recusa token inválido", async () => {
    verifyIdToken.mockRejectedValue(new Error("Wrong recipient"));
    const { ctx } = makeCtx();
    await expect(appRouter.createCaller(ctx).auth.googleLogin({ credential: "tok" })).rejects.toThrow(
      "Token Google inválido."
    );
  });

  it("entra pela conta vinculada ao sub, sem devolver dados sensíveis", async () => {
    googlePayload();
    vi.mocked(db.getUserByGoogleSub).mockResolvedValue({
      ...baseUser,
      googleSub: "google-sub-1",
      password: "hash",
      googleCalendarRefreshToken: "v2:...",
    } as any);
    const { ctx, cookies } = makeCtx();

    const result = await appRouter.createCaller(ctx).auth.googleLogin({ credential: "tok" });

    expect(result.user.id).toBe(10);
    expect(result.user).not.toHaveProperty("password");
    expect(result.user).not.toHaveProperty("googleCalendarRefreshToken");
    expect(Object.keys(cookies)).toHaveLength(1);
    expect(db.getUserByEmail).not.toHaveBeenCalled();
  });

  it("exige a senha para vincular Google a uma conta que tem senha", async () => {
    googlePayload();
    const hash = await bcrypt.hash("senha-certa", 4);
    vi.mocked(db.getUserByEmail).mockResolvedValue({ ...baseUser, password: hash } as any);
    vi.mocked(db.getUserById).mockResolvedValue({ ...baseUser, password: hash, googleSub: "google-sub-1" } as any);
    const caller = appRouter.createCaller(makeCtx().ctx);

    await expect(caller.auth.googleLogin({ credential: "tok" })).rejects.toThrow(GOOGLE_LINK_REQUIRES_PASSWORD);
    await expect(caller.auth.googleLogin({ credential: "tok", password: "errada" })).rejects.toThrow(
      "Senha incorreta."
    );
    expect(db.linkGoogleAccount).not.toHaveBeenCalled();

    const result = await caller.auth.googleLogin({ credential: "tok", password: "senha-certa" });
    expect(result.success).toBe(true);
    expect(db.linkGoogleAccount).toHaveBeenCalledWith(10, "google-sub-1", "https://foto");
  });

  it("vincula direto uma conta sem senha criada pelo Google antes do sub", async () => {
    googlePayload();
    vi.mocked(db.getUserByEmail).mockResolvedValue({ ...baseUser } as any);
    vi.mocked(db.getUserById).mockResolvedValue({ ...baseUser, googleSub: "google-sub-1" } as any);

    await appRouter.createCaller(makeCtx().ctx).auth.googleLogin({ credential: "tok" });
    expect(db.linkGoogleAccount).toHaveBeenCalledWith(10, "google-sub-1", "https://foto");
  });

  it("não deixa outra conta Google assumir um e-mail já vinculado", async () => {
    googlePayload();
    vi.mocked(db.getUserByEmail).mockResolvedValue({ ...baseUser, googleSub: "outro-sub" } as any);
    await expect(
      appRouter.createCaller(makeCtx().ctx).auth.googleLogin({ credential: "tok" })
    ).rejects.toThrow(/outra conta Google/);
  });

  it("cria o usuário com o sub no primeiro acesso", async () => {
    googlePayload();
    vi.mocked(db.createUserFromSocial).mockResolvedValue({ ...baseUser, googleSub: "google-sub-1" } as any);

    const result = await appRouter.createCaller(makeCtx().ctx).auth.googleLogin({ credential: "tok" });
    expect(result.success).toBe(true);
    expect(db.createUserFromSocial).toHaveBeenCalledWith(
      expect.objectContaining({ email: "maria@gmail.com", googleSub: "google-sub-1", loginMethod: "google" })
    );
  });
});
