import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Check, CheckCircle2, CreditCard, Loader2, QrCode, Sparkles, Wallet } from "lucide-react";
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

/** Botões dos planos: mesma largura e altura em todos os cartões; o texto quebra em vez de vazar. */
const BOTAO_PLANO = "h-auto min-h-10 w-full whitespace-normal py-2 text-center leading-tight";

const RECURSOS = [
  "Agendamentos e calendário sem limite",
  "Repertórios com PDF para os músicos",
  "Contratos e recibos automáticos",
  "Integração com o Google Agenda",
];

/** Pagamento em andamento: guardado na sessão para sobreviver à ida e volta do Mercado Pago. */
type Espera = { referencia: string; inicio: number };
const ESPERA_KEY = "sga-assinatura-espera";
/** Por quanto tempo a tela fica conferindo o pagamento sozinha. */
const ESPERA_MAX_MS = 20 * 60 * 1000;

const referenciaPagamento = (s: { pagoAte?: string | Date | null; status?: string | null }) =>
  `${s.pagoAte ? new Date(s.pagoAte).toISOString() : ""}|${s.status ?? ""}`;

function lerEspera(): Espera | null {
  try {
    const raw = sessionStorage.getItem(ESPERA_KEY);
    const e = raw ? (JSON.parse(raw) as Espera) : null;
    return e && Date.now() - e.inicio < ESPERA_MAX_MS ? e : null;
  } catch {
    return null;
  }
}

function gravarEspera(e: Espera | null) {
  try {
    if (e) sessionStorage.setItem(ESPERA_KEY, JSON.stringify(e));
    else sessionStorage.removeItem(ESPERA_KEY);
  } catch {
    // armazenamento bloqueado: a espera vale só enquanto a tela estiver aberta
  }
}

