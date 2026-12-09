import { useEffect, useState } from "react";
import { Loader2, RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import ClausulasEditor from "@/components/contrato/ClausulasEditor";
import type { ClausulaContrato } from "@shared/contratoClausulas";
import type { DadosContratoPDF } from "@/lib/contratoPdf";

type Props = {
  agendamentoId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Dados reais do contrato deste agendamento (os mesmos do download). */
  dadosPreview: DadosContratoPDF;
  disabled?: boolean;
};

/**
 * Ajuste das cláusulas só deste agendamento. Ao salvar, o contrato dele passa a usar
 * esta cópia (mudanças futuras no modelo não o afetam).
 */
export default function AjusteClausulasDialog({ agendamentoId, open, onOpenChange, dadosPreview, disabled }: Props) {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.contratos.clausulas.doAgendamento.useQuery(
    { agendamentoId },
    { enabled: open, refetchOnWindowFocus: false }
  );
  const [rascunho, setRascunho] = useState<ClausulaContrato[] | null>(null);

  // Ao abrir (ou ao chegar o dado), começa do que está salvo para o evento.
  useEffect(() => {
    if (open && data) setRascunho(data.clausulas);
    if (!open) setRascunho(null);
  }, [open, data]);

  const salvar = trpc.contratos.clausulas.salvarDoAgendamento.useMutation({
    onSuccess: novo => {
      utils.contratos.clausulas.doAgendamento.setData({ agendamentoId }, novo);
      toast.success("Cláusulas deste contrato salvas.");
      onOpenChange(false);
    },
    onError: e => toast.error(e.message || "Não foi possível salvar as cláusulas."),
  });

  const recarregarDoModelo = async () => {
    try {
      const modelo = await utils.contratos.clausulas.modelo.fetch();
      setRascunho(modelo.clausulas);
      toast.info("Cláusulas do modelo carregadas. Salve para aplicar a este contrato.");
    } catch {
      toast.error("Não foi possível carregar o modelo.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-4 overflow-hidden sm:max-w-[min(48rem,calc(100%-2rem))]">
        <DialogHeader className="shrink-0 pr-8">
          <DialogTitle className="flex flex-wrap items-center gap-2 font-display text-xl">
            Cláusulas deste contrato
            {data && (
              <Badge variant="outline" className="font-normal">
                {data.origem === "agendamento" ? "Próprias deste evento" : "Usando o modelo"}
              </Badge>
            )}
          </DialogTitle>
          <DialogDescription>
            Ajustes feitos aqui valem só para este agendamento. A pré-visualização usa os dados reais do evento.
          </DialogDescription>
        </DialogHeader>

        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          {isLoading || !rascunho ? (
            <div className="flex justify-center py-10">
              <Loader2 className="size-5 animate-spin" />
            </div>
          ) : (
            <ClausulasEditor
              value={rascunho}
              onChange={setRascunho}
              dadosPreview={dadosPreview}
              classePreview="h-[calc(90dvh-24.5rem)] min-h-[280px] sm:h-[calc(90dvh-16rem)]"
              disabled={disabled || salvar.isPending}
            />
          )}
        </div>

        {/* Celular: Cancelar | Salvar lado a lado e "Recarregar" numa linha menor abaixo (sobra espaço para as cláusulas). */}
        <DialogFooter className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="order-last col-span-2 whitespace-nowrap text-muted-foreground sm:order-none"
            onClick={recarregarDoModelo}
            disabled={disabled || salvar.isPending || !rascunho}
          >
            <RotateCcw className="size-4" /> Recarregar do modelo
          </Button>
          <div className="col-span-2 grid grid-cols-2 gap-2 sm:flex">
            <Button
              type="button"
              variant="outline"
              className="whitespace-nowrap"
              onClick={() => onOpenChange(false)}
              disabled={salvar.isPending}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              className="whitespace-nowrap"
              onClick={() => rascunho && salvar.mutate({ agendamentoId, clausulas: rascunho })}
              disabled={disabled || salvar.isPending || !rascunho}
            >
              {salvar.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              <span className="sm:hidden">Salvar</span>
              <span className="hidden sm:inline">Salvar cláusulas</span>
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
