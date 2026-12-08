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
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  leading?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}>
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
      {actions && <div className="flex flex-wrap items-center gap-2 sm:justify-end">{actions}</div>}
    </div>
  );
}

/** Título de seção dentro de cartões ("TODAY", "RAUMLUFT"). */
export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("eyebrow", className)}>{children}</p>;
}
