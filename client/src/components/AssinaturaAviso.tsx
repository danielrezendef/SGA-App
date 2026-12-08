import { useLocation } from "wouter";
import { AlertTriangle, Clock } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Faixa no topo do app: fim do teste próximo, pagamento pendente ou conta somente leitura. */
export default function AssinaturaAviso() {
  const [location, navigate] = useLocation();
  const { data } = trpc.assinatura.status.useQuery(undefined, { staleTime: 5 * 60 * 1000, retry: false });
  if (!data || location.startsWith("/assinatura")) return null;

  const { situacao, diasRestantes } = data.acesso;
  let texto: string | null = null;
  let grave = false;
  if (situacao === "teste" && diasRestantes != null && diasRestantes <= 5) {
    texto = `Seu teste grátis termina em ${diasRestantes} dia(s).`;
  } else if (situacao === "carencia") {
    texto = `Pagamento pendente: sua conta fica somente leitura em ${diasRestantes} dia(s).`;
    grave = true;
  } else if (situacao === "somente_leitura") {
    texto = "Sua assinatura venceu. Você pode consultar seus dados, mas não criar nem editar.";
    grave = true;
  }
  if (!texto) return null;

  const Icone = grave ? AlertTriangle : Clock;
  return (
    <div
      className={cn(
        "mb-4 flex flex-col gap-3 rounded-[1.25rem] border px-4 py-3 text-sm sm:flex-row sm:items-center",
        grave
          ? "border-destructive/30 bg-destructive/8 text-destructive"
          : "border-terracotta/30 bg-terracotta-mist/60 text-terracotta-deep dark:bg-terracotta/15 dark:text-sand"
      )}
    >
      <Icone className="size-4 shrink-0" />
      <p className="flex-1 font-medium">{texto}</p>
      <Button size="sm" variant={grave ? "destructive" : "default"} onClick={() => navigate("/assinatura")}>
        {situacao === "teste" ? "Ver planos" : "Assinar agora"}
      </Button>
    </div>
  );
}
