// Peças de animação do painel: números que contam do zero, barras que enchem
// e a revelação por rolagem. Tudo que tem `data-reveal` só anima quando
// entra na tela; números, barras e gráficos esperam o bloco em que estão
// aparecer. Respeitam prefers-reduced-motion.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import "./animated.css";

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

const REVEAL_EVENT = "dash:reveal";
/** Atraso padrão entre um bloco e o primeiro item de dentro dele (ms). */
const CHILD_OFFSET_MS = 150;
/** Atraso padrão entre itens irmãos de dentro de um bloco (ms). */
const CHILD_STAGGER_MS = 120;

/** Momento (performance.now) em que a animação de entrada do elemento começa. */
function revealStartOf(el: Element): number | null {
  const at = (el as HTMLElement).dataset?.revealAt;
  return at ? Number(at) : null;
}

/**
 * true quando o objeto deve começar a animar: `delay` ms depois que o bloco
 * `data-reveal` mais próximo começa a aparecer. Fora de um bloco revelável,
 * conta a partir da montagem. Com `minVisible` (0–1), também espera que essa
 * fração do próprio objeto esteja na tela (ex.: gráfico só desenha quando
 * a maior parte dele está visível, não quando só a borda aparece).
 */
export function useRevealTrigger<T extends Element>(delay = 0, { minVisible = 0 }: { minVisible?: number } = {}) {
  const ref = useRef<T>(null);
  const [go, setGo] = useState(() => prefersReducedMotion());

  useEffect(() => {
    if (go) return;
    let timer = 0;
    let io: IntersectionObserver | null = null;
    const visibleEnough = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.height <= 0) return false;
      const shown = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
      return shown / r.height >= minVisible;
    };
    const start = (startAt: number) => {
      const wait = Math.max(0, startAt + delay - performance.now());
      timer = window.setTimeout(() => {
        // Se rolou para fora antes de começar, espera voltar para a tela.
        const el = ref.current;
        if (minVisible && el && !visibleEnough(el)) return schedule(performance.now() - delay);
        setGo(true);
      }, wait + 30);
    };
    function schedule(startAt: number) {
      const el = ref.current;
      if (!minVisible || !el || typeof IntersectionObserver === "undefined") return start(startAt);
      io = new IntersectionObserver(
        entries => {
          if (!entries.some(e => e.isIntersecting && e.intersectionRatio >= minVisible)) return;
          io?.disconnect();
          start(startAt);
        },
        { threshold: [minVisible] }
      );
      io.observe(el);
    }
    const cleanup = () => {
      window.clearTimeout(timer);
      io?.disconnect();
    };

    const host = ref.current?.closest("[data-reveal]");
    if (!host) {
      schedule(performance.now());
      return cleanup;
    }
    const known = revealStartOf(host);
    if (known != null) {
      schedule(known);
      return cleanup;
    }
    const onReveal = () => schedule(revealStartOf(host) ?? performance.now());
    host.addEventListener(REVEAL_EVENT, onReveal, { once: true });
    return () => {
      host.removeEventListener(REVEAL_EVENT, onReveal);
      cleanup();
    };
  }, [delay, minVisible, go]);

  return [ref, go] as const;
}

