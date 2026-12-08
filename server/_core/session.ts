import { createHash } from "node:crypto";
import { parse as parseCookieHeader } from "cookie";
import type { Request, Response } from "express";
import { SignJWT, jwtVerify } from "jose";
import { COOKIE_NAME } from "@shared/const";
import type { User } from "../../drizzle/schema";
import { getUserById } from "../db";
import { getSessionCookieOptions } from "./cookies";

/** Única chave de sessão do app. Sem fallback em produção: falta = boot falha. */
const DEV_ONLY_SECRET = "sga-dev-only-insecure-secret-change-me";
const RECOMMENDED_SECRET_LENGTH = 32;

export const SESSION_AUDIENCE = "sga:session";
export const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

let warnedShortSecret = false;
let warnedDevSecret = false;

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (secret) {
    if (secret.length < RECOMMENDED_SECRET_LENGTH && !warnedShortSecret) {
      warnedShortSecret = true;
      console.error(
        `[Segurança] JWT_SECRET tem ${secret.length} caracteres; use pelo menos ${RECOMMENDED_SECRET_LENGTH} (openssl rand -base64 48).`
      );
    }
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET não configurado. Defina a variável antes de iniciar o servidor.");
  }
  if (!warnedDevSecret) {
    warnedDevSecret = true;
    console.warn("[Segurança] JWT_SECRET ausente; usando chave de desenvolvimento.");
  }
  return DEV_ONLY_SECRET;
}

/** Chama no boot para falhar cedo em produção quando faltar segredo. */
export function assertSecurityConfig() {
  getJwtSecret();
}

/**
 * Deriva chaves independentes a partir do JWT_SECRET (separação de domínio),
 * para que um token de um propósito nunca valha em outro.
 */
export function deriveKey(purpose: string): Uint8Array {
  return createHash("sha256").update(`sga:${purpose}:${getJwtSecret()}`).digest();
}

// A chave da sessão continua sendo o próprio JWT_SECRET para não derrubar as
// sessões já emitidas; os outros usos (state do OAuth etc.) usam deriveKey.
function getSessionKey() {
  return new TextEncoder().encode(getJwtSecret());
}

export async function signSessionToken(user: Pick<User, "id" | "email" | "role" | "sessionVersion">) {
  return new SignJWT({
    userId: user.id,
    email: user.email ?? "",
    role: user.role,
    sv: user.sessionVersion ?? 0,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuedAt()
    .setAudience(SESSION_AUDIENCE)
    .setExpirationTime("7d")
    .sign(getSessionKey());
}

export type SessionClaims = { userId: number; sessionVersion: number };

export async function readSessionToken(token: string | undefined | null): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSessionKey(), { algorithms: ["HS256"] });
    if (payload.aud !== undefined) {
      if (payload.aud !== SESSION_AUDIENCE) return null;
    } else if (typeof payload.email !== "string" || typeof payload.role !== "string") {
      // Tokens emitidos antes do "aud" (válidos por até 7 dias) têm sempre email e role.
      // Qualquer outro JWT assinado com a mesma chave é recusado.
      return null;
    }
    const userId = Number(payload.userId);
    if (!Number.isInteger(userId) || userId <= 0) return null;
    const sv = payload.sv === undefined ? 0 : Number(payload.sv);
    if (!Number.isInteger(sv) || sv < 0) return null;
    return { userId, sessionVersion: sv };
  } catch {
    return null;
  }
}

export function getSessionTokenFromRequest(req: Pick<Request, "headers">) {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return undefined;
  return parseCookieHeader(cookieHeader)[COOKIE_NAME];
}

/** Usuário dono do cookie de sessão, ou null (token inválido, expirado ou revogado). */
export async function getUserFromRequest(req: Pick<Request, "headers">): Promise<User | null> {
  const claims = await readSessionToken(getSessionTokenFromRequest(req));
  if (!claims) return null;
  const user = await getUserById(claims.userId);
  if (!user) return null;
  if ((user.sessionVersion ?? 0) !== claims.sessionVersion) return null;
  return user;
}

export async function issueSessionCookie(
  req: Request,
  res: Response,
  user: Pick<User, "id" | "email" | "role" | "sessionVersion">
) {
  const token = await signSessionToken(user);
  res.cookie(COOKIE_NAME, token, { ...getSessionCookieOptions(req), maxAge: SESSION_MAX_AGE_MS });
}

export function clearSessionCookie(req: Request, res: Response) {
  res.clearCookie(COOKIE_NAME, { ...getSessionCookieOptions(req), maxAge: -1 });
}
