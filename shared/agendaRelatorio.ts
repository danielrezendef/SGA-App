// Organização do relatório de agendamentos (PDF "Agenda"): agrupa por ano e mês
// e distribui os blocos pelas folhas. Só contas, sem nada de desenho.

export type EventoRelatorio = {
  id: number;
  dataEvento: string | Date;
  horario: string;
};

/** Cabeçalho de um ano ou os eventos de um mês: a unidade que nunca se parte entre folhas. */
export type BlocoAno = { tipo: "ano"; ano: number; total: number; continuacao?: boolean };
export type BlocoMes<T> = { tipo: "mes"; ano: number; mes: number; eventos: T[]; continuacao?: boolean };
export type BlocoRelatorio<T> = BlocoAno | BlocoMes<T>;

/** Um mês com mais eventos que isto vira mais de um bloco, para sempre caber numa folha. */
export const MAX_EVENTOS_POR_BLOCO = 20;

/** "AAAA-MM-DD" sem passar por fuso (campos DATE chegam como meia-noite UTC). */
export function chaveDoDia(valor: string | Date): string {
  return (typeof valor === "string" ? valor : valor.toISOString()).slice(0, 10);
}

export function ordenarEventos<T extends EventoRelatorio>(eventos: T[]): T[] {
  const chave = (e: T) => `${chaveDoDia(e.dataEvento)} ${e.horario ?? ""}`;
  return [...eventos].sort((a, b) => chave(a).localeCompare(chave(b)) || a.id - b.id);
}

/** Quantidade de eventos por ano, do mais antigo para o mais novo. */
export function totaisPorAno(eventos: EventoRelatorio[]): { ano: number; total: number }[] {
  const totais = new Map<number, number>();
  for (const evento of eventos) {
    const ano = Number(chaveDoDia(evento.dataEvento).slice(0, 4));
    totais.set(ano, (totais.get(ano) ?? 0) + 1);
  }
  return Array.from(totais, ([ano, total]) => ({ ano, total })).sort((a, b) => a.ano - b.ano);
}

const ORDEM_STATUS = ["confirmado", "orcamento", "concluido"];

/** Quantidade de eventos por status, só dos que aparecem no relatório. */
export function totaisPorStatus(eventos: { status: string }[]): { status: string; total: number }[] {
  const totais = new Map<string, number>();
  for (const { status } of eventos) totais.set(status, (totais.get(status) ?? 0) + 1);
  const posicao = (status: string) => (ORDEM_STATUS.indexOf(status) + 1) || ORDEM_STATUS.length + 1;
  return Array.from(totais, ([status, total]) => ({ status, total }))
    .sort((a, b) => posicao(a.status) - posicao(b.status));
}

/** Sequência do relatório: ano, seus meses, próximo ano... Meses sem evento não aparecem. */
export function montarBlocos<T extends EventoRelatorio>(eventos: T[]): BlocoRelatorio<T>[] {
  const meses = new Map<string, T[]>();
  for (const evento of ordenarEventos(eventos)) {
    const chave = chaveDoDia(evento.dataEvento).slice(0, 7);
    const doMes = meses.get(chave);
    if (doMes) doMes.push(evento);
    else meses.set(chave, [evento]);
  }

  const entradas = Array.from(meses);
  return totaisPorAno(eventos).flatMap<BlocoRelatorio<T>>(({ ano, total }) => [
    { tipo: "ano", ano, total },
    ...entradas
      .filter(([chave]) => Number(chave.slice(0, 4)) === ano)
      .flatMap(([chave, doMes]) => {
        const partes: BlocoMes<T>[] = [];
        for (let i = 0; i < doMes.length; i += MAX_EVENTOS_POR_BLOCO) {
          partes.push({
            tipo: "mes",
            ano,
            mes: Number(chave.slice(5, 7)),
            eventos: doMes.slice(i, i + MAX_EVENTOS_POR_BLOCO),
            ...(i > 0 && { continuacao: true }),
          });
        }
        return partes;
      }),
  ]);
}

/**
 * Distribui os blocos pelas folhas sem partir um mês. O título do ano nunca fica
 * sozinho no fim da folha e se repete quando o ano continua na folha seguinte.
 */
export function distribuirBlocos<T>(
  blocos: BlocoRelatorio<T>[],
  alturas: number[],
  alturaPrimeira: number,
  alturaDemais: number
): BlocoRelatorio<T>[][] {
  const folhas: BlocoRelatorio<T>[][] = [[]];
  let usado = 0;
  let ano: BlocoAno | undefined;
  let alturaAno = 0;

  blocos.forEach((bloco, i) => {
    const altura = alturas[i];
    const necessario = bloco.tipo === "ano" ? altura + (alturas[i + 1] ?? 0) : altura;
    const limite = folhas.length === 1 ? alturaPrimeira : alturaDemais;
    if (folhas.at(-1)!.length && usado + necessario > limite) {
      folhas.push([]);
      usado = 0;
      if (bloco.tipo === "mes" && ano) {
        folhas.at(-1)!.push({ ...ano, continuacao: true });
        usado = alturaAno;
      }
    }
    if (bloco.tipo === "ano") {
      ano = bloco;
      alturaAno = altura;
    }
    folhas.at(-1)!.push(bloco);
    usado += altura;
  });
  return folhas;
}
