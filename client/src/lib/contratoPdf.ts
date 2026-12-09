import type { PDFReciboProps } from "@/components/PDFRecibo";
import { VALORES_EXEMPLO } from "@shared/contratoClausulas";

/** Dados que o contrato em PDF precisa (tudo menos o tipo de documento, as cláusulas e as imagens). */
export type DadosContratoPDF = Pick<PDFReciboProps, "agendamento" | "cobranca" | "nomeEmpresa" | "contratada">;

type Endereco = {
  rua: string;
  numero: string;
  complemento?: string | null;
  bairro: string;
  cidade: string;
  estado: string;
  cep?: string | null;
};

export function enderecoCompleto(e: Endereco) {
  return `${e.rua}, ${e.numero}${e.complemento ? ` - ${e.complemento}` : ""}, ${e.bairro}, ${e.cidade} - ${e.estado}${e.cep ? `, CEP: ${e.cep}` : ""}`;
}

/** Dados da contratada (página Contratos → dados cadastrados), no formato do PDF. */
export function contratadaDoContrato(
  contrato: (Endereco & { nomeCompleto: string; cpf: string }) | null | undefined
): DadosContratoPDF["contratada"] {
  const cidade = contrato?.cidade ? `${contrato.cidade} - ${contrato.estado}` : "Itaúna - MG";
  return {
    nome: contrato?.nomeCompleto || "",
    cpf: contrato?.cpf || "",
    endereco: contrato ? enderecoCompleto(contrato) : "",
    cidadeAssinatura: cidade,
    foro: cidade,
    dataAssinatura: new Date(),
  };
}

/**
 * Contrato de exemplo para pré-visualizar o modelo: contratante e evento fictícios; a contratada
 * usa os dados cadastrados quando houver.
 */
export function dadosContratoExemplo(contratada?: DadosContratoPDF["contratada"]): DadosContratoPDF {
  const ex = VALORES_EXEMPLO;
  return {
    nomeEmpresa: "SGA App",
    agendamento: {
      id: 0,
      descricao: ex.evento,
      dataEvento: new Date(2026, 8, 12),
      horario: ex.horario,
      endereco: ex.local,
      valorServico: 3500,
      status: "confirmado",
    },
    cobranca: {
      id: 0,
      responsavel: ex.contratante,
      cpf: ex.cpf_contratante,
      endereco: ex.endereco_contratante,
      valor: 3500,
      condicaoPagamento: ex.condicao_pagamento,
      formaPagamento: ex.forma_pagamento,
      createdAt: new Date(2026, 0, 1),
    },
    contratada:
      contratada && contratada.nome
        ? contratada
        : {
            nome: ex.contratada,
            cpf: "000.000.000-00",
            endereco: "Rua Exemplo, 10, Centro, Itaúna - MG",
            cidadeAssinatura: ex.foro,
            foro: ex.foro,
            dataAssinatura: new Date(),
          },
  };
}
