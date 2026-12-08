// Regras de acesso pela assinatura. Funções puras (sem banco), para testar.
import type { AssinaturaConfig } from "./config";

const DIA_MS = 24 * 60 * 60 * 1000;

export type SituacaoAssinatura =
  | "liberado" // cobrança desligada no sistema
  | "isenta" // admin ou usuário isento
  | "teste" // dentro do teste grátis
  | "ativa" // pago e em dia
  | "carencia" // venceu há pouco: ainda edita, com aviso
  | "somente_leitura"; // venceu: consulta, mas não cria nem edita

export type UsuarioAssinatura = {
  role: "user" | "admin";
  assinaturaStatus: "teste" | "ativa" | "cancelada" | "isenta";
  testeAte: Date | null;
  pagoAte: Date | null;
};

export type Acesso = {
  situacao: SituacaoAssinatura;
  podeEditar: boolean;
  /** Data relevante para a situação (fim do teste, do período pago ou da carência). */
  ate: Date | null;
  /** Dias (arredondados para cima) até `ate`; nulo quando não se aplica. */
  diasRestantes: number | null;
};

function dias(ate: Date, agora: Date) {
  return Math.max(0, Math.ceil((ate.getTime() - agora.getTime()) / DIA_MS));
}

export function calcularAcesso(
  u: UsuarioAssinatura,
  cfg: Pick<AssinaturaConfig, "ativa" | "carenciaDias">,
  agora = new Date()
): Acesso {
  if (!cfg.ativa) return { situacao: "liberado", podeEditar: true, ate: null, diasRestantes: null };
  if (u.role === "admin" || u.assinaturaStatus === "isenta") {
    return { situacao: "isenta", podeEditar: true, ate: null, diasRestantes: null };
  }

  const pagoAte = u.pagoAte ? new Date(u.pagoAte) : null;
  const testeAte = u.testeAte ? new Date(u.testeAte) : null;

  // Período pago vale primeiro (inclui quem pagou durante o teste).
  if (pagoAte && agora < pagoAte) {
    return { situacao: "ativa", podeEditar: true, ate: pagoAte, diasRestantes: dias(pagoAte, agora) };
  }
  if (testeAte && agora < testeAte) {
    return { situacao: "teste", podeEditar: true, ate: testeAte, diasRestantes: dias(testeAte, agora) };
  }
  // Carência só para quem já pagou e não cancelou (ex.: cartão recusado, Pix atrasado).
  if (pagoAte && u.assinaturaStatus === "ativa") {
    const fimCarencia = new Date(pagoAte.getTime() + cfg.carenciaDias * DIA_MS);
    if (agora < fimCarencia) {
      return { situacao: "carencia", podeEditar: true, ate: fimCarencia, diasRestantes: dias(fimCarencia, agora) };
    }
  }
  return { situacao: "somente_leitura", podeEditar: false, ate: pagoAte ?? testeAte, diasRestantes: 0 };
}

/** Soma meses mantendo o dia (31/01 + 1 mês → 28 ou 29/02). */
export function somarMeses(data: Date, meses: number) {
  const d = new Date(data);
  const dia = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + meses);
  const ultimo = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(dia, ultimo));
  return d;
}

/**
 * Novo fim do período pago após um pagamento avulso: começa do que for mais
 * tarde entre hoje, o fim do período já pago e o fim do teste (quem paga no
 * teste não perde os dias grátis).
 */
export function novoPagoAte(
  u: Pick<UsuarioAssinatura, "pagoAte" | "testeAte">,
  meses: number,
  agora = new Date()
) {
  const inicio = Math.max(
    agora.getTime(),
    u.pagoAte ? new Date(u.pagoAte).getTime() : 0,
    u.testeAte ? new Date(u.testeAte).getTime() : 0
  );
  return somarMeses(new Date(inicio), meses);
}

export function fimDoTeste(testeDias: number, agora = new Date()) {
  return new Date(agora.getTime() + testeDias * DIA_MS);
}
