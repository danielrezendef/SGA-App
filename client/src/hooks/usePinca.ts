import { useRef, type TouchEvent } from "react";

const distancia = (e: TouchEvent) =>
  Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);

/**
 * Gesto de pinça: fechar os dedos afasta, abrir aproxima. Dispara uma vez por gesto.
 * O elemento precisa de `touch-action: pan-x pan-y` para o navegador não dar zoom na página.
 */
export function usePinca(aoAfastar: () => void, aoAproximar: () => void) {
  const inicio = useRef<number | null>(null);
  return {
    onTouchStart: (e: TouchEvent) => {
      inicio.current = e.touches.length === 2 ? distancia(e) : null;
    },
    onTouchMove: (e: TouchEvent) => {
      if (!inicio.current || e.touches.length !== 2) return;
      const escala = distancia(e) / inicio.current;
      if (escala > 0.75 && escala < 1.35) return;
      inicio.current = null;
      if (escala < 1) aoAfastar();
      else aoAproximar();
    },
    onTouchEnd: () => {
      inicio.current = null;
    },
    onTouchCancel: () => {
      inicio.current = null;
    },
  };
}
