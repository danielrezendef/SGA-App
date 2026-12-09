import { and, asc, count, desc, eq, getTableColumns, gte, ilike, like, lte, ne, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { parseDateSafe } from "../shared/dateUtils";
import { agendamentos, cobrancas, contratos, InsertUser, users, Contrato, InsertContrato, repertorios } from "../drizzle/schema";
import { ENV } from "./_core/env";

// Keep image bytes out of routine user/session reads.
const { documentLogoData: _documentLogoData, ...userColumns } = getTableColumns(users);

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

// ─── Users ────────────────────────────────────────────────────────────────────
export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) return;

  const values: InsertUser = { openId: user.openId };
  const updateSet: Record<string, unknown> = {};

  const textFields = ["name", "email", "loginMethod"] as const;
  for (const field of textFields) {
    const value = user[field];
    if (value === undefined) continue;
    const normalized = value ?? null;
    values[field] = normalized;
    updateSet[field] = normalized;
  }

  if (user.lastSignedIn !== undefined) {
    values.lastSignedIn = user.lastSignedIn;
    updateSet.lastSignedIn = user.lastSignedIn;
  }
  if (user.role !== undefined) {
    values.role = user.role;
    updateSet.role = user.role;
  } else if (user.openId === ENV.ownerOpenId) {
    values.role = "admin";
    updateSet.role = "admin";
  }

  if (!values.lastSignedIn) values.lastSignedIn = new Date();
  if (Object.keys(updateSet).length === 0) updateSet.lastSignedIn = new Date();

  await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select(userColumns).from(users).where(eq(users.openId, openId)).limit(1);
  return result[0];
}

export async function getUserByEmail(email: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select(userColumns).from(users).where(eq(users.email, email)).limit(1);
  return result[0];
}

export async function getUserById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select(userColumns).from(users).where(eq(users.id, id)).limit(1);
  return result[0];
}

export async function createUser(data: {
  name: string;
  email: string;
  password: string;
  role?: "user" | "admin";
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const openId = `local_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  await db.insert(users).values({
    openId,
    name: data.name,
    email: data.email,
    password: data.password,
    loginMethod: "local",
    role: data.role ?? "user",
    lastSignedIn: new Date(),
  });
  return getUserByEmail(data.email);
}

export async function createUserFromSocial(data: {
  name: string;
  email: string;
  profilePhoto?: string;
  loginMethod: string;
  googleSub?: string;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const openId = `${data.loginMethod}_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  await db.insert(users).values({
    openId,
    name: data.name,
    email: data.email,
    profilePhoto: data.profilePhoto ?? null,
    loginMethod: data.loginMethod,
    googleSub: data.googleSub ?? null,
    role: "user",
    lastSignedIn: new Date(),
  });
  return data.googleSub ? getUserByGoogleSub(data.googleSub) : getUserByEmail(data.email);
}

export async function getUserByGoogleSub(googleSub: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select(userColumns).from(users).where(eq(users.googleSub, googleSub)).limit(1);
  return result[0];
}

/** Vincula a conta Google (pelo "sub") a um usuário existente. */
export async function linkGoogleAccount(userId: number, googleSub: string, profilePhoto?: string | null) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const updates: Record<string, unknown> = { googleSub, lastSignedIn: new Date() };
  if (profilePhoto) updates.profilePhoto = profilePhoto;
  await db.update(users).set(updates).where(eq(users.id, userId));
}

/** Invalida todas as sessões abertas do usuário. */
export async function incrementSessionVersion(userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db
    .update(users)
    .set({ sessionVersion: sql`${users.sessionVersion} + 1` })
    .where(eq(users.id, userId));
  return getUserById(userId);
}

export async function updateUserProfilePhoto(userId: number, photoUrl: string) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(users).set({ profilePhoto: photoUrl }).where(eq(users.id, userId));
}

export async function listUsers() {
  const db = await getDb();
  if (!db) return [];
  return db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      createdAt: users.createdAt,
      lastSignedIn: users.lastSignedIn,
      assinaturaStatus: users.assinaturaStatus,
      assinaturaPlano: users.assinaturaPlano,
      testeAte: users.testeAte,
      pagoAte: users.pagoAte,
    })
    .from(users)
    .orderBy(desc(users.createdAt));
}

