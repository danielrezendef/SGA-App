export const AGENDAMENTO_CONCLUIDO_MSG = "Agendamento concluído não pode mais ser alterado.";

/** Agendamento concluído é só para consulta: nada dele (dados, cobrança, contrato, repertório) muda mais. */
export function agendamentoConcluido(agendamento: { status?: string | null } | null | undefined) {
  return agendamento?.status === "concluido";
}
