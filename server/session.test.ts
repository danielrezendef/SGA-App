import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";

vi.mock("./db", () => ({ getUserById: vi.fn() }));

import * as db from "./db";
import {
  getJwtSecret,
  getUserFromRequest,
  readSessionToken,
  signSessionToken,
} from "./_core/session";
import { COOKIE_NAME } from "../shared/const";

const key = () => new TextEncoder().encode(getJwtSecret());

describe("sessão", () => {
  beforeEach(() => vi.clearAllMocks());

  it("assina e lê o token com audience de sessão e versão", async () => {
    const token = await signSessionToken({ id: 7, email: "a@b.com", role: "user", sessionVersion: 3 });
    await expect(readSessionToken(token)).resolves.toEqual({ userId: 7, sessionVersion: 3 });
  });

  it("aceita token legado (sem aud) com email e role", async () => {
    const legacy = await new SignJWT({ userId: 5, email: "a@b.com", role: "user" })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("7d")
      .sign(key());
    await expect(readSessionToken(legacy)).resolves.toEqual({ userId: 5, sessionVersion: 0 });
  });

  it("recusa outro JWT assinado com a mesma chave (ex.: state antigo do OAuth)", async () => {
    const oldState = await new SignJWT({ userId: 5, integration: "google-calendar" })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("10m")
      .sign(key());
    await expect(readSessionToken(oldState)).resolves.toBeNull();
  });

  it("recusa audience diferente", async () => {
    const other = await new SignJWT({ userId: 5, email: "a@b.com", role: "user" })
      .setProtectedHeader({ alg: "HS256" })
      .setAudience("outra-coisa")
      .setExpirationTime("10m")
      .sign(key());
    await expect(readSessionToken(other)).resolves.toBeNull();
  });

  it("invalida a sessão quando a versão do usuário mudou (troca de senha)", async () => {
    const token = await signSessionToken({ id: 9, email: "a@b.com", role: "user", sessionVersion: 0 });
    const req = { headers: { cookie: `${COOKIE_NAME}=${token}` } };

    vi.mocked(db.getUserById).mockResolvedValue({ id: 9, sessionVersion: 0 } as any);
    await expect(getUserFromRequest(req)).resolves.toMatchObject({ id: 9 });

    vi.mocked(db.getUserById).mockResolvedValue({ id: 9, sessionVersion: 1 } as any);
    await expect(getUserFromRequest(req)).resolves.toBeNull();
  });
});

describe("JWT_SECRET", () => {
  const original = { secret: process.env.JWT_SECRET, env: process.env.NODE_ENV };
  afterEach(() => {
    process.env.JWT_SECRET = original.secret;
    process.env.NODE_ENV = original.env;
    if (original.secret === undefined) delete process.env.JWT_SECRET;
  });

  it("é obrigatório em produção", () => {
    delete process.env.JWT_SECRET;
    process.env.NODE_ENV = "production";
    expect(() => getJwtSecret()).toThrow(/JWT_SECRET/);
  });
});
