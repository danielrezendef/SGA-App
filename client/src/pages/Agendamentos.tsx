import { useState, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { useLocation } from "wouter";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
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
import { toast } from "sonner";
import {
  Plus,
  Search,
  Calendar,
  Clock,
  MapPin,
  Pencil,
  Trash2,
  ChevronLeft,
  ChevronRight,
  CheckSquare,
  X,
  ListMusic,
  Printer,
} from "lucide-react";
import { formatDateSafe } from "@shared/dateUtils";
import StatusBadge, { getStatusAccentClass } from "@/components/StatusBadge";
import AgendamentoModal from "@/components/AgendamentoModal";
import { getRepertorioButtonClass } from "@/lib/repertorioStatus";
import { useDocumentLogo } from "@/hooks/useDocumentLogo";
import { getPdfBackground } from "@/lib/pdfTheme";
import PageHeader from "@/components/PageHeader";
import { AGENDAMENTO_CONCLUIDO_MSG, agendamentoConcluido } from "@shared/agendamentoStatus";

function formatCurrency(value: string | number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value));
}

/**
 * Agendamentos concluídos aparecem "apagados", como algo desabilitado: mais claros,
 * clareando um pouco menos ao passar o mouse/focar (continuam clicáveis).
 */
const CONCLUIDO_APAGADO = "opacity-55 hover:opacity-80 focus-visible:opacity-80 focus-within:opacity-80";

/**
 * Área dos botões de um concluído: explica o bloqueio ao passar o mouse e segura o toque no
 * botão desabilitado, que senão atravessaria e abriria o agendamento.
 */
function bloqueioConcluido(ag: { status: string }) {
  if (!agendamentoConcluido(ag)) return {};
  return { title: AGENDAMENTO_CONCLUIDO_MSG, onClick: (e: React.MouseEvent) => e.stopPropagation() };
}

