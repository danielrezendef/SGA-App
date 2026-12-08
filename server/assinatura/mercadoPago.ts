// Cliente mínimo da API do Mercado Pago (REST, sem SDK).
// Docs: https://www.mercadopago.com.br/developers/pt/reference
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { getAssinaturaConfig, PLANOS, type Plano } from "./config";

const API = "https://api.mercadopago.com";

async function mp<T>(method: string, path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
  const { mpAccessToken } = getAssinaturaConfig();
  if (!mpAccessToken) throw new Error("MP_ACCESS_TOKEN não configurado.");
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${mpAccessToken}`,
      "Content-Type": "application/json",
      ...(idempotencyKey ? { "X-Idempotency-Key": idempotencyKey } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Mercado Pago ${method} ${path} → ${res.status}: ${text.slice(0, 500)}`);
  }
  return (text ? JSON.parse(text) : {}) as T;
}

// ─── Assinatura recorrente no cartão (preapproval) ───────────────────────────
export type MpPreapproval = {
  id: string;
  status: "pending" | "authorized" | "paused" | "cancelled";
  external_reference?: string;
  next_payment_date?: string;
  init_point?: string;
  auto_recurring?: { transaction_amount?: number; frequency?: number; frequency_type?: string };
};

export function criarAssinaturaCartao(params: {
  userId: number;
  email: string;
  valor: number;
  titulo: string;
  retornoUrl: string;
}) {
  return mp<MpPreapproval>("POST", "/preapproval", {
    reason: params.titulo,
    external_reference: referenciaAssinatura(params.userId),
    payer_email: params.email,
    back_url: params.retornoUrl,
    status: "pending",
    auto_recurring: {
      frequency: 1,
      frequency_type: "months",
      transaction_amount: params.valor,
      currency_id: "BRL",
    },
  });
}

export const buscarAssinatura = (id: string) => mp<MpPreapproval>("GET", `/preapproval/${encodeURIComponent(id)}`);

export const cancelarAssinatura = (id: string) =>
  mp<MpPreapproval>("PUT", `/preapproval/${encodeURIComponent(id)}`, { status: "cancelled" });

export type MpAuthorizedPayment = {
  id: number | string;
  preapproval_id: string;
  status?: string;
  transaction_amount?: number;
  payment?: { id: number | string; status: string; status_detail?: string };
};

export const buscarCobrancaRecorrente = (id: string) =>
  mp<MpAuthorizedPayment>("GET", `/authorized_payments/${encodeURIComponent(id)}`);

// ─── Pagamento avulso (Checkout Pro via API de Orders: Pix e cartão) ─────────
// Docs: https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-orders/create-order
// Os avisos chegam pelo webhook configurado no painel (tópico "Order"); a
// order não aceita notification_url própria.
export type MpOrder = {
  id: string;
  /** created | processing | action_required | processed | failed | refunded | canceled */
  status: string;
  /** processed + accredited = pago e creditado. */
  status_detail?: string;
  external_reference?: string | null;
  total_amount?: string;
  total_paid_amount?: string;
  checkout_url?: string;
  last_updated_date?: string;
  transactions?: {
    payments?: Array<{
      id: string;
      status?: string;
      status_detail?: string;
      amount?: string;
      paid_amount?: string;
      payment_method?: { id?: string; type?: string };
    }>;
  };
};

/** Valor em reais como a API de Orders espera: string com 2 casas. */
const valorOrder = (valor: number) => valor.toFixed(2);

export function criarPagamentoAvulso(params: {
  userId: number;
  plano: Plano;
  valor: number;
  titulo: string;
  email?: string | null;
  retornoUrl: string;
  /** Tipos de pagamento a excluir (ex.: só Pix no mensal avulso). */
  excluirTipos: string[];
}) {
  const valor = valorOrder(params.valor);
  return mp<MpOrder>(
    "POST",
    "/v1/orders",
    {
      type: "online",
      processing_mode: "manual",
      total_amount: valor,
      external_reference: referenciaAvulso(params.userId, params.plano),
      description: params.titulo,
      payer: params.email ? { email: params.email } : undefined,
      items: [{ title: params.titulo, unit_price: valor, quantity: 1, external_code: `assinatura-${params.plano}` }],
      config: {
        statement_descriptor: "SGA APP",
        online: {
          success_url: params.retornoUrl,
          pending_url: params.retornoUrl,
          failure_url: params.retornoUrl,
          auto_return: "approved",
        },
        payment_method: {
          not_allowed_types: params.excluirTipos,
          max_installments: 1,
        },
      },
    },
    randomUUID()
  );
}

export const buscarPedido = (id: string) => mp<MpOrder>("GET", `/v1/orders/${encodeURIComponent(id)}`);

/** Pedido pago e creditado ao vendedor. */
export const pedidoPago = (order: MpOrder) => order.status === "processed" && order.status_detail === "accredited";

// ─── Referências (ligam o pagamento ao usuário) ──────────────────────────────
export const referenciaAssinatura = (userId: number) => `sga-assinatura:${userId}`;
// A API de Orders só aceita letras, números, "-" e "_" no external_reference
// (recusa ":"), por isso o avulso usa "_" como separador.
export const referenciaAvulso = (userId: number, plano: Plano) => `sga_avulso_${userId}_${plano}`;

export function lerReferencia(ref: string | null | undefined):
  | { tipo: "assinatura"; userId: number }
  | { tipo: "avulso"; userId: number; plano: Plano }
  | null {
  if (!ref) return null;
  const avulso = /^sga_avulso_(\d+)_([a-z]+)$/.exec(ref);
  const [tipo, id, plano] = avulso ? ["sga-avulso", avulso[1], avulso[2]] : ref.split(":");
  const userId = Number(id);
  if (!Number.isInteger(userId) || userId <= 0) return null;
  if (tipo === "sga-assinatura") return { tipo: "assinatura", userId };
  if (tipo === "sga-avulso" && (PLANOS as readonly string[]).includes(plano)) {
    return { tipo: "avulso", userId, plano: plano as Plano };
  }
  return null;
}

// ─── Assinatura do webhook ───────────────────────────────────────────────────
/**
 * Confere o cabeçalho x-signature do Mercado Pago
 * (HMAC-SHA256 de "id:{data.id};request-id:{x-request-id};ts:{ts};").
 */
export function webhookAssinaturaValida(params: {
  secret: string;
  xSignature: string | undefined;
  xRequestId: string | undefined;
  dataId: string | undefined;
}) {
  const { secret, xSignature, xRequestId, dataId } = params;
  if (!xSignature) return false;
  const partes = Object.fromEntries(
    xSignature.split(",").map(p => p.trim().split("=", 2) as [string, string])
  );
  const ts = partes.ts;
  const v1 = partes.v1;
  if (!ts || !v1) return false;
  let manifest = "";
  if (dataId) manifest += `id:${dataId.toLowerCase()};`;
  if (xRequestId) manifest += `request-id:${xRequestId};`;
  manifest += `ts:${ts};`;
  const esperado = createHmac("sha256", secret).update(manifest).digest("hex");
  const a = Buffer.from(esperado);
  const b = Buffer.from(v1);
  return a.length === b.length && timingSafeEqual(a, b);
}
