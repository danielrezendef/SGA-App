/**
 * Cláusulas editáveis do contrato de prestação de serviços musicais.
 *
 * - O usuário tem UM modelo (tabela contrato_modelos). Sem modelo salvo, vale CLAUSULAS_PADRAO.
 * - Cada agendamento guarda uma cópia das cláusulas (tabela contrato_agendamentos) na primeira
 *   vez que o contrato é gerado ou ajustado: assim, mudar o modelo não altera contratos antigos.
 * - O texto aceita campos automáticos entre chaves, ex.: {valor}. No PDF eles viram os dados
 *   do agendamento, em negrito. Um valor pode marcar só partes em negrito com **...**
 *   (ex.: {pagamento}, que é uma frase inteira com os valores destacados).
 * - O título do contrato também é editável: é um item especial (tipo "titulo") que fica sempre
 *   em primeiro na lista, não muda de posição, não sai do contrato e não conta na numeração.
 */

import { numeroPorExtenso, reaisPorExtenso } from "./extenso";
import { formatarCentavos } from "./pagamento";

export type ClausulaContrato = {
  /** Identificador estável (para ordenar/editar na tela). */
  id: string;
  /** Título da seção acima da cláusula (ex.: "DA MULTA"). Vazio = sem título (continua a seção anterior). */
  secao: string;
  /** Texto da cláusula, com campos automáticos entre chaves. */
  texto: string;
  /** Desativada = fica guardada no modelo, mas não sai no contrato nem conta na numeração. */
  ativa: boolean;
  /** "titulo" = título do contrato (texto em `texto`); ausente = cláusula comum. */
  tipo?: "titulo";
};

export const ID_TITULO = "titulo";
export const TITULO_PADRAO = "CONTRATO DE PRESTAÇÃO DE SERVIÇOS MUSICAIS";

export const ehTitulo = (c: Pick<ClausulaContrato, "tipo">) => c.tipo === "titulo";

export function tituloPadrao(): ClausulaContrato {
  return { id: ID_TITULO, tipo: "titulo", secao: "", texto: TITULO_PADRAO, ativa: true };
}

/** Garante exatamente um título, sempre em primeiro (o padrão, se não houver). */
export function comTitulo(clausulas: ClausulaContrato[]): ClausulaContrato[] {
  const titulo = clausulas.find(ehTitulo);
  const resto = clausulas.filter(c => !ehTitulo(c));
  return [titulo ? { ...titulo, id: ID_TITULO, secao: "", ativa: true } : tituloPadrao(), ...resto];
}

/** Palavras que ficam em minúscula no meio do título ("Contrato de Prestação de Serviços"). */
const MINUSCULAS = new Set(["a", "à", "ao", "aos", "as", "às", "o", "os", "e", "de", "da", "das", "do", "dos", "em", "na", "nas", "no", "nos", "para", "por", "com"]);

/**
 * Título no meio de uma frase ("o presente Contrato de Prestação de Serviços Musicais"):
 * iniciais maiúsculas, conectivos em minúscula. Siglas curtas digitadas em maiúscula (ex.: DJ)
 * ficam como estão quando o título não foi todo escrito em maiúsculas.
 */
export function tituloNaFrase(titulo: string): string {
  const limpo = titulo.replace(/\s+/g, " ").trim() || TITULO_PADRAO;
  const tudoMaiusculo = limpo === limpo.toLocaleUpperCase("pt-BR");
  return limpo
    .split(" ")
    .map((palavra, i) => {
      const min = palavra.toLocaleLowerCase("pt-BR");
      if (i > 0 && MINUSCULAS.has(min)) return min;
      if (!tudoMaiusculo && palavra.length <= 4 && palavra === palavra.toLocaleUpperCase("pt-BR") && /[A-Za-zÀ-ÿ]/.test(palavra)) {
        return palavra;
      }
      return min.charAt(0).toLocaleUpperCase("pt-BR") + min.slice(1);
    })
    .join(" ");
}

/** Texto do título que sai no contrato (vazio = título padrão). */
export function tituloDoContrato(clausulas?: ClausulaContrato[] | null): string {
  const texto = clausulas?.find(ehTitulo)?.texto.replace(/\s+/g, " ").trim();
  return texto || TITULO_PADRAO;
}

