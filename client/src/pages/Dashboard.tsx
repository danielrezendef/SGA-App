import { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { useAppAuth } from "@/contexts/AuthContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Clock,
  MapPin,
  ListMusic,
  ArrowRight,
  ArrowUpRight,
  Sparkles,
} from "lucide-react";
import { useLocation } from "wouter";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import StatusBadge, { getStatusAccentClass, getStatusFillClass } from "@/components/StatusBadge";
import { formatDateSafe } from "@shared/dateUtils";
import { getRepertorioButtonClass } from "@/lib/repertorioStatus";
import { SectionLabel } from "@/components/PageHeader";
import WeatherCard from "@/components/weather/WeatherCard";
import AgendamentosAnoChart from "@/components/dashboard/AgendamentosAnoChart";
import { AnimatedNumber, GrowBar, enterStyle, useRevealTrigger, useScrollReveal } from "@/components/dashboard/animated";

const fmtInt = (v: number) => String(Math.round(v));
const fmtPct = (v: number) => `${Math.round(v)}%`;


function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function greetingFor(date: Date) {
  const h = date.getHours();
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
}

/** Período do card de resumo do topo. */
type Periodo = "mes" | "ano" | "geral";
const PERIODOS: { value: Periodo; label: string }[] = [
  { value: "mes", label: "Este mês" },
  { value: "ano", label: "Este ano" },
  { value: "geral", label: "Geral" },
];

