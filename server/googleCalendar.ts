import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { SignJWT, jwtVerify } from "jose";
import type { Agendamento, User } from "../drizzle/schema";
import { toISODateString } from "../shared/dateUtils";
import { normalizarEquipe } from "../shared/equipe";
import { deriveKey, getJwtSecret } from "./_core/session";
import {
  getAgendamentoById,
  getCobrancaByAgendamentoId,
  getUserById,
  markGoogleCalendarReconnect,
  removeGoogleCalendarConnection,
  saveGoogleCalendarConnection,
  saveGoogleCalendarSelection,
  updateAgendamentoGoogleCalendarSync,
  updateGoogleCalendarRefreshToken,
} from "./db";

export const CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
];
// openid/email só para mostrar no perfil qual conta Google foi conectada.
const AUTH_SCOPES = ["openid", "email", ...CALENDAR_SCOPES];
const TIME_ZONE = "America/Sao_Paulo";
const EVENT_DURATION_HOURS = 2;
const CALENDAR_API = "https://www.googleapis.com/calendar/v3";
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_RETRIES = 2;
const STATE_AUDIENCE = "sga:google-calendar-state";

export const RECONNECT_MESSAGE =
  "A autorização do Google Agenda expirou ou foi removida. Conecte novamente.";

/** Erro do fluxo de conexão com código estável (vai para ?googleCalendar=<code>). */
export class GoogleCalendarConnectError extends Error {
  constructor(
    public readonly code: "missing_scope" | "no_refresh_token" | "not_configured",
    message: string
  ) {
    super(message);
    this.name = "GoogleCalendarConnectError";
  }
}

/** A conexão do usuário não vale mais; o perfil passa a pedir reconexão. */
export class GoogleCalendarReconnectError extends Error {
  constructor(message = RECONNECT_MESSAGE) {
    super(message);
    this.name = "GoogleCalendarReconnectError";
  }
}

// ─── Configuração ─────────────────────────────────────────────────────────────

function getOAuthConfig() {
  return {
    clientId: process.env.GOOGLE_CALENDAR_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || "",
    clientSecret: process.env.GOOGLE_CALENDAR_CLIENT_SECRET || "",
  };
}

export function isGoogleCalendarConfigured() {
  const config = getOAuthConfig();
  return Boolean(config.clientId && config.clientSecret);
}

export function getGoogleCalendarRedirectUri(origin: string) {
  const configured = process.env.GOOGLE_CALENDAR_REDIRECT_URI?.trim();
  if (configured) return configured;
  const base = (process.env.APP_URL?.trim() || origin).replace(/\/$/, "");
  return `${base}/api/google-calendar/callback`;
}

function createOAuthClient(redirectUri?: string) {
  const config = getOAuthConfig();
  if (!config.clientId || !config.clientSecret) {
    throw new GoogleCalendarConnectError(
      "not_configured",
      "Integração com Google Agenda não configurada no servidor."
    );
  }
  return new OAuth2Client(config.clientId, config.clientSecret, redirectUri);
}

// ─── State do OAuth ───────────────────────────────────────────────────────────
// Chave derivada (≠ chave da sessão) e audience própria: o state nunca vale como
// cookie de sessão, e um cookie de sessão nunca vale como state.

export async function createGoogleCalendarAuthorizationUrl(userId: number, origin: string) {
  const client = createOAuthClient(getGoogleCalendarRedirectUri(origin));
  const state = await new SignJWT({ userId })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(STATE_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(deriveKey("google-calendar-state"));

  return client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: true,
    scope: AUTH_SCOPES,
    state,
  });
}

export async function verifyGoogleCalendarState(state: string) {
  const { payload } = await jwtVerify(state, deriveKey("google-calendar-state"), {
    algorithms: ["HS256"],
    audience: STATE_AUDIENCE,
  });
  const userId = Number(payload.userId);
  if (!Number.isInteger(userId) || userId <= 0) throw new Error("Usuário OAuth inválido.");
  return userId;
}

