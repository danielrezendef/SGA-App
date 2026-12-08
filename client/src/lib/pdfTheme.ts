// Paleta e fundo dos PDFs (Agenda, Repertório e Recibo), iguais aos da tela.
// As cores espelham o tema claro de index.css; o fundo é a mesma imagem do app
// com o mesmo véu claro (--app-bg-veil), já "assado" numa imagem leve.
import { currentBackgroundSrc } from "@/lib/appBackground";

export const PDF_COLORS = {
  /** --sga-linen (fundo da página sem imagem) */
  background: "#efe9e3",
  /** --sga-paper translúcido (cartões em "vidro", deixando o fundo aparecer) */
  card: "rgba(249, 246, 242, 0.74)",
  /** --border */
  border: "#e5dcd2",
  /** --sga-ink (texto principal) */
  text: "#2a2522",
  /** --sga-ink-soft (texto secundário) */
  secondary: "#554b45",
  /** --sga-terracotta (acento) */
  accent: "#bba68f",
  /** --sga-terracotta-deep (títulos, rótulos) */
  accentDeep: "#7a6752",
  /** --sga-terracotta-mist (preenchimentos suaves) */
  accentMist: "#ece3d8",
  /** --sga-sand (linhas de destaque) */
  sand: "#c9b9a8",
} as const;

/** Mesmas cores das etiquetas .status-* da tela (borda = cor a ~22%). */
export function pdfStatusColors(status: string) {
  switch (status) {
    case "orcamento":
      return { backgroundColor: "#e1ebf5", color: "#2e6aa3", borderColor: "#b9cde2" };
    case "confirmado":
      return { backgroundColor: "#e0eee3", color: "#3d7a4b", borderColor: "#bad1bf" };
    case "concluido":
      return { backgroundColor: "#ebe4dc", color: "#6f645c", borderColor: "#d0c6bd" };
    case "cancelado":
      return { backgroundColor: "#f6e4e1", color: "#9a4b40", borderColor: "#e2c1bb" };
    default:
      return { backgroundColor: PDF_COLORS.accentMist, color: PDF_COLORS.accentDeep, borderColor: PDF_COLORS.sand };
  }
}

/** Tamanho A4 em pontos. */
export const PDF_A4 = { width: 595.28, height: 841.89 } as const;

/** Véu claro sobre a foto, deixando o fundo bem esmaecido (mais que os 90% da tela). */
const VEIL = "rgba(244, 238, 232, 0.93)";
/** Resolução da imagem do fundo (~150 dpi em A4): leve e sem serrilhado. */
const BG_WIDTH = 1240;
const BG_HEIGHT = Math.round((BG_WIDTH * PDF_A4.height) / PDF_A4.width);

let cache: { src: string; data: string } | null = null;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Não foi possível ler a imagem de fundo."));
    el.src = url;
  });
}

/**
 * Desenha a foto na folha em pé. Uma foto horizontal recortada só no centro
 * perde o que aparece na tela larga (no fundo padrão, as árvores ficam nas
 * laterais e o meio é névoa). Então a foto ocupa a altura da folha e cada
 * metade da página mostra a sua borda da foto (esquerda e direita), unidas
 * por uma transição suave no meio.
 */
function drawFramed(ctx: CanvasRenderingContext2D, img: HTMLImageElement) {
  const scale = Math.max(BG_WIDTH / img.naturalWidth, BG_HEIGHT / img.naturalHeight);
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  const y = (BG_HEIGHT - h) / 2;
  if (w <= BG_WIDTH * 1.05) {
    ctx.drawImage(img, (BG_WIDTH - w) / 2, y, w, h);
    return;
  }
  // Lado direito da foto encostado na borda direita da folha.
  ctx.drawImage(img, BG_WIDTH - w, y, w, h);
  // Lado esquerdo da foto na metade esquerda, esmaecendo até o centro.
  const left = document.createElement("canvas");
  left.width = BG_WIDTH;
  left.height = BG_HEIGHT;
  const lctx = left.getContext("2d");
  if (!lctx) return;
  lctx.imageSmoothingEnabled = true;
  lctx.imageSmoothingQuality = "high";
  lctx.drawImage(img, 0, y, w, h);
  lctx.globalCompositeOperation = "destination-in";
  const fade = lctx.createLinearGradient(BG_WIDTH * 0.35, 0, BG_WIDTH * 0.65, 0);
  fade.addColorStop(0, "rgba(0,0,0,1)");
  fade.addColorStop(1, "rgba(0,0,0,0)");
  lctx.fillStyle = fade;
  lctx.fillRect(0, 0, BG_WIDTH, BG_HEIGHT);
  ctx.drawImage(left, 0, 0);
}

/**
 * Fundo suave da página do PDF: a imagem de fundo atual do app (a escolhida
 * pelo usuário ou a padrão), recortada em A4 como `background-size: cover` e
 * coberta pelo mesmo véu claro da tela. Retorna null se não for possível
 * gerar (o PDF então usa só a cor linho).
 */
export async function getPdfBackground(): Promise<string | null> {
  const src = currentBackgroundSrc();
  if (cache?.src === src) return cache.data;
  try {
    const img = await loadImage(src);
    const canvas = document.createElement("canvas");
    canvas.width = BG_WIDTH;
    canvas.height = BG_HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = PDF_COLORS.background;
    ctx.fillRect(0, 0, BG_WIDTH, BG_HEIGHT);
    drawFramed(ctx, img);
    ctx.fillStyle = VEIL;
    ctx.fillRect(0, 0, BG_WIDTH, BG_HEIGHT);
    const data = canvas.toDataURL("image/jpeg", 0.82);
    cache = { src, data };
    return data;
  } catch (error) {
    console.warn("[PDF] Fundo indisponível; usando a cor de fundo.", error);
    return null;
  }
}

/** Estilo da imagem de fundo: cobre a página inteira, atrás do conteúdo. */
export const pdfBackgroundStyle = {
  position: "absolute" as const,
  top: 0,
  left: 0,
  width: PDF_A4.width,
  height: PDF_A4.height,
};
