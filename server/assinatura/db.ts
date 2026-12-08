// Leitura e gravação dos dados de assinatura.
import { eq } from "drizzle-orm";
import { pagamentosAssinatura, users } from "../../drizzle/schema";
import { getDb } from "../db";

import type { Plano } from "./config";
type Forma = "cartao_recorrente" | "avulso";

async function db() {
  const conn = await getDb();
  if (!conn) throw new Error("Database not available");
  return conn;
}

export async function getAssinaturaDoUsuario(userId: number) {
  const [row] = await (await db())
    .select({
      id: users.id,
      email: users.email,
      role: users.role,
      assinaturaStatus: users.assinaturaStatus,
      assinaturaPlano: users.assinaturaPlano,
      assinaturaForma: users.assinaturaForma,
      testeAte: users.testeAte,
      pagoAte: users.pagoAte,
      mpPreapprovalId: users.mpPreapprovalId,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row;
}

export async function atualizarAssinatura(
  userId: number,
  dados: Partial<{
    assinaturaStatus: "teste" | "ativa" | "cancelada" | "isenta";
    assinaturaPlano: Plano | null;
    assinaturaForma: Forma | null;
    testeAte: Date | null;
    pagoAte: Date | null;
    mpPreapprovalId: string | null;
  }>
) {
  if (Object.keys(dados).length === 0) return;
  await (await db()).update(users).set(dados).where(eq(users.id, userId));
}

/**
 * Registra um pagamento aprovado. Retorna false se ele já tinha sido
 * registrado (aviso repetido do webhook), para não liberar o período duas vezes.
 */
export async function registrarPagamento(dados: {
  userId: number;
  mpPaymentId: string;
  plano: Plano;
  forma: Forma;
  metodo?: string | null;
  valor: number;
  pagoEm: Date;
  periodoAte: Date;
}): Promise<boolean> {
  try {
    await (await db()).insert(pagamentosAssinatura).values({
      ...dados,
      metodo: dados.metodo ?? null,
      valor: dados.valor.toFixed(2),
    });
    return true;
  } catch (error: any) {
    const code = error?.code ?? error?.cause?.code;
    if (code === "ER_DUP_ENTRY") return false;
    throw error;
  }
}

export async function pagamentoJaRegistrado(mpPaymentId: string) {
  const [row] = await (await db())
    .select({ id: pagamentosAssinatura.id })
    .from(pagamentosAssinatura)
    .where(eq(pagamentosAssinatura.mpPaymentId, mpPaymentId))
    .limit(1);
  return !!row;
}
