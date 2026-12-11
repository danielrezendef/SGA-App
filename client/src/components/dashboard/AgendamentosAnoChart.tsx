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

export const MONTH_NAMES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

type Point = { name: string; total: number; mes: number };

/** O que o gráfico mostra: quantidade de eventos ou valores (cobrança) em reais. */
export type Metric = "quantidade" | "valorTotal";

export const METRICS: Record<Metric, { toggle: string; tooltip: string; resumo: string }> = {
  quantidade: { toggle: "Quantidade", tooltip: "Agendamentos", resumo: "eventos" },
  valorTotal: { toggle: "Valor", tooltip: "Valor total", resumo: "no total" },
};

const currencyFmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const compactFmt = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
export const formatCurrency = (v: number) => currencyFmt.format(v);

/** Ponto da linha: o mês atual (no ano corrente) ganha destaque com halo. */
export function MonthDot(props: { cx?: number; cy?: number; payload?: Point; highlight: number | null }) {
  const { cx, cy, payload, highlight } = props;
  if (cx == null || cy == null || !payload) return <g />;
  const active = payload.mes === highlight;
  return (
    <g>
      {active && <circle cx={cx} cy={cy} r={10} fill="var(--status-confirmado)" opacity={0.18} className="animate-pulse" />}
      <circle
        cx={cx}
        cy={cy}
        r={active ? 5.5 : 3.5}
        fill={active ? "var(--status-confirmado)" : "var(--card)"}
        stroke="var(--status-confirmado)"
        strokeWidth={2}
      />
    </g>
  );
}

/* ── Etiquetas de valor sobre os pontos ─────────────────────────────────── */

const TAG_H = 20; // altura da pílula
const TAG_PAD_X = 7; // respiro lateral do texto
const TAG_GAP = 7; // distância entre o ponto e a pílula (inclui a setinha)
const TAG_FONT = '600 10.5px "Poppins", ui-sans-serif, system-ui, sans-serif';
/** Espaço livre acima do ponto mais alto para a etiqueta caber (halo 10 + gap + pílula). */
export const TAGS_TOP_ROOM = 10 + TAG_GAP + TAG_H + 3;

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(text: string) {
  measureCtx ??= document.createElement("canvas").getContext("2d");
  if (!measureCtx) return text.length * 6.4;
  measureCtx.font = TAG_FONT;
  return measureCtx.measureText(text).width;
}

type Rect = { left: number; top: number; right: number; bottom: number };
const overlaps = (a: Rect, b: Rect, pad = 3) =>
  a.left < b.right + pad && b.left < a.right + pad && a.top < b.bottom + pad && b.top < a.bottom + pad;

type TagsLayerProps = {
  formattedGraphicalItems?: Array<{ props?: { points?: Array<{ x?: number | null; y?: number | null; payload?: Point }> } }>;
  offset?: { top: number; left: number; width: number; height: number };
  isValor: boolean;
  highlight: number | null;
  /** Qual série (na ordem dos <Area>) recebe as etiquetas. */
  itemIndex?: number;
};

/**
 * Camada desenhada por cima da linha: uma etiqueta por mês com valor. Fica acima do ponto;
 * se encostar na etiqueta vizinha (ou não couber no topo), desce para baixo do ponto.
 * Meses zerados ficam sem etiqueta, para não poluir a base do gráfico.
 */