/** Valor que sobe de 0 (ou do valor anterior) até `target`, a partir de `start`. */
export function useCountUp(target: number, { duration = 1400, start = true } = {}) {
  const [value, setValue] = useState(() => (prefersReducedMotion() ? target : 0));
  const fromRef = useRef(value);

  useEffect(() => {
    if (prefersReducedMotion()) {
      setValue(target);
      fromRef.current = target;
      return;
    }
    if (!start) return;
    const from = fromRef.current;
    let raf = 0;
    let t0 = 0;
    const tick = (now: number) => {
      if (!t0) t0 = now;
      const t = Math.min(1, (now - t0) / duration);
      const next = from + (target - from) * easeOutCubic(t);
      setValue(next);
      fromRef.current = next;
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, start]);

  return value;
}

export function AnimatedNumber({
  value,
  delay,
  duration,
  format = v => String(Math.round(v)),
  className,
}: {
  value: number;
  /** Atraso (ms) contado a partir do momento em que o bloco aparece. */
  delay?: number;
  duration?: number;
  format?: (v: number) => string;
  className?: string;
}) {
  const [ref, go] = useRevealTrigger<HTMLSpanElement>(delay);
  const v = useCountUp(value, { duration, start: go });
  return (
    <span ref={ref} className={cn("tabular", className)}>
      {format(v)}
    </span>
  );
}

/** Barra de progresso que enche da esquerda para a direita quando o bloco aparece. */
export function GrowBar({
  pct,
  delay = 0,
  className,
  trackClassName,
}: {
  pct: number;
  delay?: number;
  className?: string;
  trackClassName?: string;
}) {
  const [ref, go] = useRevealTrigger<HTMLDivElement>(delay);
  return (
    <div ref={ref} className={cn("overflow-hidden rounded-full bg-stone dark:bg-muted", trackClassName)}>
      <div
        className={cn("dash-bar h-full rounded-full", className)}
        style={{ width: `${go ? Math.max(0, Math.min(100, pct)) : 0}%` }}
      />
    </div>
  );
}

/** Atraso da entrada no primeiro lote (abertura da página). */
export function enterStyle(delayMs: number): CSSProperties {
  return { "--d": `${delayMs}ms` } as CSSProperties;
}

/**
 * Revela os elementos com `data-reveal` dentro do container à medida que
 * entram na tela. Os de primeiro nível que aparecem juntos entram em cascata
 * (`stepMs`); no primeiro lote vale o atraso do próprio elemento (enterStyle).
 * Um `data-reveal` dentro de outro entra depois do bloco pai e sempre um
 * depois do outro, mesmo em rolagens diferentes — ajustável no pai com
 * `data-reveal-offset` e `data-reveal-stagger` (ms). Com `data-reveal-late`,
 * o elemento só é revelado quando já está bem dentro da tela.
 */
export function useScrollReveal<T extends HTMLElement>(
  deps: unknown[],
  { stepMs = 180, startMs = 0 }: { stepMs?: number; startMs?: number } = {}
) {
  const ref = useRef<T>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const items = Array.from(root.querySelectorAll<HTMLElement>("[data-reveal]:not([data-revealed])"));
    if (!items.length) return;

    const mark = (el: HTMLElement, startAt: number, now: number) => {
      el.style.setProperty("--d", `${Math.max(0, Math.round(startAt - now))}ms`);
      el.dataset.revealAt = String(startAt);
      el.dataset.revealed = "true";
      el.dispatchEvent(new CustomEvent(REVEAL_EVENT));
    };

    if (prefersReducedMotion() || typeof IntersectionObserver === "undefined") {
      const now = performance.now();
      items.forEach(el => mark(el, now, now));
      return;
    }

    let firstBatch = true;
    let cancelled = false;
    /** Início do último filho revelado de cada bloco (para entrarem um a um). */
    const lastChildStart = new WeakMap<HTMLElement, number>();
    const onEntries = (entries: IntersectionObserverEntry[]) => {
        const visible = entries
          .filter(e => e.isIntersecting)
          .map(e => e.target as HTMLElement)
          .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
        if (!visible.length) return;

        const isFirst = firstBatch;
        firstBatch = false;
        const now = performance.now();
        let topIndex = 0;

        const reveal = (el: HTMLElement): number => {
          const known = revealStartOf(el);
          if (known != null) return known;

          const parent = el.parentElement?.closest<HTMLElement>("[data-reveal]");
          let startAt: number;
          if (parent && root.contains(parent)) {
            // Dentro de outro bloco: espera o pai e entra em cascata com os irmãos.
            const parentStart = reveal(parent);
            const offset = Number(parent.dataset.revealOffset ?? CHILD_OFFSET_MS);
            const stagger = Number(parent.dataset.revealStagger ?? CHILD_STAGGER_MS);
            const last = lastChildStart.get(parent);
            startAt = Math.max(now, parentStart + offset, last != null ? last + stagger : -Infinity);
            lastChildStart.set(parent, startAt);
          } else {
            const own = isFirst ? parseFloat(el.style.getPropertyValue("--d")) : NaN;
            startAt = now + (Number.isFinite(own) ? own : (isFirst ? startMs : 0) + topIndex * stepMs);
            topIndex++;
          }
          mark(el, startAt, now);
          io.unobserve(el);
          lateIo.unobserve(el);
          return startAt;
        };

        visible.forEach(reveal);
    };
    const io = new IntersectionObserver(onEntries, { threshold: 0.15, rootMargin: "0px 0px -6% 0px" });
    // Itens "late" (ex.: linhas de lista) só entram quando já passaram do rodapé da tela.
    const lateIo = new IntersectionObserver(onEntries, { threshold: 0.5, rootMargin: "0px 0px -18% 0px" });
    // Só começa a observar depois que o layout assenta (fontes e um par de
    // quadros), para nada ser revelado numa posição que logo muda e acabar
    // animando fora da tela.
    let raf = 0;
    const begin = () => {
      if (cancelled) return;
      raf = requestAnimationFrame(() => {
        raf = requestAnimationFrame(() => {
          if (!cancelled) items.forEach(el => ("revealLate" in el.dataset ? lateIo : io).observe(el));
        });
      });
    };
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    if (fonts?.ready) fonts.ready.then(begin, begin);
    else begin();
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      io.disconnect();
      lateIo.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return ref;
}
