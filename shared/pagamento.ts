/**
 * Forma de pagamento da cobrança e o parcelamento (entrada + N parcelas).
 *
 * Parcelamento: sempre uma entrada e mais a quantidade de parcelas escolhida. O restante
 * (valor total − entrada) é dividido entre as parcelas; a última absorve os centavos que
 * sobram da divisão. Parcelas ajustadas à mão ficam como estão e as demais dividem o que falta.
 * Contas em centavos (inteiros) para não acumular erro de ponto flutuante.
 */

export const FORMAS_PAGAMENTO = [
  "pix",
  "dinheiro",
  "cartao_credito",
  "cartao_debito",
  "transferencia",
  "boleto",
  "parcelamento",
] as const;

export type FormaPagamento = (typeof FORMAS_PAGAMENTO)[number];

export const FORMA_PAGAMENTO_LABELS: Record<FormaPagamento, string> = {
  pix: "PIX",
  dinheiro: "Dinheiro",
  cartao_credito: "Cartão de Crédito",
  cartao_debito: "Cartão de Débito",
  transferencia: "Transferência Bancária",
  boleto: "Boleto",
  parcelamento: "Parcelamento",
};

export function labelFormaPagamento(forma: string | null | undefined): string {
  return FORMA_PAGAMENTO_LABELS[forma as FormaPagamento] ?? forma ?? "";
}

export const PARCELAS_MIN = 1;
export const PARCELAS_MAX = 24;

/** Como fica guardado na cobrança (valores em reais, com 2 casas: "1000.00"). */
export type ParcelamentoSalvo = {
  entrada: string;
  parcelas: string[];
};

/** "1.234,56", "1234.56", "1234,5" ou 1234.56 → centavos. Vazio/inválido → null. */
export function paraCentavos(valor: string | number | null | undefined): number | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === "number") return Number.isFinite(valor) ? Math.round(valor * 100) : null;
  let texto = valor.trim().replace(/^R\$\s*/, "");
  if (!texto) return null;
  // Com vírgula, ela é o separador decimal e os pontos são de milhar.
  if (texto.includes(",")) texto = texto.replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(texto)) return null;
  return Math.round(Number(texto) * 100);
}

/** Centavos → "1234.56" (formato que o banco e os campos do formulário usam). */
export function centavosParaValor(centavos: number): string {
  const sinal = centavos < 0 ? "-" : "";
  const abs = Math.abs(centavos);
  return `${sinal}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const formatarCentavos = (centavos: number) => moeda.format(centavos / 100);

/**
 * Divide `restante` entre as parcelas. Posições com valor (ajustadas à mão) ficam como estão;
 * as posições `null` dividem igualmente o que sobrar, e a última delas leva os centavos.
 */
export function distribuirParcelas(restante: number, fixas: ReadonlyArray<number | null>): number[] {
  const livres = fixas.reduce<number[]>((acc, v, i) => (v === null ? [...acc, i] : acc), []);
  const somaFixas = fixas.reduce<number>((soma, v) => soma + (v ?? 0), 0);
  const sobra = restante - somaFixas;
  const base = livres.length > 0 ? Math.trunc(sobra / livres.length) : 0;
  const resultado = fixas.map(v => v ?? base);
  if (livres.length > 0) resultado[livres[livres.length - 1]] += sobra - base * livres.length;
  return resultado;
}

/** Valores iguais seguidos viram grupos: [833,33 ×2, 833,34 ×1]. */
function agrupar(parcelas: number[]) {
  const grupos: { quantidade: number; valor: number }[] = [];
  for (const valor of parcelas) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.valor === valor) ultimo.quantidade++;
    else grupos.push({ quantidade: 1, valor });
  }
  return grupos;
}

const juntar = (itens: string[]) =>
  itens.length <= 1 ? itens.join("") : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;

/**
 * Texto da condição de pagamento (vai no contrato em {condicao_pagamento}):
 * "entrada de R$ 1.000,00 + 2 parcelas de R$ 833,33 e 1 parcela de R$ 833,34".
 */
export function descreverParcelamento(entrada: number, parcelas: number[]): string {
  const grupos = agrupar(parcelas).map(
    g => `${g.quantidade} ${g.quantidade === 1 ? "parcela" : "parcelas"} de ${formatarCentavos(g.valor)}`
  );
  const texto = `entrada de ${formatarCentavos(entrada)} + ${juntar(grupos)}`;
  if (texto.length <= CONDICAO_MAX) return texto;
  // Muitas parcelas com valores diferentes: resume (a coluna da condição tem 255 caracteres).
  const soma = parcelas.reduce((s, p) => s + p, 0);
  return `entrada de ${formatarCentavos(entrada)} + ${parcelas.length} parcelas que somam ${formatarCentavos(soma)}`;
}

/** Tamanho da coluna condicaoPagamento. */
export const CONDICAO_MAX = 255;

/** Primeiro problema do parcelamento, ou null se está tudo certo. */
export function erroParcelamento(total: number | null, entrada: number | null, parcelas: ReadonlyArray<number | null>): string | null {
  if (total === null || total <= 0) return "Informe o valor total";
  if (entrada === null || entrada <= 0) return "Informe o valor da entrada";
  if (entrada >= total) return "A entrada deve ser menor que o valor total";
  if (parcelas.length < PARCELAS_MIN || parcelas.length > PARCELAS_MAX) {
    return `Escolha de ${PARCELAS_MIN} a ${PARCELAS_MAX} parcelas`;
  }
  // A soma vem antes: diz quanto falta ou sobra, que é o que o usuário precisa corrigir.
  const soma = entrada + parcelas.reduce<number>((s, p) => s + (p ?? 0), 0);
  if (soma !== total) {
    const diferenca = formatarCentavos(Math.abs(total - soma));
    return soma < total
      ? `Faltam ${diferenca} para fechar o valor total`
      : `A soma passa ${diferenca} do valor total`;
  }
  if (parcelas.some(p => p === null || p <= 0)) return "Todas as parcelas precisam ter valor maior que zero";
  return null;
}

/** Lê o parcelamento salvo (JSON) em centavos; inválido/ausente → null. */
export function lerParcelamento(salvo: unknown): { entrada: number; parcelas: number[] } | null {
  if (!salvo || typeof salvo !== "object") return null;
  const { entrada, parcelas } = salvo as Partial<ParcelamentoSalvo>;
  const entradaC = paraCentavos(entrada ?? null);
  if (entradaC === null || !Array.isArray(parcelas)) return null;
  const parcelasC = parcelas.map(p => paraCentavos(p));
  if (parcelasC.some(p => p === null)) return null;
  return { entrada: entradaC, parcelas: parcelasC as number[] };
}
