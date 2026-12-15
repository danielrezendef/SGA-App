import { memo } from "react";
import { cn } from "@/lib/utils";

/** Quantidade de eventos por dia, com a chave em YYYY-MM-DD. */
export type EventosPorDia = Record<string, number>;

const MESES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];
const SEMANA = ["D", "S", "T", "Q", "Q", "S", "S"];

/** Quantos anos a visão de vários anos mostra de cada vez. */
export const ANOS_POR_TELA = 6;
/** O ano em foco fica no começo da tela: interessa mais o que vem pela frente. */
export const primeiroAnoDaTela = (ano: number) => ano - 1;

const chaveMes = (ano: number, mes: number) => `${ano}-${String(mes + 1).padStart(2, "0")}`;
const rotuloEventos = (n: number) => (n === 0 ? "nenhum evento" : n === 1 ? "1 evento" : `${n} eventos`);

function MiniMes({ ano, mes, eventos, hoje, onAbrir }: {
  ano: number;
  mes: number;
  eventos: EventosPorDia;
  hoje: string;
  onAbrir: () => void;
}) {
  const primeiroDia = new Date(ano, mes, 1).getDay();
  const dias = new Date(ano, mes + 1, 0).getDate();
  const prefixo = chaveMes(ano, mes);
  const mesAtual = hoje.startsWith(prefixo);
  let total = 0;
  for (let d = 1; d <= dias; d++) total += eventos[`${prefixo}-${String(d).padStart(2, "0")}`] ?? 0;

  return (
    <button
      type="button"
      onClick={onAbrir}
      aria-label={`Abrir ${MESES[mes]} de ${ano}, ${rotuloEventos(total)}`}
      className="group flex min-w-0 flex-col rounded-2xl p-2 text-left outline-none transition-colors hover:bg-linen/80 focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:p-3 dark:hover:bg-muted/40"
    >
      <span className="mb-2 flex w-full items-baseline justify-between gap-1 px-0.5">
        <span className={cn("truncate font-display text-[0.95rem] font-semibold sm:text-base", mesAtual && "text-terracotta-deep")}>
          {MESES[mes]}
        </span>
        {total > 0 && <span className="shrink-0 text-[0.7rem] tabular text-muted-foreground">{total}</span>}
      </span>
      <span className="grid w-full grid-cols-7 gap-y-0.5 text-center" aria-hidden="true">
        {SEMANA.map((s, i) => (
          <span key={i} className="pb-1 text-[0.55rem] font-medium text-muted-foreground/70 sm:text-[0.6rem]">{s}</span>
        ))}
        {Array.from({ length: primeiroDia }, (_, i) => <span key={`v${i}`} />)}
        {Array.from({ length: dias }, (_, i) => {
          const dia = `${prefixo}-${String(i + 1).padStart(2, "0")}`;
          const temEvento = Boolean(eventos[dia]);
          return (
            <span key={dia} className="flex justify-center">
              <span
                className={cn(
                  "flex aspect-square w-full max-w-6 items-center justify-center rounded-full text-[0.6rem] leading-none tabular xl:text-[0.68rem]",
                  !temEvento && "text-foreground/65",
                  temEvento && "bg-terracotta-deep/35 font-semibold text-foreground",
                  temEvento && dia < hoje && "bg-terracotta-deep/15 font-medium text-foreground/60",
                  dia === hoje && "bg-terracotta font-semibold text-ink",
                  dia === hoje && temEvento && "ring-2 ring-terracotta-deep"
                )}
              >
                {i + 1}
              </span>
            </span>
          );
        })}
      </span>
    </button>
  );
}

/** Os 12 meses do ano; tocar num mês abre ele. */
export const VisaoAno = memo(function VisaoAno({ ano, eventos, hoje, onAbrirMes }: {
  ano: number;
  eventos: EventosPorDia;
  hoje: string;
  onAbrirMes: (ano: number, mes: number) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-x-2 gap-y-4 min-[340px]:grid-cols-2 sm:gap-x-4 sm:gap-y-6 md:grid-cols-3 xl:grid-cols-4">
      {MESES.map((_, mes) => (
        <MiniMes key={mes} ano={ano} mes={mes} eventos={eventos} hoje={hoje} onAbrir={() => onAbrirMes(ano, mes)} />
      ))}
    </div>
  );
});

/** Vários anos lado a lado: o título abre o ano, cada mês abre direto o mês. */
export const VisaoVariosAnos = memo(function VisaoVariosAnos({ ano, eventos, hoje, onAbrirAno, onAbrirMes }: {
  ano: number;
  eventos: EventosPorDia;
  hoje: string;
  onAbrirAno: (ano: number) => void;
  onAbrirMes: (ano: number, mes: number) => void;
}) {
  const porMes: Record<string, number> = {};
  for (const [dia, n] of Object.entries(eventos)) porMes[dia.slice(0, 7)] = (porMes[dia.slice(0, 7)] ?? 0) + n;
  const mesAtual = hoje.slice(0, 7);

  return (
    <div className="grid grid-cols-1 gap-3 min-[340px]:grid-cols-2 sm:gap-5 lg:grid-cols-3">
      {Array.from({ length: ANOS_POR_TELA }, (_, i) => primeiroAnoDaTela(ano) + i).map(a => {
        const total = MESES.reduce((soma, _, mes) => soma + (porMes[chaveMes(a, mes)] ?? 0), 0);
        return (
          <div key={a} className="min-w-0 rounded-[1.25rem] border border-border/60 bg-linen/40 p-2 sm:p-4 dark:bg-muted/20">
            <button
              type="button"
              onClick={() => onAbrirAno(a)}
              aria-label={`Abrir ${a}, ${rotuloEventos(total)}`}
              className="mb-2 flex w-full items-baseline justify-between gap-x-2 rounded-xl px-2 py-1 text-left outline-none transition-colors hover:bg-linen focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:hover:bg-muted/50"
            >
              <span className={cn("text-xl font-medium tabular sm:text-2xl", mesAtual.startsWith(`${a}-`) && "text-terracotta-deep")}>{a}</span>
              {total > 0 && (
                <span className="whitespace-nowrap text-[0.7rem] tabular text-muted-foreground">
                  {total}<span className="hidden sm:inline">{total === 1 ? " evento" : " eventos"}</span>
                </span>
              )}
            </button>
            <div className="grid grid-cols-3 gap-1 sm:grid-cols-4">
              {MESES.map((nome, mes) => {
                const n = porMes[chaveMes(a, mes)] ?? 0;
                const atual = chaveMes(a, mes) === mesAtual;
                return (
                  <button
                    key={nome}
                    type="button"
                    onClick={() => onAbrirMes(a, mes)}
                    aria-label={`Abrir ${nome} de ${a}, ${rotuloEventos(n)}`}
                    className={cn(
                      "flex h-11 min-w-0 flex-col items-center justify-center rounded-xl text-[0.7rem] leading-tight outline-none transition-colors hover:bg-terracotta/25 focus-visible:ring-[3px] focus-visible:ring-ring/50",
                      n > 0 ? "bg-terracotta-deep/20 font-medium text-foreground" : "text-muted-foreground",
                      atual && "ring-1 ring-inset ring-terracotta"
                    )}
                  >
                    <span>{nome.slice(0, 3)}</span>
                    {n > 0 && <span className="text-[0.65rem] tabular text-terracotta-deep">{n}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
});