export async function updateUserRole(userId: number, role: "user" | "admin") {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(users).set({ role }).where(eq(users.id, userId));
}

export async function deleteUser(userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.delete(users).where(eq(users.id, userId));
}

export async function updateUserProfile(userId: number, data: { name?: string; email?: string; profilePhoto?: string; gerarContratoAutomaticamente?: boolean }) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const updates: Record<string, unknown> = {};
  if (data.name !== undefined) updates.name = data.name;
  if (data.email !== undefined) updates.email = data.email;
  if (data.profilePhoto !== undefined) updates.profilePhoto = data.profilePhoto;
  if (data.gerarContratoAutomaticamente !== undefined) updates.gerarContratoAutomaticamente = data.gerarContratoAutomaticamente ? 1 : 0;
  if (Object.keys(updates).length === 0) return;
  await db.update(users).set(updates).where(eq(users.id, userId));
}

export async function updateUserPassword(userId: number, passwordHash: string) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(users).set({ password: passwordHash }).where(eq(users.id, userId));
}

export async function saveGoogleCalendarConnection(
  userId: number,
  data: { encryptedRefreshToken: string; email: string | null; resetSelection: boolean }
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db
    .update(users)
    .set({
      googleCalendarRefreshToken: data.encryptedRefreshToken,
      googleCalendarConnectedAt: new Date(),
      googleCalendarEmail: data.email,
      googleCalendarError: null,
      // Outra conta Google: a agenda escolhida antes não existe nela.
      ...(data.resetSelection ? { googleCalendarId: null, googleCalendarName: null } : {}),
    })
    .where(eq(users.id, userId));
}

/** Regrava o refresh token cifrado (rotação de chave). */
export async function updateGoogleCalendarRefreshToken(userId: number, encryptedRefreshToken: string) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db
    .update(users)
    .set({ googleCalendarRefreshToken: encryptedRefreshToken })
    .where(eq(users.id, userId));
}

/**
 * A autorização deixou de valer (revogada, expirada ou ilegível): apaga o token
 * e guarda o motivo para o perfil pedir reconexão. A agenda escolhida e a conta
 * são mantidas para a reconexão com a mesma conta não perder a seleção.
 */
export async function markGoogleCalendarReconnect(userId: number, reason: string) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db
    .update(users)
    .set({
      googleCalendarRefreshToken: null,
      googleCalendarConnectedAt: null,
      googleCalendarError: reason.slice(0, 255),
    })
    .where(eq(users.id, userId));
}

export async function setGoogleCalendarIncluirValor(userId: number, incluirValor: boolean) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db
    .update(users)
    .set({ googleCalendarIncluirValor: incluirValor })
    .where(eq(users.id, userId));
}

export async function saveGoogleCalendarSelection(
  userId: number,
  calendarId: string,
  calendarName: string
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db
    .update(users)
    .set({
      googleCalendarId: calendarId,
      googleCalendarName: calendarName,
    })
    .where(eq(users.id, userId));
}

export async function removeGoogleCalendarConnection(userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db
    .update(users)
    .set({
      googleCalendarRefreshToken: null,
      googleCalendarConnectedAt: null,
      googleCalendarId: null,
      googleCalendarName: null,
      googleCalendarEmail: null,
      googleCalendarError: null,
    })
    .where(eq(users.id, userId));
}

// ─── Agendamentos ─────────────────────────────────────────────────────────────
export type AgendamentoFilters = {
  userId?: number;
  status?: "orcamento" | "confirmado" | "concluido";
  excluirConcluidos?: boolean;
  descricao?: string;
  dataInicio?: string;
  dataFim?: string;
  page?: number;
  pageSize?: number;
};

