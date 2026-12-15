import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, CreditCard, RotateCcw } from "lucide-react";
import {
  FORMAS_PAGAMENTO,
  FORMA_PAGAMENTO_LABELS,
  PARCELAS_MAX,
  PARCELAS_MIN,
  centavosParaValor,
  descreverParcelamento,
  distribuirParcelas,
  erroParcelamento,
  formatarCentavos,
  lerParcelamento,
  paraCentavos,
} from "@shared/pagamento";
import { DOCUMENTO_MAX, documentoValido, formatarDocumento } from "@shared/documento";

const schema = z.object({
  nomeResponsavel: z.string().min(1, "Nome obrigatório"),
  cpf: z.string().max(DOCUMENTO_MAX).refine(documentoValido, "Informe um CPF ou CNPJ válido"),
  cep: z.string().optional(),
  rua: z.string().min(1, "Rua obrigatória"),
  numero: z.string().min(1, "Número obrigatório"),
  complemento: z.string().optional(),
  bairro: z.string().min(1, "Bairro obrigatório"),
  cidade: z.string().min(1, "Cidade obrigatória"),
  estado: z.string().min(2, "Estado obrigatório").max(2),
  valor: z.string().min(1, "Valor total obrigatório"),
  condicaoPagamento: z.string().optional(),
  formaPagamento: z.enum(FORMAS_PAGAMENTO),
}).superRefine((dados, ctx) => {
  // No parcelamento a condição é gerada pelas parcelas; nas demais formas é digitada.
  if (dados.formaPagamento !== "parcelamento" && !dados.condicaoPagamento?.trim()) {
    ctx.addIssue({ code: "custom", path: ["condicaoPagamento"], message: "Condição de pagamento obrigatória" });
  }
});

type FormData = z.infer<typeof schema>;

const QUANTIDADE_PADRAO = 2;

/** Só números e um separador decimal (vírgula vira ponto), com até 2 casas. */
function limparValor(valor: string): string {
  const [inteiro = "", ...decimais] = valor.replace(",", ".").replace(/[^\d.]/g, "").split(".");
  return decimais.length > 0 ? `${inteiro}.${decimais.join("").slice(0, 2)}` : inteiro;
}

type Props = {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  agendamentoId: number;
  cobranca?: any;
  agendamento?: any;
  onDownloadPDF?: () => void;
};

