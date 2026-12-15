import { useState } from "react";
import { useLocation, useParams } from "wouter";
import { useDocumentLogo } from "@/hooks/useDocumentLogo";
import { getPdfBackground } from "@/lib/pdfTheme";
import { trpc } from "@/lib/trpc";
import { useAppAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import {
  ArrowLeft,
  Calendar,
  Clock,
  MapPin,
  DollarSign,
  FileText,
  User,
  CreditCard,
  Pencil,
  CheckCircle2,
  Phone,
  BadgeCheck,
  ChevronDown,
  Download,
  Loader2,
  ListMusic,
  Lock,
  Users,
} from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { formatDateSafe as formatDateSafeShared } from "@shared/dateUtils";
import StatusBadge, { getStatusAccentClass } from "@/components/StatusBadge";
import AgendamentoModal from "@/components/AgendamentoModal";
import { getRepertorioButtonClass } from "@/lib/repertorioStatus";
import CobrancaModal from "@/components/CobrancaModal";
import PageHeader, { SectionLabel } from "@/components/PageHeader";
import AjusteClausulasDialog from "@/components/contrato/AjusteClausulasDialog";
import { contratadaDoContrato, enderecoCompleto, type DadosContratoPDF } from "@/lib/contratoPdf";
import { AGENDAMENTO_CONCLUIDO_MSG, agendamentoConcluido } from "@shared/agendamentoStatus";
import { normalizarEquipe } from "@shared/equipe";
import { rotuloDocumento } from "@shared/documento";
import { formatarCentavos, labelFormaPagamento, lerParcelamento } from "@shared/pagamento";

function formatCurrency(value: string | number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value));
}

function formatDateSafe(value: string | Date | null | undefined, fmt: string) {
  return formatDateSafeShared(value, fmt);
}

const esperar = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms));

/**
 * Baixa os arquivos um de cada vez. Disparar vários `link.click()` seguidos faz o
 * navegador móvel (principalmente no app instalado/PWA) manter apenas o último.
 */