export async function listAgendamentos(filters: AgendamentoFilters = {}) {
  const db = await getDb();
  if (!db) return { items: [], total: 0 };

  await completePastAgendamentos();

  const { page = 1, pageSize = 10 } = filters;
  const offset = (page - 1) * pageSize;

  const conditions = [];
  if (filters.userId) conditions.push(eq(agendamentos.userId, filters.userId));
  if (filters.status) conditions.push(eq(agendamentos.status, filters.status));
  if (filters.excluirConcluidos) conditions.push(ne(agendamentos.status, "concluido"));
  if (filters.descricao) conditions.push(like(agendamentos.descricao, `%${filters.descricao}%`));
  if (filters.dataInicio) {
    const startDate = parseDateSafe(filters.dataInicio);
    if (startDate) {
      startDate.setHours(0, 0, 0, 0);
      conditions.push(gte(agendamentos.dataEvento, startDate));
    }
  }
  if (filters.dataFim) {
    const endDate = parseDateSafe(filters.dataFim);
    if (endDate) {
      endDate.setHours(23, 59, 59, 999);
      conditions.push(lte(agendamentos.dataEvento, endDate));
    }
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [items, totalResult] = await Promise.all([
    db
      .select({
        ...getTableColumns(agendamentos),
        repertorioStatus: repertorios.status,
      })
      .from(agendamentos)
      .leftJoin(repertorios, eq(repertorios.agendamentoId, agendamentos.id))
      .where(where)
      .orderBy(asc(agendamentos.dataEvento))
      .limit(pageSize)
      .offset(offset),
    db.select({ count: count() }).from(agendamentos).where(where),
  ]);

  return { items, total: totalResult[0]?.count ?? 0 };
}

export async function getAgendamentoById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  await completePastAgendamentos();
  const result = await db
    .select({
      ...getTableColumns(agendamentos),
      repertorioStatus: repertorios.status,
    })
    .from(agendamentos)
    .leftJoin(repertorios, eq(repertorios.agendamentoId, agendamentos.id))
    .where(eq(agendamentos.id, id))
    .limit(1);
  return result[0];
}

/**
 * Mantém como concluídos todos os eventos anteriores ao dia atual em São Paulo.
 * Eventos marcados para hoje só serão concluídos a partir do dia seguinte.
 */
export async function completePastAgendamentos(): Promise<void> {
  const db = await getDb();
  if (!db) return;

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const datePart = (type: "year" | "month" | "day") =>
    parts.find(part => part.type === type)?.value ?? "";
  const today = `${datePart("year")}-${datePart("month")}-${datePart("day")}`;

  await db
    .update(agendamentos)
    .set({ status: "concluido" })
    .where(
      and(
        sql`${agendamentos.dataEvento} < ${today}`,
        sql`${agendamentos.status} <> 'concluido'`
      )
    );
}

