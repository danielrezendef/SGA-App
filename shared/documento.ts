/**
 * Documento de identificação das partes do contrato: CPF (pessoa física) ou
 * CNPJ (pessoa jurídica). O mesmo campo aceita os dois; o tipo é deduzido
 * pela quantidade de caracteres.
 *
 * O CNPJ pode ser alfanumérico (padrão da Receita Federal desde jul/2026):
 * 12 primeiros caracteres com letras ou números e 2 dígitos verificadores
 * numéricos. Por isso letras são aceitas, mas só no CNPJ.
 */

export type TipoDocumento = "CPF" | "CNPJ";

/** Tamanho máximo do documento formatado: 00.000.000/0000-00. */
export const DOCUMENTO_MAX = 18;

/** Mantém só letras e números, com as letras em maiúsculas. */
export function limparDocumento(valor: string): string {
  return (valor ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
}

/** Aplica a máscara de CPF ou de CNPJ conforme o que já foi digitado. */
export function formatarDocumento(valor: string): string {
  let v = limparDocumento(valor);
  const temLetra = /[A-Z]/.test(v);

  if (!temLetra && v.length <= 11) {
    // CPF: 000.000.000-00
    return v
      .replace(/^(\d{3})(\d)/, "$1.$2")
      .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
      .replace(/^(\d{3})\.(\d{3})\.(\d{3})(\d)/, "$1.$2.$3-$4");
  }

  // CNPJ: 00.000.000/0000-00 (letras só nos 12 primeiros caracteres).
  v = v.slice(0, 14);
  const base = v.slice(0, 12);
  const dv = v.slice(12).replace(/\D/g, "");
  v = base + dv;
  return v
    .replace(/^(\w{2})(\w)/, "$1.$2")
    .replace(/^(\w{2})\.(\w{3})(\w)/, "$1.$2.$3")
    .replace(/^(\w{2})\.(\w{3})\.(\w{3})(\w)/, "$1.$2.$3/$4")
    .replace(/^(\w{2})\.(\w{3})\.(\w{3})\/(\w{4})(\w)/, "$1.$2.$3/$4-$5");
}

/** "CPF", "CNPJ" ou null quando o documento está incompleto/inválido. */
export function tipoDoDocumento(valor: string): TipoDocumento | null {
  const v = limparDocumento(valor);
  if (/^\d{11}$/.test(v)) return "CPF";
  if (/^[0-9A-Z]{12}\d{2}$/.test(v)) return "CNPJ";
  return null;
}

export function documentoValido(valor: string): boolean {
  return tipoDoDocumento(valor) !== null;
}

/**
 * Trecho de qualificação da parte no contrato, conforme o tipo de documento.
 * Pessoa física: "inscrito(a) no CPF sob o nº … , residente e domiciliado(a) em".
 * Pessoa jurídica: "inscrita no CNPJ sob o nº … , com sede em".
 */
export function qualificacaoDocumento(valor: string): {
  inscricao: string;
  endereco: string;
} {
  return tipoDoDocumento(valor) === "CNPJ"
    ? { inscricao: "inscrita no CNPJ sob o nº", endereco: "com sede em" }
    : { inscricao: "inscrito(a) no CPF sob o nº", endereco: "residente e domiciliado(a) em" };
}

/** Rótulo para exibir junto ao número: "CPF", "CNPJ" ou "CPF/CNPJ". */
export function rotuloDocumento(valor: string): string {
  return tipoDoDocumento(valor) ?? "CPF/CNPJ";
}