async function baixarArquivos(arquivos: File[]) {
  for (let indice = 0; indice < arquivos.length; indice++) {
    const arquivo = arquivos[indice];
    if (indice > 0) await esperar(800);
    const url = URL.createObjectURL(arquivo);
    const link = document.createElement("a");
    link.href = url;
    link.download = arquivo.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

function podeCompartilharArquivos(arquivos: File[]) {
  const dispositivoMovel = window.matchMedia?.("(pointer: coarse)").matches;
  return Boolean(dispositivoMovel && typeof navigator.share === "function" && navigator.canShare?.({ files: arquivos }));
}

type TipoDocumento = "contrato" | "recibo";
const NOME_DOCUMENTO: Record<TipoDocumento, string> = { contrato: "Contrato", recibo: "Recibo" };

async function compartilharArquivos(arquivos: File[], titulo: string) {
  await navigator.share({ files: arquivos, title: titulo });
}

/**
 * No celular entrega o PDF pela folha de compartilhamento do sistema
 * (salvar em Arquivos, WhatsApp, e-mail...). No computador, baixa o arquivo.
 */
async function entregarDocumentos(arquivos: File[], nome: string) {
  if (!podeCompartilharArquivos(arquivos)) {
    await baixarArquivos(arquivos);
    toast.success(`${nome} gerado com sucesso!`);
    return;
  }

  try {
    await compartilharArquivos(arquivos, nome);
    toast.success(`${nome} gerado com sucesso!`);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return;
    // O gesto do toque expira enquanto o PDF é gerado: pede um novo toque para compartilhar.
    toast.success(`${nome} pronto!`, {
      duration: Infinity,
      action: {
        label: "Salvar",
        onClick: () => {
          compartilharArquivos(arquivos, nome).catch(erro => {
            if (erro instanceof DOMException && erro.name === "AbortError") return;
            console.error("Erro ao compartilhar documentos:", erro);
            baixarArquivos(arquivos);
          });
        },
      },
    });
  }
}

const STATUS_VALUES = ["orcamento", "confirmado", "concluido"] as const;
type AgendamentoStatus = (typeof STATUS_VALUES)[number];

function isAgendamentoStatus(status: string): status is AgendamentoStatus {
  return STATUS_VALUES.includes(status as AgendamentoStatus);
}

type CobrancaEndereco = {
  rua?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  estado?: string | null;
  cep?: string | null;
  enderecoCompleto?: string | null;
  endereco?: string | null;
};

function formatCobrancaEndereco(cobranca: CobrancaEndereco | null | undefined) {
  if (!cobranca) return "-";
  if (!cobranca.rua) return cobranca.enderecoCompleto || cobranca.endereco || "-";
  return `${cobranca.rua}, ${cobranca.numero}${cobranca.complemento ? ` - ${cobranca.complemento}` : ""}, ${cobranca.bairro}, ${cobranca.cidade} - ${cobranca.estado}${cobranca.cep ? `, CEP: ${cobranca.cep}` : ""}`;
}

export default function AgendamentoDetalhe() {
  const { getLogo } = useDocumentLogo();
  const params = useParams<{ id: string }>();
  const id = Number.parseInt(params.id ?? "", 10);
  const hasValidId = Number.isFinite(id) && id > 0;
  const [, navigate] = useLocation();
  const { user } = useAppAuth();
  const utils = trpc.useUtils();

  const [showEdit, setShowEdit] = useState(false);
  const [showCobranca, setShowCobranca] = useState(false);
  const [confirmarConclusao, setConfirmarConclusao] = useState(false);
  const [isChangingStatus, setIsChangingStatus] = useState(false);
  // Documento sendo gerado agora (um botão para o contrato e outro para o recibo).
  const [gerandoDocumento, setGerandoDocumento] = useState<TipoDocumento | null>(null);
  const [showClausulas, setShowClausulas] = useState(false);
  // Cláusulas do contrato deste agendamento (na 1ª geração, copia o modelo atual e guarda).
  const clausulasParaGerar = trpc.contratos.clausulas.paraGerar.useMutation();

  const updateStatusMutation = trpc.agendamentos.updateStatus.useMutation({
    onMutate: async ({ status }) => {
      setIsChangingStatus(true);
      await utils.agendamentos.byId.cancel({ id });
      const previousAgendamento = utils.agendamentos.byId.getData({ id });

      utils.agendamentos.byId.setData({ id }, (current) => {
        if (!current) return current;
        return { ...current, status };
      });

      return { previousAgendamento };
    },
    onSuccess: (updatedAgendamento) => {
      if (updatedAgendamento) {
        utils.agendamentos.byId.setData({ id }, (current) => {
          if (!current) return current;
          return { ...current, ...updatedAgendamento, cobranca: current.cobranca };
        });
      }

      toast.success("Status atualizado com sucesso!");
      utils.agendamentos.list.invalidate();
      utils.dashboard.stats.invalidate();
    },
    onError: (err: any, _variables, context) => {
      if (context?.previousAgendamento) {
        utils.agendamentos.byId.setData({ id }, context.previousAgendamento);
      }
      toast.error(err?.message || "Erro ao atualizar status");
    },
    onSettled: () => {
      utils.agendamentos.byId.invalidate({ id });
      setIsChangingStatus(false);
    },
  });

  const { data, isLoading, error } = trpc.agendamentos.byId.useQuery(
    { id },
    { enabled: hasValidId }
  );
  
  const { data: contrato } = trpc.contratos.get.useQuery();
  
  if (isLoading) {
    return (
      <div className="space-y-4 page-enter">
        <Skeleton className="h-16 w-72 rounded-2xl" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Skeleton className="h-80 rounded-[1.75rem] lg:col-span-2" />
          <Skeleton className="h-80 rounded-[1.75rem]" />
        </div>
      </div>
    );
  }

  if (!hasValidId || error || !data) {
    return (
      <div className="text-center py-20">
        <CheckCircle2 className="w-11 h-11 text-sand mx-auto mb-4" strokeWidth={1.3} />
        <p className="font-display text-2xl font-semibold">Agendamento não encontrado</p>
        <Button variant="outline" className="mt-5" onClick={() => navigate("/agendamentos")}>
          <ArrowLeft className="w-4 h-4 mr-2" /> Voltar
        </Button>
      </div>
    );
  }

  const cobranca = data.cobranca;
  // Concluído é só para consulta: continua dando para ver o repertório e baixar os documentos.
  const concluido = agendamentoConcluido(data);
  const equipe = normalizarEquipe(data.equipe);
  const parcelamento = cobranca?.formaPagamento === "parcelamento" ? lerParcelamento(cobranca.parcelamento) : null;
  const canAddCobranca = !cobranca;
  const canEditCobranca = !!cobranca;
  const canUseContracts = Boolean(user?.gerarContratoAutomaticamente);

  const handleStatusChange = (newStatus: string) => {
    if (!isAgendamentoStatus(newStatus) || newStatus === data.status || isChangingStatus || concluido) return;
    // Concluir trava o agendamento: confirma antes, para um toque errado não ser definitivo.
    if (newStatus === "concluido") {
      setConfirmarConclusao(true);
      return;
    }
    updateStatusMutation.mutate({ id, status: newStatus });
  };

  // Dados do contrato: os MESMOS no download e na pré-visualização (que é o próprio PDF).
  const dadosContrato: DadosContratoPDF | null = cobranca
    ? {
        nomeEmpresa: "SGA App",
        agendamento: {
          ...data,
          endereco: data.enderecoCerimonia,
          valorServico: Number(data.valorServico),
        } as any,
        cobranca: {
          ...cobranca,
          valor: Number(cobranca.valor),
          responsavel: cobranca.nomeResponsavel,
          endereco: enderecoCompleto(cobranca),
        },
        contratada: contratadaDoContrato(contrato),
      }
    : null;

  const handleDownloadPDF = async (tipoDocumento: TipoDocumento) => {
    if (!data || !cobranca || !dadosContrato) {
      toast.error("Dados incompletos para gerar PDF");
      return;
    }

    try {
      setGerandoDocumento(tipoDocumento);
      const [{ PDFRecibo }, { pdf }, clausulas] = await Promise.all([
        import("@/components/PDFRecibo"),
        import("@react-pdf/renderer"),
        // Só o contrato usa as cláusulas. Em modo somente leitura (assinatura vencida) a cópia
        // não pode ser gravada: gera com as cláusulas atuais do evento/modelo, sem congelar.
        tipoDocumento === "contrato"
          ? clausulasParaGerar
              .mutateAsync({ agendamentoId: id })
              .catch(() => utils.contratos.clausulas.doAgendamento.fetch({ agendamentoId: id }).then(r => r.clausulas))
          : Promise.resolve(undefined),
      ]);

      const logo = await getLogo();
      const background = await getPdfBackground();
      const blob = await pdf(
        <PDFRecibo
          tipoDocumento={tipoDocumento}
          logo={logo}
          background={background}
          {...dadosContrato}
          contratada={{ ...dadosContrato.contratada, dataAssinatura: new Date() }}
          clausulas={clausulas}
        />
      ).toBlob();
      const descricaoArquivo = (data.descricao || "Sem descrição")
        .trim()
        .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "")
        .replace(/[. ]+$/g, "");
      const nome = NOME_DOCUMENTO[tipoDocumento];
      await entregarDocumentos([new File([blob], `${nome} ${descricaoArquivo}.pdf`, { type: "application/pdf" })], nome);
      
      // Mantém o agendamento confirmado ao emitir os documentos, sem rebaixar agendamentos concluídos.
      if (data.status !== "confirmado" && data.status !== "concluido") {
        updateStatusMutation.mutate({ id, status: "confirmado" });
      }
    } catch (error) {
      console.error("Erro ao gerar PDF:", error);
      toast.error("Erro ao gerar PDF");
    } finally {
      setGerandoDocumento(null);
    }
  };

  return (
    <div className="space-y-5 page-enter">
      {/* Header */}
      <PageHeader
        leading={
          <Button variant="outline" size="icon" className="mt-1 shrink-0" onClick={() => navigate("/agendamentos")} aria-label="Voltar">
            <ArrowLeft className="w-4 h-4" />
          </Button>
        }
        eyebrow={<>Agendamento <span className="tabular">#{data.id}</span></>}
        title={data.descricao}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusBadge status={data.status} />
            <span>{formatDateSafe(data.dataEvento, "EEEE, dd 'de' MMMM 'de' yyyy")}</span>
          </span>
        }
        actions={<>
          <Button
            variant="outline"
            className={getRepertorioButtonClass(data.repertorioStatus)}
            onClick={() => navigate(`/agendamentos/${id}/repertorio`)}
          >
            <ListMusic className="w-4 h-4" /> Repertório
          </Button>
          <Button variant="outline" onClick={() => setShowEdit(true)} disabled={concluido}>
            <Pencil className="w-4 h-4" /> Editar
          </Button>
        </>}
      />

      {concluido && (
        <p className="flex items-center gap-2 rounded-[1.25rem] border border-border/70 bg-linen/60 px-4 py-3 text-sm text-muted-foreground dark:bg-muted/30">
          <Lock className="size-4 shrink-0" /> {AGENDAMENTO_CONCLUIDO_MSG}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Main info */}
        <div className="lg:col-span-2 space-y-5">
          <Card>
            <CardHeader className="pb-3">
              <SectionLabel>Detalhes</SectionLabel>
              <CardTitle className="font-display text-xl font-semibold">Dados do Agendamento</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <InfoItem icon={<FileText className="w-4 h-4" />} label="Descrição" value={data.descricao} />
                </div>
                <InfoItem
                  icon={<Calendar className="w-4 h-4" />}
                  label="Data do Agendamento"
                  value={formatDateSafe(data.dataEvento, "dd 'de' MMMM 'de' yyyy")}
                />
                <InfoItem
                  icon={<Clock className="w-4 h-4" />}
                  label="Horário"
                  value={data.horario?.slice(0, 5) ?? "-"}
                />
              </div>
              <Separator />
              <InfoItem
                icon={<MapPin className="w-4 h-4" />}
                label="Endereço da Cerimônia"
                value={data.enderecoCerimonia}
              />
              <InfoItem
                icon={<DollarSign className="w-4 h-4" />}
                label="Valor do Serviço"
                value={formatCurrency(data.valorServico)}
                valueClass={`${getStatusAccentClass("confirmado")} font-medium text-base tabular`}
              />
              {equipe.length > 0 && (
                <>
                  <Separator />
                  <InfoItem icon={<Users className="w-4 h-4" />} label="Equipe">
                    <ul className="mt-1 space-y-1">
                      {equipe.map((membro, indice) => (
                        <li key={indice} className="text-sm break-words">
                          <span className="font-medium">{membro.instrumento}</span>
                          {membro.musico && <span className="text-muted-foreground"> · {membro.musico}</span>}
                        </li>
                      ))}
                    </ul>
                  </InfoItem>
                </>
              )}
              {data.observacoes && (
                <>
                  <Separator />
                  <InfoItem
                    icon={<FileText className="w-4 h-4" />}
                    label="Observações"
                    value={data.observacoes}
                  />
                </>
              )}
            </CardContent>
          </Card>

          {/* Cobrança */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="space-y-2">
                  <SectionLabel>Financeiro</SectionLabel>
                  <CardTitle className="font-display text-xl font-semibold">Dados de Cobrança</CardTitle>
                </div>
                {canAddCobranca && (
                  <Button size="sm" onClick={() => setShowCobranca(true)} disabled={concluido}>
                    Fechar orçamento
                  </Button>
                )}
                {canEditCobranca && (
                  <Button variant="outline" size="sm" onClick={() => setShowCobranca(true)} disabled={concluido}>
                    <Pencil className="w-3.5 h-3.5 mr-1.5" /> Editar cobrança
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {cobranca ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <InfoItem icon={<User className="w-4 h-4" />} label="Responsável Financeiro" value={cobranca.nomeResponsavel} />
                    <InfoItem icon={<BadgeCheck className="w-4 h-4" />} label={rotuloDocumento(cobranca.cpf)} value={cobranca.cpf} />
                    <InfoItem
                      icon={<DollarSign className="w-4 h-4" />}
                      label="Valor Total"
                      value={formatCurrency(cobranca.valor)}
                      valueClass={`${getStatusAccentClass("confirmado")} font-medium text-base tabular`}
                    />
                    <InfoItem
                      icon={<CreditCard className="w-4 h-4" />}
                      label="Forma de Pagamento"
                      value={labelFormaPagamento(cobranca.formaPagamento)}
                    />
                    {/* Condição e parcelas ocupam a linha toda: o texto do parcelamento é longo. */}
                    <div className="sm:col-span-2">
                      <InfoItem icon={<FileText className="w-4 h-4" />} label="Condição de Pagamento" value={cobranca.condicaoPagamento} />
                    </div>
                    {parcelamento && (
                      <div className="sm:col-span-2">
                        <InfoItem icon={<CreditCard className="w-4 h-4" />} label="Parcelas">
                          <ul className="mt-1 space-y-1">
                            <li className="flex flex-wrap justify-between gap-x-4 text-sm">
                              <span className="whitespace-nowrap text-muted-foreground">Entrada</span>
                              <span className="whitespace-nowrap font-medium tabular">{formatarCentavos(parcelamento.entrada)}</span>
                            </li>
                            {parcelamento.parcelas.map((valor, i) => (
                              <li key={i} className="flex flex-wrap justify-between gap-x-4 text-sm">
                                <span className="whitespace-nowrap text-muted-foreground">Parcela {i + 1}</span>
                                <span className="whitespace-nowrap font-medium tabular">{formatarCentavos(valor)}</span>
                              </li>
                            ))}
                          </ul>
                        </InfoItem>
                      </div>
                    )}
                  </div>
                    <InfoItem 
                      icon={<MapPin className="w-4 h-4" />} 
                      label="Endereço" 
                      value={formatCobrancaEndereco(cobranca)} 
                    />
                  <div className="flex flex-col gap-2 pt-4 border-t border-border/60 sm:flex-row">
                    {/* Cláusulas só deste contrato (o modelo geral fica na página Contratos). */}
                    <Button
                      variant="outline"
                      className="shrink-0 whitespace-nowrap"
                      onClick={() => setShowClausulas(true)}
                      disabled={!canUseContracts || concluido}
                    >
                      <FileText className="w-3.5 h-3.5 mr-1.5" /> Ajustar Contrato
                    </Button>
                    {canUseContracts ? (
                      // Um botão para cada documento: lado a lado no celular, dividindo o espaço no desktop.
                      <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 sm:flex sm:flex-1">
                        {(["contrato", "recibo"] as const).map(tipo => (
                          <Button
                            key={tipo}
                            className="w-full whitespace-nowrap sm:w-auto sm:flex-1"
                            onClick={() => handleDownloadPDF(tipo)}
                            disabled={gerandoDocumento !== null}
                            aria-label={`Baixar ${NOME_DOCUMENTO[tipo].toLowerCase()}`}
                          >
                            {gerandoDocumento === tipo ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Download className="w-3.5 h-3.5" />
                            )}
                            {NOME_DOCUMENTO[tipo]}
                          </Button>
                        ))}
                      </div>
                    ) : (
                      <Button className="w-full whitespace-nowrap sm:w-auto sm:flex-1" disabled>
                        <Download className="w-3.5 h-3.5 mr-1.5" /> Ative contrato automático no perfil
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="text-center py-10 rounded-[1.25rem] border border-dashed border-border bg-linen/40 dark:bg-muted/20">
                  <CreditCard className="w-9 h-9 text-sand mx-auto mb-3" strokeWidth={1.3} />
                  <p className="text-sm text-muted-foreground">Nenhuma cobrança cadastrada</p>
                  {data.status === "orcamento" && (
                    <p className="text-xs text-muted-foreground/70 mt-1">
                      Clique em "Fechar orçamento" para cadastrar os dados de cobrança
                    </p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Sidebar info */}
        <div className="space-y-5">
          {/* Destaque escuro: data e valor */}
          <div className="surface-ink rounded-[1.75rem] p-6">
            <p className="eyebrow text-ink/70">Data do evento</p>
            <div className="mt-4 flex items-end gap-4">
              <span className="text-7xl font-normal leading-none tabular">{formatDateSafe(data.dataEvento, "dd")}</span>
              <div className="pb-1.5">
                <p className="font-display text-xl font-semibold capitalize leading-none">{formatDateSafe(data.dataEvento, "MMMM")}</p>
                <p className="mt-1 text-sm text-ink/70 tabular">{formatDateSafe(data.dataEvento, "yyyy")} · {data.horario?.slice(0, 5) ?? "--:--"}</p>
              </div>
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-ink/10 pt-4">
              <span className="text-xs uppercase tracking-[0.12em] text-ink/65">Valor</span>
              <span className={`text-xl font-normal tabular ${getStatusAccentClass("confirmado")}`}>{formatCurrency(data.valorServico)}</span>
            </div>
          </div>

          <Card>
            <CardHeader className="pb-3">
              <SectionLabel>Informações</SectionLabel>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <p className="text-xs text-muted-foreground mb-1.5">Status atual</p>
                <Select value={data.status} onValueChange={handleStatusChange} disabled={isChangingStatus || concluido}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="orcamento">Orçamento</SelectItem>
                    <SelectItem value="confirmado">Confirmado</SelectItem>
                    <SelectItem value="concluido">Concluído</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Separator />
              <div>
                <p className="text-xs text-muted-foreground">Criado em</p>
                <p className="text-sm font-medium mt-0.5">
                  {formatDateSafe(data.createdAt, "dd/MM/yyyy 'às' HH:mm")}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Última atualização</p>
                <p className="text-sm font-medium mt-0.5">
                  {formatDateSafe(data.updatedAt, "dd/MM/yyyy 'às' HH:mm")}
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Status flow */}
          <Card>
            <CardHeader className="pb-3">
              <SectionLabel>Fluxo do contrato</SectionLabel>
            </CardHeader>
            <CardContent>
              <div className="relative space-y-4 before:absolute before:left-[0.95rem] before:top-4 before:bottom-4 before:w-px before:bg-border">
                {[
                  { status: "orcamento", label: "Orçamento" },
                  { status: "confirmado", label: "Confirmado" },
                  { status: "concluido", label: "Concluído" },
                ].map((step, idx) => {
                  const isActive = data.status === step.status;
                  const statusOrder = ["orcamento", "confirmado", "concluido"];
                  const currentIdx = statusOrder.indexOf(data.status);
                  const stepIdx = statusOrder.indexOf(step.status);
                  const isDone = stepIdx < currentIdx;

                  return (
                    <div key={step.status} className="relative flex items-center gap-3">
                      <div className={`size-8 rounded-full flex items-center justify-center text-xs font-medium shrink-0 transition-all
                        ${isActive ? "bg-terracotta text-ink shadow-[0_8px_18px_-8px_var(--sga-terracotta)]" : isDone ? "bg-terracotta-mist text-terracotta-deep dark:bg-terracotta/25 dark:text-sand" : "bg-card border border-border text-muted-foreground"}`}>
                        {isDone ? "✓" : idx + 1}
                      </div>
                      <span className={`text-sm ${isActive ? "font-medium text-terracotta-deep" : isDone ? "text-muted-foreground line-through" : "text-muted-foreground"}`}>
                        {step.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Modals */}
      <AlertDialog open={confirmarConclusao} onOpenChange={setConfirmarConclusao}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Concluir agendamento?</AlertDialogTitle>
            <AlertDialogDescription>
              Depois de concluído, o agendamento não pode mais ser alterado, nem voltar para outro status.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => updateStatusMutation.mutate({ id, status: "concluido" })}>
              Concluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AgendamentoModal
        open={showEdit}
        onClose={() => setShowEdit(false)}
        agendamento={data}
        onSuccess={() => {
          utils.agendamentos.byId.invalidate({ id });
          utils.agendamentos.list.invalidate();
          utils.dashboard.stats.invalidate();
        }}
      />

      <CobrancaModal
        open={showCobranca}
        onClose={() => setShowCobranca(false)}
        agendamentoId={id}
        cobranca={cobranca}
        agendamento={data}
        onSuccess={() => {
          utils.agendamentos.byId.invalidate({ id });
          utils.dashboard.stats.invalidate();
        }}
      />

      {dadosContrato && (
        <AjusteClausulasDialog
          agendamentoId={id}
          open={showClausulas}
          onOpenChange={setShowClausulas}
          dadosPreview={dadosContrato}
          disabled={!canUseContracts}
        />
      )}
    </div>
  );
}

function InfoItem({
  icon,
  label,
  value,
  valueClass = "",
  children,
}: {
  icon: React.ReactNode;
  label: string;
  value?: string;
  valueClass?: string;
  /** Conteúdo próprio no lugar do valor (ex.: a lista da equipe). */
  children?: React.ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <div className="size-9 rounded-full bg-linen dark:bg-muted flex items-center justify-center shrink-0 text-terracotta-deep dark:text-sand mt-0.5 [&_svg]:size-4 [&_svg]:stroke-[1.6]">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-[0.65rem] uppercase tracking-[0.12em] text-muted-foreground">{label}</p>
        {children ?? <p className={`text-sm mt-0.5 break-words ${valueClass || "font-medium"}`}>{value}</p>}
      </div>
    </div>
  );
}