export const LIMITES_CLAUSULAS = {
  quantidade: 60,
  titulo: 120,
  secao: 120,
  texto: 5000,
  id: 40,
} as const;

/** Campos automáticos que podem aparecer no texto das cláusulas. */
export const CAMPOS_CONTRATO = [
  { chave: "contratante", label: "Contratante", exemplo: "Maria Souza" },
  { chave: "cpf_contratante", label: "CPF/CNPJ do contratante", exemplo: "123.456.789-00" },
  { chave: "endereco_contratante", label: "Endereço do contratante", exemplo: "Rua das Flores, 100, Centro, Itaúna - MG" },
  { chave: "contratada", label: "Contratada", exemplo: "Ana Lima" },
  { chave: "evento", label: "Evento", exemplo: "Casamento Maria e João" },
  { chave: "data_evento", label: "Data do evento", exemplo: "12/09/2026" },
  { chave: "horario", label: "Horário", exemplo: "16:00" },
  { chave: "local", label: "Local", exemplo: "Igreja Matriz, Itaúna - MG" },
  { chave: "valor", label: "Valor total", exemplo: "R$ 3.500,00" },
  { chave: "valor_extenso", label: "Valor por extenso", exemplo: "três mil e quinhentos reais" },
  { chave: "formacao", label: "Formação (instrumentos)", exemplo: "voz e teclado" },
  {
    chave: "pagamento",
    label: "Pagamento (entrada e saldo)",
    exemplo:
      "O pagamento será realizado mediante uma entrada de 30% do valor total, correspondente a R$ 1.050,00 (mil e cinquenta reais), a ser quitada no ato da assinatura deste contrato, ficando o saldo restante de 70%, correspondente a R$ 2.450,00 (dois mil quatrocentos e cinquenta reais), a ser quitado até a semana de realização da cerimônia.",
  },
  { chave: "forma_pagamento", label: "Forma de pagamento", exemplo: "PIX" },
  { chave: "condicao_pagamento", label: "Condição de pagamento", exemplo: "50% na assinatura e 50% no dia do evento" },
  { chave: "foro", label: "Foro", exemplo: "Itaúna - MG" },
] as const;

export type CampoContrato = (typeof CAMPOS_CONTRATO)[number]["chave"];
export type ValoresCamposContrato = Record<CampoContrato, string>;

const CHAVES_CAMPOS = new Set<string>(CAMPOS_CONTRATO.map(c => c.chave));

const moedaFmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const percentualFmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

/** Sem equipe informada no agendamento. */
export const FORMACAO_SEM_EQUIPE = "músicos definida em comum acordo entre as partes";

/** "R$ 600,00 (seiscentos reais)" */
const valorComExtenso = (centavos: number) => `${formatarCentavos(centavos)} (${reaisPorExtenso(centavos)})`;

const juntarLista = (itens: string[]) =>
  itens.length <= 1 ? itens.join("") : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;

/** Siglas curtas digitadas em maiúscula (DJ, MC) ficam como estão; o resto vai para minúscula. */
function instrumentoNaFrase(instrumento: string) {
  return instrumento
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map(p => (p.length <= 4 && p === p.toLocaleUpperCase("pt-BR") && /[A-Za-zÀ-ÿ]/.test(p) && p.length > 1 ? p : p.toLocaleLowerCase("pt-BR")))
    .join(" ");
}

/** Plural simples de uma palavra (violino → violinos, acordeão → acordeões, vocal → vocais). */
function plural(palavra: string) {
  if (/ão$/.test(palavra)) return palavra.replace(/ão$/, "ões");
  if (/[aeiouáéíóúâêô]$/i.test(palavra)) return `${palavra}s`;
  if (/[rz]$/i.test(palavra)) return `${palavra}es`;
  if (/l$/i.test(palavra)) return palavra.replace(/l$/, "is");
  if (/m$/i.test(palavra)) return palavra.replace(/m$/, "ns");
  return palavra;
}

/**
 * Formação do contrato: só os instrumentos da equipe, nunca o nome dos músicos.
 * Repetidos são contados: [Violino, Violino, Piano] → "2 violinos e piano".
 */