// ─── Criptografia do refresh token ────────────────────────────────────────────
// AES-256-GCM, IV aleatório, AAD = id do usuário (um token copiado para outra
// linha não decifra). Formato v2:<keyId>:<iv>:<tag>:<dados>. Chaves antigas
// (GOOGLE_TOKEN_ENCRYPTION_KEY_PREVIOUS, separadas por vírgula, e o legado
// derivado do JWT_SECRET) só decifram; o token é recifrado na chave atual.

type TokenKey = { id: string; key: Buffer };

function toTokenKey(material: string): TokenKey {
  const key = createHash("sha256").update(material).digest();
  return { id: createHash("sha256").update(key).digest("hex").slice(0, 8), key };
}

let warnedMissingEncryptionKey = false;

function getTokenKeys(): { current: TokenKey; all: TokenKey[] } {
  const configured = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY?.trim();
  if (!configured && process.env.NODE_ENV === "production" && !warnedMissingEncryptionKey) {
    warnedMissingEncryptionKey = true;
    console.error(
      "[Segurança] GOOGLE_TOKEN_ENCRYPTION_KEY não configurada; os tokens do Google Agenda estão usando a chave derivada do JWT_SECRET."
    );
  }
  const current = toTokenKey(configured || getJwtSecret());
  const previous = (process.env.GOOGLE_TOKEN_ENCRYPTION_KEY_PREVIOUS ?? "")
    .split(",")
    .map(value => value.trim())
    .filter(Boolean)
    .map(toTokenKey);
  // Legado: tokens v1 eram cifrados com sha256(GOOGLE_TOKEN_ENCRYPTION_KEY ?? JWT_SECRET).
  const legacy = [toTokenKey(getJwtSecret())];
  if (process.env.NODE_ENV !== "production") legacy.push(toTokenKey("wedding-secret-key"));
  const all = [current, ...previous, ...legacy].filter(
    (key, index, list) => list.findIndex(other => other.id === key.id) === index
  );
  return { current, all };
}

function aadFor(userId: number) {
  return Buffer.from(`sga-user:${userId}`, "utf8");
}

export function encryptRefreshToken(refreshToken: string, userId: number) {
  const { current } = getTokenKeys();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", current.key, iv);
  cipher.setAAD(aadFor(userId));
  const encrypted = Buffer.concat([cipher.update(refreshToken, "utf8"), cipher.final()]);
  return [
    "v2",
    current.id,
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(":");
}

function decipher(key: Buffer, iv: string, tag: string, data: string, aad?: Buffer) {
  const decipherer = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  if (aad) decipherer.setAAD(aad);
  decipherer.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipherer.update(Buffer.from(data, "base64url")),
    decipherer.final(),
  ]).toString("utf8");
}

export function decryptRefreshToken(value: string, userId: number) {
  const { current, all } = getTokenKeys();
  const parts = value.split(":");

  if (parts[0] === "v2" && parts.length === 5) {
    const [, keyId, iv, tag, data] = parts;
    const key = all.find(candidate => candidate.id === keyId);
    if (!key) throw new Error("Chave do token do Google Agenda não encontrada.");
    return { token: decipher(key.key, iv, tag, data, aadFor(userId)), needsReencrypt: keyId !== current.id };
  }

  if (parts[0] === "v1" && parts.length === 4) {
    const [, iv, tag, data] = parts;
    for (const key of all) {
      try {
        return { token: decipher(key.key, iv, tag, data), needsReencrypt: true };
      } catch {
        // tenta a próxima chave
      }
    }
  }
  throw new Error("Token do Google Agenda inválido.");
}

// ─── Access token (com cache) ─────────────────────────────────────────────────

const accessTokenCache = new Map<number, { token: string; expiresAt: number }>();

export function clearGoogleCalendarCache(userId?: number) {
  if (userId === undefined) accessTokenCache.clear();
  else accessTokenCache.delete(userId);
}

function isInvalidGrant(error: unknown) {
  const err = error as { response?: { data?: { error?: string } }; message?: string } | null;
  return err?.response?.data?.error === "invalid_grant" || /invalid_grant/i.test(err?.message ?? "");
}

type CalendarUser = Pick<User, "id" | "googleCalendarRefreshToken">;

