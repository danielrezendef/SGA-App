import { useEffect, useMemo, useState } from "react";
import { Loader2, RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { SectionLabel } from "@/components/PageHeader";
import ClausulasEditor from "@/components/contrato/ClausulasEditor";
import type { ClausulaContrato } from "@shared/contratoClausulas";
import { contratadaDoContrato, dadosContratoExemplo } from "@/lib/contratoPdf";

const iguais = (a: ClausulaContrato[], b: ClausulaContrato[]) => JSON.stringify(a) === JSON.stringify(b);

/** Modelo de cláusulas do contrato (página Contratos). Vale para os contratos gerados daqui em diante. */
export default function ModeloContratoCard({
  disabled,
  onAlteradoChange,
}: {
  disabled?: boolean;
  /** avisa quando há alterações não salvas (para marcar a aba) */
  onAlteradoChange?: (alterado: boolean) => void;
}) {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.contratos.clausulas.modelo.useQuery(undefined, { refetchOnWindowFocus: false });
  const [rascunho, setRascunho] = useState<ClausulaContrato[] | null>(null);
  const [confirmarRestaurar, setConfirmarRestaurar] = useState(false);
  // Pré-visualização: contratante e evento de exemplo; contratada com os dados cadastrados.
  const { data: contratoCadastrado } = trpc.contratos.get.useQuery(undefined, { refetchOnWindowFocus: false });
  const dadosPreview = useMemo(
    () => dadosContratoExemplo(contratoCadastrado ? contratadaDoContrato(contratoCadastrado) : undefined),
    [contratoCadastrado]
  );

  // Carrega o modelo salvo no rascunho (e recarrega depois de salvar/restaurar).
  useEffect(() => {
    if (data) setRascunho(data.clausulas);
  }, [data]);

  const aoSalvar = (novo: { clausulas: ClausulaContrato[]; personalizado: boolean }) => {
    utils.contratos.clausulas.modelo.setData(undefined, novo);
    setRascunho(novo.clausulas);
  };

  const salvar = trpc.contratos.clausulas.salvarModelo.useMutation({
    onSuccess: novo => {
      aoSalvar(novo);
      toast.success("Modelo do contrato salvo. Vale para os próximos contratos gerados.");
    },
    onError: e => toast.error(e.message || "Não foi possível salvar o modelo."),
  });
  const restaurar = trpc.contratos.clausulas.restaurarModelo.useMutation({
    onSuccess: novo => {
      aoSalvar(novo);
      setConfirmarRestaurar(false);
      toast.success("Modelo voltou às cláusulas padrão.");
    },
    onError: e => toast.error(e.message || "Não foi possível restaurar o padrão."),
  });

  const alterado = !!data && !!rascunho && !iguais(data.clausulas, rascunho);
  const ocupado = salvar.isPending || restaurar.isPending;

  useEffect(() => {
    onAlteradoChange?.(alterado);
  }, [alterado, onAlteradoChange]);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <SectionLabel>Cláusulas</SectionLabel>
            <CardTitle className="flex flex-wrap items-center gap-2 font-display text-xl font-semibold">
              Texto do contrato
              {data && (
                <Badge variant="outline" className="font-normal">
                  {data.personalizado ? "Personalizado" : "Padrão"}
                </Badge>
              )}
            </CardTitle>
            <CardDescription>
              Vale para os contratos gerados daqui em diante. Partes, data e assinaturas entram automaticamente.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            {data?.personalizado && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setConfirmarRestaurar(true)}
                disabled={disabled || ocupado}
              >
                <RotateCcw className="size-4" /> Restaurar padrão
              </Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading || !rascunho ? (
          <div className="flex justify-center py-8">
            <Loader2 className="size-5 animate-spin" />
          </div>
        ) : (
          <>
            <ClausulasEditor
              value={rascunho}
              onChange={setRascunho}
              dadosPreview={dadosPreview}
              disabled={disabled || ocupado}
            />
            {/* Barra de salvar fica presa no rodapé da tela enquanto houver alterações. */}
            {alterado && (
              <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-[1.25rem] border border-terracotta/30 bg-card/95 p-3 shadow-[var(--shadow-float)] backdrop-blur">
                <p className="text-sm text-muted-foreground">Alterações não salvas no modelo.</p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => data && setRascunho(data.clausulas)}
                    disabled={ocupado}
                  >
                    Descartar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => salvar.mutate({ clausulas: rascunho })}
                    disabled={disabled || ocupado}
                  >
                    {salvar.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                    Salvar modelo
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>

      <AlertDialog open={confirmarRestaurar} onOpenChange={setConfirmarRestaurar}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restaurar o modelo padrão?</AlertDialogTitle>
            <AlertDialogDescription>
              O modelo volta ao título e às 9 cláusulas originais e suas alterações no modelo são descartadas. Contratos já
              gerados e ajustes feitos em agendamentos específicos não mudam.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => restaurar.mutate()}>
              {restaurar.isPending && <Loader2 className="size-4 animate-spin" />} Restaurar padrão
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