export function formacaoDaEquipe(equipe: ReadonlyArray<{ instrumento?: string | null }> | null | undefined): string {
  const contagem = new Map<string, { nome: string; quantidade: number }>();
  for (const membro of equipe ?? []) {
    const nome = instrumentoNaFrase(membro?.instrumento ?? "");
    if (!nome) continue;
    const chave = nome.toLocaleLowerCase("pt-BR");
    const atual = contagem.get(chave);
    if (atual) atual.quantidade++;
    else contagem.set(chave, { nome, quantidade: 1 });
  }
  if (contagem.size === 0) return FORMACAO_SEM_EQUIPE;
  return juntarLista(
    Array.from(contagem.values()).map(({ nome, quantidade }) => {
      if (quantidade === 1) return nome;
      // Plural só em nome de uma palavra; nos compostos ("back vocal") vai a quantidade entre parênteses.
      return nome.includes(" ") ? `${nome} (${quantidade})` : `${quantidade} ${plural(nome)}`;
    })
  );
}

/** Percentual com até 2 casas: 30 → "30%", 28.57 → "28,57%". Em centésimos de ponto (3000 = 30%). */
const percentual = (centesimos: number) => `${percentualFmt.format(centesimos / 100)}%`;

/**
 * Frase do pagamento ({pagamento}), com os valores em negrito (**...**).
 * - Parcelamento: entrada (% e valor por extenso) no ato da assinatura + saldo restante.
 * - Demais formas: o valor total na condição e na forma informadas.
 */
export function fraseDoPagamento(d: {
  valorCentavos: number;
  formaPagamento: string;
  condicaoPagamento: string;
  parcelamento?: { entrada: number; parcelas: number[] } | null;
}): string {
  const p = d.parcelamento;
  if (p && p.parcelas.length > 0 && d.valorCentavos > 0) {
    const saldo = d.valorCentavos - p.entrada;
    // Percentuais em centésimos de ponto; o do saldo é o que falta para 100% (somam sempre 100%).
    const pctEntrada = Math.round((p.entrada * 10000) / d.valorCentavos);
    const pctSaldo = 10000 - pctEntrada;
    const inicio =
      `O pagamento será realizado mediante uma entrada de **${percentual(pctEntrada)}** do valor total, ` +
      `correspondente a **${valorComExtenso(p.entrada)}**, a ser quitada no ato da assinatura deste contrato, ` +
      `ficando o saldo restante de **${percentual(pctSaldo)}**, correspondente a **${valorComExtenso(saldo)}**, `;
    const prazo = "até a semana de realização da cerimônia.";
    if (p.parcelas.length === 1) return `${inicio}a ser quitado ${prazo}`;

    const n = p.parcelas.length;
    const qtd = `${n} (${numeroPorExtenso(n, "feminino")}) parcelas`;
    const iguais = p.parcelas.every(v => v === p.parcelas[0]);
    if (iguais) return `${inicio}a ser quitado em **${qtd} de ${valorComExtenso(p.parcelas[0])}** cada, ${prazo}`;
    // Valores diferentes: agrupa os iguais seguidos ("2 de R$ 833,33 e 1 de R$ 833,34").
    const grupos: { quantidade: number; valor: number }[] = [];
    for (const valor of p.parcelas) {
      const ultimo = grupos[grupos.length - 1];
      if (ultimo && ultimo.valor === valor) ultimo.quantidade++;
      else grupos.push({ quantidade: 1, valor });
    }
    const detalhes = juntarLista(grupos.map(g => `**${g.quantidade} de ${valorComExtenso(g.valor)}**`));
    return `${inicio}a ser quitado em **${qtd}**, sendo ${detalhes}, ${prazo}`;
  }
  return `O pagamento do valor total será realizado por meio de **${d.formaPagamento}**, na seguinte condição: **${d.condicaoPagamento}**.`;
}

/** Trechos de um valor com **negrito**: [{ texto, negrito }]. Sem marcação, tudo em negrito. */
export function trechosDoValor(valor: string): { texto: string; negrito: boolean }[] {
  if (!valor.includes("**")) return [{ texto: valor, negrito: true }];
  return valor
    .split("**")
    .map((texto, i) => ({ texto, negrito: i % 2 === 1 }))
    .filter(t => t.texto !== "");
}