async function invalidateConnection(userId: number, reason = RECONNECT_MESSAGE) {
  accessTokenCache.delete(userId);
  await markGoogleCalendarReconnect(userId, reason);
}

async function getAccessToken(user: CalendarUser): Promise<string> {
  const cached = accessTokenCache.get(user.id);
  if (cached && cached.expiresAt - 60_000 > Date.now()) return cached.token;
  if (!user.googleCalendarRefreshToken) throw new GoogleCalendarReconnectError();

  let refreshToken: string;
  try {
    const decrypted = decryptRefreshToken(user.googleCalendarRefreshToken, user.id);
    refreshToken = decrypted.token;
    if (decrypted.needsReencrypt) {
      await updateGoogleCalendarRefreshToken(user.id, encryptRefreshToken(refreshToken, user.id));
    }
  } catch (error) {
    console.error("[Google Calendar] Falha ao decifrar o token do usuário", user.id, error);
    await invalidateConnection(user.id);
    throw new GoogleCalendarReconnectError();
  }

  const client = createOAuthClient();
  client.setCredentials({ refresh_token: refreshToken });
  try {
    const { token } = await client.getAccessToken();
    if (!token) throw new Error("Não foi possível renovar o acesso ao Google Agenda.");
    accessTokenCache.set(user.id, {
      token,
      expiresAt: client.credentials.expiry_date ?? Date.now() + 30 * 60_000,
    });
    return token;
  } catch (error) {
    if (isInvalidGrant(error)) {
      await invalidateConnection(user.id);
      throw new GoogleCalendarReconnectError();
    }
    throw error;
  }
}

// ─── Chamadas à API (retry, 401 e limites de taxa) ────────────────────────────

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function isRateLimited(response: Response) {
  if (response.status === 429) return true;
  if (response.status !== 403) return false;
  const body = await response.clone().text().catch(() => "");
  return /rateLimitExceeded|userRateLimitExceeded|quotaExceeded/.test(body);
}

async function calendarRequest(
  user: CalendarUser,
  path: string,
  init: { method?: string; body?: unknown } = {}
): Promise<Response> {
  let refreshedAfter401 = false;
  for (let attempt = 0; ; attempt++) {
    const accessToken = await getAccessToken(user);
    const response = await fetch(`${CALENDAR_API}${path}`, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (response.status === 401 && !refreshedAfter401) {
      refreshedAfter401 = true;
      accessTokenCache.delete(user.id);
      continue;
    }
    if (attempt < MAX_RETRIES && (response.status >= 500 || (await isRateLimited(response)))) {
      await sleep(500 * 2 ** attempt + Math.floor(Math.random() * 250));
      continue;
    }
    return response;
  }
}

async function failWith(response: Response, action: string): Promise<never> {
  const details = await response.text().catch(() => "");
  throw new Error(`Google Agenda (${action}) respondeu ${response.status}: ${details.slice(0, 300)}`);
}

// ─── Conexão ──────────────────────────────────────────────────────────────────

export async function connectGoogleCalendar(userId: number, code: string, origin: string) {
  const config = getOAuthConfig();
  const client = createOAuthClient(getGoogleCalendarRedirectUri(origin));
  const { tokens } = await client.getToken(code);

  const granted = new Set((tokens.scope ?? "").split(/\s+/).filter(Boolean));
  if (CALENDAR_SCOPES.some(scope => !granted.has(scope))) {
    throw new GoogleCalendarConnectError(
      "missing_scope",
      "Marque as permissões de agenda na tela do Google para conectar."
    );
  }
  if (!tokens.refresh_token) {
    throw new GoogleCalendarConnectError(
      "no_refresh_token",
      "O Google não retornou uma autorização permanente. Tente conectar novamente."
    );
  }

  let email: string | null = null;
  if (tokens.id_token) {
    try {
      const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: config.clientId });
      email = ticket.getPayload()?.email ?? null;
    } catch (error) {
      console.warn("[Google Calendar] id_token da conexão não pôde ser lido", error);
    }
  }

  const user = await getUserById(userId);
  const previousEmail = user?.googleCalendarEmail ?? null;
  await saveGoogleCalendarConnection(userId, {
    encryptedRefreshToken: encryptRefreshToken(tokens.refresh_token, userId),
    email,
    resetSelection: Boolean(previousEmail && email && previousEmail.toLowerCase() !== email.toLowerCase()),
  });

  if (tokens.access_token) {
    accessTokenCache.set(userId, {
      token: tokens.access_token,
      expiresAt: tokens.expiry_date ?? Date.now() + 30 * 60_000,
    });
  } else {
    accessTokenCache.delete(userId);
  }
}

