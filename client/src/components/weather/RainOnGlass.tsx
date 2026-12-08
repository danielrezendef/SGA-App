// Gotas de chuva escorrendo no vidro do card do tempo.
// Canvas 2D: gotinhas paradas vão aparecendo; gotas maiores crescem ao juntar
// as vizinhas, escorrem em zigue-zague e deixam um rastro de gotinhas.
// Cada gota é desenhada com sombra, corpo translúcido, borda escura embaixo,
// brilho especular em cima e reflexo de luz no fundo (efeito de lente).
import { useEffect, useRef } from "react";

type Drop = {
  x: number;
  y: number;
  r: number;
  /** velocidade vertical (px/frame a 60fps) */
  vy: number;
  /** desvio lateral atual (zigue-zague) */
  vx: number;
  /** quanto tempo ainda fica parada antes de poder escorrer */
  stick: number;
  /** distância desde a última gotinha de rastro */
  trail: number;
  big: boolean;
  alive: boolean;
  /** opacidade de entrada (0 → 1) */
  a: number;
};

export type RainIntensity = "light" | "normal" | "storm";

const CONFIG: Record<RainIntensity, { small: number; bigEvery: number; maxBig: number; speed: number }> = {
  light: { small: 90, bigEvery: 70, maxBig: 6, speed: 0.75 },
  normal: { small: 150, bigEvery: 38, maxBig: 11, speed: 1 },
  storm: { small: 220, bigEvery: 18, maxBig: 18, speed: 1.45 },
};

const rand = (a: number, b: number) => a + Math.random() * (b - a);

