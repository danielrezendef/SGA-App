// Lógica da assinatura: teste grátis, sincronização com o Mercado Pago e
// tratamento dos avisos (webhooks). O acesso nunca é liberado pelo que chega
// no webhook: o sistema sempre consulta o Mercado Pago com o próprio token.
import type { User } from "../../drizzle/schema";
import { calcularAcesso, fimDoTeste, novoPagoAte } from "./acesso";
import { getAssinaturaConfig, MESES_PLANO } from "./config";
import { atualizarAssinatura, getAssinaturaDoUsuario, pagamentoJaRegistrado, registrarPagamento } from "./db";
import {
  buscarAssinatura,
  buscarCobrancaRecorrente,
  buscarPedido,
  lerReferencia,
  pedidoPago,
  type MpPreapproval,
} from "./mercadoPago";

export function acessoDoUsuario(user: Pick<User, "role" | "assinaturaStatus" | "testeAte" | "pagoAte">) {
  return calcularAcesso(user, getAssinaturaConfig());
}

/**
 * Com a cobrança ligada, quem ainda não tem data de teste ganha o teste a
 * partir de agora (usuários antigos e contas novas). Devolve o usuário
 * atualizado.
 */
export async function garantirTeste<T extends Pick<User, "id" | "role" | "assinaturaStatus" | "testeAte">>(
  user: T
): Promise<T> {
  const cfg = getAssinaturaConfig();
  if (!cfg.ativa || user.role === "admin" || user.assinaturaStatus !== "teste" || user.testeAte) return user;
  const testeAte = fimDoTeste(cfg.testeDias);
  try {
    await atualizarAssinatura(user.id, { testeAte });
  } catch (error) {
    console.error("[Assinatura] Não foi possível iniciar o teste", error);
    return user;
  }
  return { ...user, testeAte };
}

/** Atualiza o usuário a partir da assinatura recorrente (cartão) no Mercado Pago. */
export async function sincronizarAssinaturaCartao(pre: MpPreapproval) {
  const ref = lerReferencia(pre.external_reference);
  if (!ref || ref.tipo !== "assinatura") return;
  const atual = await getAssinaturaDoUsuario(ref.userId);
  if (!atual) return;
  // Uma assinatura antiga (substituída por outra) não mexe no usuário.
  if (atual.mpPreapprovalId && atual.mpPreapprovalId !== pre.id) return;

  if (pre.status === "authorized") {
    // O período pago só avança quando a cobrança é aprovada (authorized_payment);
    // aqui só marcamos a assinatura como ativa.
    await atualizarAssinatura(ref.userId, {
      assinaturaStatus: atual.assinaturaStatus === "isenta" ? "isenta" : "ativa",
      assinaturaPlano: "mensal",
      assinaturaForma: "cartao_recorrente",
      mpPreapprovalId: pre.id,
    });
  } else if (pre.status === "cancelled" || pre.status === "paused") {
    // Mantém o acesso até o fim do período já pago.
    await atualizarAssinatura(ref.userId, {
      assinaturaStatus: atual.assinaturaStatus === "isenta" ? "isenta" : "cancelada",
    });
  }
}

/** Cobrança mensal do cartão aprovada: libera mais um mês. */
async function processarCobrancaRecorrente(id: string) {
  const cobranca = await buscarCobrancaRecorrente(id);
  const pagamento = cobranca.payment;
  if (!pagamento || pagamento.status !== "approved") return;
  const mpPaymentId = String(pagamento.id);
  if (await pagamentoJaRegistrado(mpPaymentId)) return;

  const pre = await buscarAssinatura(cobranca.preapproval_id);
  const ref = lerReferencia(pre.external_reference);
  if (!ref || ref.tipo !== "assinatura") return;
  const atual = await getAssinaturaDoUsuario(ref.userId);
  if (!atual) return;

  const periodoAte = novoPagoAte(atual, 1);
  const novo = await registrarPagamento({
    userId: ref.userId,
    mpPaymentId,
    plano: "mensal",
    forma: "cartao_recorrente",
    metodo: "cartao",
    valor: Number(cobranca.transaction_amount ?? pre.auto_recurring?.transaction_amount ?? 0),
    pagoEm: new Date(),
    periodoAte,
  });
  if (!novo) return;
  await atualizarAssinatura(ref.userId, {
    assinaturaStatus: atual.assinaturaStatus === "isenta" ? "isenta" : "ativa",
    assinaturaPlano: "mensal",
    assinaturaForma: "cartao_recorrente",
    pagoAte: periodoAte,
    mpPreapprovalId: pre.id,
  });
}

/** Pedido avulso (API de Orders) pago: libera os meses do plano (1, 3, 6 ou 12). */
async function processarPedidoAvulso(id: string) {
  const order = await buscarPedido(id);
  const ref = lerReferencia(order.external_reference);
  if (!ref || ref.tipo !== "avulso") return;
  if (!pedidoPago(order)) return;
  // Um pedido pago libera o período uma única vez (o id do pedido é a chave).
  const mpPaymentId = `order:${order.id}`;
  if (await pagamentoJaRegistrado(mpPaymentId)) return;

  const atual = await getAssinaturaDoUsuario(ref.userId);
  if (!atual) return;
  const pago = order.transactions?.payments?.find(p => p.status === "processed") ?? order.transactions?.payments?.[0];
  const meses = MESES_PLANO[ref.plano];
  const periodoAte = novoPagoAte(atual, meses);
  const novo = await registrarPagamento({
    userId: ref.userId,
    mpPaymentId,
    plano: ref.plano,
    forma: "avulso",
    metodo: pago?.payment_method?.id ?? pago?.payment_method?.type ?? null,
    valor: Number(order.total_paid_amount ?? order.total_amount ?? 0),
    pagoEm: order.last_updated_date ? new Date(order.last_updated_date) : new Date(),
    periodoAte,
  });
  if (!novo) return;
  await atualizarAssinatura(ref.userId, {
    assinaturaStatus: atual.assinaturaStatus === "isenta" ? "isenta" : "ativa",
    assinaturaPlano: ref.plano,
    // Se tinha cartão recorrente, ele continua; senão fica como avulso.
    assinaturaForma: atual.assinaturaForma === "cartao_recorrente" && atual.mpPreapprovalId ? "cartao_recorrente" : "avulso",
    pagoAte: periodoAte,
  });
}

/** Trata um aviso do Mercado Pago pelo tipo e pelo id do recurso. */
export async function processarAvisoMercadoPago(tipo: string, id: string) {
  switch (tipo) {
    // Pagamento avulso (API de Orders). O painel chama o tópico de "Order";
    // a documentação mostra tanto "order" quanto "orders".
    case "order":
    case "orders":
      return processarPedidoAvulso(id);
    case "subscription_authorized_payment":
      return processarCobrancaRecorrente(id);
    case "subscription_preapproval":
      return sincronizarAssinaturaCartao(await buscarAssinatura(id));
    default:
      return; // outros avisos não interessam
  }
}
