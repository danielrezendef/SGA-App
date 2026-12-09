import { cn } from "@/lib/utils";
import { useWeather, type ForecastDay, type WeatherKind } from "@/lib/weather";
import { Droplets, LocateFixed, MapPin, RotateCw, Thermometer, Wind } from "lucide-react";
import RainOnGlass, { type RainIntensity } from "./RainOnGlass";
import "./weather.css";

/** Gotas no vidro só com garoa, chuva ou tempestade. */
function rainIntensity(kind: WeatherKind | undefined): RainIntensity | null {
  if (kind === "drizzle") return "light";
  if (kind === "rain") return "normal";
  if (kind === "storm") return "storm";
  return null;
}

function Rain({ kind }: { kind: WeatherKind | undefined }) {
  const intensity = rainIntensity(kind);
  return intensity ? <RainOnGlass intensity={intensity} /> : null;
}

function Cloud({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <div className={cn("wx-cloud", className)} style={style}>
      <i />
      <i />
      <i />
      <i />
    </div>
  );
}

const DROPS = [16, 30, 44, 58, 72];
const FLAKES = [18, 34, 50, 66];

/** Ícone 3D animado conforme a condição do tempo. */
export function WeatherIcon({ kind, isDay, className }: { kind: WeatherKind; isDay: boolean; className?: string }) {
  const celestial = isDay ? (
    <div className="wx-sun" style={{ left: kind === "clear" ? "1.8rem" : "3.2rem", top: kind === "clear" ? "1.2rem" : "0.3rem" }} />
  ) : (
    <>
      <div className="wx-moon" style={{ left: kind === "clear" ? "2rem" : "3.4rem", top: kind === "clear" ? "1.3rem" : "0.4rem" }} />
      <span className="wx-star" style={{ left: "0.8rem", top: "1rem", animationDelay: "0s" }} />
      <span className="wx-star" style={{ left: "6.4rem", top: "0.6rem", animationDelay: "0.9s" }} />
      <span className="wx-star" style={{ left: "1.6rem", top: "4.4rem", animationDelay: "1.7s" }} />
    </>
  );

  const dark = kind === "storm";
  const mainCloud = { left: "0.9rem", top: kind === "partly" ? "2.1rem" : "1.4rem" } as const;

  return (
    <div className={cn("wx", className)} aria-hidden="true">
      {(kind === "clear" || kind === "partly") && celestial}

      {kind === "cloudy" && <Cloud className="wx-cloud--back" style={{ left: "2.6rem", top: "0.2rem" }} />}
      {(kind === "rain" || kind === "storm") && (
        <Cloud className={cn("wx-cloud--back", dark && "wx-cloud--dark")} style={{ left: "2.8rem", top: "0rem" }} />
      )}

      {kind !== "clear" && <Cloud className={cn(dark && "wx-cloud--dark")} style={mainCloud} />}

      {(kind === "rain" || kind === "storm" || kind === "drizzle") &&
        DROPS.slice(0, kind === "drizzle" ? 3 : 5).map((left, i) => (
          <span
            key={left}
            className="wx-drop"
            style={{
              left: `${left + 12}%`,
              animationDelay: `${i * 0.18}s`,
              animationDuration: kind === "drizzle" ? "1.3s" : "0.85s",
              height: kind === "drizzle" ? 8 : 12,
            }}
          />
        ))}

      {kind === "snow" &&
        FLAKES.map((left, i) => (
          <span key={left} className="wx-flake" style={{ left: `${left + 10}%`, animationDelay: `${i * 0.55}s` }} />
        ))}

      {kind === "storm" && (
        <svg className="wx-bolt" style={{ left: "3.2rem", top: "3.9rem" }} viewBox="0 0 24 36" fill="currentColor">
          <path d="M14 0 2 20h8l-4 16L22 12h-9l5-12z" />
        </svg>
      )}

      {kind === "fog" && (
        <>
          <span className="wx-fog" style={{ left: "1.2rem", top: "4.6rem", width: "5rem" }} />
          <span className="wx-fog" style={{ left: "2.2rem", top: "5.4rem", width: "4rem", animationDelay: "1.2s" }} />
        </>
      )}
    </div>
  );
}

/** Ícone reduzido para a versão compacta (o desenho base tem 7.5rem × 6.5rem). */
function SmallIcon({ kind, isDay }: { kind: WeatherKind; isDay: boolean }) {
  return (
    // Metade do ícone fica para fora, acima da borda do card (como no card grande).
    // Em card estreito (< 20rem) o ícone encolhe para sobrar espaço para o texto.
    <div className="relative h-12 w-[5rem] shrink-0 @max-[20rem]:h-10 @max-[20rem]:w-[4rem]">
      <WeatherIcon
        kind={kind}
        isDay={isDay}
        className="absolute -left-1 -top-[2.9rem] origin-top-left scale-[0.78] @max-[20rem]:-top-[2.35rem] @max-[20rem]:scale-[0.62]"
      />
    </div>
  );
}