/** Botões Este mês / Este ano / Geral — mesmo estilo dos botões Quantidade / Valor do gráfico anual. */
function PeriodoToggle({ value, onChange, label }: { value: Periodo; onChange: (p: Periodo) => void; label: string }) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={value}
      onValueChange={v => v && onChange(v as Periodo)}
      aria-label={label}
    >
      {PERIODOS.map(p => (
        <ToggleGroupItem
          key={p.value}
          value={p.value}
          className="whitespace-nowrap px-3 text-xs data-[state=on]:bg-terracotta/15 data-[state=on]:text-terracotta-deep"
        >
          {p.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

const STATUS_INFO: Record<string, { label: string }> = {
  orcamento: { label: "Orçamento" },
  confirmado: { label: "Confirmado" },
  concluido: { label: "Concluído" },
};

/** Anel de progresso no estilo do timer "25:00" / medidor "23.6°". */
function RingGauge({ value, className, delay = 0 }: { value: number; className?: string; delay?: number }) {
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const arc = circumference * 0.75;
  // Começa vazio e preenche quando o bloco aparece na tela.
  const [ref, entered] = useRevealTrigger<SVGSVGElement>(delay);
  const pct = entered ? Math.max(0, Math.min(1, value)) : 0;
  return (
    <svg ref={ref} viewBox="0 0 120 120" className={className} aria-hidden="true">
      <circle
        cx="60"
        cy="60"
        r={radius}
        fill="none"
        stroke="rgb(42 37 34 / 0.1)"
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={`${arc} ${circumference}`}
        transform="rotate(135 60 60)"
      />
      <circle
        cx="60"
        cy="60"
        r={radius}
        fill="none"
        stroke="var(--sga-terracotta-deep)"
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={`${arc * pct} ${circumference}`}
        transform="rotate(135 60 60)"
        style={{ transition: "stroke-dasharray 1500ms cubic-bezier(0.22, 1, 0.36, 1)" }}
      />
    </svg>
  );
}

export default function Dashboard() {
  const { user } = useAppAuth();
  const { data: stats, isLoading } = trpc.dashboard.stats.useQuery();
  // Todos os objetos do painel entram à medida que aparecem na rolagem.
  const revealRef = useScrollReveal<HTMLDivElement>([isLoading, stats], { stepMs: 160 });
  const [, navigate] = useLocation();
  const now = new Date();

  const statusCounts = useMemo(() => {
    const map: Record<string, number> = {};
    stats?.porStatus?.forEach((item: { status: string; count: number }) => {
      map[item.status] = item.count;
    });
    return map;
  }, [stats]);

  const totalStatus = Object.values(statusCounts).reduce((a, b) => a + b, 0);

  const vazio = { total: 0, porStatus: {} as Record<string, number>, valorAReceber: 0, valorOrcamento: 0 };
  const resumoMes = stats?.periodos?.mes ?? vazio;
  const resumoAno = stats?.periodos?.ano ?? vazio;
  const resumoGeral = stats?.periodos?.geral ?? vazio;
  const resumoDo = (p: Periodo) => (p === "mes" ? resumoMes : p === "ano" ? resumoAno : resumoGeral);
  /** "Dezembro" / "2026" / null (geral) — complemento dos títulos por período. */
  const nomeDoPeriodo = (p: Periodo) =>
    p === "mes" ? format(now, "MMMM", { locale: ptBR }) : p === "ano" ? String(now.getFullYear()) : null;

  // Card Financeiro: a receber e em orçamento do período escolhido (Valor do Serviço).
  const [periodoFin, setPeriodoFin] = useState<Periodo>("mes");
  const fin = resumoDo(periodoFin);
  const pipeline = fin.valorAReceber + fin.valorOrcamento;
  const confirmadoPct = pipeline > 0 ? Math.round((fin.valorAReceber / pipeline) * 100) : 0;

  // Card Agendamentos: tudo (anel, total e status) referente ao período escolhido.
  const [periodo, setPeriodo] = useState<Periodo>("mes");
  const resumo = resumoDo(periodo);
  // Anel: fatia do período dentro do período maior (mês no ano, ano no geral); Geral = cheio.
  const anel =
    periodo === "mes"
      ? resumoAno.total > 0 ? resumoMes.total / resumoAno.total : 0
      : periodo === "ano"
        ? resumoGeral.total > 0 ? resumoAno.total / resumoGeral.total : 0
        : resumoGeral.total > 0 ? 1 : 0;
  const resumoTitulo = nomeDoPeriodo(periodo) ?? "No total";
  const resumoComparacao =
    periodo === "mes"
      ? { valor: resumoAno.total, texto: "no ano" }
      : periodo === "ano"
        ? { valor: resumoGeral.total, texto: "no total" }
        : { valor: resumoAno.total, texto: "neste ano" };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-28 w-80 rounded-3xl" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-64 rounded-[1.75rem]" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Skeleton className="h-96 rounded-[1.75rem] lg:col-span-7" />
          <Skeleton className="h-96 rounded-[1.75rem] lg:col-span-5" />
        </div>
      </div>
    );
  }

  return (
    <div ref={revealRef} className="-mt-2 space-y-6">
      {/* Topo: saudação + clima + este mês */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-stretch">
        <div className="flex min-w-0 flex-col justify-between gap-5">
          <div data-reveal className="dash-in" style={enterStyle(0)}>
            <h1 data-reveal className="dash-pop text-[2.75rem] font-semibold uppercase leading-[0.92] tracking-[-0.02em] text-foreground sm:text-6xl lg:text-7xl">
              {greetingFor(now)}
              <span className="accent-dot" />
            </h1>
            <p data-reveal className="dash-pop mt-3 text-lg font-normal text-muted-foreground sm:text-xl">
              Olá, {user?.name?.split(" ")[0]}. Tudo à vista, tudo em ordem.
            </p>
          </div>
          <div data-reveal className="dash-in mt-8 w-full" style={enterStyle(120)}>
            <WeatherCard compact className="w-full" />
          </div>
        </div>
        {/* Cartão de resumo: mês / ano / geral (anel, total e status do período escolhido) */}
        <div
          data-reveal className="surface-ink dash-in dash-lift relative flex flex-col justify-between gap-5 overflow-hidden rounded-[1.75rem] p-6"
          style={enterStyle(200)}
        >
          <div data-reveal className="dash-pop space-y-3">
            <div className="flex items-start justify-between gap-3">
              <SectionLabel className="text-ink/75">Agendamentos</SectionLabel>
              <button
                type="button"
                onClick={() => navigate("/calendario")}
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-ink/8 text-ink/80 transition-colors hover:bg-ink/15 hover:text-ink"
                aria-label="Abrir calendário"
              >
                <ArrowUpRight className="h-4 w-4" />
              </button>
            </div>
            <PeriodoToggle value={periodo} onChange={setPeriodo} label="Período dos agendamentos" />
          </div>

          <div className="relative flex items-center gap-4">
            <div data-reveal className="dash-pop relative size-32 shrink-0">
              <RingGauge value={anel} delay={100} className="absolute inset-0 size-full" />
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <AnimatedNumber value={resumo.total} delay={100} format={fmtInt} className="text-5xl font-normal leading-none" />
                <span className="mt-1 text-[0.6rem] uppercase tracking-[0.12em] text-ink/65">eventos</span>
              </div>
            </div>
            <div data-reveal className="dash-pop min-w-0 space-y-1">
              <p className="text-sm text-ink/75">{periodo === "geral" ? "Agendamentos" : "Agendamentos em"}</p>
              <p className="font-display text-2xl font-semibold capitalize">{resumoTitulo}</p>
              <p className="text-xs text-ink/60">
                <AnimatedNumber value={resumoComparacao.valor} delay={100} format={fmtInt} /> {resumoComparacao.texto}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 divide-x divide-ink/10 border-t border-ink/10 pt-4">
            {(["orcamento", "confirmado", "concluido"] as const).map(status => (
              <div key={status} data-reveal className="dash-pop px-3 first:pl-0">
                <AnimatedNumber
                  value={resumo.porStatus[status] ?? 0}
                  delay={100}
                  format={fmtInt}
                  className="block text-2xl font-normal leading-none"
                />
                <p className="mt-1.5 text-[0.6rem] uppercase tracking-[0.12em] text-ink/65">
                  {STATUS_INFO[status].label}
                </p>
              </div>
            ))}
          </div>
        </div>

      </section>

      {/* Próximos eventos + financeiro + status */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_23rem]">
        {/* Próximos eventos (lista "Today") */}
        <Card
          data-reveal
          data-reveal-offset="320"
          data-reveal-stagger="250"
          className="dash-in gap-0 py-0"
          style={enterStyle(280)}
        >
          <div data-reveal className="dash-pop flex items-center justify-between px-6 pt-6 pb-3">
            <div>
              <h2 className="font-display text-xl font-semibold leading-tight">Próximos eventos</h2>
              <p className="text-xs text-muted-foreground">Agendamentos nos próximos 60 dias</p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate("/agendamentos")} className="text-terracotta-deep">
              Ver todos <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
          <CardContent className="px-3 pb-4">
            {stats?.proximosEventos && stats.proximosEventos.length > 0 ? (
              <div className="divide-y divide-border/60">
                {stats.proximosEventos.map((ev: any) => (
                  <div
                    key={ev.id}
                    onClick={() => navigate(`/agendamentos/${ev.id}`)}
                    data-reveal
                    data-reveal-late
                    className="dash-row group flex cursor-pointer items-center gap-4 rounded-2xl px-3 py-3 transition-[background-color,transform] duration-300 hover:translate-x-1 hover:bg-linen/80 dark:hover:bg-muted/50"
                  >
                    <div className="flex size-12 shrink-0 flex-col items-center justify-center rounded-full border border-border bg-card shadow-[var(--shadow-soft)] transition-transform duration-300 group-hover:scale-105">
                      <span className="text-[0.55rem] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                        {formatDateSafe(ev.dataEvento, "MMM")}
                      </span>
                      <span className={`text-lg font-medium leading-none tabular ${getStatusAccentClass(ev.status)}`}>
                        {formatDateSafe(ev.dataEvento, "dd")}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[0.95rem] font-medium">{ev.descricao}</p>
                      <div className="mt-0.5 flex items-center gap-3 text-xs text-muted-foreground">
                        {/* Horário nunca encolhe; quem cede espaço é o endereço (com reticências). */}
                        <span className="flex shrink-0 items-center gap-1 whitespace-nowrap tabular">
                          <Clock className="h-3 w-3 shrink-0" />
                          {ev.horario?.slice(0, 5)}
                        </span>
                        <span className="flex min-w-0 flex-1 items-center gap-1" title={ev.enderecoCerimonia}>
                          <MapPin className="h-3 w-3 shrink-0" />
                          <span className="truncate">{ev.enderecoCerimonia}</span>
                        </span>
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      className={`h-8 shrink-0 ${getRepertorioButtonClass(ev.repertorioStatus)}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        navigate(`/agendamentos/${ev.id}/repertorio`);
                      }}
                    >
                      <ListMusic className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Repertório</span>
                    </Button>
                    <div className="hidden shrink-0 sm:block">
                      <StatusBadge status={ev.status} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div data-reveal className="dash-pop py-14 text-center">
                <Sparkles className="mx-auto mb-3 h-9 w-9 text-sand" strokeWidth={1.3} />
                <p className="text-sm text-muted-foreground">Nenhum evento nos próximos 60 dias</p>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-1">
        {/* Financeiro */}
        <Card data-reveal className="dash-in dash-lift justify-between gap-4 p-5" style={enterStyle(360)}>
          <div data-reveal className="dash-pop space-y-3">
            <div className="flex items-start justify-between">
              <SectionLabel>Financeiro</SectionLabel>
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="size-1.5 rounded-full bg-terracotta" /> Atualizado
              </span>
            </div>
            <PeriodoToggle value={periodoFin} onChange={setPeriodoFin} label="Período do financeiro" />
          </div>
          <div data-reveal className="dash-pop">
            {/* A receber = Valor do Serviço dos confirmados do período escolhido. */}
            <p className="text-sm text-muted-foreground">
              {nomeDoPeriodo(periodoFin) ? (
                <>
                  A receber em <span className="capitalize">{nomeDoPeriodo(periodoFin)}</span>
                </>
              ) : (
                "A receber no total"
              )}
            </p>
            <p className={`mt-1 text-[2.1rem] font-normal leading-tight tabular tracking-tight ${getStatusAccentClass("confirmado")}`}>
              <AnimatedNumber value={fin.valorAReceber} delay={100} duration={1600} format={formatCurrency} />
            </p>
          </div>
          <div data-reveal className="dash-pop space-y-3">
            <GrowBar pct={confirmadoPct} delay={100} trackClassName="h-2.5 w-full" className={getStatusFillClass("confirmado")} />
            <div className="flex items-end justify-between gap-4 border-t border-border/70 pt-3">
              <div>
                <p className="eyebrow text-[0.6rem]">Em orçamento</p>
                <p className={`mt-1 text-xl font-normal tabular ${getStatusAccentClass("orcamento")}`}>
                  <AnimatedNumber value={fin.valorOrcamento} delay={200} duration={1600} format={formatCurrency} />
                </p>
              </div>
              <p className="text-right text-xs text-muted-foreground">
                <AnimatedNumber value={confirmadoPct} delay={200} format={fmtPct} className="text-base font-medium text-foreground" />
                <br />já confirmado
              </p>
            </div>
          </div>
        </Card>

        {/* Por status */}
        <Card data-reveal className="dash-in dash-lift gap-0 p-5" style={enterStyle(440)}>
          <div data-reveal className="dash-pop flex items-start justify-between">
            <SectionLabel>Por status</SectionLabel>
            <span className="text-xs text-muted-foreground">
              <AnimatedNumber value={totalStatus} delay={100} format={fmtInt} /> no total
            </span>
          </div>
          <div className="mt-3 divide-y divide-border/70">
            {totalStatus > 0 ? (
              (["orcamento", "confirmado", "concluido"] as const).map(status => {
                const count = statusCounts[status] ?? 0;
                const pct = totalStatus > 0 ? Math.round((count / totalStatus) * 100) : 0;
                const delay = 100;
                return (
                  <div key={status} data-reveal className="dash-pop group space-y-2 py-3 first:pt-1 last:pb-0">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span className={`size-2 rounded-full transition-transform duration-300 group-hover:scale-150 ${getStatusFillClass(status)}`} />
                        <span className="text-sm text-foreground">{STATUS_INFO[status].label}</span>
                      </div>
                      <span className="text-sm">
                        <AnimatedNumber value={count} delay={delay} format={fmtInt} className="text-lg font-normal" />
                        <AnimatedNumber value={pct} delay={delay} format={fmtPct} className="ml-1 text-xs text-muted-foreground" />
                      </span>
                    </div>
                    <GrowBar
                      pct={pct}
                      delay={delay}
                      trackClassName="h-1.5 transition-[height] duration-300 group-hover:h-2"
                      className={getStatusFillClass(status)}
                    />
                  </div>
                );
              })
            ) : (
              <p data-reveal className="dash-pop py-10 text-center text-sm text-muted-foreground">Nenhum agendamento</p>
            )}
          </div>
        </Card>
        </div>
      </div>

      {/* Gráfico anual em largura total */}
      <div data-reveal className="dash-in" style={enterStyle(560)}>
        <AgendamentosAnoChart />
      </div>
    </div>
  );
}