export function ValueTags({ formattedGraphicalItems, offset, isValor, highlight, itemIndex = 0 }: TagsLayerProps) {
  const points = formattedGraphicalItems?.[itemIndex]?.props?.points ?? [];
  if (!offset || points.length === 0) return null;

  const plotLeft = offset.left;
  const plotRight = offset.left + offset.width;
  const plotBottom = offset.top + offset.height;
  const placed: Rect[] = [];

  const tags = points.flatMap(p => {
    const v = p.payload?.total ?? 0;
    if (p.x == null || p.y == null || !p.payload || v <= 0) return [];
    const { x, y } = p;
    const active = p.payload.mes === highlight;
    const text = isValor ? compactFmt.format(v) : String(v);
    const w = Math.ceil(textWidth(text)) + TAG_PAD_X * 2;
    const left = Math.min(Math.max(x - w / 2, plotLeft - 6), plotRight - w + 6);
    const reach = (active ? 10 : 4) + TAG_GAP;

    const above: Rect = { left, right: left + w, top: y - reach - TAG_H, bottom: y - reach };
    const below: Rect = { left, right: left + w, top: y + reach, bottom: y + reach + TAG_H };
    const fits = (r: Rect) => r.top >= 1 && r.bottom <= plotBottom - 2 && !placed.some(o => overlaps(r, o));
    const rect = fits(above) ? above : fits(below) ? below : above.top >= 1 ? above : below;
    placed.push(rect);

    return [{ key: p.payload.mes, x, rect, up: rect === above, active, text }];
  });

  return (
    <g className="chart-tags-in" pointerEvents="none">
      {tags.map(({ key, x, rect, up, active, text }) => {
        // Setinha sempre apontando para o ponto, mesmo com a pílula encostada na borda.
        const tipX = Math.min(Math.max(x, rect.left + 9), rect.right - 9);
        const arrow = up
          ? `M${tipX - 4},${rect.bottom - 0.5} L${tipX},${rect.bottom + 4} L${tipX + 4},${rect.bottom - 0.5} Z`
          : `M${tipX - 4},${rect.top + 0.5} L${tipX},${rect.top - 4} L${tipX + 4},${rect.top + 0.5} Z`;
        const fill = active ? "var(--status-confirmado)" : "var(--card)";
        return (
          <g key={key} style={{ filter: "drop-shadow(0 1px 2.5px rgb(60 40 25 / 0.18))" }}>
            <rect x={rect.left} y={rect.top} width={rect.right - rect.left} height={TAG_H} rx={TAG_H / 2} fill={fill} />
            <path d={arrow} fill={fill} />
            <text
              x={(rect.left + rect.right) / 2}
              y={rect.top + TAG_H / 2}
              dy="0.35em"
              textAnchor="middle"
              className="tabular"
              style={{ font: TAG_FONT }}
              fill={active ? "var(--card)" : "var(--foreground)"}
            >
              {text}
            </text>
          </g>
        );
      })}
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
      (data?.meses ?? MONTH_NAMES.map((_, i) => ({ mes: i + 1, count: 0, valorTotal: 0 }))).map(m => ({
        mes: m.mes,
        name: MONTH_NAMES[m.mes - 1],
        total: metric === "quantidade" ? m.count : m.valorTotal,
      })),
    [data, metric]
  );
  const resumo = metric === "quantidade" ? data?.total ?? 0 : data?.valorTotal ?? 0;

  const anos = data?.anos ?? [currentYear];
  const highlight = year === currentYear ? currentMonth : null;
  const shownYear = data?.year ?? year;

  return (
    <Card className={cn("gap-0 py-0", className)}>
      <div className="flex items-start justify-between gap-3 px-6 pt-6 pb-2">
        <div className="min-w-0">
          <SectionLabel>Visão anual</SectionLabel>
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
            Soma do Valor do Serviço dos eventos de cada mês (orçamentos não entram).
          </p>
        )}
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
            {/* key = ano + métrica: ao trocar, a linha é desenhada de novo */}
            <AreaChart
              key={`${shownYear}-${metric}`}
              data={chartData}
              margin={{ top: TAGS_TOP_ROOM, right: 10, left: 0, bottom: 0 }}
            >
              <defs>
                <linearGradient id="agAnoFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--status-confirmado)" stopOpacity={0.32} />
                  <stop offset="100%" stopColor="var(--status-confirmado)" stopOpacity={0} />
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
                cursor={{ stroke: "var(--status-confirmado)", strokeOpacity: 0.35, strokeDasharray: "3 4" }}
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
                stroke="var(--status-confirmado)"
                strokeWidth={2.5}
                fill="url(#agAnoFill)"
                dot={dotProps => <MonthDot key={dotProps.index} {...dotProps} highlight={highlight} />}
                activeDot={{ r: 6, fill: "var(--status-confirmado)", stroke: "var(--card)", strokeWidth: 2 }}
                isAnimationActive
                animationBegin={0}
                animationDuration={1400}
                animationEasing="ease-out"
              />
              {/* Depois da Area, para as etiquetas ficarem por cima da linha e dos pontos.
                  Passado como elemento (não função inline) para não remontar e repetir o fade a cada render. */}
              <Customized component={<ValueTags isValor={isValor} highlight={highlight} />} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}