/** Cores dos indicadores: máxima, mínima e umidade/chuva. */
const MAX_COLOR = "text-[#b23a2e]";
const MIN_COLOR = "text-[#2e6aa3]";
const HUMIDITY_COLOR = "text-[#6b7a2c]";

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** Previsão resumida: hoje + 6 dias. */
function ForecastRow({ days, today }: { days: ForecastDay[]; today: { kind: WeatherKind; label: string; isDay: boolean } }) {
  // "Hoje" mostra a mesma condição da linha de cima (agora), não o pior caso do dia.
  const week = days.slice(0, 7).map((d, i) => (i === 0 ? { ...d, kind: today.kind, label: today.label } : d));
  const maxAll = Math.max(...week.map(d => d.max));
  const minAll = Math.min(...week.map(d => d.min));
  const span = Math.max(1, maxAll - minAll);
  return (
    <div className="liquid-pill mt-3 grid grid-cols-7 gap-0.5 px-1.5 py-2">
      {week.map((d, i) => {
        const [y, m, dd] = d.date.split("-").map(Number);
        const wd = i === 0 ? "Hoje" : WEEKDAYS[new Date(y, m - 1, dd).getDay()];
        return (
          <div
            key={d.date}
            title={`${d.label} · máx ${d.max}° / mín ${d.min}°${d.rain ? ` · ${d.rain}% de chuva` : ""}`}
            className={cn(
              "flex flex-col items-center rounded-xl py-1 text-center transition-colors hover:bg-white/30",
              i === 0 && "bg-white/25"
            )}
          >
            <span className={cn("text-[0.66rem]", i === 0 ? "font-semibold text-foreground" : "text-muted-foreground")}>{wd}</span>
            <div className="relative my-0.5 h-7 w-9">
              <WeatherIcon kind={d.kind} isDay={i === 0 ? today.isDay : true} className="absolute left-0 top-0 origin-top-left scale-[0.3]" />
            </div>
            <span className={cn("text-xs font-medium tabular", MAX_COLOR)}>{d.max}°</span>
            {/* faixa de temperatura do dia em relação à semana */}
            <span className="my-0.5 h-1 w-6 overflow-hidden rounded-full bg-white/40">
              <span
                className="block h-full rounded-full bg-gradient-to-r from-[#2e6aa3] to-[#b23a2e]"
                style={{
                  marginLeft: `${((d.min - minAll) / span) * 100}%`,
                  width: `${Math.max(12, ((d.max - d.min) / span) * 100)}%`,
                }}
              />
            </span>
            <span className={cn("text-[0.66rem] tabular", MIN_COLOR)}>{d.min}°</span>
            {d.rain >= 30 && <span className={cn("text-[0.58rem] tabular", HUMIDITY_COLOR)}>{d.rain}%</span>}
          </div>
        );
      })}
    </div>
  );
}

/** Versão baixa, em uma linha: ícone, temperatura, condição/cidade e indicadores. */
function CompactWeather({ className }: { className?: string }) {
  const { data, error, reload } = useWeather();

  return (
    // @container: o layout responde à largura do PRÓPRIO card (que muda conforme o dashboard),
    // não à largura da tela.
    <div className={cn("liquid-glass @container px-4 pt-2.5 pb-3", className)}>
      <Rain kind={data?.kind} />
      <div className="flex items-center gap-3 @max-[20rem]:gap-2">
      {data ? (
        <>
          <SmallIcon kind={data.kind} isDay={data.isDay} />
          <p className="shrink-0 text-[2.4rem] font-normal leading-none tabular tracking-tight @max-[20rem]:text-[2rem]">
            {data.temperature}
            <span className="align-top text-xl">°</span>
          </p>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-sm font-medium" title={data.label}>{data.label}</p>
            <p className="flex min-w-0 items-center gap-1 text-xs text-foreground/75">
              <MapPin className="size-3 shrink-0 text-terracotta-deep" />
              <span className="truncate" title={data.city}>{data.city}</span>
              <span className="shrink-0 whitespace-nowrap tabular text-muted-foreground">
                · <span className={MAX_COLOR}>{data.max}°</span> / <span className={MIN_COLOR}>{data.min}°</span>
              </span>
            </p>
            {data.approximate && (
              <button
                type="button"
                onClick={() => void reload()}
                className="mt-0.5 flex max-w-full items-center gap-1 text-[0.68rem] text-muted-foreground hover:text-foreground"
                title="Usar minha localização"
              >
                <LocateFixed className="size-3 shrink-0" />
                <span className="truncate whitespace-nowrap">Usar minha localização</span>
              </button>
            )}
          </div>
          {/* Indicadores só quando o card tem espaço (≥ 30rem por dentro); abaixo disso ficam fora. */}
          <div className="liquid-pill hidden shrink-0 items-center gap-3 whitespace-nowrap px-3 py-2 text-xs tabular @[30rem]:flex">
            <span className="flex items-center gap-1" title="Sensação térmica">
              <Thermometer className="size-3.5 text-terracotta-deep" /> {data.apparent}°
            </span>
            <span className="flex items-center gap-1" title="Umidade">
              <Droplets className={cn("size-3.5", HUMIDITY_COLOR)} />
              <span className={HUMIDITY_COLOR}>{data.humidity}%</span>
            </span>
            <span className="flex items-center gap-1" title="Vento">
              <Wind className="size-3.5 text-terracotta-deep" /> {data.wind} km/h
            </span>
          </div>
        </>
      ) : (
        <>
          <SmallIcon kind="partly" isDay />
          {error ? (
            <button type="button" onClick={() => void reload()} className="flex items-center gap-1.5 text-sm text-terracotta-deep hover:underline">
              <RotateCw className="size-3.5" /> Não foi possível carregar o clima — tentar de novo
            </button>
          ) : (
            <p className="animate-pulse text-sm text-muted-foreground">Buscando o clima…</p>
          )}
        </>
      )}
      </div>
      {data?.forecast?.length ? <ForecastRow days={data.forecast} today={data} /> : null}
    </div>
  );
}

