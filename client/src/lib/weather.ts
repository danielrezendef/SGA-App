// Clima atual pela localização do navegador.
// Dados: Open-Meteo (gratuito, sem chave). Nome da cidade: BigDataCloud
// (geocodificação reversa gratuita para uso no navegador). Nada vai para o
// servidor do SGA nem para o banco; o resultado fica em cache no navegador.
import { useCallback, useEffect, useState } from "react";

export type WeatherKind =
  | "clear"
  | "partly"
  | "cloudy"
  | "fog"
  | "drizzle"
  | "rain"
  | "snow"
  | "storm";

export type ForecastDay = {
  date: string; // AAAA-MM-DD
  max: number;
  min: number;
  code: number;
  kind: WeatherKind;
  label: string;
  rain: number; // % de chance de chuva
};

export type Weather = {
  temperature: number;
  apparent: number;
  humidity: number;
  wind: number;
  max: number;
  min: number;
  code: number;
  kind: WeatherKind;
  label: string;
  isDay: boolean;
  city: string;
  approximate: boolean;
  fetchedAt: number;
  /** Hoje + 6 dias. */
  forecast: ForecastDay[];
};

type Coords = { latitude: number; longitude: number; approximate: boolean };

/** Usada quando o usuário não libera a localização. */
const FALLBACK: Coords & { city: string } = {
  latitude: -23.5505,
  longitude: -46.6333,
  city: "São Paulo",
  approximate: true,
};

const CACHE_KEY = "sga-weather-cache-v2";
/** Com a tela aberta, o clima é buscado de novo a cada 5 minutos. */
const REFRESH_MS = 5 * 60 * 1000;

/** Códigos WMO → tipo de animação + descrição em português. */
export function describeWeather(code: number): { kind: WeatherKind; label: string } {
  if (code === 0) return { kind: "clear", label: "Céu limpo" };
  if (code === 1) return { kind: "partly", label: "Predomínio de sol" };
  if (code === 2) return { kind: "partly", label: "Parcialmente nublado" };
  if (code === 3) return { kind: "cloudy", label: "Nublado" };
  if (code === 45 || code === 48) return { kind: "fog", label: "Neblina" };
  if (code >= 51 && code <= 57) return { kind: "drizzle", label: "Garoa" };
  if (code === 61 || code === 80) return { kind: "rain", label: "Chuva fraca" };
  if (code === 63 || code === 81) return { kind: "rain", label: "Chuva" };
  if (code === 65 || code === 82) return { kind: "rain", label: "Chuva forte" };
  if (code === 66 || code === 67) return { kind: "rain", label: "Chuva congelante" };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { kind: "snow", label: "Neve" };
  if (code >= 95) return { kind: "storm", label: "Tempestade" };
  return { kind: "cloudy", label: "Nublado" };
}

function readCache(): Weather | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Weather;
    // O cache só serve para mostrar algo na hora; uma consulta nova sempre sai em seguida.
    return data?.forecast ? data : null;
  } catch {
    return null;
  }
}

function writeCache(data: Weather) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
  } catch {
    // sem armazenamento: só não guarda cache
  }
}

function getCoords(): Promise<Coords> {
  return new Promise(resolve => {
    if (!("geolocation" in navigator)) return resolve(FALLBACK);
    navigator.geolocation.getCurrentPosition(
      pos => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, approximate: false }),
      () => resolve(FALLBACK),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 30 * 60 * 1000 }
    );
  });
}

async function getCity(c: Coords): Promise<string> {
  if (c.approximate) return FALLBACK.city;
  try {
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${c.latitude}&longitude=${c.longitude}&localityLanguage=pt`
    );
    const json = await res.json();
    return json.city || json.locality || json.principalSubdivision || "Sua localização";
  } catch {
    return "Sua localização";
  }
}

async function fetchWeather(): Promise<Weather> {
  const c = await getCoords();
  const params = new URLSearchParams({
    latitude: String(c.latitude),
    longitude: String(c.longitude),
    current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,wind_speed_10m",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    timezone: "auto",
    forecast_days: "7",
  });
  const [res, city] = await Promise.all([
    fetch(`https://api.open-meteo.com/v1/forecast?${params}`),
    getCity(c),
  ]);
  if (!res.ok) throw new Error("Falha ao consultar o clima");
  const json = await res.json();
  const cur = json.current;
  const { kind, label } = describeWeather(cur.weather_code);
  const d = json.daily;
  const forecast: ForecastDay[] = (d.time as string[]).map((date, i) => ({
    date,
    max: Math.round(d.temperature_2m_max[i]),
    min: Math.round(d.temperature_2m_min[i]),
    code: d.weather_code[i],
    rain: Math.round(d.precipitation_probability_max?.[i] ?? 0),
    ...describeWeather(d.weather_code[i]),
  }));
  return {
    temperature: Math.round(cur.temperature_2m),
    apparent: Math.round(cur.apparent_temperature),
    humidity: Math.round(cur.relative_humidity_2m),
    wind: Math.round(cur.wind_speed_10m),
    max: Math.round(json.daily.temperature_2m_max[0]),
    min: Math.round(json.daily.temperature_2m_min[0]),
    code: cur.weather_code,
    kind,
    label,
    isDay: cur.is_day === 1,
    city,
    approximate: c.approximate,
    fetchedAt: Date.now(),
    forecast,
  };
}

export function useWeather() {
  const [data, setData] = useState<Weather | null>(readCache);
  const [loading, setLoading] = useState(!data);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    // Com dados na tela, atualiza em segundo plano sem mostrar "Buscando…".
    setLoading(prev => prev || !readCache());
    setError(false);
    try {
      const w = await fetchWeather();
      writeCache(w);
      setData(w);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  // Busca ao abrir/recarregar o painel e depois a cada 5 minutos.
  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), REFRESH_MS);
    return () => window.clearInterval(id);
  }, [load]);

  return { data, loading, error, reload: load };
}
