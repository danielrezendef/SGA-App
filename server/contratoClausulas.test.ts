import { describe, expect, it } from "vitest";
import {
  CLAUSULAS_PADRAO,
  TITULO_PADRAO,
  VALORES_EXEMPLO,
  comTitulo,
  tituloDoContrato,
  tituloNaFrase,
  tituloPadrao,
  camposDesconhecidos,
  clausulasNumeradas,
  clausulasPadrao,
  montarValoresCampos,
  normalizarClausulas,
  trechosDaClausula,
} from "../shared/contratoClausulas";

describe("cláusulas do contrato", () => {
  it("padrão tem as 9 cláusulas originais, todas ativas, com ids únicos", () => {
    expect(CLAUSULAS_PADRAO).toHaveLength(9);
    expect(CLAUSULAS_PADRAO.every(c => c.ativa && c.texto.trim() !== "")).toBe(true);
    expect(new Set(CLAUSULAS_PADRAO.map(c => c.id)).size).toBe(9);
    // A 7ª (força maior) continua a seção "DA RESCISÃO", sem título próprio.
    expect(CLAUSULAS_PADRAO[6].secao).toBe("");
  });

  it("clausulasPadrao devolve cópia (editar não altera o padrão)", () => {
    const copia = clausulasPadrao();
    copia[0].texto = "alterado";
    expect(CLAUSULAS_PADRAO[0].texto).not.toBe("alterado");
  });

  it("padrão só usa campos conhecidos", () => {
    for (const c of CLAUSULAS_PADRAO) expect(camposDesconhecidos(c.texto)).toEqual([]);
  });

  it("separa texto e campos; chave desconhecida fica como texto", () => {
    expect(trechosDaClausula("Valor {valor} em {xyz}.")).toEqual([
      { tipo: "texto", valor: "Valor " },
      { tipo: "campo", chave: "valor" },
      { tipo: "texto", valor: " em {xyz}." },
    ]);
    expect(trechosDaClausula("{data_evento}")).toEqual([{ tipo: "campo", chave: "data_evento" }]);
    expect(camposDesconhecidos("a {xyz} b {valor} {Valor}")).toEqual(["xyz", "Valor"]);
  });

  it("numera só as ativas com texto, na ordem", () => {
    const lista = [
      { id: "a", secao: "A", texto: "um", ativa: true },
      { id: "b", secao: "", texto: "dois", ativa: false },
      { id: "c", secao: "", texto: "   ", ativa: true },
      { id: "d", secao: "D", texto: "três", ativa: true },
    ];
    expect(clausulasNumeradas(lista).map(c => [c.id, c.numero])).toEqual([
      ["a", "1ª"],
      ["d", "2ª"],
    ]);
  });

  it("normaliza o JSON do banco e descarta lixo", () => {
    expect(normalizarClausulas(null)).toBeNull();
    expect(normalizarClausulas([])).toBeNull();
    expect(normalizarClausulas("não é json")).toBeNull();
    expect(normalizarClausulas(JSON.stringify([{ id: "x", secao: "S", texto: "T", ativa: false }]))).toEqual([
      tituloPadrao(),
      { id: "x", secao: "S", texto: "T", ativa: false },
    ]);
    expect(normalizarClausulas([null, { texto: "só texto" }])).toEqual([
      tituloPadrao(),
      { id: "c-0", secao: "", texto: "só texto", ativa: true },
    ]);
    // só o título, sem cláusulas: nada aproveitável
    expect(normalizarClausulas([tituloPadrao()])).toBeNull();
  });

  it("título: sempre um só, em primeiro, fora da numeração", () => {
    const outro = { ...tituloPadrao(), id: "t2", texto: "Contrato de Show" };
    const lista = comTitulo([{ id: "a", secao: "", texto: "A", ativa: true }, outro, tituloPadrao()]);
    expect(lista.map(c => c.id)).toEqual(["titulo", "a"]);
    expect(lista[0].texto).toBe("Contrato de Show");
    expect(clausulasNumeradas(lista).map(c => [c.id, c.numero])).toEqual([["a", "1ª"]]);
    expect(tituloDoContrato(lista)).toBe("Contrato de Show");
    expect(tituloDoContrato([{ ...tituloPadrao(), texto: "   " }])).toBe(TITULO_PADRAO);
    expect(tituloDoContrato(undefined)).toBe(TITULO_PADRAO);
    expect(clausulasPadrao()[0]).toEqual(tituloPadrao());
    expect(comTitulo([{ id: "a", secao: "", texto: "A", ativa: true }])[0]).toEqual(tituloPadrao());
  });

  it("título no meio da frase: iniciais maiúsculas e conectivos em minúscula", () => {
    expect(tituloNaFrase(TITULO_PADRAO)).toBe("Contrato de Prestação de Serviços Musicais");
    expect(tituloNaFrase("contrato de apresentação musical")).toBe("Contrato de Apresentação Musical");
    expect(tituloNaFrase("Contrato de show com DJ")).toBe("Contrato de Show com DJ");
    expect(tituloNaFrase("CONTRATO DE SHOW COM DJ")).toBe("Contrato de Show com Dj");
    expect(tituloNaFrase("  ")).toBe("Contrato de Prestação de Serviços Musicais");
  });

  it("monta os valores dos campos com o valor em reais", () => {
    const v = montarValoresCampos({
      contratante: "Maria",
      cpfContratante: "1",
      enderecoContratante: "Rua",
      contratada: "Daniel",
      evento: "Casamento",
      dataEvento: "12/09/2026",
      horario: "16:00",
      local: "Igreja",
      valor: 3500,
      formaPagamento: "PIX",
      condicaoPagamento: "à vista",
      foro: "Itaúna - MG",
    });
    expect(v.valor.replace(/\s/g, " ")).toBe("R$ 3.500,00");
    expect(v.data_evento).toBe("12/09/2026");
    expect(Object.keys(v).sort()).toEqual(Object.keys(VALORES_EXEMPLO).sort());
  });
});
