/**
 * Equipe do evento, organizada por instrumento (ex.: Violino → Ana, Piano → sem nome ainda).
 * Fica guardada no próprio agendamento (coluna JSON `equipe`); vazia = nulo no banco.
 */

export type MembroEquipe = {
  /** Instrumento ou função (ex.: Violino, Piano, Voz). Obrigatório em cada linha. */
  instrumento: string;
  /** Nome do músico. Opcional: pode ficar vazio até a equipe estar fechada. */
  musico?: string;
};

export const EQUIPE_MAX_MEMBROS = 30;
export const EQUIPE_MAX_INSTRUMENTO = 80;
export const EQUIPE_MAX_MUSICO = 120;

const limpar = (texto: string | null | undefined) => (texto ?? "").replace(/\s+/g, " ").trim();

/**
 * Tira espaços sobrando e descarta linhas sem instrumento e sem músico (linhas em branco
 * que o usuário adicionou e não preencheu). O músico vazio não é gravado.
 */
export function normalizarEquipe(
  equipe: ReadonlyArray<{ instrumento?: string | null; musico?: string | null }> | null | undefined
): MembroEquipe[] {
  if (!Array.isArray(equipe)) return [];
  const resultado: MembroEquipe[] = [];
  for (const membro of equipe) {
    const instrumento = limpar(membro?.instrumento);
    const musico = limpar(membro?.musico);
    if (!instrumento && !musico) continue;
    resultado.push(musico ? { instrumento, musico } : { instrumento });
  }
  return resultado;
}