/**
 * Valores reais dos campos automáticos, a partir dos dados do agendamento, da cobrança e da
 * contratada (mesmos dados que o PDF usa). `dataEvento` já formatada em dd/MM/yyyy.
 */
export function montarValoresCampos(d: {
  contratante: string;
  cpfContratante: string;
  enderecoContratante: string;
  contratada: string;
  evento: string;
  dataEvento: string;
  horario: string;
  local: string;
  valor: number;
  formaPagamento: string;
  condicaoPagamento: string;
  foro: string;
  /** Equipe do agendamento (só o instrumento entra no contrato). */
  equipe?: ReadonlyArray<{ instrumento?: string | null }> | null;
  /** Parcelamento em centavos, quando a forma é "parcelamento". */
  parcelamento?: { entrada: number; parcelas: number[] } | null;
}): ValoresCamposContrato {
  const valorCentavos = Math.round(d.valor * 100);
  return {
    contratante: d.contratante,
    cpf_contratante: d.cpfContratante,
    endereco_contratante: d.enderecoContratante,
    contratada: d.contratada,
    evento: d.evento,
    data_evento: d.dataEvento,
    horario: d.horario,
    local: d.local,
    valor: moedaFmt.format(d.valor),
    valor_extenso: reaisPorExtenso(valorCentavos),
    formacao: formacaoDaEquipe(d.equipe),
    pagamento: fraseDoPagamento({
      valorCentavos,
      formaPagamento: d.formaPagamento,
      condicaoPagamento: d.condicaoPagamento,
      parcelamento: d.parcelamento,
    }),
    forma_pagamento: d.formaPagamento,
    condicao_pagamento: d.condicaoPagamento,
    foro: d.foro,
  };
}

/** Valores de exemplo (pré-visualização do modelo). */
export const VALORES_EXEMPLO = Object.fromEntries(
  CAMPOS_CONTRATO.map(c => [c.chave, c.exemplo])
) as ValoresCamposContrato;

/** As 9 cláusulas que o contrato sempre teve (texto original, agora com campos automáticos). */
export const CLAUSULAS_PADRAO: ClausulaContrato[] = [
  {
    id: "objeto",
    secao: "DO OBJETO DO CONTRATO",
    texto:
      "O presente contrato tem como objeto a prestação de serviços musicais no evento {evento}, por parte da CONTRATADA à CONTRATANTE, no evento a ser realizado no dia {data_evento}.",
    ativa: true,
  },
  {
    id: "obrigacoes-contratante",
    secao: "DAS OBRIGAÇÕES DA CONTRATANTE",
    texto:
      "Assume a CONTRATANTE os riscos sobre a execução do evento, responsabilizando-se por eventuais danos que surgirem decorrentes da realização do mesmo.",
    ativa: true,
  },
  {
    id: "pagamento",
    secao: "DO PAGAMENTO",
    texto:
      "A CONTRATANTE pagará à CONTRATADA a quantia total de {valor} ({valor_extenso}) pela prestação dos serviços musicais, compreendendo a formação de {formacao}, incluindo o fornecimento de equipamentos completos de sonorização, adequados e necessários para atender à cerimônia. {pagamento}",
    ativa: true,
  },
  {
    id: "evento",
    secao: "DO EVENTO",
    texto:
      "O evento se realizará em {local}, às {horario} horas do dia {data_evento}, devendo a CONTRATADA comparecer ao local com 1 (uma) hora de antecedência para a execução das atividades previstas neste instrumento.",
    ativa: true,
  },
  {
    id: "equipamentos",
    secao: "DOS EQUIPAMENTOS",
    texto:
      "A CONTRATADA fornecerá todo equipamento de som necessário para a realização da apresentação musical, comprometendo-se a CONTRATANTE a respeitar as condições fundamentais para o bom funcionamento dos equipamentos, tais como energia elétrica no local e acesso ao local antes do horário para montagem dos mesmos.",
    ativa: true,
  },
  {
    id: "rescisao",
    secao: "DA RESCISÃO",
    texto:
      "O presente contrato será rescindido caso uma das partes descumpra o pactuado nas cláusulas deste instrumento.",
    ativa: true,
  },
  {
    id: "forca-maior",
    secao: "",
    texto:
      "Caso ocorra algum impedimento à realização da cerimônia, ligado a caso fortuito ou força maior, as partes deverão pactuar outra data, devendo tal ajuste ser feito por escrito e endereçado exclusivamente à CONTRATADA.",
    ativa: true,
  },
  {
    id: "multa",
    secao: "DA MULTA",
    texto:
      "A parte que der causa à rescisão do presente pagará multa de 50% (cinquenta por cento) do valor total do contrato.",
    ativa: true,
  },
  {
    id: "foro",
    secao: "DO FORO",
    texto:
      "Para dirimir quaisquer controvérsias oriundas do presente contrato, as partes elegem o foro da comarca de {foro}.",
    ativa: true,
  },
];

