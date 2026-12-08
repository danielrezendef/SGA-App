import { useEffect } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Check, CreditCard, Loader2, QrCode, Sparkles } from "lucide-react";
import { trpc } from "@/lib/trpc";
import PageHeader from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const brl = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);
const data = (d: string | Date | null | undefined) => (d ? format(new Date(d), "dd 'de' MMMM 'de' yyyy", { locale: ptBR }) : "—");

const PACOTES = [
  { plano: "trimestral", nome: "Trimestral", meses: 3 },
  { plano: "semestral", nome: "Semestral", meses: 6 },
  { plano: "anual", nome: "Anual", meses: 12 },
] as const;

const RECURSOS = [
  "Agendamentos e calendário sem limite",
  "Repertórios com PDF para os músicos",
  "Contratos e recibos automáticos",
  "Integração com o Google Agenda",
];

export default function Assinatura() {
  const utils = trpc.useUtils();
  const { data: s, isLoading } = trpc.assinatura.status.useQuery(undefined, { refetchOnWindowFocus: true });

  // Volta do Mercado Pago: o aviso de pagamento pode levar alguns segundos.
  useEffect(() => {
    const retorno = new URLSearchParams(window.location.search).get("retorno");
    if (!retorno) return;
    toast.info("Estamos confirmando seu pagamento com o Mercado Pago. Isso pode levar alguns instantes.");
    window.history.replaceState(null, "", "/assinatura");
    const timers = [5000, 15000, 30000].map(ms => window.setTimeout(() => utils.assinatura.status.invalidate(), ms));
    return () => timers.forEach(clearTimeout);
  }, [utils]);

  const irPara = (url: string) => window.location.assign(url);
  const onError = (e: { message: string }) => toast.error(e.message);
  const cartao = trpc.assinatura.assinarCartao.useMutation({ onSuccess: r => irPara(r.url), onError });
  const avulso = trpc.assinatura.pagarAvulso.useMutation({ onSuccess: r => irPara(r.url), onError });
  const cancelar = trpc.assinatura.cancelarCartao.useMutation({
    onSuccess: () => {
      toast.success("Renovação automática cancelada. Seu acesso continua até o fim do período pago.");
      utils.assinatura.status.invalidate();
    },
    onError,
  });
  const ocupado = cartao.isPending || avulso.isPending;

  if (isLoading || !s) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-10 w-56 rounded-2xl" />
        <Skeleton className="h-40 rounded-[1.75rem]" />
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-80 rounded-[1.75rem]" />
          <Skeleton className="h-80 rounded-[1.75rem]" />
        </div>
      </div>
    );
  }

  const { acesso } = s;
  const cartaoAtivo = s.temCartaoRecorrente && s.status === "ativa";

  const resumo = (() => {
    switch (acesso.situacao) {
      case "liberado":
        return { titulo: "Acesso liberado", texto: "A cobrança ainda não está ativa no sistema." };
      case "isenta":
        return { titulo: "Conta isenta", texto: "Sua conta não é cobrada." };
      case "teste":
        return { titulo: `Teste grátis: ${acesso.diasRestantes} dia(s) restante(s)`, texto: `Termina em ${data(acesso.ate)}.` };
      case "ativa":
        return {
          titulo: `Assinatura ${s.plano ?? "mensal"} ativa`,
          texto: cartaoAtivo
            ? `Renova automaticamente no cartão. Período pago até ${data(acesso.ate)}.`
            : `Período pago até ${data(acesso.ate)}.`,
        };
      case "carencia":
        return {
          titulo: "Pagamento pendente",
          texto: `Seu período venceu. Você ainda pode usar normalmente até ${data(acesso.ate)}; depois a conta fica somente leitura.`,
        };
      default:
        return {
          titulo: "Assinatura vencida",
          texto: "Você ainda consulta seus dados, mas para criar e editar é preciso assinar.",
        };
    }
  })();
  const alerta = acesso.situacao === "carencia" || acesso.situacao === "somente_leitura";

  return (
    <div className="space-y-5 page-enter">
      <PageHeader title="Assinatura" />

      <Card className={cn("gap-3 p-6", alerta && "ring-1 ring-destructive/30")}>
        <p className={cn("font-display text-xl font-semibold", alerta && "text-destructive")}>{resumo.titulo}</p>
        <p className="text-sm text-muted-foreground">{resumo.texto}</p>
        {cartaoAtivo && (
          <div>
            <Button
              variant="outline"
              size="sm"
              disabled={cancelar.isPending}
              onClick={() => {
                if (window.confirm("Cancelar a renovação automática no cartão? Seu acesso continua até o fim do período já pago.")) {
                  cancelar.mutate();
                }
              }}
            >
              {cancelar.isPending && <Loader2 className="size-4 animate-spin" />}
              Cancelar renovação automática
            </Button>
          </div>
        )}
      </Card>

      {!s.pagamentosConfigurados && s.cobrancaAtiva && (
        <p className="text-sm text-destructive">Pagamentos ainda não configurados. Fale com o suporte.</p>
      )}

      {acesso.situacao !== "isenta" && (
        <>
          <Card className="gap-3 p-6">
            <p className="eyebrow">Todos os planos incluem</p>
            <Recursos />
          </Card>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {/* Mensal: cartão recorrente ou Pix mês a mês */}
            <Card className="gap-5 p-6">
              <CabecalhoPlano nome="Mensal" preco={s.precos.mensal} meses={1} precoMensal={s.precos.mensal} />
              <div className="mt-auto space-y-2">
                <Button
                  className="w-full"
                  disabled={ocupado || !s.pagamentosConfigurados || cartaoAtivo}
                  onClick={() => cartao.mutate()}
                >
                  {cartao.isPending ? <Loader2 className="size-4 animate-spin" /> : <CreditCard className="size-4" />}
                  {cartaoAtivo ? "Renovação automática ativa" : "Cartão (renova sozinho)"}
                </Button>
                <Button
                  variant="outline"
                  className="w-full"
                  disabled={ocupado || !s.pagamentosConfigurados}
                  onClick={() => avulso.mutate({ plano: "mensal" })}
                >
                  {avulso.isPending && avulso.variables?.plano === "mensal" ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <QrCode className="size-4" />
                  )}
                  Pagar 1 mês no Pix
                </Button>
              </div>
            </Card>

            {PACOTES.map(({ plano, nome, meses }) => (
              <Card key={plano} className={cn("gap-5 p-6", plano === "anual" && "ring-1 ring-terracotta/40")}>
                <CabecalhoPlano
                  nome={nome}
                  preco={s.precos[plano]}
                  meses={meses}
                  precoMensal={s.precos.mensal}
                  destaque={plano === "anual"}
                />
                <div className="mt-auto space-y-2">
                  <Button
                    className="w-full"
                    variant={plano === "anual" ? "default" : "outline"}
                    disabled={ocupado || !s.pagamentosConfigurados}
                    onClick={() => avulso.mutate({ plano })}
                  >
                    {avulso.isPending && avulso.variables?.plano === plano && <Loader2 className="size-4 animate-spin" />}
                    Pagar {meses} meses
                  </Button>
                  <p className="text-center text-xs text-muted-foreground">Pix ou cartão, pagamento único.</p>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}

      <p className="text-xs text-muted-foreground">
        Pagamentos processados pelo Mercado Pago. Se você pagar durante o teste grátis, o período pago começa depois
        que o teste terminar.
      </p>
    </div>
  );
}

function CabecalhoPlano(props: { nome: string; preco: number; meses: number; precoMensal: number; destaque?: boolean }) {
  const { nome, preco, meses, precoMensal, destaque } = props;
  const economia = Math.max(0, precoMensal * meses - preco);
  return (
    <div>
      <div className="flex min-h-6 items-center justify-between gap-2">
        <p className="eyebrow">{nome}</p>
        {destaque && <span className="text-xs font-medium text-terracotta-deep dark:text-sand">Melhor preço</span>}
      </div>
      <p className="mt-2 text-3xl font-normal tabular">{brl(preco)}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {meses === 1 ? "por mês" : `${meses} meses · equivale a ${brl(preco / meses)}/mês`}
      </p>
      {economia > 0.005 && (
        <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-terracotta-mist px-2.5 py-0.5 text-xs font-medium text-terracotta-deep dark:bg-terracotta/25 dark:text-sand">
          <Sparkles className="size-3" /> Economize {brl(economia)}
        </span>
      )}
    </div>
  );
}

function Recursos() {
  return (
    <ul className="grid gap-2 text-sm sm:grid-cols-2">
      {RECURSOS.map(r => (
        <li key={r} className="flex items-start gap-2">
          <Check className="mt-0.5 size-4 shrink-0 text-terracotta-deep" />
          {r}
        </li>
      ))}
    </ul>
  );
}