export default function WeatherCard({ className, compact }: { className?: string; compact?: boolean }) {
  if (compact) return <CompactWeather className={className} />;
  return <FullWeather className={className} />;
}

function FullWeather({ className }: { className?: string }) {
  const { data, loading, error, reload } = useWeather();

  return (
    <div className={cn("liquid-glass px-5 pb-5 pt-4", className)}>
      <Rain kind={data?.kind} />
      {data ? (
        <>
          <div className="flex items-start justify-between gap-3">
            <WeatherIcon kind={data.kind} isDay={data.isDay} className="-ml-2 -mt-14 shrink-0" />
            <div className="text-right">
              <p className="text-[3.4rem] font-normal leading-none tabular tracking-tight">
                {data.temperature}
                <span className="align-top text-3xl">°</span>
              </p>
              <p className="mt-1 text-sm font-medium">{data.label}</p>
            </div>
          </div>

          <div className="mt-2 flex items-center justify-between gap-2 text-sm text-foreground/80">
            <span className="flex min-w-0 items-center gap-1.5">
              <MapPin className="size-3.5 shrink-0 text-terracotta-deep" />
              <span className="truncate">{data.city}</span>
            </span>
            <span className="shrink-0 tabular text-muted-foreground">
              <span className={MAX_COLOR}>{data.max}°</span> / <span className={MIN_COLOR}>{data.min}°</span>
            </span>
          </div>

          <div className="liquid-pill mt-4 grid grid-cols-3 divide-x divide-white/40 py-2.5 text-center">
            <div className="px-1">
              <Thermometer className="mx-auto size-3.5 text-terracotta-deep" />
              <p className="mt-1 text-sm font-medium tabular">{data.apparent}°</p>
              <p className="text-[0.62rem] text-muted-foreground">Sensação</p>
            </div>
            <div className="px-1">
              <Droplets className="mx-auto size-3.5 text-terracotta-deep" />
              <p className={cn("mt-1 text-sm font-medium tabular", HUMIDITY_COLOR)}>{data.humidity}%</p>
              <p className="text-[0.62rem] text-muted-foreground">Umidade</p>
            </div>
            <div className="px-1">
              <Wind className="mx-auto size-3.5 text-terracotta-deep" />
              <p className="mt-1 text-sm font-medium tabular">{data.wind} km/h</p>
              <p className="text-[0.62rem] text-muted-foreground">Vento</p>
            </div>
          </div>

          {data.approximate && (
            <button
              type="button"
              onClick={() => void reload()}
              className="mt-3 flex w-full items-center justify-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              <LocateFixed className="size-3.5" />
              Localização padrão — permitir minha localização
            </button>
          )}
        </>
      ) : (
        <div className="flex items-center gap-4 py-2">
          <WeatherIcon kind="partly" isDay className="-ml-2 -mt-10 shrink-0 opacity-80" />
          <div className="min-w-0">
            {error ? (
              <>
                <p className="text-sm font-medium">Não foi possível carregar o clima.</p>
                <button
                  type="button"
                  onClick={() => void reload()}
                  className="mt-2 inline-flex items-center gap-1.5 text-xs text-terracotta-deep hover:underline"
                >
                  <RotateCw className="size-3.5" /> Tentar de novo
                </button>
              </>
            ) : (
              <p className={cn("text-sm text-muted-foreground", loading && "animate-pulse")}>Buscando o clima…</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