export default function Assinatura() {
  const utils = trpc.useUtils();
  const [espera, setEspera] = useState<Espera | null>(() => lerEspera());
  const [confirmado, setConfirmado] = useState(false);
  /** Aba do checkout aberta por esta tela; fechada sozinha quando o pagamento é confirmado. */
  const abaCheckout = useRef<Window | null>(null);
  const { data: s, isLoading } = trpc.assinatura.status.useQuery(undefined, {
    refetchOnWindowFocus: true,
    // Enquanto espera o pagamento (Pix pode levar alguns minutos), confere a cada 4 s.
    refetchInterval: espera ? 4000 : false,
  });

  const encerrarEspera = useCallback(() => {
    gravarEspera(null);
    setEspera(null);
  }, []);

  // Volta do Mercado Pago (cartão aprovado redireciona para cá).
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).get("retorno")) return;
    window.history.replaceState(null, "", "/assinatura");
    if (!lerEspera()) {
      // Sem registro da ida (outra aba/aparelho): confere por um tempo mesmo assim.
      const e = { referencia: "", inicio: Date.now() };
      gravarEspera(e);
      setEspera(e);
    }
  }, []);

  // Detecta a confirmação: o período pago ou a situação mudou desde o início do pagamento.
  useEffect(() => {
    if (!espera || !s) return;
    const atual = referenciaPagamento(s);
    const mudou = espera.referencia ? atual !== espera.referencia : s.acesso.situacao === "ativa";
    if (mudou && s.acesso.situacao === "ativa") {
      encerrarEspera();
      setConfirmado(true);
      // Fecha a aba do Mercado Pago (o navegador permite porque foi esta tela que a abriu)
      // e traz o usuário de volta para cá.
      try {
        if (abaCheckout.current && !abaCheckout.current.closed) abaCheckout.current.close();
      } catch {
        // navegador não deixou fechar: o usuário fecha manualmente
      }
      abaCheckout.current = null;
      window.focus();
      toast.success("Pagamento confirmado! Sua assinatura está ativa.");
      return;
    }
    const restante = ESPERA_MAX_MS - (Date.now() - espera.inicio);
    if (restante <= 0) {
      encerrarEspera();
      return;
    }
    const t = window.setTimeout(encerrarEspera, restante);
    return () => window.clearTimeout(t);
  }, [espera, s, encerrarEspera]);

  /**
   * Abre o checkout do Mercado Pago em outra aba e deixa esta conferindo o
   * pagamento: no Pix o Mercado Pago não volta sozinho para o site. A aba é
   * aberta já no clique (antes da resposta do servidor) para não ser
   * bloqueada como pop-up; se o navegador bloquear mesmo assim, segue na
   * própria aba.
   */
  const iniciarPagamento = (criar: () => Promise<{ url: string }>) => {
    if (!s) return;
    const aba = window.open("", "_blank");
    criar()
      .then(({ url }) => {
        const e = { referencia: referenciaPagamento(s), inicio: Date.now() };
        gravarEspera(e);
        setConfirmado(false);
        if (aba && !aba.closed) {
          aba.opener = null;
          aba.location.href = url;
          abaCheckout.current = aba;
          setEspera(e);
        } else {
          window.location.assign(url);
        }
      })
      .catch(() => aba?.close());
  };

  const onError = (e: { message: string }) => toast.error(e.message);
  const cartao = trpc.assinatura.assinarCartao.useMutation({ onError });
  const avulso = trpc.assinatura.pagarAvulso.useMutation({ onError });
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

      {espera && (
        <Card className="gap-3 p-6 ring-1 ring-terracotta/40" role="status" aria-live="polite">
          <div className="flex items-start gap-3">
            <Loader2 className="mt-0.5 size-5 shrink-0 animate-spin text-terracotta-deep" />
            <div className="space-y-1">
              <p className="font-display text-lg font-semibold">Aguardando a confirmação do pagamento</p>
              <p className="text-sm text-muted-foreground">
                Conclua o pagamento na aba do Mercado Pago. Assim que ele for confirmado, aquela aba fecha sozinha e
                esta tela é atualizada.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pl-8">
            <Button size="sm" variant="outline" onClick={() => utils.assinatura.status.invalidate()}>
              Já paguei, verificar agora
            </Button>
            <Button size="sm" variant="ghost" onClick={encerrarEspera}>
              Parar de aguardar
            </Button>
          </div>
        </Card>
      )}

      {confirmado && !espera && (
        <Card className="gap-2 p-6 ring-1 ring-emerald-600/30" role="status">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" />
            <div className="space-y-1">
              <p className="font-display text-lg font-semibold">Pagamento confirmado</p>
              <p className="text-sm text-muted-foreground">
                Obrigado! Sua assinatura está ativa até {data(s.acesso.ate)}.
              </p>
            </div>
          </div>
        </Card>
      )}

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
                  className={BOTAO_PLANO}
                  disabled={ocupado || !s.pagamentosConfigurados || cartaoAtivo}
                  onClick={() => iniciarPagamento(() => cartao.mutateAsync())}
                >
                  {cartao.isPending ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : cartaoAtivo ? (
                    <Check className="size-4" />
                  ) : (
                    <CreditCard className="size-4" />
                  )}
                  {cartaoAtivo ? "Cartão ativo" : "Assinar no cartão"}
                </Button>
                <Button
                  variant="outline"
                  className={BOTAO_PLANO}
                  disabled={ocupado || !s.pagamentosConfigurados}
                  onClick={() => iniciarPagamento(() => avulso.mutateAsync({ plano: "mensal" }))}
                >
                  {avulso.isPending && avulso.variables?.plano === "mensal" ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <QrCode className="size-4" />
                  )}
                  Pagar no Pix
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
                    className={BOTAO_PLANO}
                    disabled={ocupado || !s.pagamentosConfigurados}
                    onClick={() => iniciarPagamento(() => avulso.mutateAsync({ plano }))}
                  >
                    {avulso.isPending && avulso.variables?.plano === plano ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Wallet className="size-4" />
                    )}
                    Pagar {meses} meses
                  </Button>
                  {/* Mesma altura do segundo botão do plano mensal, para os botões ficarem alinhados. */}
                  <p className="flex min-h-10 items-center justify-center text-center text-xs leading-tight text-muted-foreground">
                    Pix ou cartão, pagamento único
                  </p>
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
        {meses === 1 ? "por mês · no cartão, renova sozinho" :`${meses} meses · equivale a ${brl(preco / meses)}/mês`}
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
