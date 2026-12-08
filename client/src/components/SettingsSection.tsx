import { useState, type ReactNode } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { Card, CardContent, CardDescription } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

/** Card de configuração recolhível: fechado mostra só o título; aberto, o conteúdo. */
export default function SettingsSection({
  icon: Icon,
  title,
  description,
  children,
  contentClassName,
  defaultOpen = false,
}: {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  contentClassName?: string;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible open={open} onOpenChange={setOpen} asChild>
      <Card className="mb-4 gap-0 py-0">
        <CollapsibleTrigger className="flex w-full items-center gap-3 rounded-[1.75rem] px-6 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-terracotta-mist text-terracotta-deep dark:bg-terracotta/25 dark:text-sand">
            <Icon className="h-4 w-4" strokeWidth={1.7} />
          </span>
          <span className="flex-1 font-display text-xl font-semibold">{title}</span>
          <ChevronDown
            className={cn("size-5 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")}
            strokeWidth={1.7}
          />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardContent className={cn("pb-6", contentClassName)}>
            {description && <CardDescription className="mb-5">{description}</CardDescription>}
            {children}
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
