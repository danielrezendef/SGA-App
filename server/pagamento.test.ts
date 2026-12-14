import { describe, expect, it } from "vitest";
import {
  centavosParaValor,
  descreverParcelamento,
  distribuirParcelas,
  erroParcelamento,
  labelFormaPagamento,
  lerParcelamento,
  paraCentavos,
} from "../shared/pagamento";

describe("pagamento: parcelamento", () => {
  it("converte valores digitados para centavos e de volta", () => {
    expect(paraCentavos("3500")).toBe(350000);
    expect(paraCentavos("3500.5")).toBe(350050);
    expect(paraCentavos("1.234,56")).toBe(123456);
    expect(paraCentavos("")).toBeNull();
    expect(paraCentavos("abc")).toBeNull();
    expect(centavosParaValor(83334)).toBe("833.34");
    expect(centavosParaValor(5)).toBe("0.05");
  });

  it("divide o restante igualmente e põe os centavos na última parcela", () => {
    // Total 3.500,00 − entrada 1.000,00 = 2.500,00 em 3 parcelas.
    expect(distribuirParcelas(250000, [null, null, null])).toEqual([83333, 83333, 83334]);
  });

  it("mantém parcelas ajustadas à mão e divide o que falta entre as outras", () => {
    expect(distribuirParcelas(250000, [100000, null, null])).toEqual([100000, 75000, 75000]);
    expect(distribuirParcelas(250000, [null, 50000, null])).toEqual([100000, 50000, 100000]);
  });

  it("descreve a condição agrupando valores iguais", () => {
    expect(descreverParcelamento(100000, [83333, 83333, 83334])).toBe(
      "entrada de R$ 1.000,00 + 2 parcelas de R$ 833,33 e 1 parcela de R$ 833,34"
    );
    expect(descreverParcelamento(50000, [100000])).toBe("entrada de R$ 500,00 + 1 parcela de R$ 1.000,00");
  });

  it("resume a condição quando o texto passaria de 255 caracteres", () => {
    const parcelas = Array.from({ length: 24 }, (_, i) => 10000 + i);
    const texto = descreverParcelamento(100000, parcelas);
    expect(texto.length).toBeLessThanOrEqual(255);
    expect(texto).toContain("24 parcelas que somam");
  });

  it("exige entrada, parcelas positivas e soma igual ao valor total", () => {
    expect(erroParcelamento(350000, 100000, [83333, 83333, 83334])).toBeNull();
    expect(erroParcelamento(350000, null, [100000])).toBe("Informe o valor da entrada");
    expect(erroParcelamento(350000, 350000, [1])).toBe("A entrada deve ser menor que o valor total");
    expect(erroParcelamento(350000, 100000, [0, 250000])).toMatch(/maior que zero/);
    expect(erroParcelamento(350000, 100000, [100000, 100000])).toMatch(/^Faltam R\$/);
    expect(erroParcelamento(350000, 100000, [200000, 100000])).toMatch(/^A soma passa R\$/);
  });

  it("lê o parcelamento salvo e mostra o nome da forma de pagamento", () => {
    expect(lerParcelamento({ entrada: "1000.00", parcelas: ["1250.00", "1250.00"] })).toEqual({
      entrada: 100000,
      parcelas: [125000, 125000],
    });
    expect(lerParcelamento(null)).toBeNull();
    expect(labelFormaPagamento("parcelamento")).toBe("Parcelamento");
    expect(labelFormaPagamento("cartao_credito")).toBe("Cartão de Crédito");
  });
});