/** Revoga a autorização no Google (melhor esforço) e apaga a conexão local. */
export async function disconnectGoogleCalendar(userId: number) {
  await revokeGoogleCalendarAccess(userId);
  await removeGoogleCalendarConnection(userId);
}

/** Revoga no Google o refresh token salvo; nunca lança. */
export async function revokeGoogleCalendarAccess(userId: number) {
  accessTokenCache.delete(userId);
  try {
    const user = await getUserById(userId);
    if (!user?.googleCalendarRefreshToken || !isGoogleCalendarConfigured()) return;
    const { token } = decryptRefreshToken(user.googleCalendarRefreshToken, userId);
    await createOAuthClient().revokeToken(token);
  } catch (error) {
    // Token já inválido/expirado também cai aqui; a remoção local segue.
    console.warn("[Google Calendar] Não foi possível revogar o token no Google", error);
  }
}

// ─── Agendas ──────────────────────────────────────────────────────────────────

export type GoogleCalendarOption = {
  id: string;
  name: string;
  primary: boolean;
};

export async function listGoogleCalendars(userId: number): Promise<GoogleCalendarOption[]> {
  const user = await getUserById(userId);
  if (!user?.googleCalendarRefreshToken) return [];

  const items: Array<{ id?: string; summary?: string; summaryOverride?: string; primary?: boolean }> = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({ minAccessRole: "writer", maxResults: "250" });
    if (pageToken) params.set("pageToken", pageToken);
    const response = await calendarRequest(user, `/users/me/calendarList?${params}`);
    if (!response.ok) {
      if (response.status === 403) {
        throw new Error("Reconecte o Google Agenda para liberar a escolha da agenda.");
      }
      await failWith(response, "listar agendas");
    }
    const data = (await response.json()) as { items?: typeof items; nextPageToken?: string };
    items.push(...(data.items ?? []));
    pageToken = data.nextPageToken;
  } while (pageToken);

  return items
    .filter((item): item is typeof item & { id: string } => Boolean(item.id))
    .map(item => ({
      id: item.id,
      name: item.summaryOverride || item.summary || item.id,
      primary: Boolean(item.primary),
    }))
    .sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name, "pt-BR"));
}

export async function selectGoogleCalendar(userId: number, calendarId: string) {
  const calendars = await listGoogleCalendars(userId);
  const selected = calendars.find(calendar => calendar.id === calendarId);
  if (!selected) throw new Error("Agenda não encontrada ou sem permissão de escrita.");
  await saveGoogleCalendarSelection(userId, selected.id, selected.name);
  return selected;
}

// ─── Eventos ──────────────────────────────────────────────────────────────────

/**
 * Descrição do evento no Google Agenda:
 *
 *   Agendamento SGA #27
 *   CASAMENTO ANA E JOÃO
 *   Data: 10/04/2027
 *   Horário: 17:00
 *   Local: Igreja Matriz, Itaúna - MG
 *   Valor total: R$ 4.200,00        (só se o usuário deixar o valor na agenda)
 *
 *   Formação                         (só com equipe)
 *   Violino - Ana
 *   Teclado
 *
 *   Observações                      (só se houver)
 *   ...
 */