export default function Agendamentos() {
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const { getLogo } = useDocumentLogo();

  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("em_andamento");
  const [dataInicio, setDataInicio] = useState("");
  const [dataFim, setDataFim] = useState("");
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 15;

  // Modals
  const [showCreate, setShowCreate] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);

  const queryInput = useMemo(() => ({
    status: statusFilter !== "all" && statusFilter !== "em_andamento" ? statusFilter as any : undefined,
    excluirConcluidos: statusFilter === "em_andamento" || undefined,
    descricao: search && search ? search : undefined,
    dataInicio: dataInicio || undefined,
    dataFim: dataFim || undefined,
    page,
    pageSize: PAGE_SIZE,
  }), [statusFilter, search, dataInicio, dataFim, page]);

  const { data, isLoading } = trpc.agendamentos.list.useQuery(queryInput);

  const deleteMutation = trpc.agendamentos.delete.useMutation({
    onSuccess: () => {
      toast.success("Agendamento excluído com sucesso");
      utils.agendamentos.list.invalidate();
      utils.dashboard.stats.invalidate();
      setDeleteId(null);
    },
    onError: (err) => toast.error(err.message),
  });

  const totalPages = data ? Math.ceil(data.total / PAGE_SIZE) : 0;

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("em_andamento");
    setDataInicio("");
    setDataFim("");
    setPage(1);
  };

  const hasFilters = search || statusFilter !== "em_andamento" || dataInicio || dataFim;

  const handleGenerateReport = async () => {
    const reportWindow = window.open("", "_blank");
    if (!reportWindow) {
      toast.error("Não foi possível abrir a impressão. Permita pop-ups para este site e tente novamente.");
      return;
    }

    reportWindow.document.write("<title>Preparando agenda...</title><p style=\"font-family:Arial,sans-serif;padding:24px\">Preparando agenda...</p>");
    setIsGeneratingReport(true);
    try {
      const reportInput = {
        // Mesmos filtros da lista na tela.
        status: queryInput.status,
        excluirConcluidos: queryInput.excluirConcluidos,
        descricao: search || undefined,
        dataInicio: dataInicio || undefined,
        dataFim: dataFim || undefined,
        page: 1,
        pageSize: 50,
      };
      const firstPage = await utils.agendamentos.list.fetch(reportInput);
      const pageCount = Math.ceil(firstPage.total / reportInput.pageSize);
      const remainingPages = await Promise.all(
        Array.from({ length: Math.max(0, pageCount - 1) }, (_, index) =>
          utils.agendamentos.list.fetch({ ...reportInput, page: index + 2 })
        )
      );
      const [{ pdf }, { preparePDFAgenda }] = await Promise.all([
        import("@react-pdf/renderer"),
        import("@/components/PDFAgenda"),
      ]);
      const document = await preparePDFAgenda({
        appointments: [firstPage, ...remainingPages].flatMap(pageResult => pageResult.items),
        logo: await getLogo(),
        background: await getPdfBackground(),
        filtro: [
          search && `Busca: ${search}`,
          dataInicio && `De ${formatDateSafe(dataInicio)}`,
          dataFim && `Até ${formatDateSafe(dataFim)}`,
        ].filter(Boolean).join("  ·  ") || undefined,
      });
      const blob = await pdf(document).toBlob();
      const url = URL.createObjectURL(blob);
      reportWindow.location.replace(url);
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      reportWindow.close();
      console.error("Erro ao gerar relatório de agendamentos:", error);
      toast.error("Não foi possível gerar o relatório. Tente novamente.");
    } finally {
      setIsGeneratingReport(false);
    }
  };

  return (
    <div className="space-y-5 page-enter">
      {/* Header */}
      <PageHeader
        title="Agendamentos"
        actions={<>
          <Button variant="outline" onClick={handleGenerateReport} disabled={isGeneratingReport || isLoading} className="gap-2">
            <Printer className="w-4 h-4" />
            <span className="hidden sm:inline">Relatório</span>
          </Button>
          <Button onClick={() => setShowCreate(true)} className="gap-2">
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Incluir Agendamento</span>
            <span className="sm:hidden">Novo</span>
          </Button>
        </>}
      />

      {/* Filters */}
      <Card className="gap-0 rounded-[1.5rem] py-0">
        <CardContent className="p-2.5">
          {/*
            Responsivo: a busca só divide a linha com os filtros a partir de xl (com o menu lateral
            aberto, abaixo disso ela era espremida até sumir e o status passava por cima da lupa).
            - celular: busca; status (largura toda); datas lado a lado (uma por linha abaixo de 21rem,
              senão a data preenchida fica cortada em telas de até ~390px)
            - lg: busca; status | data inicial | data final | limpar
            - xl: tudo numa linha só
          */}
          <div className="@container flex flex-col gap-3 xl:flex-row xl:items-center">
            {/* Search */}
            <div className="relative min-w-0 xl:flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Buscar por descrição do agendamento..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                className="pl-9"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] xl:flex xl:shrink-0 xl:items-center">
            {/* Status */}
            <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
              <SelectTrigger className="col-span-2 w-full lg:col-span-1 xl:w-44">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os status</SelectItem>
                <SelectItem value="em_andamento">Em andamento</SelectItem>
                <SelectItem value="orcamento">Orçamento</SelectItem>
                <SelectItem value="confirmado">Confirmado</SelectItem>
                <SelectItem value="concluido">Concluído</SelectItem>
              </SelectContent>
            </Select>

            {/* Date range — prefixo "De"/"Até" dentro do campo: no iPhone o campo de data vazio
                não mostra placeholder e ficava uma caixa em branco sem explicação. */}
            <div className="relative col-span-2 min-w-0 @[21rem]:col-span-1 xl:w-44">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">De</span>
              <Input
                type="date"
                value={dataInicio}
                onChange={(e) => { setDataInicio(e.target.value); setPage(1); }}
                className="w-full min-w-0 pl-10 pr-2"
                title="Data inicial"
                aria-label="Data inicial"
              />
            </div>
            <div className="relative col-span-2 min-w-0 @[21rem]:col-span-1 xl:w-44">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">Até</span>
              <Input
                type="date"
                value={dataFim}
                onChange={(e) => { setDataFim(e.target.value); setPage(1); }}
                className="w-full min-w-0 pl-10 pr-2"
                title="Data final"
                aria-label="Data final"
              />
            </div>

            {hasFilters && (
              <Button
                variant="ghost"
                size="icon"
                onClick={clearFilters}
                title="Limpar filtros"
                aria-label="Limpar filtros"
                className="col-span-2 shrink-0 justify-self-end lg:col-span-1"
              >
                <X className="w-4 h-4" />
              </Button>
            )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card className="gap-0 overflow-hidden py-0">
        {isLoading ? (
          <CardContent className="p-4 space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-16 rounded-lg" />
            ))}
          </CardContent>
        ) : data?.items.length === 0 ? (
          <CardContent className="py-16 text-center">
            <CheckSquare className="w-11 h-11 text-sand mx-auto mb-4" strokeWidth={1.3} />
            <p className="font-display text-xl font-semibold text-foreground">Nenhum agendamento encontrado</p>
            <p className="text-sm text-muted-foreground/70 mt-1">
              {hasFilters ? "Tente ajustar os filtros" : "Clique em \"Novo agendamento\" para começar"}
            </p>
          </CardContent>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden lg:block">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border/70 bg-linen/50 dark:bg-muted/30">
                    <th className="eyebrow text-left text-[0.62rem] px-3 xl:px-5 py-4">Agendamento</th>
                    <th className="eyebrow text-left text-[0.62rem] px-3 xl:px-5 py-4">Data & Hora</th>
                    <th className="eyebrow text-left text-[0.62rem] px-3 xl:px-5 py-4 hidden xl:table-cell">Local</th>
                    <th className="eyebrow text-left text-[0.62rem] px-3 xl:px-5 py-4">Valor</th>
                    <th className="eyebrow text-center text-[0.62rem] px-3 xl:px-5 py-4">Repertório</th>
                    <th className="eyebrow text-center text-[0.62rem] px-3 xl:px-5 py-4">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.items.map((ag) => (
                    // A linha inteira abre o agendamento (substitui o antigo botão "Visualizar").
                    // Os botões da linha param o clique para não abrir junto.
                    <tr
                      key={ag.id}
                      onClick={() => navigate(`/agendamentos/${ag.id}`)}
                      onKeyDown={(e) => {
                        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                          e.preventDefault();
                          navigate(`/agendamentos/${ag.id}`);
                        }
                      }}
                      tabIndex={0}
                      title="Abrir agendamento"
                      className={`group cursor-pointer border-b border-border/50 last:border-0 transition-[background-color,opacity] ${ag.status === "concluido" ? CONCLUIDO_APAGADO : ""} hover:bg-linen/70 focus-visible:bg-linen/70 focus-visible:outline-none dark:hover:bg-muted/40 dark:focus-visible:bg-muted/40`}
                    >
                      {/*
                        Nome quebra em quantas linhas precisar, com largura mínima só onde cabe com folga
                        (contas com o menu lateral aberto): lg ~320px livres, xl ~300px, 2xl ~430px.
                        O texto "Repertório" no botão só aparece a partir de 2xl.
                      */}
                      <td className="min-w-[160px] px-3 xl:min-w-[240px] xl:px-5 2xl:min-w-[260px] py-3.5">
                        <div>
                          <div className="flex items-center gap-3">
                            <div>
                              <p className={`font-medium text-sm break-words ${getStatusAccentClass(ag.status)}`}>{ag.descricao}</p>
                              <p className="text-[0.7rem] tracking-wider text-muted-foreground mt-0.5 tabular">#{ag.id}</p>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 xl:px-5 py-3.5">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-sm flex items-center gap-1.5 whitespace-nowrap">
                            <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                            {formatDateSafe(ag.dataEvento)}
                          </span>
                          <span className="text-xs text-muted-foreground flex items-center gap-1.5">
                            <Clock className="w-3 h-3" />
                            {ag.horario?.slice(0, 5)}
                          </span>
                        </div>
                      </td>
                      {/*
                        O limite fica no span: max-width em <td> é ignorado pela tabela, e o texto sem quebra
                        (truncate) fazia a coluna Local exigir o endereço inteiro, espremendo o nome do agendamento.
                      */}
                      <td className="px-3 xl:px-5 py-3.5 hidden xl:table-cell">
                        <span className="block max-w-[180px] truncate text-sm text-muted-foreground 2xl:max-w-[260px]" title={ag.enderecoCerimonia}>
                          {ag.enderecoCerimonia}
                        </span>
                      </td>
                      <td className="px-3 xl:px-5 py-3.5">
                        <span className="text-sm font-medium tabular whitespace-nowrap">{formatCurrency(ag.valorServico)}</span>
                      </td>
                      <td className="px-3 text-center xl:px-5 py-3.5">
                        <Button
                          variant="outline"
                          size="sm"
                          className={`h-8 px-2.5 2xl:px-3 ${getRepertorioButtonClass(ag.repertorioStatus)}`}
                          title="Repertório"
                          onClick={(e) => { e.stopPropagation(); navigate(`/agendamentos/${ag.id}/repertorio`); }}
                        >
                          <ListMusic className="w-3.5 h-3.5 2xl:mr-1.5" /> <span className="hidden 2xl:inline">Repertório</span>
                        </Button>
                      </td>
                      <td className="px-3 xl:px-5 py-3.5">
                        {/* Some até passar o mouse; em telas de toque (tablet) não existe hover, então fica sempre visível. */}
                        <div
                          className="flex items-center justify-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100"
                          {...bloqueioConcluido(ag)}
                        >
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            disabled={agendamentoConcluido(ag)}
                            onClick={(e) => { e.stopPropagation(); setEditItem(ag); }}
                            title="Editar"
                            aria-label="Editar"
                          >
                            <Pencil className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                            disabled={agendamentoConcluido(ag)}
                            onClick={(e) => { e.stopPropagation(); setDeleteId(ag.id); }}
                            title="Excluir"
                            aria-label="Excluir"
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="lg:hidden divide-y divide-border/60">
              {data?.items.map((ag) => (
                // Card inteiro abre o agendamento (no lugar do antigo botão "Ver").
                <div
                  key={ag.id}
                  onClick={() => navigate(`/agendamentos/${ag.id}`)}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      navigate(`/agendamentos/${ag.id}`);
                    }
                  }}
                  tabIndex={0}
                  className={`cursor-pointer p-4 transition-[background-color,opacity] ${ag.status === "concluido" ? CONCLUIDO_APAGADO : ""} hover:bg-linen/70 focus-visible:bg-linen/70 focus-visible:outline-none active:bg-linen/70 dark:hover:bg-muted/40 dark:focus-visible:bg-muted/40 dark:active:bg-muted/40`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <p className={`font-medium text-[0.95rem] break-words ${getStatusAccentClass(ag.status)}`}>{ag.descricao}</p>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1">
                        <span className="text-xs text-muted-foreground flex items-center gap-1 whitespace-nowrap">
                          <Calendar className="w-3 h-3 shrink-0" />
                          {formatDateSafe(ag.dataEvento)}
                        </span>
                        <span className="text-xs text-muted-foreground flex items-center gap-1 whitespace-nowrap tabular">
                          <Clock className="w-3 h-3 shrink-0" />
                          {ag.horario?.slice(0, 5)}
                        </span>
                        <span className="text-xs font-medium text-terracotta-deep whitespace-nowrap">{formatCurrency(ag.valorServico)}</span>
                      </div>
                    </div>
                    <div className="shrink-0">
                      <StatusBadge status={ag.status} />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-3" {...bloqueioConcluido(ag)}>
                    <Button variant="outline" size="sm" className={`h-8 flex-1 ${getRepertorioButtonClass(ag.repertorioStatus)}`} onClick={(e) => { e.stopPropagation(); navigate(`/agendamentos/${ag.id}/repertorio`); }}>
                      <ListMusic className="w-3.5 h-3.5 mr-1.5" /> Repertório
                    </Button>
                    <Button variant="outline" size="sm" className="h-8 flex-1" disabled={agendamentoConcluido(ag)} onClick={(e) => { e.stopPropagation(); setEditItem(ag); }}>
                      <Pencil className="w-3.5 h-3.5 mr-1.5" /> Editar
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 w-8 text-destructive hover:bg-destructive/10"
                      disabled={agendamentoConcluido(ag)}
                      onClick={(e) => { e.stopPropagation(); setDeleteId(ag.id); }}
                      title="Excluir"
                      aria-label="Excluir"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="px-5 py-3 border-t border-border/60 flex items-center justify-between">
                <p className="eyebrow text-[0.6rem]">
                  Página {page} de {totalPages}
                </p>
                <div className="flex gap-1">
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    disabled={page === 1}
                    onClick={() => setPage(p => p - 1)}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    disabled={page === totalPages}
                    onClick={() => setPage(p => p + 1)}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>

      {/* Modals */}
      <AgendamentoModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onSuccess={() => utils.agendamentos.list.invalidate()}
      />

      <AgendamentoModal
        open={!!editItem}
        agendamento={editItem}
        onClose={() => setEditItem(null)}
        onSuccess={() => {
          utils.agendamentos.list.invalidate();
          utils.dashboard.stats.invalidate();
        }}
      />

      <AlertDialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir agendamento?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. Isso excluirá permanentemente o agendamento e todos os dados de cobrança vinculados.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteId && deleteMutation.mutate({ id: deleteId })}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