/** Título padrão + cópia das cláusulas padrão (para não compartilhar a referência). */
export function clausulasPadrao(): ClausulaContrato[] {
  return [tituloPadrao(), ...CLAUSULAS_PADRAO.map(c => ({ ...c }))];
}

export type TrechoClausula = { tipo: "texto"; valor: string } | { tipo: "campo"; chave: CampoContrato };

/**
 * Quebra o texto em trechos de texto e campos automáticos. Chaves desconhecidas, como
 * "{xyz}", ficam como texto normal.
 */
export function trechosDaClausula(texto: string): TrechoClausula[] {
  const trechos: TrechoClausula[] = [];
  const regex = /\{([a-z_]+)\}/g;
  let ultimo = 0;
  for (const m of Array.from(texto.matchAll(regex))) {
    const chave = m[1];
    if (!CHAVES_CAMPOS.has(chave)) continue;
    const inicio = m.index ?? 0;
    if (inicio > ultimo) trechos.push({ tipo: "texto", valor: texto.slice(ultimo, inicio) });
    trechos.push({ tipo: "campo", chave: chave as CampoContrato });
    ultimo = inicio + m[0].length;
  }
  if (ultimo < texto.length) trechos.push({ tipo: "texto", valor: texto.slice(ultimo) });
  return trechos;
}

/** Campos entre chaves que não existem (para avisar no editor). */
export function camposDesconhecidos(texto: string): string[] {
  const desconhecidos = new Set<string>();
  for (const m of Array.from(texto.matchAll(/\{([^{}\s]{1,40})\}/g))) {
    if (!CHAVES_CAMPOS.has(m[1])) desconhecidos.add(m[1]);
  }
  return Array.from(desconhecidos);
}

/** Só as cláusulas que saem no contrato, já com o número (1ª, 2ª, ...). */
export function clausulasNumeradas(clausulas: ClausulaContrato[]) {
  return clausulas
    .filter(c => !ehTitulo(c) && c.ativa && c.texto.trim() !== "")
    .map((c, i) => ({ ...c, numero: `${i + 1}ª` }));
}

/**
 * Garante o formato das cláusulas vindas do banco (JSON): descarta itens inválidos.
 * Retorna null se não houver nada aproveitável.
 */
export function normalizarClausulas(valor: unknown): ClausulaContrato[] | null {
  const bruto = typeof valor === "string" ? safeParse(valor) : valor;
  if (!Array.isArray(bruto)) return null;
  const clausulas = bruto
    .filter((c): c is Record<string, unknown> => !!c && typeof c === "object")
    .map((c, i) => ({
      id: typeof c.id === "string" && c.id ? c.id : `c-${i}`,
      secao: typeof c.secao === "string" ? c.secao : "",
      texto: typeof c.texto === "string" ? c.texto : "",
      ativa: c.ativa !== false,
      ...(c.tipo === "titulo" ? { tipo: "titulo" as const } : {}),
    }));
  // Sem nenhuma cláusula de verdade não há o que aproveitar; senão, garante o título no topo.
  return clausulas.some(c => !ehTitulo(c)) ? comTitulo(clausulas) : null;
}

function safeParse(texto: string): unknown {
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

/** Gera um id novo para cláusula criada na tela. */
export function novoIdClausula() {
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
