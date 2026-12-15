import { useEffect, useRef, useState } from "react";
import { useLocation, useParams } from "wouter";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileMusic,
  FilePlus2,
  Loader2,
  Lock,
  MapPin,
  Music2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useDocumentLogo } from "@/hooks/useDocumentLogo";
import { getPdfBackground } from "@/lib/pdfTheme";
import { trpc } from "@/lib/trpc";
import { AGENDAMENTO_CONCLUIDO_MSG, agendamentoConcluido } from "@shared/agendamentoStatus";
import { formatDateSafe } from "@shared/dateUtils";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import RepertorioCopiarModal from "@/components/RepertorioCopiarModal";
import RepertorioMomentoModal from "@/components/RepertorioMomentoModal";
import RepertorioMusicaModal from "@/components/RepertorioMusicaModal";

const STATUS_LABELS: Record<string, string> = {
  RASCUNHO: "Rascunho",
  EM_DEFINICAO: "Em definição",
  FINALIZADO: "Finalizado",
};

type Confirmation = {
  title: string;
  description: string;
  action: () => void;
} | null;

export default function RepertorioAgendamento() {
  const { getLogo } = useDocumentLogo();
  const params = useParams<{ id: string }>();
  const agendamentoId = Number.parseInt(params.id ?? "", 10);
  const validId = Number.isFinite(agendamentoId) && agendamentoId > 0;
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const query = trpc.repertorio.porAgendamento.useQuery(
    { agendamentoId },
    { enabled: validId }
  );
  const [observacoes, setObservacoes] = useState("");
  const [momentoModal, setMomentoModal] = useState<{
    open: boolean;
    momento: any | null;
  }>({ open: false, momento: null });
  const [musicaModal, setMusicaModal] = useState<{
    open: boolean;
    momento: any | null;
    musica: any | null;
  }>({ open: false, momento: null, musica: null });
  const [copyMode, setCopyMode] = useState<"source" | "target" | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation>(null);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [showEmptyEditor, setShowEmptyEditor] = useState(false);
  const resetRequestedRef = useRef<number | null>(null);

  const refresh = () =>
    utils.repertorio.porAgendamento.invalidate({ agendamentoId });
  useEffect(
    () => setObservacoes(query.data?.repertorio?.observacoes ?? ""),
    [query.data?.repertorio?.observacoes]
  );

  const createModel = trpc.repertorio.criarModeloPadrao.useMutation({
    onSuccess: () => {
      toast.success("Repertório criado com o modelo padrão!");
      setShowEmptyEditor(true);
      refresh();
    },
    onError: error => toast.error(error.message),
  });
  const createEmpty = trpc.repertorio.criarVazio.useMutation({
    onSuccess: () => {
      toast.success("Repertório vazio criado!");
      setShowEmptyEditor(true);
      refresh();
    },
    onError: error => toast.error(error.message),
  });
  const resetEmpty = trpc.repertorio.limparSemMusicas.useMutation({
    onSuccess: result => {
      if (result.removido) refresh();
    },
    onError: error => toast.error(error.message),
  });
  const saveNotes = trpc.repertorio.atualizarObservacoes.useMutation({
    onSuccess: () => {
      toast.success("Observações salvas automaticamente!");
      refresh();
    },
    onError: error => toast.error(error.message),
  });
  const changeStatus = trpc.repertorio.alterarStatus.useMutation({
    onSuccess: () => {
      toast.success("Status do repertório atualizado!");
      refresh();
    },
    onError: error => toast.error(error.message),
  });
  const duplicateMoment = trpc.repertorio.duplicarMomento.useMutation({
    onSuccess: () => {
      toast.success("Momento duplicado!");
      refresh();
    },
    onError: error => toast.error(error.message),
  });
  const removeMoment = trpc.repertorio.removerMomento.useMutation({
    onSuccess: () => {
      toast.success("Momento removido!");
      refresh();
    },
    onError: error => toast.error(error.message),
  });
  const moveMoment = trpc.repertorio.moverMomento.useMutation({
    onSuccess: refresh,
    onError: error => toast.error(error.message),
  });
  const removeMusic = trpc.repertorio.removerMusica.useMutation({
    onSuccess: () => {
      toast.success("Música removida!");
      refresh();
    },
    onError: error => toast.error(error.message),
  });
  const moveMusic = trpc.repertorio.moverMusica.useMutation({
    onSuccess: refresh,
    onError: error => toast.error(error.message),
  });

  // Agendamento concluído: repertório só para consulta, PDF e cópia para outro evento.
  const concluido = agendamentoConcluido(query.data?.agendamento);
  const loadedRepertorio = query.data?.repertorio;
  const loadedHasMusic = Boolean(
    loadedRepertorio?.momentos.some(momento => momento.musicas.length > 0)
  );
  useEffect(() => {
    if (
      !validId ||
      concluido ||
      !loadedRepertorio ||
      loadedHasMusic ||
      showEmptyEditor ||
      resetRequestedRef.current === loadedRepertorio.id
    )
      return;

    resetRequestedRef.current = loadedRepertorio.id;
    resetEmpty.mutate({ agendamentoId });
  }, [
    agendamentoId,
    concluido,
    loadedHasMusic,
    loadedRepertorio,
    resetEmpty,
    showEmptyEditor,
    validId,
  ]);

  if (query.isLoading) return <LoadingState />;
  if (!validId || query.error || !query.data) {
    return (
      <div className="text-center py-16">
        <FileMusic className="w-12 h-12 text-muted-foreground/25 mx-auto mb-4" />
        <p className="font-medium">
          {query.error?.message || "Agendamento não encontrado"}
        </p>
        <Button
          variant="outline"
          className="mt-4"
          onClick={() => navigate("/agendamentos")}
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Voltar
        </Button>
      </div>
    );
  }

  const { agendamento, repertorio, tiposMomento } = query.data;
  const hasMusic = loadedHasMusic;
  if (!repertorio && concluido) {
    return (
      <div className="space-y-6 page-enter">
        <PageHeader
          agendamento={agendamento}
          onBack={() => navigate(`/agendamentos/${agendamentoId}`)}
        />
        <AvisoConcluido />
        <Card className="border-dashed shadow-none bg-linen/40 dark:bg-muted/20">
          <CardContent className="text-center py-12">
            <FileMusic className="w-10 h-10 text-sand mx-auto mb-3" strokeWidth={1.3} />
            <p className="font-display text-xl font-semibold">Este agendamento não possui repertório</p>
          </CardContent>
        </Card>
      </div>
    );
  }
  if (!repertorio || (!hasMusic && !showEmptyEditor && !concluido)) {
    const pending =
      createModel.isPending || createEmpty.isPending || resetEmpty.isPending;
    return (
      <div className="space-y-6 page-enter">
        <PageHeader
          agendamento={agendamento}
          onBack={() => navigate(`/agendamentos/${agendamentoId}`)}
        />
        <Card>
          <CardHeader className="text-center pb-2">
            <div className="w-16 h-16 rounded-full bg-terracotta-mist dark:bg-terracotta/25 flex items-center justify-center mx-auto mb-3">
              <FileMusic className="w-7 h-7 text-terracotta-deep dark:text-sand" strokeWidth={1.5} />
            </div>
            <CardTitle className="font-display text-2xl font-semibold">Este agendamento ainda não possui repertório</CardTitle>
            <CardDescription>
              Escolha como deseja começar. Todas as opções poderão ser editadas
              depois.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-5">
            <EmptyOption
              icon={<FilePlus2 />}
              title="Modelo padrão"
              description="Cria os nove momentos principais da cerimônia."
              disabled={pending}
              onClick={() => createModel.mutate({ agendamentoId })}
            />
            <EmptyOption
              icon={<Music2 />}
              title="Repertório vazio"
              description="Comece do zero e adicione somente os momentos necessários."
              disabled={pending}
              onClick={() => createEmpty.mutate({ agendamentoId })}
            />
            <EmptyOption
              icon={<Copy />}
              title="Copiar existente"
              description="Pesquise repertórios anteriores por casal, data ou local."
              disabled={pending}
              onClick={() => setCopyMode("source")}
            />
          </CardContent>
        </Card>
        <RepertorioCopiarModal
          open={copyMode === "source"}
          onClose={() => setCopyMode(null)}
          onSuccess={() => refresh()}
          mode="source"
          currentAgendamentoId={agendamentoId}
        />
      </div>
    );
  }

  const finalized = repertorio.status === "FINALIZADO";
  const somenteLeitura = finalized || concluido;
  const busy =
    duplicateMoment.isPending ||
    removeMoment.isPending ||
    moveMoment.isPending ||
    removeMusic.isPending ||
    moveMusic.isPending;

  const downloadPdf = async () => {
    try {
      setGeneratingPdf(true);
      const [{ preparePDFRepertorio }, { pdf }] = await Promise.all([
        import("@/components/PDFRepertorio"),
        import("@react-pdf/renderer"),
      ]);
      const blob = await pdf(
        await preparePDFRepertorio({
          agendamento,
          repertorio,
          logo: await getLogo(),
          background: await getPdfBackground(),
        })
      ).toBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const name = agendamento.descricao
        .trim()
        .replace(/^cerim[oô]nia\s+/i, "")
        .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "")
        .replace(/\s+/g, " ");
      link.href = url;
      link.download = `Repertorio ${name}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success("PDF do repertório gerado!");
    } catch (error) {
      console.error(error);
      toast.error("Não foi possível gerar o PDF do repertório.");
    } finally {
      setGeneratingPdf(false);
    }
  };

  return (
    <div className="space-y-5 page-enter">
      <PageHeader
        agendamento={agendamento}
        status={repertorio.status}
        onBack={() => navigate(`/agendamentos/${agendamentoId}`)}
      />
      {concluido && <AvisoConcluido />}
      <div className="flex flex-wrap gap-2">
        {!finalized ? (
          <>
            <Button
              size="sm"
              variant="secondary"
              disabled={concluido}
              onClick={() =>
                setConfirmation({
                  title: "Finalizar repertório?",
                  description:
                    "O repertório ficará em modo de visualização até ser reaberto.",
                  action: () =>
                    changeStatus.mutate({
                      repertorioId: repertorio.id,
                      status: "FINALIZADO",
                    }),
                })
              }
            >
              <CheckCircle2 className="w-4 h-4 mr-2" />
              Finalizar repertório
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            disabled={concluido}
            onClick={() =>
              setConfirmation({
                title: "Reabrir repertório?",
                description:
                  "O repertório voltará ao estado Em definição e poderá ser editado.",
                action: () =>
                  changeStatus.mutate({
                    repertorioId: repertorio.id,
                    status: "EM_DEFINICAO",
                  }),
              })
            }
          >
            <RotateCcw className="w-4 h-4 mr-2" />
            Reabrir repertório
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={downloadPdf}
          disabled={generatingPdf}
        >
          {generatingPdf ? (
            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
          ) : (
            <Download className="w-4 h-4 mr-2" />
          )}
          Gerar PDF
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setCopyMode("target")}
        >
          <Copy className="w-4 h-4 mr-2" />
          Copiar repertório
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => navigate(`/agendamentos/${agendamentoId}`)}
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Voltar ao agendamento
        </Button>
      </div>

      {/* flex-wrap: em telas estreitas o botão desce para baixo do título em vez de vazar. */}
      <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
        <div>
          <h2 className="font-display text-2xl font-semibold leading-tight">Repertório</h2>
          <p className="text-sm text-muted-foreground">
            {repertorio.momentos.length} momento(s) cadastrado(s)
          </p>
        </div>
        {!somenteLeitura && (
          <Button
            size="sm"
            onClick={() => setMomentoModal({ open: true, momento: null })}
          >
            <Plus className="w-4 h-4 mr-2" />
            Adicionar momento
          </Button>
        )}
      </div>

      {repertorio.momentos.length ? (
        <div className="gap-3 lg:columns-2 [&>*]:mb-3 [&>*]:break-inside-avoid">
          {repertorio.momentos.map((momento: any, index: number) => (
            <Card key={momento.id} className="gap-0 py-0 overflow-hidden rounded-[1.25rem]">
              {/* Cabeçalho do momento: número, nome, total de músicas e ações */}
              {/* flex-wrap: sem espaço, as ações vão para uma segunda linha (alinhadas à direita). */}
              <div className="group/momento flex flex-wrap items-center gap-x-2.5 gap-y-1.5 px-3.5 py-2.5 border-b border-border/50">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-terracotta text-ink text-xs font-medium tabular">
                  {index + 1}
                </span>
                <div className="min-w-[7rem] flex-1">
                  <p className="font-display text-base font-semibold leading-tight break-words">
                    {momento.nome}
                  </p>
                  {momento.observacoes && (
                    <p className="text-xs text-muted-foreground mt-0.5 break-words">
                      {momento.observacoes}
                    </p>
                  )}
                </div>
                <span className="shrink-0 text-[0.7rem] text-muted-foreground tabular">
                  {momento.musicas.length} {momento.musicas.length === 1 ? "música" : "músicas"}
                </span>
                {!somenteLeitura && (
                  <div className="ml-auto flex shrink-0 items-center">
                    <IconButton
                      label="Adicionar música"
                      highlighted
                      disabled={busy}
                      onClick={() => setMusicaModal({ open: true, momento, musica: null })}
                    >
                      <Plus />
                    </IconButton>
                    <div className="flex items-center transition-opacity lg:opacity-0 lg:group-hover/momento:opacity-100 lg:focus-within:opacity-100">
                      <IconButton
                        label="Mover para cima"
                        disabled={index === 0 || busy}
                        onClick={() => moveMoment.mutate({ momentoId: momento.id, direcao: "cima" })}
                      >
                        <ArrowUp />
                      </IconButton>
                      <IconButton
                        label="Mover para baixo"
                        disabled={index === repertorio.momentos.length - 1 || busy}
                        onClick={() => moveMoment.mutate({ momentoId: momento.id, direcao: "baixo" })}
                      >
                        <ArrowDown />
                      </IconButton>
                      <IconButton
                        label="Editar momento"
                        disabled={busy}
                        onClick={() => setMomentoModal({ open: true, momento })}
                      >
                        <Pencil />
                      </IconButton>
                      <IconButton
                        label="Duplicar momento"
                        disabled={busy}
                        onClick={() => duplicateMoment.mutate({ momentoId: momento.id })}
                      >
                        <Copy />
                      </IconButton>
                      <IconButton
                        label="Remover momento"
                        destructive
                        disabled={busy}
                        onClick={() =>
                          setConfirmation({
                            title: "Remover momento?",
                            description: `“${momento.nome}” e todas as suas músicas serão excluídos.`,
                            action: () => removeMoment.mutate({ momentoId: momento.id }),
                          })
                        }
                      >
                        <Trash2 />
                      </IconButton>
                    </div>
                  </div>
                )}
              </div>

              {/* Músicas do momento em lista compacta */}
              {momento.musicas.length ? (
                <ol className="divide-y divide-border/50">
                  {momento.musicas.map((musica: any, musicIndex: number) => (
                    <li
                      key={musica.id}
                      className="group/musica flex items-center gap-2.5 px-3.5 py-2 transition-colors hover:bg-linen/50 dark:hover:bg-muted/30"
                    >
                      <span className="w-6 shrink-0 text-center text-xs text-muted-foreground tabular">
                        {musicIndex + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm leading-snug break-words">
                          <span className="font-medium">{musica.titulo}</span>
                          {musica.artista && (
                            <span className="text-muted-foreground"> · {musica.artista}</span>
                          )}
                          {musica.tonalidade && (
                            <span className="ml-1.5 inline-flex rounded-full bg-terracotta-mist px-2 py-0.5 align-middle text-[0.75rem] font-bold text-terracotta-deep dark:bg-terracotta/25 dark:text-sand">
                              {musica.tonalidade}
                            </span>
                          )}
                        </p>
                        {musica.observacoes && (
                          <p className="text-xs text-muted-foreground mt-0.5 break-words">
                            {musica.observacoes}
                          </p>
                        )}
                      </div>
                      {musica.linkReferencia && (
                        <a
                          href={musica.linkReferencia}
                          target="_blank"
                          rel="noreferrer"
                          title="Abrir referência"
                          aria-label="Abrir referência"
                          className="flex size-8 shrink-0 items-center justify-center rounded-full text-terracotta-deep transition-colors hover:bg-terracotta-mist dark:text-sand dark:hover:bg-terracotta/20"
                        >
                          <ExternalLink className="size-3.5" />
                        </a>
                      )}
                      {!somenteLeitura && (
                        <div className="flex shrink-0 items-center transition-opacity lg:opacity-0 lg:group-hover/musica:opacity-100 lg:focus-within:opacity-100">
                          <IconButton
                            label="Mover música para cima"
                            disabled={musicIndex === 0 || busy}
                            onClick={() => moveMusic.mutate({ musicaId: musica.id, direcao: "cima" })}
                          >
                            <ArrowUp />
                          </IconButton>
                          <IconButton
                            label="Mover música para baixo"
                            disabled={musicIndex === momento.musicas.length - 1 || busy}
                            onClick={() => moveMusic.mutate({ musicaId: musica.id, direcao: "baixo" })}
                          >
                            <ArrowDown />
                          </IconButton>
                          <IconButton
                            label="Editar música"
                            disabled={busy}
                            onClick={() => setMusicaModal({ open: true, momento, musica })}
                          >
                            <Pencil />
                          </IconButton>
                          <IconButton
                            label="Remover música"
                            destructive
                            disabled={busy}
                            onClick={() =>
                              setConfirmation({
                                title: "Remover música?",
                                description: `“${musica.titulo}” será excluída deste momento.`,
                                action: () => removeMusic.mutate({ musicaId: musica.id }),
                              })
                            }
                          >
                            <Trash2 />
                          </IconButton>
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="px-3.5 py-3 text-xs text-muted-foreground">Nenhuma música cadastrada</p>
              )}
            </Card>
          ))}
        </div>
      ) : (
        <Card className="border-dashed shadow-none bg-linen/40 dark:bg-muted/20">
          <CardContent className="text-center py-12">
            <Music2 className="w-10 h-10 text-sand mx-auto mb-3" strokeWidth={1.3} />
            <p className="font-display text-xl font-semibold">Nenhum momento cadastrado</p>
            {!somenteLeitura && (
              <Button
                className="mt-4"
                size="sm"
                onClick={() => setMomentoModal({ open: true, momento: null })}
              >
                <Plus className="w-4 h-4 mr-2" />
                Adicionar primeiro momento
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="px-6 pt-1 pb-0">
          <CardTitle className="font-display text-xl font-semibold">Observações gerais</CardTitle>
        </CardHeader>
        <CardContent className="px-6 pb-1">
          <Textarea
            rows={3}
            value={observacoes}
            onChange={event => setObservacoes(event.target.value)}
            onBlur={() => {
              if (observacoes !== (repertorio.observacoes ?? "")) {
                saveNotes.mutate({
                  repertorioId: repertorio.id,
                  observacoes: observacoes || null,
                });
              }
            }}
            disabled={somenteLeitura}
            placeholder="Orientações gerais para o repertório..."
          />
          {!somenteLeitura && (
            <p className="mt-1.5 text-xs text-muted-foreground">
              {saveNotes.isPending
                ? "Salvando observações..."
                : "As alterações são salvas automaticamente."}
            </p>
          )}
        </CardContent>
      </Card>

      <RepertorioMomentoModal
        open={momentoModal.open}
        onClose={() => setMomentoModal({ open: false, momento: null })}
        onSuccess={refresh}
        repertorioId={repertorio.id}
        tipos={tiposMomento}
        momento={momentoModal.momento}
      />
      {musicaModal.momento && (
        <RepertorioMusicaModal
          open={musicaModal.open}
          onClose={() =>
            setMusicaModal({ open: false, momento: null, musica: null })
          }
          onSuccess={refresh}
          momentoId={musicaModal.momento.id}
          momentoNome={musicaModal.momento.nome}
          musica={musicaModal.musica}
        />
      )}
      <RepertorioCopiarModal
        open={copyMode === "target"}
        onClose={() => setCopyMode(null)}
        onSuccess={targetId => navigate(`/agendamentos/${targetId}/repertorio`)}
        mode="target"
        currentAgendamentoId={agendamentoId}
        currentRepertorioId={repertorio.id}
      />
      <AlertDialog
        open={Boolean(confirmation)}
        onOpenChange={value => !value && setConfirmation(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmation?.title}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmation?.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                confirmation?.action();
                setConfirmation(null);
              }}
            >
              Confirmar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PageHeader({
  agendamento,
  status,
  onBack,
}: {
  agendamento: any;
  status?: string;
  onBack: () => void;
}) {
  return (
    <div className="flex items-start gap-3">
      <Button variant="outline" size="icon" className="mt-1 shrink-0" onClick={onBack} aria-label="Voltar">
        <ArrowLeft className="w-4 h-4" />
      </Button>
      <div className="min-w-0 flex-1">
        <div className="mb-2 flex items-center gap-2 flex-wrap">
          <p className="eyebrow">Repertório</p>
          {status && (
            <Badge
              className={status === "FINALIZADO" ? "bg-terracotta text-ink" : "bg-terracotta-mist text-terracotta-deep border-terracotta/20"}
            >
              {STATUS_LABELS[status] ?? status}
            </Badge>
          )}
        </div>
        <h1 className="display-title text-[1.85rem] sm:text-[2.25rem] break-words">
          {agendamento.descricao}
        </h1>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground mt-2">
          <span className="flex items-center gap-1">
            <Calendar className="w-4 h-4" />
            {formatDateSafe(agendamento.dataEvento, "dd/MM/yyyy")}
          </span>
          <span className="flex items-center gap-1">
            <Clock className="w-4 h-4" />
            {agendamento.horario?.slice(0, 5)}
          </span>
          <span className="flex items-center gap-1 min-w-0">
            <MapPin className="w-4 h-4 shrink-0" />
            <span className="truncate">{agendamento.enderecoCerimonia}</span>
          </span>
        </div>
      </div>
    </div>
  );
}

function AvisoConcluido() {
  return (
    <p className="flex items-center gap-2 rounded-[1.25rem] border border-border/70 bg-linen/60 px-4 py-3 text-sm text-muted-foreground dark:bg-muted/30">
      <Lock className="size-4 shrink-0" /> {AGENDAMENTO_CONCLUIDO_MSG}
    </p>
  );
}

function EmptyOption({
  icon,
  title,
  description,
  disabled,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="text-left rounded-[1.5rem] border border-border/70 bg-card p-6 hover:border-terracotta/50 hover:-translate-y-0.5 hover:shadow-[var(--shadow-soft)] transition-all disabled:opacity-50"
    >
      <span className="flex size-11 items-center justify-center rounded-full bg-linen dark:bg-muted text-terracotta-deep dark:text-sand mb-4 [&>svg]:size-5 [&>svg]:stroke-[1.6]">
        {icon}
      </span>
      <span className="font-display text-lg font-semibold block">{title}</span>
      <span className="text-sm text-muted-foreground mt-1 block">
        {description}
      </span>
    </button>
  );
}

function IconButton({
  label,
  destructive,
  highlighted,
  children,
  ...props
}: React.ComponentProps<typeof Button> & {
  label: string;
  destructive?: boolean;
  highlighted?: boolean;
}) {
  return (
    <Button
      type="button"
      variant={destructive ? "destructive" : "ghost"}
      size="icon"
      className={`h-8 w-8 [&_svg]:w-3.5 [&_svg]:h-3.5 ${
        highlighted
          ? "border border-terracotta/40 bg-terracotta-mist text-terracotta-deep hover:bg-terracotta-mist/70 dark:border-terracotta/40 dark:bg-terracotta/20 dark:text-sand dark:hover:bg-terracotta/30"
          : ""
      }`}
      aria-label={label}
      title={label}
      {...props}
    >
      {children}
    </Button>
  );
}

function LoadingState() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-16 w-80 rounded-2xl" />
      <div className="flex gap-2">
        <Skeleton className="h-9 w-28 rounded-full" />
        <Skeleton className="h-9 w-36 rounded-full" />
      </div>
      <Skeleton className="h-28 w-full rounded-[1.5rem]" />
      <Skeleton className="h-64 w-full rounded-[1.5rem]" />
    </div>
  );
}