export async function createAgendamento(data: {
  userId: number;
  descricao: string;
  dataEvento: string | Date;
  horario: string;
  enderecoCerimonia: string;
  valorServico: string;
  observacoes?: string;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.insert(agendamentos).values({ ...data, status: "orcamento" } as any);
  const result = await db
    .select()
    .from(agendamentos)
    .where(
      and(eq(agendamentos.userId, data.userId), eq(agendamentos.descricao, data.descricao))
    )
    .orderBy(desc(agendamentos.createdAt))
    .limit(1);
  return result[0];
}

export async function updateAgendamento(
  id: number,
  data: Partial<{
    descricao: string;
    dataEvento: string | Date;
    horario: string;
    enderecoCerimonia: string;
    valorServico: string;
    status: "orcamento" | "confirmado" | "concluido";
    observacoes: string;
  }>
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(agendamentos).set(data as Parameters<typeof db.update>[0] extends never ? never : any).where(eq(agendamentos.id, id));
  return getAgendamentoById(id);
}

export async function updateAgendamentoGoogleCalendarSync(
  id: number,
  data: {
    eventId?: string | null;
    calendarId?: string | null;
    syncedAt?: Date | null;
    error?: string | null;
  }
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  // Campos undefined não entram no UPDATE (só altera o que foi informado).
  await db
    .update(agendamentos)
    .set({
      googleCalendarEventId: data.eventId,
      googleCalendarCalendarId: data.calendarId,
      googleCalendarSyncedAt: data.syncedAt,
      googleCalendarSyncError: data.error,
    })
    .where(eq(agendamentos.id, id));
}

export async function deleteAgendamento(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  // Delete related cobranca first
  await db.delete(cobrancas).where(eq(cobrancas.agendamentoId, id));
  await db.delete(agendamentos).where(eq(agendamentos.id, id));
}

// ─── Cobranças ────────────────────────────────────────────────────────────────
export async function getCobrancaByAgendamentoId(agendamentoId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db
    .select()
    .from(cobrancas)
    .where(eq(cobrancas.agendamentoId, agendamentoId))
    .limit(1);
  return result[0];
}

export async function createCobranca(data: any, nextStatus: "confirmado" = "confirmado") {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.insert(cobrancas).values(data);
  // Atualiza o agendamento para confirmado ao cadastrar a cobrança.
  await db
    .update(agendamentos)
    .set({ status: nextStatus })
    .where(eq(agendamentos.id, data.agendamentoId));
  return getCobrancaByAgendamentoId(data.agendamentoId);
}

export async function updateCobranca(
  agendamentoId: number,
  data: any
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(cobrancas).set(data).where(eq(cobrancas.agendamentoId, agendamentoId));
  return getCobrancaByAgendamentoId(agendamentoId);
}

// ─── Dashboard ────────────────────────────────────────────────────────────────
export async function getDashboardStats(userId?: number) {
  const db = await getDb();
  if (!db) return null;

  await completePastAgendamentos();

  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;

  const userCondition = userId ? eq(agendamentos.userId, userId) : undefined;

  const [
    totalAno,
    totalMes,
    porStatus,
    proximosEventos,
    valorOrcamento,
    porMes,
  ] = await Promise.all([
    // Total por ano
    db
      .select({ count: count() })
      .from(agendamentos)
      .where(
        and(
          userCondition,
          sql`YEAR(${agendamentos.dataEvento}) = ${year}`
        )
      ),
    // Total por mês atual
    db
      .select({ count: count() })
      .from(agendamentos)
      .where(
        and(
          userCondition,
          sql`YEAR(${agendamentos.dataEvento}) = ${year}`,
          sql`MONTH(${agendamentos.dataEvento}) = ${month}`
        )
      ),
    // Por status
    db
      .select({ status: agendamentos.status, count: count() })
      .from(agendamentos)
      .where(userCondition)
      .groupBy(agendamentos.status),
    // Próximos eventos (próximos 30 dias)
    db
      .select({
        ...getTableColumns(agendamentos),
        repertorioStatus: repertorios.status,
      })
      .from(agendamentos)
      .leftJoin(repertorios, eq(repertorios.agendamentoId, agendamentos.id))
      .where(
        and(
          userCondition,
          gte(agendamentos.dataEvento, sql`CURDATE()`),
          lte(agendamentos.dataEvento, sql`DATE_ADD(CURDATE(), INTERVAL 60 DAY)`)
        )
      )
      .orderBy(asc(agendamentos.dataEvento))
      .limit(5),
    // Valor total dos Orcamento
    db
      .select({ total: sql<string>`COALESCE(SUM(${agendamentos.valorServico}), 0)` })
    .from(agendamentos)
    .where(
      and(
        userCondition,
        sql`${agendamentos.status} = 'orcamento'`
      )
      ),
    // Agendamentos por mês (últimos 6 meses) - busca bruta para agrupar no JS
    db
      .select({ dataEvento: agendamentos.dataEvento })
      .from(agendamentos)
      .where(
        and(
          userCondition,
          gte(
            agendamentos.dataEvento,
            sql`DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 5 MONTH), '%Y-%m-01')`
          ),
          lte(agendamentos.dataEvento, sql`LAST_DAY(CURDATE())`)
        )
      ),
  ]);

  // A receber: valor cobrado (cobrança) dos agendamentos confirmados.
  // Orçamentos (sem cobrança) e eventos já concluídos não entram neste total.
  const valorAReceber = await db
    .select({ total: sql<string>`COALESCE(SUM(${cobrancas.valor}), 0)` })
    .from(agendamentos)
    .innerJoin(cobrancas, eq(cobrancas.agendamentoId, agendamentos.id))
    .where(
      and(
        userCondition,
        sql`${agendamentos.status} = 'confirmado'`
      )
    );

  // A receber no mês corrente: valor cobrado dos confirmados com evento neste mês.
  const valorAReceberMes = await db
    .select({ total: sql<string>`COALESCE(SUM(${cobrancas.valor}), 0)` })
    .from(agendamentos)
    .innerJoin(cobrancas, eq(cobrancas.agendamentoId, agendamentos.id))
    .where(
      and(
        userCondition,
        sql`${agendamentos.status} = 'confirmado'`,
        sql`YEAR(${agendamentos.dataEvento}) = ${year}`,
        sql`MONTH(${agendamentos.dataEvento}) = ${month}`
      )
    );

  // Agrupar por mês no JavaScript
  const porMesMap = new Map<string, number>();
  for (const r of porMes) {
    if (!r.dataEvento) continue;
    const d = parseDateSafe(r.dataEvento);
    if (!d) continue;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    porMesMap.set(key, (porMesMap.get(key) ?? 0) + 1);
  }
  const porMesFormatted = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(year, month - 6 + index, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    return { mes: key, count: porMesMap.get(key) ?? 0 };
  });

  return {
    totalAno: totalAno[0]?.count ?? 0,
    totalMes: totalMes[0]?.count ?? 0,
    porStatus,
    proximosEventos,
    valorOrcamento: parseFloat(valorOrcamento[0]?.total ?? "0"),
    valorConfirmado: parseFloat(valorAReceber[0]?.total ?? "0"),
    valorAReceberMes: parseFloat(valorAReceberMes[0]?.total ?? "0"),
    porMes: porMesFormatted,
  };
}

