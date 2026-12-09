import { useMemo, useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SectionLabel } from "@/components/PageHeader";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { useRevealTrigger } from "@/components/dashboard/animated";

const MONTH_NAMES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

type Point = { name: string; total: number; mes: number };

/** O que o gráfico mostra: quantidade de eventos ou valores (cobrança) em reais. */
type Metric = "quantidade" | "valorTotal" | "valorAReceber";

const METRICS: Record<Metric, { toggle: string; tooltip: string; resumo: string }> = {
  quantidade: { toggle: "Quantidade", tooltip: "Agendamentos", resumo: "eventos" },
  valorTotal: { toggle: "Valor total", tooltip: "Valor total", resumo: "no total" },
  valorAReceber: { toggle: "A receber", tooltip: "A receber", resumo: "a receber" },
};

const currencyFmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const compactFmt = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const formatCurrency = (v: number) => currencyFmt.format(v);

/** Ponto da linha: o mês atual (no ano corrente) ganha destaque com halo. */
function MonthDot(props: { cx?: number; cy?: number; payload?: Point; highlight: number | null }) {
  const { cx, cy, payload, highlight } = props;
  if (cx == null || cy == null || !payload) return <g />;
  const active = payload.mes === highlight;
  return (
    <g>
      {active && <circle cx={cx} cy={cy} r={10} fill="var(--sga-terracotta)" opacity={0.18} className="animate-pulse" />}
      <circle
        cx={cx}
        cy={cy}
        r={active ? 5.5 : 3.5}
        fill={active ? "var(--sga-terracotta)" : "var(--card)"}
        stroke="var(--sga-terracotta-deep)"
        strokeWidth={2}
      />
    </g>
  );
}

export default function AgendamentosAnoChart({ className, footer }: { className?: string; footer?: React.ReactNode }) {
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1;
  const [year, setYear] = useState(currentYear);
  const [metric, setMetric] = useState<Metric>("quantidade");
  const isValor = metric !== "quantidade";
  // A linha só é desenhada quando a maior parte do gráfico está na tela; nas trocas de ano, desenha na hora.
  const [revealRef, revealed] = useRevealTrigger<HTMLDivElement>(150, { minVisible: 0.6 });

  const { data, isLoading, isFetching } = trpc.dashboard.porAno.useQuery(
    { year },
    { placeholderData: keepPreviousData }
  );

  const chartData = useMemo<Point[]>(
    () =>
      (data?.meses ?? MONTH_NAMES.map((_, i) => ({ mes: i + 1, count: 0, valorTotal: 0, valorAReceber: 0 }))).map(m => ({
        mes: m.mes,
        name: MONTH_NAMES[m.mes - 1],
        total: metric === "quantidade" ? m.count : m[metric],
      })),
    [data, metric]
  );
  const resumo =
    metric === "quantidade" ? data?.total ?? 0 : metric === "valorTotal" ? data?.valorTotal ?? 0 : data?.valorAReceber ?? 0;

  const anos = data?.anos ?? [currentYear];
  const highlight = year === currentYear ? currentMonth : null;
  const shownYear = data?.year ?? year;

  return (
    <Card className={cn("gap-0 py-0", className)}>
      <div className="flex items-start justify-between gap-3 px-6 pt-6 pb-2">
        <div className="min-w-0">
          <SectionLabel>Visão anual</SectionLabel>
          <h2 className="mt-1 font-display text-xl font-semibold leading-tight">Agendamentos por mês</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            <span className="font-medium text-foreground tabular">{isValor ? formatCurrency(resumo) : resumo}</span>{" "}
            {METRICS[metric].resumo} em {shownYear}
          </p>
          {footer}
        </div>
        <Select value={String(year)} onValueChange={v => setYear(Number(v))}>
          <SelectTrigger size="sm" className="w-[6.5rem] shrink-0" aria-label="Selecionar ano">
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            {anos.map(a => (
              <SelectItem key={a} value={String(a)}>
                {a}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="px-6 pt-2">
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={metric}
          onValueChange={v => v && setMetric(v as Metric)}
          aria-label="O que mostrar no gráfico"
        >
          {(Object.keys(METRICS) as Metric[]).map(m => (
            <ToggleGroupItem
              key={m}
              value={m}
              className="px-3 text-xs data-[state=on]:bg-terracotta/15 data-[state=on]:text-terracotta-deep"
            >
              {METRICS[m].toggle}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {isValor && (
          <p className="mt-2 text-[0.7rem] text-muted-foreground">
            {metric === "valorTotal"
              ? "Soma do valor cobrado (cobrança) dos eventos de cada mês."
              : "Valor cobrado dos eventos confirmados de cada mês, ainda não concluídos."}
          </p>
        )}
      </div>

      <CardContent
        ref={revealRef}
        className={cn("pt-4 pb-6 pl-1 pr-5 transition-opacity", isFetching && !isLoading && "opacity-60")}
      >
        {isLoading ? (
          <div className="h-[250px] animate-pulse rounded-2xl bg-stone/40" />
        ) : !revealed ? (
          <div className="h-[250px]" />
        ) : (
          <ResponsiveContainer width="100%" height={250}>
            {/* key = ano + métrica: ao trocar, a linha é desenhada de novo */}
            <AreaChart key={`${shownYear}-${metric}`} data={chartData} margin={{ top: 12, right: 6, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="agAnoFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--sga-terracotta)" stopOpacity={0.32} />
                  <stop offset="100%" stopColor="var(--sga-terracotta)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="2 6" stroke="var(--border)" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 11, fontWeight: 600, fill: "var(--muted-foreground)" }}
                axisLine={false}
                tickLine={false}
                interval={0}
                padding={{ left: 8, right: 8 }}
              />
              <YAxis
                width={isValor ? 52 : 28}
                tick={{ fontSize: 11, fontWeight: 600, fill: "var(--muted-foreground)" }}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
                tickFormatter={v => (isValor ? compactFmt.format(Number(v)) : String(v))}
              />
              <Tooltip
                cursor={{ stroke: "var(--sga-terracotta)", strokeOpacity: 0.35, strokeDasharray: "3 4" }}
                contentStyle={{
                  borderRadius: "14px",
                  border: "1px solid var(--border)",
                  background: "var(--popover)",
                  color: "var(--popover-foreground)",
                  fontSize: "12px",
                  boxShadow: "var(--shadow-soft)",
                }}
                labelFormatter={label => `${label} de ${shownYear}`}
                formatter={v => [isValor ? formatCurrency(Number(v)) : v, METRICS[metric].tooltip]}
              />
              <Area
                type="monotone"
                dataKey="total"
                stroke="var(--sga-terracotta-deep)"
                strokeWidth={2.5}
                fill="url(#agAnoFill)"
                dot={dotProps => <MonthDot key={dotProps.index} {...dotProps} highlight={highlight} />}
                activeDot={{ r: 6, fill: "var(--sga-terracotta)", stroke: "var(--card)", strokeWidth: 2 }}
                isAnimationActive
                animationBegin={0}
                animationDuration={1400}
                animationEasing="ease-out"
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}