export function buildGoogleCalendarDescription(
  agendamento: Pick<
    Agendamento,
    "id" | "descricao" | "valorServico" | "observacoes" | "dataEvento" | "horario" | "enderecoCerimonia" | "equipe"
  >,
  valorContrato?: string,
  options: { incluirValor?: boolean } = {}
) {
  const incluirValor = options.incluirValor ?? true;
  const [ano, mes, dia] = toISODateString(agendamento.dataEvento).split("-");
  const horario = /^(\d{1,2}):(\d{2})/.exec(String(agendamento.horario ?? "").trim());
  const valor = Number(valorContrato ?? agendamento.valorServico);

  const cabecalho = [
    `Agendamento SGA #${agendamento.id}`,
    agendamento.descricao.trim().toLocaleUpperCase("pt-BR"),
    dia ? `Data: ${dia}/${mes}/${ano}` : null,
    horario ? `Horário: ${horario[1].padStart(2, "0")}:${horario[2]}` : null,
    agendamento.enderecoCerimonia?.trim() ? `Local: ${agendamento.enderecoCerimonia.trim()}` : null,
    incluirValor && Number.isFinite(valor)
      ? `Valor total: R$ ${valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : null,
  ].filter(Boolean);

  const equipe = normalizarEquipe(agendamento.equipe);
  const formacao = equipe.length
    ? ["Formação", ...equipe.map(m => (m.musico ? `${m.instrumento} - ${m.musico}` : m.instrumento))]
    : null;

  const observacoes = agendamento.observacoes?.trim();

  // Blocos separados por uma linha em branco.
  return [cabecalho, formacao, observacoes ? ["Observações", observacoes] : null]
    .filter((bloco): bloco is string[] => !!bloco && bloco.length > 0)
    .map(bloco => bloco.join("\n"))
    .join("\n\n");
}

export function getEventDateTimes(agendamento: Pick<Agendamento, "dataEvento" | "horario">) {
  const date = toISODateString(agendamento.dataEvento);
  const match = /^(\d{1,2}):(\d{2})/.exec(String(agendamento.horario).trim());
  if (!date || !match) throw new Error("Data ou horário do agendamento inválido.");
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) throw new Error("Horário do agendamento inválido.");

  const [year, month, day] = date.split("-").map(Number);
  const pad = (value: number) => String(value).padStart(2, "0");
  const start = new Date(Date.UTC(year, month - 1, day, hour, minute));
  const end = new Date(start.getTime() + EVENT_DURATION_HOURS * 60 * 60 * 1000);
  // Horário "de parede" em America/Sao_Paulo (o fuso vai no campo timeZone).
  const format = (value: Date) =>
    `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}T${pad(
      value.getUTCHours()
    )}:${pad(value.getUTCMinutes())}:00`;
  return { start: format(start), end: format(end) };
}

/** ID determinístico (base32hex: a–v e 0–9) — evita evento duplicado em reenvios. */
export function getEventId(agendamento: Pick<Agendamento, "id" | "userId">) {
  return `sga${agendamento.userId.toString(32)}a${agendamento.id.toString(32)}`;
}

/** Só agendamentos confirmados (ou já realizados) ficam na agenda do Google. */
function shouldHaveEvent(status: Agendamento["status"]) {
  return status !== "orcamento";
}

const eventPath = (calendarId: string, eventId?: string) =>
  `/calendars/${encodeURIComponent(calendarId)}/events${eventId ? `/${encodeURIComponent(eventId)}` : ""}`;

async function deleteEvent(user: CalendarUser, calendarId: string, eventId: string) {
  const response = await calendarRequest(user, eventPath(calendarId, eventId), { method: "DELETE" });
  // 404/410: já não existe (apagado no Google) — o resultado desejado.
  if (!response.ok && response.status !== 404 && response.status !== 410) {
    await failWith(response, "excluir evento");
  }
}

// Uma operação por agendamento de cada vez, na ordem em que foram pedidas.
const queues = new Map<number, Promise<unknown>>();
function serialize<T>(agendamentoId: number, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(agendamentoId) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  queues.set(agendamentoId, next);
  void next.finally(() => {
    if (queues.get(agendamentoId) === next) queues.delete(agendamentoId);
  }).catch(() => undefined);
  return next;
}

export type GoogleCalendarSyncResult =
  | { status: "synced"; eventId: string }
  | { status: "removed" }
  | { status: "skipped" };

/**
 * Deixa o Google Agenda igual ao agendamento: cria/atualiza o evento quando
 * confirmado, move entre agendas quando a escolhida mudou e remove quando o
 * agendamento volta a orçamento. Lança em caso de falha (o chamador decide).
 */
export function syncAgendamentoToGoogleCalendar(agendamento: Agendamento): Promise<GoogleCalendarSyncResult> {
  return serialize(agendamento.id, async () => {
    // Relê para usar o estado mais recente (outra sincronização pode ter mudado o evento).
    const current = (await getAgendamentoById(agendamento.id)) ?? agendamento;
    const user = await getUserById(current.userId);
    if (!user?.googleCalendarRefreshToken || !isGoogleCalendarConfigured()) {
      return { status: "skipped" as const };
    }
    if (!shouldHaveEvent(current.status)) {
      return removeEvent(user, current, { keepRecord: false });
    }

    const targetCalendarId = user.googleCalendarId || "primary";
    const eventId = current.googleCalendarEventId ?? getEventId(current);
    try {
      const previousCalendarId = current.googleCalendarEventId
        ? current.googleCalendarCalendarId || targetCalendarId
        : null;
      if (previousCalendarId && previousCalendarId !== targetCalendarId) {
        await deleteEvent(user, previousCalendarId, eventId);
      }

      const dateTimes = getEventDateTimes(current);
      const contrato = await getCobrancaByAgendamentoId(current.id);
      const event = {
        summary: current.descricao,
        location: current.enderecoCerimonia,
        description: buildGoogleCalendarDescription(current, contrato?.valor, {
          incluirValor: user.googleCalendarIncluirValor ?? true,
        }),
        start: { dateTime: dateTimes.start, timeZone: TIME_ZONE },
        end: { dateTime: dateTimes.end, timeZone: TIME_ZONE },
        // Explícito: reativa o evento caso tenha sido apagado no Google (o ID continua reservado).
        status: "confirmed",
        extendedProperties: {
          private: { sgaAgendamentoId: String(current.id) },
        },
      };

      let response = await calendarRequest(user, eventPath(targetCalendarId), {
        method: "POST",
        body: { id: eventId, ...event },
      });
      if (response.status === 409) {
        response = await calendarRequest(user, eventPath(targetCalendarId, eventId), {
          method: "PUT",
          body: event,
        });
      }
      if (!response.ok) await failWith(response, "gravar evento");

      await updateAgendamentoGoogleCalendarSync(current.id, {
        eventId,
        calendarId: targetCalendarId,
        syncedAt: new Date(),
        error: null,
      });
      return { status: "synced" as const, eventId };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Erro desconhecido na sincronização";
      try {
        await updateAgendamentoGoogleCalendarSync(current.id, { error: message.slice(0, 1000) });
      } catch {
        // o erro original é o que importa
      }
      throw error;
    }
  });
}

async function removeEvent(
  user: CalendarUser & Pick<User, "googleCalendarId">,
  agendamento: Agendamento,
  options: { keepRecord: boolean }
): Promise<GoogleCalendarSyncResult> {
  if (!agendamento.googleCalendarEventId) return { status: "skipped" };
  const calendarId = agendamento.googleCalendarCalendarId || user.googleCalendarId || "primary";
  await deleteEvent(user, calendarId, agendamento.googleCalendarEventId);
  if (!options.keepRecord) {
    await updateAgendamentoGoogleCalendarSync(agendamento.id, {
      eventId: null,
      calendarId: null,
      syncedAt: null,
      error: null,
    });
  }
  return { status: "removed" };
}

/** Exclui do Google o evento de um agendamento que está sendo apagado. */
export function deleteAgendamentoFromGoogleCalendar(agendamento: Agendamento): Promise<GoogleCalendarSyncResult> {
  return serialize(agendamento.id, async () => {
    if (!agendamento.googleCalendarEventId) return { status: "skipped" as const };
    const user = await getUserById(agendamento.userId);
    if (!user?.googleCalendarRefreshToken || !isGoogleCalendarConfigured()) {
      return { status: "skipped" as const };
    }
    return removeEvent(user, agendamento, { keepRecord: true });
  });
}