export default function CobrancaModal({ open, onClose, onSuccess, agendamentoId, cobranca, agendamento, onDownloadPDF }: Props) {
  const isEdit = !!cobranca;
  const [isSearchingCep, setIsSearchingCep] = useState(false);
  // Parcelamento: entrada + quantidade de parcelas; `ajustes` guarda as parcelas digitadas à mão
  // (as demais dividem o que falta para fechar o valor total).
  const [entrada, setEntrada] = useState("");
  const [quantidade, setQuantidade] = useState(QUANTIDADE_PADRAO);
  const [ajustes, setAjustes] = useState<Record<number, string>>({});
  const [mostrarErroParcelas, setMostrarErroParcelas] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  useEffect(() => {
    if (cobranca) {
      reset({
        nomeResponsavel: cobranca.nomeResponsavel || cobranca.responsavel,
        cpf: cobranca.cpf,
        cep: cobranca.cep || "",
        rua: cobranca.rua || "",
        numero: cobranca.numero || "",
        complemento: cobranca.complemento || "",
        bairro: cobranca.bairro || "",
        cidade: cobranca.cidade || "",
        estado: cobranca.estado || "",
        valor: cobranca.valor?.toString(),
        condicaoPagamento: cobranca.formaPagamento === "parcelamento" ? "" : cobranca.condicaoPagamento,
        formaPagamento: cobranca.formaPagamento,
      });
    } else {
      reset({
        formaPagamento: "pix",
        valor: agendamento?.valorServico?.toString() || "",
      });
    }
    // Parcelamento salvo: volta a entrada e a quantidade; parcelas que não batem com a divisão
    // automática ficam como ajustes manuais.
    const salvo = cobranca?.formaPagamento === "parcelamento" ? lerParcelamento(cobranca.parcelamento) : null;
    if (salvo) {
      const total = paraCentavos(cobranca.valor?.toString()) ?? 0;
      const automaticas = distribuirParcelas(total - salvo.entrada, salvo.parcelas.map(() => null));
      const manuais: Record<number, string> = {};
      salvo.parcelas.forEach((valor, i) => {
        if (valor !== automaticas[i]) manuais[i] = centavosParaValor(valor);
      });
      setEntrada(centavosParaValor(salvo.entrada));
      setQuantidade(salvo.parcelas.length);
      setAjustes(manuais);
    } else {
      setEntrada("");
      setQuantidade(QUANTIDADE_PADRAO);
      setAjustes({});
    }
    setMostrarErroParcelas(false);
  }, [cobranca, open, reset, agendamento]);

  const createMutation = trpc.cobrancas.create.useMutation({
    onSuccess: data => {
      if (data?.googleCalendarSync === "synced") {
        toast.success("Cobrança cadastrada e evento adicionado ao Google Agenda!");
      } else if (data?.googleCalendarSync === "failed") {
        toast.warning("Cobrança cadastrada, mas não foi possível sincronizar o Google Agenda.");
      } else {
        toast.success("Cobrança cadastrada! Status atualizado para Confirmado.");
      }
      onSuccess();
      onClose();
    },
    onError: (err) => toast.error(err.message),
  });

  const updateMutation = trpc.cobrancas.update.useMutation({
    onSuccess: () => {
      toast.success("Cobrança atualizada com sucesso!");
      onSuccess();
      onClose();
    },
    onError: (err) => toast.error(err.message),
  });

  const isPending = createMutation.isPending || updateMutation.isPending;
  const formaPagamento = watch("formaPagamento");
  const valorTotal = watch("valor");
  const parcelado = formaPagamento === "parcelamento";

  // Parcelas calculadas a cada mudança no valor total, na entrada, na quantidade ou num ajuste.
  const plano = useMemo(() => {
    const total = paraCentavos(valorTotal);
    const entradaC = paraCentavos(entrada);
    const fixas = Array.from({ length: quantidade }, (_, i) =>
      ajustes[i] !== undefined ? paraCentavos(ajustes[i]) ?? 0 : null
    );
    const podeCalcular = total !== null && entradaC !== null && total > entradaC;
    // Ajustes que passam do total não deixam as outras parcelas negativas: ficam em zero e o
    // aviso diz quanto a soma passou.
    const automaticas = podeCalcular
      ? distribuirParcelas(total - entradaC, fixas).map((valor, i) => (fixas[i] === null ? Math.max(0, valor) : valor))
      : fixas.map(() => null);
    const parcelas = fixas.map((_, i) => (ajustes[i] !== undefined ? paraCentavos(ajustes[i]) : automaticas[i]));
    const erro = erroParcelamento(total, entradaC, parcelas);
    const soma = (entradaC ?? 0) + parcelas.reduce<number>((s, p) => s + (p ?? 0), 0);
    return {
      total,
      entrada: entradaC,
      automaticas,
      parcelas,
      soma,
      erro,
      condicao: erro ? "" : descreverParcelamento(entradaC as number, parcelas as number[]),
    };
  }, [valorTotal, entrada, quantidade, ajustes]);

  const mudarQuantidade = (nova: number) => {
    setQuantidade(nova);
    setAjustes(atual => Object.fromEntries(Object.entries(atual).filter(([i]) => Number(i) < nova)));
  };

  const onSubmit = (data: FormData) => {
    let payload: typeof data & { parcelamento: { entrada: string; parcelas: string[] } | null };
    if (data.formaPagamento === "parcelamento") {
      if (plano.erro) {
        setMostrarErroParcelas(true);
        return;
      }
      payload = {
        ...data,
        condicaoPagamento: plano.condicao,
        parcelamento: {
          entrada: centavosParaValor(plano.entrada as number),
          parcelas: (plano.parcelas as number[]).map(centavosParaValor),
        },
      };
    } else {
      payload = { ...data, parcelamento: null };
    }
    if (isEdit) {
      updateMutation.mutate({ agendamentoId, ...payload });
    } else {
      createMutation.mutate({ agendamentoId, ...payload });
    }
  };

  const handleCpfChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setValue("cpf", formatarDocumento(e.target.value));
  };

  const handleCepChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    let v = e.target.value.replace(/\D/g, "").slice(0, 8);
    if (v.length > 5) {
      v = v.replace(/(\d{5})(\d)/, "$1-$2");
    }
    setValue("cep", v);

    if (v.replace(/\D/g, "").length === 8) {
      searchCep(v.replace(/\D/g, ""));
    }
  };

  const searchCep = async (cep: string) => {
    setIsSearchingCep(true);
    try {
      const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const data = await response.json();
      
      if (data.erro) {
        toast.error("CEP não encontrado");
        return;
      }

      setValue("rua", data.logradouro || watch("rua"));
      setValue("bairro", data.bairro || watch("bairro"));
      setValue("cidade", data.localidade || watch("cidade"));
      setValue("estado", data.uf || watch("estado"));
      
      toast.success("Endereço preenchido via CEP");
    } catch (error) {
      toast.error("Erro ao buscar CEP");
    } finally {
      setIsSearchingCep(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-terracotta-mist text-terracotta-deep dark:bg-terracotta/25 dark:text-sand"><CreditCard className="w-4 h-4" strokeWidth={1.7} /></span>
            {isEdit ? "Editar cobrança" : "Fechar orçamento"}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Atualize os dados de cobrança do agendamento"
              : "Preencha os dados de cobrança para confirmar o agendamento."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 mt-2">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="nomeResponsavel">Nome Completo do Responsável *</Label>
              <Input id="nomeResponsavel" placeholder="Nome completo" {...register("nomeResponsavel")} />
              {errors.nomeResponsavel && <p className="text-xs text-destructive">{errors.nomeResponsavel.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cpf">CPF ou CNPJ *</Label>
              <Input
                id="cpf"
                placeholder="CPF ou CNPJ"
                maxLength={DOCUMENTO_MAX}
                autoCapitalize="characters"
                {...register("cpf")}
                onChange={handleCpfChange}
              />
              {errors.cpf && <p className="text-xs text-destructive">{errors.cpf.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cep">CEP (Opcional)</Label>
              <div className="relative">
                <Input
                  id="cep"
                  placeholder="00000-000"
                  {...register("cep")}
                  onChange={handleCepChange}
                />
                {isSearchingCep && (
                  <div className="absolute right-3 top-1/2 -translate-y-1/2">
                    <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="rua">Rua *</Label>
              <Input id="rua" placeholder="Rua / Logradouro" {...register("rua")} />
              {errors.rua && <p className="text-xs text-destructive">{errors.rua.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="numero">Número *</Label>
              <Input id="numero" placeholder="Nº" {...register("numero")} />
              {errors.numero && <p className="text-xs text-destructive">{errors.numero.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="complemento">Complemento</Label>
              <Input id="complemento" placeholder="Apto, Bloco, etc" {...register("complemento")} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="bairro">Bairro *</Label>
              <Input id="bairro" placeholder="Bairro" {...register("bairro")} />
              {errors.bairro && <p className="text-xs text-destructive">{errors.bairro.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cidade">Cidade *</Label>
              <Input id="cidade" placeholder="Cidade" {...register("cidade")} />
              {errors.cidade && <p className="text-xs text-destructive">{errors.cidade.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="estado">Estado (UF) *</Label>
              <Input id="estado" placeholder="UF" maxLength={2} {...register("estado")} onChange={(e) => setValue("estado", e.target.value.toUpperCase())} />
              {errors.estado && <p className="text-xs text-destructive">{errors.estado.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="valor">Valor Total *</Label>
              <Input
                id="valor"
                inputMode="decimal"
                placeholder="Ex: 3500.00"
                {...register("valor")}
                onInput={(event) => {
                  event.currentTarget.value = limparValor(event.currentTarget.value);
                }}
              />
              {errors.valor && <p className="text-xs text-destructive">{errors.valor.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label>Forma de Pagamento *</Label>
              <Select
                value={formaPagamento}
                onValueChange={(v) => setValue("formaPagamento", v as any)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione..." />
                </SelectTrigger>
                <SelectContent>
                  {FORMAS_PAGAMENTO.map(forma => (
                    <SelectItem key={forma} value={forma}>{FORMA_PAGAMENTO_LABELS[forma]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.formaPagamento && <p className="text-xs text-destructive">{errors.formaPagamento.message}</p>}
            </div>

            {parcelado ? (
              <>
                {/* Parcelamento: sempre entrada + N parcelas, somando o valor total. */}
                <div className="space-y-4 rounded-[1.25rem] border border-border/70 bg-card/60 p-4 md:col-span-2">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="entrada">Valor da Entrada *</Label>
                      <Input
                        id="entrada"
                        inputMode="decimal"
                        placeholder="Ex: 1000.00"
                        value={entrada}
                        onChange={(e) => setEntrada(limparValor(e.target.value))}
                        aria-invalid={mostrarErroParcelas && plano.erro?.includes("entrada") ? true : undefined}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Parcelas após a Entrada *</Label>
                      <Select value={String(quantidade)} onValueChange={(v) => mudarQuantidade(Number(v))}>
                        <SelectTrigger aria-label="Quantidade de parcelas após a entrada">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {Array.from({ length: PARCELAS_MAX - PARCELAS_MIN + 1 }, (_, i) => i + PARCELAS_MIN).map(n => (
                            <SelectItem key={n} value={String(n)}>
                              {n} {n === 1 ? "parcela" : "parcelas"}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <p className="eyebrow text-[0.62rem]">{quantidade + 1}x · entrada + {quantidade}</p>
                      {Object.keys(ajustes).length > 0 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 shrink-0 whitespace-nowrap px-2 text-xs"
                          onClick={() => setAjustes({})}
                          title="Dividir de novo o restante igualmente"
                        >
                          <RotateCcw className="size-3.5" /> Recalcular
                        </Button>
                      )}
                    </div>
                    <ul className="mt-2 divide-y divide-border/60">
                      <li className="flex min-h-11 items-center justify-between gap-3 py-1.5">
                        <span className="text-sm text-muted-foreground">Entrada</span>
                        <span className="text-sm font-medium tabular">
                          {plano.entrada !== null ? formatarCentavos(plano.entrada) : "—"}
                        </span>
                      </li>
                      {Array.from({ length: quantidade }, (_, i) => {
                        const automatica = plano.automaticas[i];
                        return (
                          <li key={i} className="flex min-h-11 items-center justify-between gap-3 py-1.5">
                            <Label htmlFor={`parcela-${i}`} className="font-normal text-muted-foreground whitespace-nowrap">
                              Parcela {i + 1}
                            </Label>
                            <Input
                              id={`parcela-${i}`}
                              inputMode="decimal"
                              className="h-9 w-32 text-right tabular sm:w-40"
                              placeholder="0.00"
                              value={ajustes[i] ?? (automatica !== null && automatica !== undefined ? centavosParaValor(automatica) : "")}
                              onChange={(e) => {
                                const valor = limparValor(e.target.value);
                                setAjustes(atual => ({ ...atual, [i]: valor }));
                              }}
                            />
                          </li>
                        );
                      })}
                    </ul>
                    <div className="mt-1 flex items-center justify-between gap-3 border-t border-border/70 pt-3">
                      <span className="text-sm font-medium">Total</span>
                      <span className="text-sm font-medium tabular">
                        {formatarCentavos(plano.soma)}
                        {plano.total !== null && plano.soma !== plano.total && (
                          <span className="text-muted-foreground"> de {formatarCentavos(plano.total)}</span>
                        )}
                      </span>
                    </div>
                    {plano.erro && (mostrarErroParcelas || plano.entrada !== null) && (
                      <p className="mt-2 text-xs text-destructive">{plano.erro}</p>
                    )}
                  </div>
                </div>

                {/* A condição de pagamento continua existindo: no parcelamento ela é preenchida sozinha. */}
                <div className="space-y-1.5 md:col-span-2">
                  <Label>Condição de Pagamento</Label>
                  <p className="min-h-10 rounded-xl border border-input bg-muted/40 px-3.5 py-2.5 text-sm break-words text-muted-foreground">
                    {plano.condicao || "Preenchida automaticamente a partir das parcelas"}
                  </p>
                </div>
              </>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="condicaoPagamento">Condição de Pagamento *</Label>
                <Input
                  id="condicaoPagamento"
                  placeholder="Ex: 50% entrada + 50% no dia"
                  {...register("condicaoPagamento")}
                />
                {errors.condicaoPagamento && <p className="text-xs text-destructive">{errors.condicaoPagamento.message}</p>}
              </div>
            )}
          </div>

          {/* Abaixo de 400px "Cancelar" + "Confirmar agendamento" não cabem lado a lado: empilha (Confirmar em cima). */}
          <div className="flex flex-col-reverse gap-3 pt-4 min-[400px]:flex-row min-[400px]:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? (
                <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> {isEdit ? "Salvando..." : "Confirmar..."}</>
              ) : (
                isEdit ? "Salvar alterações" : "Confirmar agendamento"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
