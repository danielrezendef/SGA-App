// Gotas de chuva escorrendo no vidro do card do tempo.
// Canvas 2D: gotinhas paradas vão aparecendo; gotas maiores crescem ao juntar
// as vizinhas e escorrem como no vidro de verdade: travam, soltam, desaceleram,
// fazem curvas suaves e vão perdendo água até parar. Por onde passam fica um
// filete de água fino e translúcido, que seca aos poucos, e algumas gotinhas soltas.
// Cada gota tem contorno irregular (mais pesada embaixo; lágrima ao escorrer) e é desenhada
// como lente: sombra suave, borda grossa escura por dentro, brilho pequeno e afiado em cima
// e clarão de luz concentrada no fundo.
import { useEffect, useRef } from "react";

type PontoRastro = { x: number; y: number; w: number; t: number };
type Rastro = { pts: PontoRastro[]; ativo: boolean };

type Drop = {
  x: number;
  y: number;
  r: number;
  /** velocidade vertical (px/frame a 60fps) */
  vy: number;
  /** desvio lateral atual e o desvio para onde está indo (curvas suaves) */
  vx: number;
  vxAlvo: number;
  /** quanto tempo ainda fica parada antes de (voltar a) escorrer */
  stick: number;
  /** distância percorrida desde a última gotinha deixada e a próxima distância */
  trail: number;
  proxGotinha: number;
  big: boolean;
  alive: boolean;
  /** opacidade de entrada (0 → 1) */
  a: number;
  /** filete de água que esta gota está deixando */
  rastro: Rastro | null;
  /** contorno irregular próprio desta gota */
  forma: Forma;
};

/** Contorno de gota: deformações suaves (harmônicos) sobre um círculo. */
type Forma = { amp: number[]; fase: number[] };

export type RainIntensity = "light" | "normal" | "storm";

// Quantidades por 60.000px² de card.
const CONFIG: Record<RainIntensity, { small: number; bigEvery: number; maxBig: number; speed: number }> = {
  light: { small: 50, bigEvery: 95, maxBig: 4, speed: 0.8 },
  normal: { small: 85, bigEvery: 55, maxBig: 7, speed: 1 },
  storm: { small: 130, bigEvery: 28, maxBig: 11, speed: 1.35 },
};

/** Quanto tempo o filete de água leva para secar (ms). */
const VIDA_RASTRO = 5200;

const rand = (a: number, b: number) => a + Math.random() * (b - a);

function novaForma(irregular: number): Forma {
  // harmônicos 2..5: quanto maior o harmônico, menor a deformação (contorno suave)
  const amp: number[] = [];
  const fase: number[] = [];
  for (let k = 2; k <= 5; k++) {
    amp.push(rand(0.25, 1) * irregular / Math.pow(k - 1, 0.9));
    fase.push(rand(0, Math.PI * 2));
  }
  return { amp, fase };
}

/**
 * Contorno da gota em volta do centro: irregular, mais larga embaixo (peso da água) e, ao
 * escorrer, em forma de lágrima (frente redonda embaixo, cauda afinando para cima).
 */
function contorno(d: Drop, esticada: number): Path2D {
  const n = d.r < 1.3 ? 10 : 22;
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    let m = 1;
    for (let k = 0; k < d.forma.amp.length; k++) m += d.forma.amp[k] * Math.cos((k + 2) * t + d.forma.fase[k]);
    const sen = Math.sin(t); // > 0 = parte de baixo
    m *= 1 + (d.r < 1.3 ? 0.05 : 0.11) * sen;
    let x = Math.cos(t) * m;
    let y = sen * m;
    if (esticada > 0) {
      if (sen < 0) {
        const c = Math.pow(-sen, 1.6);
        y *= 1 + esticada * 1.7 * c;
        x *= 1 - esticada * 0.55 * c;
      } else {
        y *= 1 - esticada * 0.1;
        x *= 1 + esticada * 0.04;
      }
    }
    pts.push([x * d.r, y * d.r]);
  }
  // curva suave passando pelos pontos médios
  const p = new Path2D();
  const meio = (a: [number, number], b: [number, number]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const;
  const m0 = meio(pts[n - 1], pts[0]);
  p.moveTo(m0[0], m0[1]);
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = meio(a, pts[(i + 1) % n]);
    p.quadraticCurveTo(a[0], a[1], b[0], b[1]);
  }
  p.closePath();
  return p;
}