/**
 * Agendamentos por mês de um ano (gráfico do painel) + anos disponíveis para
 * seleção. Somente leitura.
 */
export async function getAgendamentosPorAno(userId: number, year: number) {
  const db = await getDb();
  if (!db) return null;

  const userCondition = eq(agendamentos.userId, userId);

  const [rows, range] = await Promise.all([
    db
      .select({
        dataEvento: agendamentos.dataEvento,
        status: agendamentos.status,
        valorCobranca: cobrancas.valor,
      })
      .from(agendamentos)
      .leftJoin(cobrancas, eq(cobrancas.agendamentoId, agendamentos.id))
      .where(and(userCondition, sql`YEAR(${agendamentos.dataEvento}) = ${year}`)),
    db
      .select({
        min: sql<string | null>`MIN(${agendamentos.dataEvento})`,
        max: sql<string | null>`MAX(${agendamentos.dataEvento})`,
      })
      .from(agendamentos)
      .where(userCondition),
  ]);

  // Valores em reais vêm da cobrança (valor cobrado), não do valor do serviço:
  // orçamentos sem cobrança não somam. "A receber" = só os confirmados.
  const counts = Array.from({ length: 12 }, () => 0);
  const valorTotal = Array.from({ length: 12 }, () => 0);
  const valorAReceber = Array.from({ length: 12 }, () => 0);
  for (const r of rows) {
    const d = parseDateSafe(r.dataEvento);
    if (!d) continue;
    const i = d.getMonth();
    counts[i] += 1;
    const valor = Number(r.valorCobranca ?? 0);
    if (!Number.isFinite(valor) || valor <= 0) continue;
    valorTotal[i] += valor;
    if (r.status === "confirmado") valorAReceber[i] += valor;
  }
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

  const currentYear = new Date().getFullYear();
  const minYear = parseDateSafe(range[0]?.min)?.getFullYear() ?? currentYear;
  const maxYear = parseDateSafe(range[0]?.max)?.getFullYear() ?? currentYear;
  const first = Math.min(minYear, currentYear, year);
  const last = Math.max(maxYear, currentYear, year);
  const anos = Array.from({ length: last - first + 1 }, (_, i) => last - i);

  return {
    year,
    meses: counts.map((count, index) => ({
      mes: index + 1,
      count,
      valorTotal: Math.round(valorTotal[index] * 100) / 100,
      valorAReceber: Math.round(valorAReceber[index] * 100) / 100,
    })),
    total: sum(counts),
    valorTotal: Math.round(sum(valorTotal) * 100) / 100,
    valorAReceber: Math.round(sum(valorAReceber) * 100) / 100,
    anos,
  };
}

