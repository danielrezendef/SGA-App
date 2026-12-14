import { describe, expect, it } from "vitest";
import { numeroPorExtenso, reaisPorExtenso } from "../shared/extenso";
import {
  CLAUSULAS_PADRAO,
  FORMACAO_SEM_EQUIPE,
  formacaoDaEquipe,
  fraseDoPagamento,
  montarValoresCampos,
  trechosDaClausula,
  trechosDoValor,
} from "../shared/contratoClausulas";

const semNegrito = (s: string) => s.replace(/\*\*/g, "").replace(/\s/g, " ");

describe("valor por extenso", () => {
  it("escreve números e reais", () => {
    expect(reaisPorExtenso(200000)).toBe("dois mil reais");
    expect(reaisPorExtenso(60000)).toBe("seiscentos reais");
    expect(reaisPorExtenso(140000)).toBe("mil e quatrocentos reais");
    expect(reaisPorExtenso(350000)).toBe("três mil e quinhentos reais");
    expect(reaisPorExtenso(245000)).toBe("dois mil quatrocentos e cinquenta reais");
    expect(reaisPorExtenso(83334)).toBe("oitocentos e trinta e três reais e trinta e quatro centavos");
    expect(reaisPorExtenso(100)).toBe("um real");
    expect(reaisPorExtenso(50)).toBe("cinquenta centavos");
    expect(reaisPorExtenso(10000)).toBe("cem reais");
    expect(reaisPorExtenso(12000)).toBe("cento e vinte reais");
    expect(reaisPorExtenso(100000000)).toBe("um milhão de reais");
    expect(reaisPorExtenso(2101000)).toBe("vinte e um mil e dez reais");
    expect(numeroPorExtenso(2, "feminino")).toBe("duas");
    expect(numeroPorExtenso(12, "feminino")).toBe("doze");
    expect(numeroPorExtenso(21, "feminino")).toBe("vinte e uma");
  });
});

describe("formação da equipe no contrato", () => {
  it("lista só os instrumentos, nunca o nome do músico", () => {
    const f = formacaoDaEquipe([
      { instrumento: "Voz", musico: "Ana" } as { instrumento: string },
      { instrumento: "Teclado", musico: "João" } as { instrumento: string },
    ]);
    expect(f).toBe("voz e teclado");
    expect(f).not.toMatch(/Ana|João/);
  });

  it("conta instrumentos repetidos e mantém siglas", () => {
    expect(formacaoDaEquipe([{ instrumento: "Violino" }, { instrumento: "violino" }, { instrumento: "Piano" }, { instrumento: "DJ" }])).toBe(
      "2 violinos, piano e DJ"
    );
    expect(formacaoDaEquipe([{ instrumento: "Back vocal" }, { instrumento: "Back Vocal" }])).toBe("back vocal (2)");
  });

  it("sem equipe usa um texto neutro", () => {
    expect(formacaoDaEquipe(null)).toBe(FORMACAO_SEM_EQUIPE);
    expect(formacaoDaEquipe([{ instrumento: "  " }])).toBe(FORMACAO_SEM_EQUIPE);
  });
});

describe("frase do pagamento", () => {
  it("entrada + saldo único, como no contrato modelo", () => {
    const f = fraseDoPagamento({
      valorCentavos: 200000,
      formaPagamento: "Parcelamento",
      condicaoPagamento: "",
      parcelamento: { entrada: 60000, parcelas: [140000] },
    });
    expect(semNegrito(f)).toBe(
      "O pagamento será realizado mediante uma entrada de 30% do valor total, correspondente a R$ 600,00 (seiscentos reais), a ser quitada no ato da assinatura deste contrato, ficando o saldo restante de 70%, correspondente a R$ 1.400,00 (mil e quatrocentos reais), a ser quitado até a semana de realização da cerimônia."
    );
  });

  it("saldo em parcelas iguais e diferentes", () => {
    const iguais = semNegrito(
      fraseDoPagamento({
        valorCentavos: 420000,
        formaPagamento: "Parcelamento",
        condicaoPagamento: "",
        parcelamento: { entrada: 120000, parcelas: [150000, 150000] },
      })
    );
    expect(iguais).toContain("entrada de 28,57% do valor total, correspondente a R$ 1.200,00 (mil e duzentos reais)");
    expect(iguais).toContain("saldo restante de 71,43%, correspondente a R$ 3.000,00 (três mil reais)");
    expect(iguais).toContain("a ser quitado em 2 (duas) parcelas de R$ 1.500,00 (mil e quinhentos reais) cada, até a semana");

    const diferentes = semNegrito(
      fraseDoPagamento({
        valorCentavos: 350000,
        formaPagamento: "Parcelamento",
        condicaoPagamento: "",
        parcelamento: { entrada: 100000, parcelas: [83333, 83333, 83334] },
      })
    );
    expect(diferentes).toContain(
      "a ser quitado em 3 (três) parcelas, sendo 2 de R$ 833,33 (oitocentos e trinta e três reais e trinta e três centavos) e 1 de R$ 833,34"
    );
  });

  it("pagamento total usa a forma e a condição", () => {
    const f = fraseDoPagamento({ valorCentavos: 200000, formaPagamento: "PIX", condicaoPagamento: "à vista", parcelamento: null });
    expect(semNegrito(f)).toBe("O pagamento do valor total será realizado por meio de PIX, na seguinte condição: à vista.");
  });

  it("negrito só nas partes marcadas", () => {
    expect(trechosDoValor("a **b** c")).toEqual([
      { texto: "a ", negrito: false },
      { texto: "b", negrito: true },
      { texto: " c", negrito: false },
    ]);
    expect(trechosDoValor("R$ 10,00")).toEqual([{ texto: "R$ 10,00", negrito: true }]);
  });
});

describe("cláusula 3 padrão", () => {
  it("usa valor por extenso, formação e pagamento", () => {
    const pagamento = CLAUSULAS_PADRAO.find(c => c.id === "pagamento")!;
    const campos = trechosDaClausula(pagamento.texto).flatMap(t => (t.tipo === "campo" ? [t.chave] : []));
    expect(campos).toEqual(["valor", "valor_extenso", "formacao", "pagamento"]);

    const v = montarValoresCampos({
      contratante: "Maria",
      cpfContratante: "1",
      enderecoContratante: "Rua",
      contratada: "Daniel",
      evento: "Casamento",
      dataEvento: "12/09/2026",
      horario: "16:00",
      local: "Igreja",
      valor: 2000,
      formaPagamento: "Parcelamento",
      condicaoPagamento: "",
      foro: "Itaúna - MG",
      equipe: [{ instrumento: "Voz" }, { instrumento: "Teclado" }],
      parcelamento: { entrada: 60000, parcelas: [140000] },
    });
    const texto = pagamento.texto.replace(/\{([a-z_]+)\}/g, (_, k: keyof typeof v) => v[k]);
    expect(semNegrito(texto)).toBe(
      "A CONTRATANTE pagará à CONTRATADA a quantia total de R$ 2.000,00 (dois mil reais) pela prestação dos serviços musicais, compreendendo a formação de voz e teclado, incluindo o fornecimento de equipamentos completos de sonorização, adequados e necessários para atender à cerimônia. O pagamento será realizado mediante uma entrada de 30% do valor total, correspondente a R$ 600,00 (seiscentos reais), a ser quitada no ato da assinatura deste contrato, ficando o saldo restante de 70%, correspondente a R$ 1.400,00 (mil e quatrocentos reais), a ser quitado até a semana de realização da cerimônia."
    );
  });
});