function drawDrop(ctx: CanvasRenderingContext2D, d: Drop) {
  const r = d.r;
  const esticada = d.big ? Math.min(1, d.vy / 2) : 0;
  const forma = contorno(d, esticada);
  ctx.save();
  ctx.globalAlpha = d.a;
  ctx.translate(d.x, d.y);

  // Gotículas: um pontinho de borda escura com um ponto de luz.
  if (r < 1.3) {
    ctx.fillStyle = "rgba(55, 40, 30, 0.17)";
    ctx.fill(forma);
    ctx.beginPath();
    ctx.arc(-r * 0.25, -r * 0.28, Math.max(0.28, r * 0.32), 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.6)";
    ctx.fill();
    ctx.restore();
    return;
  }

  // 1) sombra suave no vidro, um pouco abaixo e à direita
  ctx.save();
  ctx.translate(r * 0.08, r * 0.3);
  ctx.fillStyle = "rgba(40, 28, 20, 0.09)";
  ctx.fill(forma);
  ctx.restore();

  // 2) dentro da gota (recortado no contorno)
  ctx.save();
  ctx.clip(forma);
  // corpo: lente translúcida, um pouco mais clara no centro-baixo
  const corpo = ctx.createRadialGradient(0, r * 0.25, 0, 0, r * 0.1, r * 1.3);
  corpo.addColorStop(0, "rgba(255, 255, 255, 0.24)");
  corpo.addColorStop(0.6, "rgba(250, 248, 245, 0.07)");
  corpo.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = corpo;
  ctx.fill(forma);
  // borda grossa por dentro (a lente desvia a luz): clara em cima, escura embaixo
  const borda = ctx.createLinearGradient(0, -r * (1 + esticada * 1.5), 0, r);
  borda.addColorStop(0, "rgba(70, 52, 40, 0.10)");
  borda.addColorStop(0.5, "rgba(70, 52, 40, 0.16)");
  borda.addColorStop(1, "rgba(42, 30, 22, 0.45)");
  ctx.lineWidth = r * 0.75;
  ctx.strokeStyle = borda;
  ctx.stroke(forma);
  // clarão de luz concentrada no fundo da gota (cáustica)
  const caustica = ctx.createRadialGradient(r * 0.05, r * 0.5, 0, r * 0.05, r * 0.5, r * 0.6);
  caustica.addColorStop(0, "rgba(255, 255, 255, 0.42)");
  caustica.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = caustica;
  ctx.fillRect(-r, 0, r * 2, r * 1.2);
  ctx.restore();

  // 3) contorno fino
  ctx.lineWidth = 0.6;
  ctx.strokeStyle = "rgba(45, 32, 24, 0.2)";
  ctx.stroke(forma);

  // 4) brilho: pequeno e afiado no alto à esquerda (não uma bolha branca)
  const yb = -r * 0.42 * (1 + esticada * 0.6);
  ctx.beginPath();
  ctx.ellipse(-r * 0.32, yb, r * 0.19, r * 0.09, -0.75, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(r * 0.24, yb - r * 0.06, Math.max(0.3, r * 0.055), 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
  ctx.fill();
  ctx.restore();
}

/**
 * Filete de água: UMA faixa contínua e suave por onde a gota passou (mais fina que a gota),
 * sem contorno, que vai secando — some primeiro lá em cima, onde a água passou antes.
 */
function drawRastro(ctx: CanvasRenderingContext2D, rastro: Rastro, agora: number) {
  // só os pontos que ainda não secaram
  const pts = rastro.pts.filter(p => agora - p.t < VIDA_RASTRO);
  if (pts.length < 3) return;
  const a = pts[0];
  const b = pts[pts.length - 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 4) return;

  // quanto de água ainda há em cada ponto (1 = recém-passada, 0 = seca)
  const umidade = (p: PontoRastro) => {
    const k = 1 - (agora - p.t) / VIDA_RASTRO;
    return k * k * (3 - 2 * k);
  };
  // gradiente ao longo do filete, com a opacidade de cada trecho
  const gradiente = (rgb: string, alfa: number) => {
    const g = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
    const passos = 8;
    let ultimaPos = 0;
    for (let j = 0; j <= passos; j++) {
      const p = pts[Math.round((j / passos) * (pts.length - 1))];
      const pos = Math.min(1, Math.max(ultimaPos, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
      ultimaPos = pos;
      // pontas suaves: começa do nada em cima e encosta na gota embaixo
      const ponta = j === 0 ? 0 : 1;
      g.addColorStop(pos, `rgba(${rgb}, ${(alfa * umidade(p) * ponta).toFixed(3)})`);
    }
    return g;
  };

  // caminho suave pelos pontos médios
  const caminho = new Path2D();
  caminho.moveTo(a.x, a.y);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) / 2;
    const my = (pts[i].y + pts[i + 1].y) / 2;
    caminho.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
  }
  caminho.lineTo(b.x, b.y);

  const largura = pts.reduce((soma, p) => soma + p.w, 0) / pts.length;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // película de água: levemente mais clara que o vidro
  ctx.lineWidth = largura;
  ctx.strokeStyle = gradiente("255, 255, 255", 0.11);
  ctx.stroke(caminho);
  // sombra bem leve do lado de baixo/direita (a película tem espessura)
  ctx.translate(largura * 0.3, 0);
  ctx.lineWidth = Math.max(0.5, largura * 0.22);
  ctx.strokeStyle = gradiente("60, 45, 35", 0.07);
  ctx.stroke(caminho);
  // fio de brilho do lado da luz
  ctx.translate(-largura * 0.6, 0);
  ctx.lineWidth = Math.max(0.5, largura * 0.16);
  ctx.strokeStyle = gradiente("255, 255, 255", 0.2);
  ctx.stroke(caminho);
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
    let rastros: Rastro[] = [];
    let frame = 0;
    let raf = 0;
    let last = performance.now();

    // Tamanhos como no vidro de verdade: a maioria miúda, poucas maiores.
    const makeSmall = (x = rand(0, w), y = rand(0, h), r = 0.4 + Math.pow(Math.random(), 2.2) * 2): Drop => ({
      x, y, r, vy: 0, vx: 0, vxAlvo: 0, stick: Infinity, trail: 0, proxGotinha: 0,
      big: false, alive: true, a: reduced ? 1 : 0, rastro: null,
      forma: novaForma(r < 1.3 ? 0.16 : 0.12),
    });
    const makeBig = (): Drop => ({
      x: rand(4, w - 4), y: rand(-4, h * 0.55), r: 2.6 + Math.pow(Math.random(), 1.4) * 3, vy: 0, vx: 0, vxAlvo: 0,
      stick: rand(30, 220), trail: 0, proxGotinha: rand(12, 30),
      big: true, alive: true, a: reduced ? 1 : 0, rastro: null,
      forma: novaForma(0.09),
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
      rastros = [];
      if (reduced) draw(performance.now());
    };

    const draw = (agora: number) => {
      ctx.clearRect(0, 0, w, h);
      // filetes de água no fundo, gotinhas por cima, gotas grandes por último
      for (const r of rastros) drawRastro(ctx, r, agora);
      for (const d of drops) if (!d.big) drawDrop(ctx, d);
      for (const d of drops) if (d.big) drawDrop(ctx, d);
    };

    /** A gota para (por um tempo, ou de vez se ficou sem água) e o filete dela é encerrado. */
    const parar = (d: Drop, tempo: number) => {
      d.vy = 0;
      d.stick = tempo;
      if (d.rastro) d.rastro.ativo = false;
      d.rastro = null;
    };

    const step = (now: number) => {
      const dt = Math.min(3, (now - last) / 16.67); // normaliza para 60fps
      last = now;
      frame++;
      const area = (w * h) / 60000;
      const smallCount = drops.reduce((n, d) => n + (d.big ? 0 : 1), 0);
      const bigCount = drops.length - smallCount;

      // novas gotinhas caindo no vidro
      if (smallCount < cfg.small * area && Math.random() < 0.45 * dt) drops.push(makeSmall());
      // novas gotas grandes
      if (bigCount < cfg.maxBig * area && frame % Math.max(1, Math.round(cfg.bigEvery / dt)) === 0) drops.push(makeBig());

      for (const d of drops) {
        if (!d.alive) continue;
        if (d.a < 1) d.a = Math.min(1, d.a + 0.06 * dt);
        if (!d.big) continue;

        if (d.stick > 0) {
          d.stick -= dt;
          // parada, cresce devagar com a umidade
          d.r = Math.min(7, d.r + 0.003 * dt);
          continue;
        }

        // escorrendo: acelera conforme o tamanho; o vidro segura um pouco (atrito)
        const alvo = (0.25 + d.r * 0.24) * cfg.speed;
        d.vy += (alvo - d.vy) * 0.035 * dt;
        // trava de leve em imperfeições do vidro...
        if (Math.random() < 0.01 * dt) d.vy *= rand(0.15, 0.5);
        // ...e às vezes para um tempinho antes de soltar de novo
        if (Math.random() < 0.0035 * dt) {
          parar(d, rand(20, 110));
          continue;
        }

        // curvas suaves: muda de direção aos poucos; quanto mais rápida, mais reta
        if (Math.random() < 0.025 * dt) d.vxAlvo = rand(-0.3, 0.3);
        d.vx += (d.vxAlvo - d.vx) * 0.04 * dt;
        const passoX = d.vx * dt * (1 - Math.min(0.6, d.vy / 4));
        const passoY = d.vy * dt;
        d.x += passoX;
        d.y += passoY;

        // filete de água por onde passa
        if (!d.rastro) {
          d.rastro = { pts: [], ativo: true };
          rastros.push(d.rastro);
        }
        const ult = d.rastro.pts[d.rastro.pts.length - 1];
        const topo = d.y - d.r * 0.6;
        if (!ult || Math.hypot(d.x - ult.x, topo - ult.y) > 2.5) {
          d.rastro.pts.push({ x: d.x, y: topo, w: Math.max(0.8, d.r * rand(0.5, 0.65)), t: now });
        }

        // perde água no caminho: um pouco o tempo todo e de vez em quando uma gotinha
        d.r -= 0.0011 * passoY;
        d.trail += passoY;
        if (d.trail > d.proxGotinha && d.r > 2.6) {
          d.trail = 0;
          d.proxGotinha = rand(d.r * 3, d.r * 9);
          const tr = rand(0.5, Math.min(1.4, d.r * 0.26));
          const g = makeSmall(d.x + rand(-d.r * 0.25, d.r * 0.25), d.y - d.r * rand(1.3, 2), tr);
          g.a = 1;
          drops.push(g);
          d.r -= tr * 0.16;
        }

        // sem água suficiente: para de vez e vira uma gotinha parada
        if (d.r < 2.3) {
          parar(d, Infinity);
          d.big = false;
        }
        if (d.y - d.r > h + 4) {
          d.alive = false;
          if (d.rastro) d.rastro.ativo = false;
        }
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
            if (o.rastro) o.rastro.ativo = false;
            d.r = Math.min(8, Math.sqrt(d.r * d.r + o.r * o.r * 0.6));
          }
        }
      }
      drops = drops.filter(d => d.alive);

      // filetes secam: descarta pontos velhos e filetes vazios
      for (const r of rastros) {
        let i = 0;
        while (i < r.pts.length - 1 && now - r.pts[i].t > VIDA_RASTRO) i++;
        if (i > 0) r.pts.splice(0, i);
      }
      rastros = rastros.filter(r => r.ativo || (r.pts.length > 0 && now - r.pts[r.pts.length - 1].t < VIDA_RASTRO));

      draw(now);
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