// ─── Contratos ────────────────────────────────────────────────────────────────
export async function listContratos(userId: number) {
  const db = await getDb();
  if (!db) return [];

  return db
    .select()
    .from(contratos)
    .where(eq(contratos.userId, userId))
    .orderBy(desc(contratos.createdAt));
}

export async function getLatestContratoByUserId(userId: number): Promise<Contrato | undefined> {
  const db = await getDb();
  if (!db) return undefined;

  const result = await db
    .select()
    .from(contratos)
    .where(eq(contratos.userId, userId))
    .orderBy(desc(contratos.isDefault), desc(contratos.createdAt))
    .limit(1);

  return result[0];
}

export async function getContratoById(userId: number, id: number): Promise<Contrato | undefined> {
  const db = await getDb();
  if (!db) return undefined;

  const result = await db
    .select()
    .from(contratos)
    .where(and(eq(contratos.id, id), eq(contratos.userId, userId)))
    .limit(1);
  return result[0];
}

export async function createContrato(data: InsertContrato): Promise<Contrato> {
  const db = await getDb();
  if (!db) throw new Error("Database not connected");

  const id = await db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: contratos.id })
      .from(contratos)
      .where(eq(contratos.userId, data.userId))
      .limit(1);

    const shouldBeDefault = data.isDefault === true || existing.length === 0;
    if (shouldBeDefault && existing.length > 0) {
      await tx
        .update(contratos)
        .set({ isDefault: false })
        .where(eq(contratos.userId, data.userId));
    }

    const result = await tx
      .insert(contratos)
      .values({ ...data, isDefault: shouldBeDefault });
    return result[0].insertId as number;
  });

  const created = await getContratoById(data.userId, id);
  if (!created) throw new Error("Failed to create contrato");
  return created;
}

export async function updateContrato(
  userId: number,
  id: number,
  data: Partial<InsertContrato>
): Promise<Contrato | undefined> {
  const db = await getDb();
  if (!db) return undefined;

  await db
    .update(contratos)
    .set(data)
    .where(and(eq(contratos.id, id), eq(contratos.userId, userId)));
  return getContratoById(userId, id);
}

export async function deleteContrato(userId: number, id: number): Promise<void> {
  const db = await getDb();
  if (!db) return;

  await db.transaction(async (tx) => {
    const current = await tx
      .select()
      .from(contratos)
      .where(and(eq(contratos.id, id), eq(contratos.userId, userId)))
      .limit(1);
    const contrato = current[0];
    if (!contrato) return;

    await tx
      .delete(contratos)
      .where(and(eq(contratos.id, id), eq(contratos.userId, userId)));

    if (contrato.isDefault) {
      const replacement = await tx
        .select({ id: contratos.id })
        .from(contratos)
        .where(eq(contratos.userId, contrato.userId))
        .orderBy(desc(contratos.createdAt))
        .limit(1);

      if (replacement[0]) {
        await tx
          .update(contratos)
          .set({ isDefault: true })
          .where(eq(contratos.id, replacement[0].id));
      }
    }
  });
}

export async function setDefaultContrato(userId: number, id: number): Promise<Contrato | undefined> {
  const db = await getDb();
  if (!db) return undefined;

  await db.transaction(async (tx) => {
    await tx
      .update(contratos)
      .set({ isDefault: false })
      .where(eq(contratos.userId, userId));
    await tx
      .update(contratos)
      .set({ isDefault: true })
      .where(and(eq(contratos.id, id), eq(contratos.userId, userId)));
  });

  return getContratoById(userId, id);
}


export async function saveUserDocumentLogo(userId: number, documentLogoKey: string | null, documentLogoData: string | null) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(users).set({ documentLogoKey, documentLogoData }).where(eq(users.id, userId));
}

export async function getUserDocumentLogo(userId: number, key: string): Promise<string | null> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const [row] = await db.select({ data: users.documentLogoData }).from(users)
    .where(and(eq(users.id, userId), eq(users.documentLogoKey, key))).limit(1);
  return row?.data ?? null;
}
