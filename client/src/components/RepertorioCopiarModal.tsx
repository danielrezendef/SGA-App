import { useState } from "react";
import { Calendar, CheckCircle2, Copy, Loader2, MapPin, Search } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { formatDateSafe } from "@shared/dateUtils";

type Props = {
  open: boolean;
  onClose: () => void;
  onSuccess: (targetAgendamentoId: number) => void;
  mode: "source" | "target";
  currentAgendamentoId: number;
  currentRepertorioId?: number;
};

export default function RepertorioCopiarModal(props: Props) {
  const [busca, setBusca] = useState("");
  const sources = trpc.repertorio.pesquisarFontes.useQuery(
    { busca, excluirAgendamentoId: props.currentAgendamentoId },
    { enabled: props.open && props.mode === "source" }
  );
  const targets = trpc.repertorio.pesquisarDestinos.useQuery(
    { busca, excluirAgendamentoId: props.currentAgendamentoId },
    { enabled: props.open && props.mode === "target" }
  );
  const copyMutation = trpc.repertorio.copiar.useMutation({
    onSuccess: (_data, variables) => {
      toast.success("Repertório copiado com sucesso!");
      props.onSuccess(variables.targetAgendamentoId);
      props.onClose();
    },
    onError: error => toast.error(error.message),
  });
  const items = props.mode === "source" ? sources.data : targets.data;
  const loading =
    props.mode === "source" ? sources.isLoading : targets.isLoading;

  return (
    <Dialog open={props.open} onOpenChange={value => !value && props.onClose()}>
      {/* sm:max-w-2xl: o Dialog base tem sm:max-w-lg. A coluna minmax(0,1fr) impede que um
          nome ou endereço longo alargue o modal (os textos são cortados com reticências). */}
      <DialogContent className="sm:max-w-2xl grid-cols-[minmax(0,1fr)] max-h-[calc(100dvh-1.5rem)] overflow-y-auto">
        <DialogHeader>
          {/* Espaço para o botão de fechar (X) não ficar por cima do título. */}
          <DialogTitle className="px-8 sm:pl-0">
            {props.mode === "source"
              ? "Copiar repertório existente"
              : "Copiar para outro agendamento"}
          </DialogTitle>
          <DialogDescription>
            {props.mode === "source"
              ? "Escolha qualquer repertório, inclusive de agendamentos concluídos. A cópia será independente e iniciará como rascunho."
              : "Selecione um agendamento sem repertório para receber uma cópia independente."}
          </DialogDescription>
        </DialogHeader>
        <div className="relative mt-2">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-muted-foreground" />
          <Input
            className="pl-9"
            value={busca}
            onChange={event => setBusca(event.target.value)}
            placeholder="Pesquisar casal, data ou local"
          />
        </div>
        {/* O Radix envolve a lista num "display: table", que cresce com o texto: força bloco. */}
        <ScrollArea className="h-[min(360px,42dvh)] min-w-0 pr-3 [&_[data-radix-scroll-area-viewport]>div]:!block">
          {loading ? (
            <div className="flex justify-center py-14">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
          ) : items?.length ? (
            <div className="space-y-2 py-2">
              {items.map(item => {
                const sourceRepertorioId =
                  props.mode === "source"
                    ? (item as unknown as { repertorioId: number }).repertorioId
                    : props.currentRepertorioId!;
                const targetId = item.agendamentoId;
                return (
                  <div
                    key={targetId}
                    className="flex min-w-0 flex-col sm:flex-row sm:items-center gap-3 rounded-[1.25rem] border border-border/70 bg-card p-4 transition-colors hover:bg-linen/60 dark:hover:bg-muted/40"
                  >
                    <div className="min-w-0 flex-1">
                      {/* No celular a etiqueta "Concluído" vai abaixo do nome, para não espremê-lo. */}
                      <div className="flex min-w-0 flex-col items-start gap-1 sm:flex-row sm:gap-2">
                        {/* Nome em até 2 linhas: é o que identifica o casal/evento. */}
                        <p className="min-w-0 font-medium leading-snug line-clamp-2 break-words">{item.descricao}</p>
                        {props.mode === "source" &&
                          "agendamentoStatus" in item &&
                          item.agendamentoStatus === "concluido" && (
                            <Badge variant="secondary" className="shrink-0 gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              Concluído
                            </Badge>
                          )}
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground mt-1">
                        <span className="flex shrink-0 items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {formatDateSafe(item.dataEvento, "dd/MM/yyyy")}
                        </span>
                        <span className="flex max-w-full items-center gap-1 min-w-0">
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{item.local}</span>
                        </span>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      className="shrink-0 whitespace-nowrap"
                      disabled={copyMutation.isPending}
                      onClick={() =>
                        copyMutation.mutate({
                          sourceRepertorioId,
                          targetAgendamentoId:
                            props.mode === "source"
                              ? props.currentAgendamentoId
                              : targetId,
                        })
                      }
                    >
                      {copyMutation.isPending ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <>
                          <Copy className="w-4 h-4 mr-2" />
                          Copiar
                        </>
                      )}
                    </Button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-14 text-muted-foreground">
              <Copy className="w-9 h-9 mx-auto mb-3 opacity-30" />
              <p>
                {props.mode === "source"
                  ? "Nenhum repertório finalizado ou com músicas disponível"
                  : "Nenhum resultado disponível"}
              </p>
            </div>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
