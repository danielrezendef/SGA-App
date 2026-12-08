// Configuração da cobrança. Tudo vem de variáveis de ambiente (Railway →
// Variables), para trocar preço ou ligar/desligar sem mexer no código.
//
//   ASSINATURA_ATIVA=true          liga a cobrança (padrão: desligada)
//   ASSINATURA_PRECO_MENSAL=14.90      valor do plano mensal (R$)
//   ASSINATURA_PRECO_TRIMESTRAL=41.90  valor do plano trimestral (R$, ~6% de desconto)
//   ASSINATURA_PRECO_SEMESTRAL=80.90   valor do plano semestral (R$, ~10% de desconto)
//   ASSINATURA_PRECO_ANUAL=149.00      valor do plano anual (R$, ~17% de desconto)
//   ASSINATURA_TESTE_DIAS=14       dias de teste grátis
//   ASSINATURA_CARENCIA_DIAS=3     dias de carência após o vencimento
//   MP_ACCESS_TOKEN=...            token de acesso do Mercado Pago (TEST-... no sandbox)
//   MP_WEBHOOK_SECRET=...          assinatura secreta dos webhooks do Mercado Pago
//   APP_URL=https://...            endereço público do sistema (para retorno e webhook)

export const PLANOS = ["mensal", "trimestral", "semestral", "anual"] as const;
export type Plano = (typeof PLANOS)[number];

/** Quantos meses cada plano libera. */
export const MESES_PLANO: Record<Plano, number> = { mensal: 1, trimestral: 3, semestral: 6, anual: 12 };

function numero(valor: string | undefined, padrao: number) {
  const n = Number(String(valor ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : padrao;
}

export function getAssinaturaConfig() {
  return {
    ativa: process.env.ASSINATURA_ATIVA === "true",
    precos: {
      mensal: numero(process.env.ASSINATURA_PRECO_MENSAL, 14.9),
      trimestral: numero(process.env.ASSINATURA_PRECO_TRIMESTRAL, 41.9),
      semestral: numero(process.env.ASSINATURA_PRECO_SEMESTRAL, 80.9),
      anual: numero(process.env.ASSINATURA_PRECO_ANUAL, 149),
    } satisfies Record<Plano, number>,
    testeDias: Math.round(numero(process.env.ASSINATURA_TESTE_DIAS, 14)),
    carenciaDias: Math.round(numero(process.env.ASSINATURA_CARENCIA_DIAS, 3)),
    mpAccessToken: process.env.MP_ACCESS_TOKEN ?? "",
    mpWebhookSecret: process.env.MP_WEBHOOK_SECRET ?? "",
    appUrl: (process.env.APP_URL ?? "").replace(/\/+$/, ""),
  };
}

export type AssinaturaConfig = ReturnType<typeof getAssinaturaConfig>;

export const NOME_PLANO: Record<Plano, string> = {
  mensal: "SGA App — plano mensal",
  trimestral: "SGA App — plano trimestral",
  semestral: "SGA App — plano semestral",
  anual: "SGA App — plano anual",
};
