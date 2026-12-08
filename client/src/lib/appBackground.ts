// Fundo do aplicativo enviado pelo usuário. A imagem fica guardada só neste
// navegador, no IndexedDB (sem o limite de ~5 MB do localStorage) — nada vai
// para o servidor nem para o banco. Sem imagem enviada, vale o fundo padrão.
import { useEffect, useState } from "react";
import palmeiras from "@/assets/backgrounds/palmeiras.jpg";
// Arquivo original, servido sem recompressão.
import fundoPadrao from "@/assets/backgrounds/fundo-padrao.jpg";

/** Fundo usado quando o usuário não escolheu nenhuma imagem. */
export const DEFAULT_BACKGROUND = fundoPadrao;

/** Foto fixa do painel de login. */
export const LOGIN_PANEL_IMAGE = palmeiras;

/** Chaves antigas do localStorage (data URL); migradas para o IndexedDB. */
const LEGACY_KEYS = ["sga-app-background-upload", "sga-app-background"];
const CHANGE_EVENT = "sga-app-background-change";

const DB_NAME = "sga-app";
const DB_STORE = "app-background";
const DB_KEY = "current";

/** Maior lado da imagem guardada (px) e qualidade do JPEG quando é preciso reprocessar. */
const MAX_SIDE = 3840;
const QUALITY = 0.92;
/** Limite do arquivo original escolhido. */
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

/** Formatos guardados como vieram (sem recompressão) quando já cabem em MAX_SIDE. */
const KEEP_ORIGINAL_TYPES = ["image/jpeg", "image/webp", "image/avif"];

// ---------------------------------------------------------------------------
// IndexedDB

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(DB_STORE)) req.result.createObjectStore(DB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(DB_STORE, mode);
      const req = run(tx.objectStore(DB_STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

const dbGet = () => withStore<Blob | undefined>("readonly", s => s.get(DB_KEY) as IDBRequest<Blob | undefined>);
const dbPut = (blob: Blob) => withStore("readwrite", s => s.put(blob, DB_KEY));
const dbDelete = () => withStore("readwrite", s => s.delete(DB_KEY));

// ---------------------------------------------------------------------------
// Estado atual (object URL da imagem guardada)

let currentSrc: string | null = null;

/** Aplica o fundo no <html> via variável CSS usada por .app-backdrop. */
export function applyBackground(src: string | null) {
  const root = document.documentElement;
  if (src) root.style.setProperty("--app-bg-image", `url("${src}")`);
  else root.style.removeProperty("--app-bg-image");
}

function setCurrent(blob: Blob | null) {
  const previous = currentSrc;
  currentSrc = blob ? URL.createObjectURL(blob) : null;
  applyBackground(currentSrc ?? DEFAULT_BACKGROUND);
  window.dispatchEvent(new CustomEvent<string | null>(CHANGE_EVENT, { detail: currentSrc }));
  if (previous) URL.revokeObjectURL(previous);
}

function clearLegacy() {
  try {
    LEGACY_KEYS.forEach(k => localStorage.removeItem(k));
  } catch {
    // armazenamento bloqueado: nada a fazer
  }
}

/** Carrega o fundo guardado (e migra o antigo do localStorage, se houver). */
export async function initBackground(): Promise<void> {
  try {
    let blob = await dbGet();
    if (!blob) {
      let legacy: string | null = null;
      try {
        legacy = LEGACY_KEYS.map(k => localStorage.getItem(k)).find(Boolean) ?? null;
      } catch {
        legacy = null;
      }
      if (legacy) {
        blob = await (await fetch(legacy)).blob();
        await dbPut(blob);
        clearLegacy();
      }
    }
    if (blob) setCurrent(blob);
    else applyBackground(DEFAULT_BACKGROUND);
  } catch (err) {
    console.warn("[Fundo] Não foi possível carregar a imagem de fundo.", err);
    applyBackground(DEFAULT_BACKGROUND);
  }
}

// ---------------------------------------------------------------------------
// Envio

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Não foi possível ler esta imagem."));
    el.src = url;
  });
}

/**
 * Prepara a imagem para guardar. Se já cabe em MAX_SIDE e é JPEG/WebP/AVIF,
 * guarda o arquivo original, sem perda. Senão, reduz para no máximo MAX_SIDE
 * e salva como JPEG de alta qualidade.
 */
async function prepare(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const longest = Math.max(img.naturalWidth, img.naturalHeight);
    if (longest <= MAX_SIDE && KEEP_ORIGINAL_TYPES.includes(file.type)) return file;

    const scale = Math.min(1, MAX_SIDE / longest);
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Não foi possível processar esta imagem.");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#efe9e3"; // PNG com transparência ganha o fundo linho
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        b => (b ? resolve(b) : reject(new Error("Não foi possível processar esta imagem."))),
        "image/jpeg",
        QUALITY
      )
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Envia (prepara e guarda) uma nova imagem de fundo. */
export async function uploadBackground(file: File): Promise<void> {
  if (!file.type.startsWith("image/")) throw new Error("Escolha um arquivo de imagem.");
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("A imagem deve ter no máximo 15 MB.");
  const blob = await prepare(file);
  try {
    await dbPut(blob);
    clearLegacy();
  } catch {
    // Sem espaço ou armazenamento bloqueado: aplica só nesta sessão.
    setCurrent(blob);
    throw new Error("Não foi possível salvar no navegador; o fundo vale só até recarregar a página.");
  }
  setCurrent(blob);
}

export async function removeBackground() {
  clearLegacy();
  try {
    await dbDelete();
  } catch {
    // nada a fazer
  }
  setCurrent(null);
}

/** Imagem de fundo em uso agora (a enviada pelo usuário ou a padrão). */
export function currentBackgroundSrc(): string {
  return currentSrc ?? DEFAULT_BACKGROUND;
}

export function useAppBackground() {
  const [src, setSrc] = useState<string | null>(currentSrc);
  useEffect(() => {
    setSrc(currentSrc);
    const onChange = (e: Event) => setSrc((e as CustomEvent<string | null>).detail);
    window.addEventListener(CHANGE_EVENT, onChange);
    return () => window.removeEventListener(CHANGE_EVENT, onChange);
  }, []);
  return src;
}
