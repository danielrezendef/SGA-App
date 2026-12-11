import { useMemo, useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { Area, AreaChart, CartesianGrid, Customized, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SectionLabel } from "@/components/PageHeader";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { useRevealTrigger } from "@/components/dashboard/animated";
import {
  METRICS,
  MONTH_NAMES,
  MonthDot,
  TAGS_TOP_ROOM,
  ValueTags,
  compactFmt,
  formatCurrency,
  type Metric,
} from "@/components/dashboard/AgendamentosAnoChart";

/** Cor do ano anterior (segundo plano): cinza médio (aparece bem no modo claro e no escuro). */
const PREV_COLOR = "#8a837b";
const CUR_COLOR = "var(--status-confirmado)";

type EvoPoint = { mes: number; name: string; total: number; anterior: number };

/**
 * Evolução anual: o mesmo gráfico da "Visão anual", com o ano escolhido em primeiro
 * plano (verde, com pontos e etiquetas) e o ano anterior atrás, em outra cor.
 */
export default function EvolucaoAnualChart({ className }: { className?: string }) {
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1;
  const [year, setYear] = useState(currentYear);
  const [metric, setMetric] = useState<Metric>("quantidade");
  const isValor = metric !== "quantidade";
  const [revealRef, revealed] = useRevealTrigger<HTMLDivElement>(150, { minVisible: 0.6 });

  const atual = trpc.dashboard.porAno.useQuery({ year }, { placeholderData: keepPreviousData });
  const anterior = trpc.dashboard.porAno.useQuery({ year: year - 1 }, { placeholderData: keepPreviousData });

  const isLoading = atual.isLoading || anterior.isLoading;
  const isFetching = atual.isFetching || anterior.isFetching;

  const shownYear = atual.data?.year ?? year;
  const prevYear = anterior.data?.year ?? year - 1;

  const chartData = useMemo<EvoPoint[]>(() => {
    const pick = (m?: { count: number; valorTotal: number }) =>
      !m ? 0 : metric === "quantidade" ? m.count : m.valorTotal;
    return MONTH_NAMES.map((name, i) => ({
      mes: i + 1,
      name,
      total: pick(atual.data?.meses[i]),
      anterior: pick(anterior.data?.meses[i]),
    }));
  }, [atual.data, anterior.data, metric]);

  const fmt = (v: number) => (isValor ? formatCurrency(v) : String(v));

  const anos = atual.data?.anos ?? [currentYear];
  const highlight = year === currentYear ? currentMonth : null;

  return (
    <Card className={cn("gap-0 py-0", className)}>
      <div className="flex items-center justify-between gap-3 px-6 pt-6 pb-2">
        <SectionLabel className="min-w-0">Evolução anual</SectionLabel>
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
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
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
          {/* Legenda: ano anterior (tracejada) e depois o ano escolhido (linha cheia) */}
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-4 border-t-2 border-dashed" style={{ borderColor: PREV_COLOR }} />
              <span className="tabular">{prevYear}</span>
            </span>
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="h-[3px] w-4 rounded-full" style={{ background: CUR_COLOR }} />
              <span className="tabular">{shownYear}</span>
            </span>
          </div>
        </div>
      </div>

      <CardContent
        ref={revealRef}
        className={cn("pt-4 pb-6 pl-1 pr-5 transition-opacity", isFetching && !isLoading && "opacity-60")}
      >
        {isLoading ? (
          <div className="h-[260px] animate-pulse rounded-2xl bg-stone/40" />
        ) : !revealed ? (
          <div className="h-[260px]" />
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            {/* key = ano + métrica: ao trocar, as linhas são desenhadas de novo */}
            <AreaChart
              key={`${shownYear}-${metric}`}
              data={chartData}
              margin={{ top: TAGS_TOP_ROOM, right: 10, left: 0, bottom: 0 }}
            >
              <defs>
                <linearGradient id="evoAnoFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={CUR_COLOR} stopOpacity={0.32} />
                  <stop offset="100%" stopColor={CUR_COLOR} stopOpacity={0} />
                </linearGradient>
                <linearGradient id="evoAnoFillPrev" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={PREV_COLOR} stopOpacity={0.3} />
                  <stop offset="100%" stopColor={PREV_COLOR} stopOpacity={0} />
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
                cursor={{ stroke: CUR_COLOR, strokeOpacity: 0.35, strokeDasharray: "3 4" }}
                contentStyle={{
                  borderRadius: "14px",
                  border: "1px solid var(--border)",
                  background: "var(--popover)",
                  color: "var(--popover-foreground)",
                  fontSize: "12px",
                  boxShadow: "var(--shadow-soft)",
                }}
                labelFormatter={label => `${METRICS[metric].tooltip} · ${label}`}
                formatter={(v, name) => [fmt(Number(v)), name]}
                // Ano escolhido primeiro, depois o anterior.
                itemSorter={item => (item.dataKey === "total" ? 0 : 1)}
              />
              {/* Segundo plano: ano anterior (desenhado primeiro, fica atrás). */}
              <Area
                type="monotone"
                dataKey="anterior"
                name={String(prevYear)}
                stroke={PREV_COLOR}
                strokeWidth={2}
                strokeDasharray="5 4"
                fill="url(#evoAnoFillPrev)"
                dot={false}
                activeDot={{ r: 4.5, fill: PREV_COLOR, stroke: "var(--card)", strokeWidth: 2 }}
                isAnimationActive
                animationBegin={0}
                animationDuration={1400}
                animationEasing="ease-out"
              />
              {/* Primeiro plano: ano escolhido, igual à Visão anual. */}
              <Area
                type="monotone"
                dataKey="total"
                name={String(shownYear)}
                stroke={CUR_COLOR}
                strokeWidth={2.5}
                fill="url(#evoAnoFill)"
                dot={dotProps => <MonthDot key={dotProps.index} {...dotProps} highlight={highlight} />}
                activeDot={{ r: 6, fill: CUR_COLOR, stroke: "var(--card)", strokeWidth: 2 }}
                isAnimationActive
                animationBegin={200}
                animationDuration={1400}
                animationEasing="ease-out"
              />
              {/* Etiquetas só do ano escolhido (2ª série), por cima das linhas. */}
              <Customized component={<ValueTags isValor={isValor} highlight={highlight} itemIndex={1} />} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}
