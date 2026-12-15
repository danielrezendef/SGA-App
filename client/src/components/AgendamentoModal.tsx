import { useEffect } from "react";
import { useFieldArray, useForm } from "react-hook-form";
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
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toISODateString } from "@shared/dateUtils";
import {
  EQUIPE_MAX_INSTRUMENTO,
  EQUIPE_MAX_MEMBROS,
  EQUIPE_MAX_MUSICO,
  type MembroEquipe,
} from "@shared/equipe";

const valorServicoSchema = z
  .string()
  .min(1, "Valor obrigatório")
  .regex(/^\d+(?:\.\d{1,2})?$/, "Informe somente números, com até 2 casas decimais");

const schema = z.object({
  descricao: z.string().min(1, "Descrição do evento obrigatória"),
  dataEvento: z.string().min(1, "Data obrigatória"),
  horario: z.string().min(1, "Horário obrigatório"),
  enderecoCerimonia: z.string().min(1, "Endereço obrigatório"),
  valorServico: valorServicoSchema,
  status: z.enum(["orcamento", "confirmado", "concluido"]).optional(),
  observacoes: z.string().optional(),
  // Equipe por instrumento. Linhas totalmente em branco são ignoradas ao salvar.
  equipe: z
    .array(z.object({ instrumento: z.string(), musico: z.string() }))
    .max(EQUIPE_MAX_MEMBROS)
    .superRefine((linhas, ctx) => {
      linhas.forEach((linha, indice) => {
        if (!linha.instrumento.trim() && linha.musico.trim()) {
          ctx.addIssue({ code: "custom", path: [indice, "instrumento"], message: "Informe o instrumento" });
        }
      });
    }),
});

type FormData = z.infer<typeof schema>;

type Props = {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  agendamento?: any;
  dataInicial?: Date | string;
};

function equipeParaFormulario(equipe: MembroEquipe[] | null | undefined): FormData["equipe"] {
  return (equipe ?? []).map(membro => ({ instrumento: membro.instrumento, musico: membro.musico ?? "" }));
}

function toDateInputValue(dataEvento: unknown): string {
  return toISODateString(dataEvento as any);
}

function sanitizeValorServico(value: string): string {
  const [inteiro = "", ...decimais] = value.replace(",", ".").replace(/[^\d.]/g, "").split(".");
  const decimal = decimais.join("").slice(0, 2);
  return decimais.length > 0 ? `${inteiro}.${decimal}` : inteiro;
}

