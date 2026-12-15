import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

/**
 * Cabeçalho padrão das telas internas: rótulo espaçado em caixa-alta,
 * título editorial em serifa e área de ações à direita.
 */
export default function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  leading,
  className,
  tituloLargo = false,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  leading?: ReactNode;
  className?: string;
  /** Título com controles junto: só divide a linha com as ações a partir de 896px. */
  tituloLargo?: boolean;
}) {
  // @container: título e ações só dividem a linha quando o PRÓPRIO cabeçalho tem largura
  // (@2xl = 672px). Pela largura da tela (sm) o menu lateral não era contado e, no tablet
  // de 10" em pé, o título era espremido até quebrar no meio da palavra ("Agendame/ntos").
  return (
    <div className={cn("@container", className)}>
    <div className={cn("flex flex-col gap-4", tituloLargo ? "@4xl:flex-row @4xl:items-center @4xl:justify-between" : "@2xl:flex-row @2xl:items-end @2xl:justify-between")}>
      <div className="flex min-w-0 items-start gap-3">
        {leading}
        <div className="min-w-0">
          {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
          <h1 className="display-title text-[1.85rem] text-foreground sm:text-[2.25rem] break-words">
            {title}
          </h1>
          {description && (
            <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>
          )}
        </div>
      </div>
      {actions && <div className={cn("flex flex-wrap items-center gap-2", tituloLargo ? "@4xl:shrink-0 @4xl:justify-end" : "@2xl:shrink-0 @2xl:justify-end")}>{actions}</div>}
    </div>
    </div>
  );
}

/** Título de seção dentro de cartões ("TODAY", "RAUMLUFT"). */
export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("eyebrow", className)}>{children}</p>;
}
