/**
 * Números e valores em reais por extenso (pt-BR), para o texto do contrato:
 * 1400,00 → "mil e quatrocentos reais"; 833,34 → "oitocentos e trinta e três reais e trinta e
 * quatro centavos"; 2 parcelas → "duas".
 */

type Genero = "masculino" | "feminino";

const UNIDADES = ["zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove",
  "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const DEZENAS = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const CENTENAS = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos",
  "setecentos", "oitocentos", "novecentos"];

function unidade(n: number, genero: Genero) {
  if (genero === "feminino" && n === 1) return "uma";
  if (genero === "feminino" && n === 2) return "duas";
  return UNIDADES[n];
}

/** 1 a 999. */
function ate999(n: number, genero: Genero): string {
  if (n === 100) return "cem";
  const c = Math.floor(n / 100);
  const resto = n % 100;
  const partes: string[] = [];
  if (c > 0) partes.push(genero === "feminino" && c > 1 ? CENTENAS[c].replace(/os$/, "as") : CENTENAS[c]);
  if (resto > 0) {
    if (resto < 20) partes.push(unidade(resto, genero));
    else {
      const d = Math.floor(resto / 10);
      const u = resto % 10;
      partes.push(u > 0 ? `${DEZENAS[d]} e ${unidade(u, genero)}` : DEZENAS[d]);
    }
  }
  return partes.join(" e ");
}

const ESCALAS = [
  { singular: "", plural: "" },
  { singular: "mil", plural: "mil" },
  { singular: "milhão", plural: "milhões" },
  { singular: "bilhão", plural: "bilhões" },
];

/** Inteiro ≥ 0 por extenso. */
export function numeroPorExtenso(numero: number, genero: Genero = "masculino"): string {
  const n = Math.floor(Math.abs(numero));
  if (n === 0) return "zero";
  const grupos: number[] = [];
  for (let resto = n; resto > 0; resto = Math.floor(resto / 1000)) grupos.push(resto % 1000);

  const partes: { texto: string; valor: number }[] = [];
  for (let i = grupos.length - 1; i >= 0; i--) {
    const g = grupos[i];
    if (g === 0) continue;
    const escala = ESCALAS[i];
    let texto: string;
    if (i === 0) texto = ate999(g, genero);
    else if (i === 1) texto = g === 1 ? "mil" : `${ate999(g, genero)} mil`;
    // Milhão/bilhão são masculinos ("duzentos milhões" mesmo contando parcelas).
    else texto = `${ate999(g, "masculino")} ${g === 1 ? escala.singular : escala.plural}`;
    partes.push({ texto, valor: g });
  }

  // "e" antes do último grupo quando ele é menor que 100 ou uma centena exata
  // ("mil e quinhentos", "dois mil e vinte"); nos demais casos só espaço ("mil duzentos e dez").
  return partes
    .map((p, i) => {
      if (i === 0) return p.texto;
      const ultimo = i === partes.length - 1;
      return ultimo && (p.valor < 100 || p.valor % 100 === 0) ? `e ${p.texto}` : p.texto;
    })
    .join(" ");
}

/** Centavos → "dois mil reais", "um real e cinquenta centavos", "um milhão de reais". */
export function reaisPorExtenso(centavos: number): string {
  const total = Math.round(Math.abs(centavos));
  const reais = Math.floor(total / 100);
  const cents = total % 100;
  const partes: string[] = [];
  if (reais > 0) {
    const texto = numeroPorExtenso(reais);
    // Milhão/bilhão exatos pedem "de": "um milhão de reais".
    const de = reais % 1_000_000 === 0 ? " de" : "";
    partes.push(`${texto}${de} ${reais === 1 ? "real" : "reais"}`);
  }
  if (cents > 0) partes.push(`${numeroPorExtenso(cents)} ${cents === 1 ? "centavo" : "centavos"}`);
  return partes.length > 0 ? partes.join(" e ") : "zero real";
}