export default function AgendamentoModal({ open, onClose, onSuccess, agendamento, dataInicial }: Props) {
  const isEdit = !!agendamento;

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      status: "orcamento",
      equipe: [],
    },
  });

  const equipe = useFieldArray({ control, name: "equipe" });

  useEffect(() => {
    if (agendamento) {
      reset({
        descricao: agendamento.descricao,
        dataEvento: toDateInputValue(agendamento.dataEvento),
        horario: agendamento.horario?.slice(0, 5) ?? "",
        enderecoCerimonia: agendamento.enderecoCerimonia,
        valorServico: agendamento.valorServico,
        status: agendamento.status,
        observacoes: agendamento.observacoes ?? "",
        equipe: equipeParaFormulario(agendamento.equipe),
      });
    } else {
      reset({ 
        status: "orcamento",
        dataEvento: dataInicial ? toDateInputValue(dataInicial) : "",
        equipe: [],
      });
    }
  }, [agendamento, dataInicial, open]);

  const createMutation = trpc.agendamentos.create.useMutation({
    onSuccess: () => {
      toast.success("Agendamento criado com sucesso!");
      onSuccess();
      onClose();
    },
    onError: (err) => toast.error(err.message),
  });

  const updateMutation = trpc.agendamentos.update.useMutation({
    onSuccess: () => {
      toast.success("Agendamento atualizado com sucesso!");
      onSuccess();
      onClose();
    },
    onError: (err) => toast.error(err.message),
  });

  const onSubmit = (data: FormData) => {
    if (isEdit) {
      updateMutation.mutate({ id: agendamento.id, ...data });
    } else {
      createMutation.mutate(data);
    }
  };

  const isPending = createMutation.isPending || updateMutation.isPending;
  const statusValue = watch("status");

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Editar agendamento" : "Novo agendamento"}</DialogTitle>
          <DialogDescription>
            {isEdit ? "Atualize os dados do agendamento" : "Preencha os dados para criar um novo agendamento"}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 mt-2">
          {/* Evento */}
          <div className="space-y-1.5">
            <Label htmlFor="descricao">Descrição do Evento *</Label>
            <Input id="descricao" placeholder="Ex: Casamento de Maria e João, Aniversário de 15 anos, etc." {...register("descricao")} />
            {errors.descricao && <p className="text-xs text-destructive">{errors.descricao.message}</p>}
          </div>

          {/* Data e Hora */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="dataEvento">Data do Evento *</Label>
              <Input id="dataEvento" type="date" {...register("dataEvento")} />
              {errors.dataEvento && <p className="text-xs text-destructive">{errors.dataEvento.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="horario">Horário *</Label>
              <Input id="horario" type="time" {...register("horario")} />
              {errors.horario && <p className="text-xs text-destructive">{errors.horario.message}</p>}
            </div>
          </div>

          {/* Endereço */}
          <div className="space-y-1.5">
            <Label htmlFor="enderecoCerimonia">Endereço da Cerimônia *</Label>
            <Input id="enderecoCerimonia" placeholder="Rua, número, bairro, cidade" {...register("enderecoCerimonia")} />
            {errors.enderecoCerimonia && <p className="text-xs text-destructive">{errors.enderecoCerimonia.message}</p>}
          </div>

          {/* Valor e Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="valorServico">Valor do Serviço *</Label>
              <Input
                id="valorServico"
                inputMode="decimal"
                placeholder="Ex: 3500.00"
                {...register("valorServico")}
                onInput={(event) => {
                  event.currentTarget.value = sanitizeValorServico(event.currentTarget.value);
                }}
              />
              {errors.valorServico && <p className="text-xs text-destructive">{errors.valorServico.message}</p>}
            </div>
            {isEdit && (
              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select
                  value={statusValue}
                  onValueChange={(v) => setValue("status", v as any)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="orcamento">Orçamento</SelectItem>
                    <SelectItem value="confirmado">Confirmado</SelectItem>
                    <SelectItem value="concluido">Concluído</SelectItem>
                  </SelectContent>
                </Select>
                {statusValue === "concluido" && (
                  <p className="text-xs text-muted-foreground">Depois de salvar como concluído, não dá mais para alterar.</p>
                )}
              </div>
            )}
          </div>

          {/* Equipe: instrumento + músico (opcional). Vazia, mostra só o botão de adicionar. */}
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <Label id="equipe-label">Equipe</Label>
              <span className="text-xs text-muted-foreground">Opcional</span>
            </div>
            {equipe.fields.length > 0 && (
              <ul className="space-y-2" aria-labelledby="equipe-label">
                {equipe.fields.map((field, indice) => {
                  const erroInstrumento = errors.equipe?.[indice]?.instrumento?.message;
                  return (
                    // No celular o instrumento fica em cima do músico, agrupados num cartão;
                    // a partir de sm ficam lado a lado, na mesma linha do botão de remover.
                    <li
                      key={field.id}
                      className="flex items-start gap-2 rounded-[1.25rem] border border-border/70 bg-card/60 p-2 sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0"
                    >
                      <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
                        <div className="min-w-0 space-y-1">
                          <Input
                            placeholder="Instrumento"
                            aria-label={`Instrumento ${indice + 1}`}
                            aria-invalid={erroInstrumento ? true : undefined}
                            maxLength={EQUIPE_MAX_INSTRUMENTO}
                            autoComplete="off"
                            {...register(`equipe.${indice}.instrumento`)}
                          />
                          {erroInstrumento && <p className="text-xs text-destructive">{erroInstrumento}</p>}
                        </div>
                        <Input
                          placeholder="Músico (opcional)"
                          aria-label={`Músico ${indice + 1}`}
                          maxLength={EQUIPE_MAX_MUSICO}
                          autoComplete="off"
                          {...register(`equipe.${indice}.musico`)}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => equipe.remove(indice)}
                        title="Remover"
                        aria-label={`Remover instrumento ${indice + 1}`}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full border-dashed whitespace-nowrap"
              onClick={() => equipe.append({ instrumento: "", musico: "" })}
              disabled={equipe.fields.length >= EQUIPE_MAX_MEMBROS}
            >
              <Plus className="size-4" /> Adicionar instrumento
            </Button>
          </div>

          {/* Observações */}
          <div className="space-y-1.5">
            <Label htmlFor="observacoes">Observações</Label>
            <Textarea
              id="observacoes"
              placeholder="Detalhes adicionais, preferências, informações importantes..."
              rows={3}
              {...register("observacoes")}
            />
          </div>

          {/* Abaixo de 360px os dois botões não cabem lado a lado: empilha (Salvar em cima). */}
          <div className="flex flex-col-reverse gap-3 pt-2 min-[360px]:flex-row min-[360px]:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? (
                <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> {isEdit ? "Salvando..." : "Criando..."}</>
              ) : (
                isEdit ? "Salvar alterações" : "Criar agendamento"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