function drawDrop(ctx: CanvasRenderingContext2D, d: Drop) {
  const moving = d.vy > 0.4;
  // Gota em movimento fica alongada (mais alta que larga).
  const rx = d.r * (moving ? 0.86 : 1);
  const ry = d.r * (moving ? 1.22 : 1);
  ctx.save();
  ctx.globalAlpha = d.a;
  ctx.translate(d.x, d.y);

  // 1) sombra projetada no vidro (levemente abaixo)
  ctx.beginPath();
  ctx.ellipse(0, ry * 0.18, rx * 1.02, ry * 1.02, 0, 0, Math.PI * 2);
  const sh = ctx.createRadialGradient(0, ry * 0.35, 0, 0, ry * 0.18, ry * 1.05);
  sh.addColorStop(0, "rgba(40, 28, 20, 0)");
  sh.addColorStop(0.75, "rgba(40, 28, 20, 0.05)");
  sh.addColorStop(1, "rgba(40, 28, 20, 0.22)");
  ctx.fillStyle = sh;
  ctx.fill();

  // 2) corpo: lente translúcida, mais clara no centro-baixo (luz atravessando)
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  const body = ctx.createRadialGradient(-rx * 0.15, ry * 0.25, rx * 0.1, 0, 0, Math.max(rx, ry));
  body.addColorStop(0, "rgba(255, 255, 255, 0.30)");
  body.addColorStop(0.55, "rgba(235, 240, 245, 0.12)");
  body.addColorStop(0.85, "rgba(120, 110, 100, 0.10)");
  body.addColorStop(1, "rgba(60, 45, 35, 0.30)");
  ctx.fillStyle = body;
  ctx.fill();

  // 3) borda escura concentrada embaixo (refração da borda)
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  const rim = ctx.createLinearGradient(0, -ry, 0, ry);
  rim.addColorStop(0, "rgba(0, 0, 0, 0)");
  rim.addColorStop(0.55, "rgba(0, 0, 0, 0)");
  rim.addColorStop(1, "rgba(50, 36, 28, 0.28)");
  ctx.fillStyle = rim;
  ctx.fill();

  if (d.r > 1.1) {
    // 4) brilho especular (janela de luz) no alto, à esquerda
    ctx.beginPath();
    ctx.ellipse(-rx * 0.32, -ry * 0.42, rx * 0.32, ry * 0.2, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    ctx.fill();
    // ponto de brilho menor
    ctx.beginPath();
    ctx.arc(rx * 0.28, -ry * 0.5, Math.max(0.4, d.r * 0.08), 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.6)";
    ctx.fill();
    // 5) reflexo de luz em meia-lua no fundo da gota (cáustica)
    ctx.beginPath();
    ctx.ellipse(rx * 0.08, ry * 0.52, rx * 0.55, ry * 0.22, 0, 0, Math.PI);
    ctx.fillStyle = "rgba(255, 255, 255, 0.32)";
    ctx.fill();
  } else {
    // gotinhas minúsculas: só um ponto de luz
    ctx.beginPath();
    ctx.arc(-rx * 0.3, -ry * 0.3, Math.max(0.35, d.r * 0.35), 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
    ctx.fill();
  }
  ctx.restore();
}

export default function RainOnGlass({ intensity = "normal" }: { intensity?: RainIntensity }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const cfg = CONFIG[intensity];
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let w = 0;
    let h = 0;
    let drops: Drop[] = [];
    let frame = 0;
    let raf = 0;
    let last = performance.now();

    const makeSmall = (x = rand(0, w), y = rand(0, h), r = rand(0.5, 2.2)): Drop => ({
      x, y, r, vy: 0, vx: 0, stick: Infinity, trail: 0, big: false, alive: true, a: reduced ? 1 : 0,
    });
    const makeBig = (): Drop => ({
      x: rand(4, w - 4), y: rand(-4, h * 0.55), r: rand(3, 6.5), vy: 0, vx: 0,
      stick: rand(20, 160), trail: 0, big: true, alive: true, a: reduced ? 1 : 0,
    });

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width;
      h = rect.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Começa com o vidro já molhado.
      const area = (w * h) / 60000;
      drops = Array.from({ length: Math.round(cfg.small * area) }, () => makeSmall());
      for (let i = 0; i < Math.round(cfg.maxBig * area * 0.6); i++) drops.push(makeBig());
      if (reduced) draw();
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      // pequenas primeiro, grandes por cima
      for (const d of drops) if (!d.big) drawDrop(ctx, d);
      for (const d of drops) if (d.big) drawDrop(ctx, d);
    };

    const step = (now: number) => {
      const dt = Math.min(3, (now - last) / 16.67); // normaliza para 60fps
      last = now;
      frame++;
      const area = (w * h) / 60000;
      const smallCount = drops.reduce((n, d) => n + (d.big ? 0 : 1), 0);
      const bigCount = drops.length - smallCount;

      // novas gotinhas caindo no vidro
      if (smallCount < cfg.small * area && Math.random() < 0.6 * dt) drops.push(makeSmall());
      // novas gotas grandes
      if (bigCount < cfg.maxBig * area && frame % Math.max(1, Math.round(cfg.bigEvery / dt)) === 0) drops.push(makeBig());

      for (const d of drops) {
        if (!d.alive) continue;
        if (d.a < 1) d.a = Math.min(1, d.a + 0.06 * dt);
        if (!d.big) continue;

        if (d.stick > 0) {
          d.stick -= dt;
          // parada, cresce devagar com a umidade
          d.r = Math.min(7.5, d.r + 0.004 * dt);
          continue;
        }
        // escorrendo: acelera conforme o tamanho, com atrito do vidro
        const target = (0.6 + d.r * 0.32) * cfg.speed;
        d.vy += (target - d.vy) * 0.05 * dt;
        // trava de vez em quando (o vidro não é liso)
        if (Math.random() < 0.012 * dt) d.vy *= 0.2;
        if (Math.random() < 0.06 * dt) d.vx = rand(-0.35, 0.35);
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.trail += d.vy * dt;
        // perde água deixando rastro de gotinhas
        if (d.trail > d.r * 1.6 && d.r > 2.4) {
          d.trail = 0;
          const tr = rand(0.6, Math.min(1.8, d.r * 0.35));
          drops.push(makeSmall(d.x + rand(-d.r * 0.3, d.r * 0.3), d.y - d.r * 1.2, tr));
          drops[drops.length - 1].a = 1;
          d.r -= tr * 0.12;
        }
        if (d.y - d.r > h + 4) d.alive = false;
      }

      // gota grande que passa absorve o que toca (e cresce)
      for (const d of drops) {
        if (!d.alive || !d.big || d.vy <= 0.2) continue;
        for (const o of drops) {
          if (o === d || !o.alive) continue;
          const dx = o.x - d.x;
          const dy = o.y - d.y;
          const rr = d.r + o.r * 0.8;
          if (dx * dx + dy * dy < rr * rr && o.y > d.y - d.r) {
            o.alive = false;
            d.r = Math.min(9, Math.sqrt(d.r * d.r + o.r * o.r * 0.6));
          }
        }
      }
      drops = drops.filter(d => d.alive);
      draw();
      raf = requestAnimationFrame(step);
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();
    if (!reduced) raf = requestAnimationFrame(step);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [intensity]);

  return (
    <div
      aria-hidden
      className="pointer-events-none overflow-hidden"
      style={{ position: "absolute", inset: 0, borderRadius: "inherit", zIndex: 3 }}
    >
      <canvas ref={canvasRef} className="block size-full" />
    </div>
  );
}
