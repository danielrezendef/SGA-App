import { describe, expect, it } from "vitest";
import {
  documentoValido,
  formatarDocumento,
  qualificacaoDocumento,
  rotuloDocumento,
  tipoDoDocumento,
} from "../shared/documento";

describe("documento (CPF ou CNPJ)", () => {
  it("formata CPF enquanto digita", () => {
    expect(formatarDocumento("123")).toBe("123");
    expect(formatarDocumento("1234")).toBe("123.4");
    expect(formatarDocumento("1234567")).toBe("123.456.7");
    expect(formatarDocumento("12345678901")).toBe("123.456.789-01");
  });

  it("passa para a máscara de CNPJ a partir do 12º dígito", () => {
    expect(formatarDocumento("123456789012")).toBe("12.345.678/9012");
    expect(formatarDocumento("12345678000190")).toBe("12.345.678/0001-90");
    expect(formatarDocumento("12.345.678/0001-909999")).toBe("12.345.678/0001-90");
  });

  it("volta para a máscara de CPF ao apagar", () => {
    expect(formatarDocumento("12.345.678/901")).toBe("123.456.789-01");
  });

  it("aceita CNPJ alfanumérico, com letras só na base", () => {
    expect(formatarDocumento("12abc34501de35")).toBe("12.ABC.345/01DE-35");
    expect(formatarDocumento("12ABC34501DEXY")).toBe("12.ABC.345/01DE");
    expect(tipoDoDocumento("12.ABC.345/01DE-35")).toBe("CNPJ");
  });

  it("identifica o tipo e valida o tamanho", () => {
    expect(tipoDoDocumento("123.456.789-01")).toBe("CPF");
    expect(tipoDoDocumento("12.345.678/0001-90")).toBe("CNPJ");
    expect(tipoDoDocumento("123.456.789")).toBeNull();
    expect(documentoValido("")).toBe(false);
    expect(documentoValido("123.456.789-0A")).toBe(false);
    expect(rotuloDocumento("12.345.678/0001-90")).toBe("CNPJ");
    expect(rotuloDocumento("123.456.789-01")).toBe("CPF");
  });

  it("qualifica a parte no contrato conforme o documento", () => {
    expect(qualificacaoDocumento("123.456.789-01")).toEqual({
      inscricao: "inscrito(a) no CPF sob o nº",
      endereco: "residente e domiciliado(a) em",
    });
    expect(qualificacaoDocumento("12.345.678/0001-90")).toEqual({
      inscricao: "inscrita no CNPJ sob o nº",
      endereco: "com sede em",
    });
  });
});
