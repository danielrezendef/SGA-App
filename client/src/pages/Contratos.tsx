import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation, useSearch } from "wouter";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import PageHeader, { SectionLabel } from "@/components/PageHeader";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FileText, IdCard, Info, Loader2, Pencil, Plus, Search, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DOCUMENTO_MAX, documentoValido, formatarDocumento, rotuloDocumento } from "@shared/documento";
import { useAppAuth } from "@/contexts/AuthContext";
import ModeloContratoCard from "@/components/contrato/ModeloContratoCard";

type FormDataType = {
  nomeCompleto: string;
  cpf: string;
  cep: string;
  rua: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  estado: string;
  isDefault: boolean;
};

const initialFormData: FormDataType = {
  nomeCompleto: "",
  cpf: "",
  cep: "",
  rua: "",
  numero: "",
  complemento: "",
  bairro: "",
  cidade: "",
  estado: "",
  isDefault: false,
};

type ContratoItem = inferRouterOutputs<AppRouter>["contratos"]["list"][number];
type Aba = "dados" | "modelo";

function contratoToForm(contrato: ContratoItem): FormDataType {
  return {
    nomeCompleto: contrato.nomeCompleto ?? "",
    cpf: contrato.cpf ?? "",
    cep: contrato.cep ?? "",
    rua: contrato.rua ?? "",
    numero: contrato.numero ?? "",
    complemento: contrato.complemento ?? "",
    bairro: contrato.bairro ?? "",
    cidade: contrato.cidade ?? "",
    estado: contrato.estado ?? "",
    isDefault: contrato.isDefault,
  };
}

/** Pontinho na aba quando há alterações não salvas. */
function PontoAlterado() {
  return <span className="size-1.5 shrink-0 rounded-full bg-terracotta" aria-label="alterações não salvas" />;
}

/** Linha de leitura (rótulo pequeno + valor). */
function Dado({ rotulo, children, className }: { rotulo: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0 space-y-1", className)}>
      <dt className="text-xs text-muted-foreground">{rotulo}</dt>
      <dd className="break-words text-[0.95rem] font-medium leading-snug">{children || "—"}</dd>
    </div>
  );
}

/** Campo do formulário (rótulo + input), com largura em colunas de uma grade de 6. */
function Campo({
  id,
  rotulo,
  obrigatorio,
  className,
  children,
}: {
  id: string;
  rotulo: string;
  obrigatorio?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("space-y-2", className)}>
      <Label htmlFor={id}>
        {rotulo}
        {obrigatorio && <span className="text-terracotta-deep">*</span>}
      </Label>
      {children}
    </div>
  );
}

export default function Contratos() {
  const { user } = useAppAuth();
  const canUseContracts = Boolean(user?.gerarContratoAutomaticamente);
  const utils = trpc.useUtils();
  const [, navigate] = useLocation();
  const search = useSearch();
  const aba: Aba = new URLSearchParams(search).get("aba") === "modelo" ? "modelo" : "dados";
  const trocarAba = (valor: string) =>
    navigate(valor === "modelo" ? "/contratos?aba=modelo" : "/contratos", { replace: true });

  const [formData, setFormData] = useState<FormDataType>(initialFormData);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [mode, setMode] = useState<"view" | "edit" | "create">("view");
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [isSearchingCep, setIsSearchingCep] = useState(false);
  const [modeloAlterado, setModeloAlterado] = useState(false);
  const aoMudarModelo = useCallback((alterado: boolean) => setModeloAlterado(alterado), []);

  const {
    data: contratos = [],
    isLoading,
    isFetching,
  } = trpc.contratos.list.useQuery(undefined, {
    staleTime: 1000 * 60 * 5,
    refetchOnWindowFocus: false,
    retry: false,
  });

  const orderedContratos = useMemo(
    () => [...contratos].sort((a, b) => Number(b.isDefault) - Number(a.isDefault)),
    [contratos]
  );
  const selectedContrato = contratos.find(item => item.id === selectedId) ?? null;

  useEffect(() => {
    if (isLoading) return;
    if (mode === "create") return;
    const selected = contratos.find(item => item.id === selectedId);
    const next = selected ?? contratos.find(item => item.isDefault) ?? contratos[0];
    if (next) {
      setSelectedId(next.id);
      setFormData(contratoToForm(next));
    } else {
      setSelectedId(null);
      setFormData(initialFormData);
      setMode("create");
    }
  }, [contratos, isLoading, mode, selectedId]);

  const invalidateContratos = async () => {
    await Promise.all([utils.contratos.list.invalidate(), utils.contratos.get.invalidate()]);
  };

  const createMutation = trpc.contratos.create.useMutation({
    onSuccess: async created => {
      await invalidateContratos();
      setSelectedId(created.id);
      setMode("view");
      toast.success("Dados de contrato adicionados.");
    },
    onError: err => toast.error(err.message),
  });

  const updateMutation = trpc.contratos.update.useMutation({
    onSuccess: async () => {
      await invalidateContratos();
      setMode("view");
      toast.success("Dados de contrato atualizados.");
    },
    onError: err => toast.error(err.message),
  });

  const setDefaultMutation = trpc.contratos.setDefault.useMutation({
    onSuccess: async () => {
      toast.success("Cadastro padrão atualizado.");
      await invalidateContratos();
    },
    onError: err => toast.error(err.message),
  });

  const deleteMutation = trpc.contratos.delete.useMutation({
    onSuccess: async () => {
      await invalidateContratos();
      setDeleteId(null);
      setSelectedId(null);
      setMode("view");
      toast.success("Dados de contrato removidos.");
    },
    onError: err => toast.error(err.message),
  });

  const handleChange = (field: keyof FormDataType, value: string | boolean) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleCpfChange = (value: string) => {
    handleChange("cpf", formatarDocumento(value));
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
      setFormData(prev => ({
        ...prev,
        rua: data.logradouro || prev.rua,
        bairro: data.bairro || prev.bairro,
        cidade: data.localidade || prev.cidade,
        estado: data.uf || prev.estado,
      }));
    } catch {
      toast.error("Erro ao buscar CEP");
    } finally {
      setIsSearchingCep(false);
    }
  };

  const handleCepChange = (value: string) => {
    let formatted = value.replace(/\D/g, "").slice(0, 8);
    if (formatted.length > 5) formatted = formatted.replace(/(\d{5})(\d)/, "$1-$2");
    handleChange("cep", formatted);
    if (formatted.replace(/\D/g, "").length === 8) {
      void searchCep(formatted.replace(/\D/g, ""));
    }
  };

  const startCreate = () => {
    setSelectedId(null);
    setFormData({ ...initialFormData, isDefault: contratos.length === 0 });
    setMode("create");
  };

  const selectContrato = (id: number) => {
    const contrato = contratos.find(item => item.id === id);
    if (!contrato) return;
    setSelectedId(id);
    setFormData(contratoToForm(contrato));
    setMode("view");
  };

  const cancelForm = () => {
    if (selectedContrato) {
      setFormData(contratoToForm(selectedContrato));
      setMode("view");
    } else if (contratos.length > 0) {
      selectContrato(contratos.find(item => item.isDefault)?.id ?? contratos[0].id);
    } else {
      setFormData(initialFormData);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canUseContracts) {
      toast.error("Ative a emissão automática de contrato no perfil.");
      return;
    }
    if (
      !formData.nomeCompleto ||
      !formData.cpf ||
      !formData.rua ||
      !formData.numero ||
      !formData.bairro ||
      !formData.cidade ||
      !formData.estado
    ) {
      toast.error("Preencha todos os campos obrigatórios.");
      return;
    }
    if (!documentoValido(formData.cpf)) {
      toast.error("Informe um CPF ou CNPJ válido.");
      return;
    }

    const payload = {
      nomeCompleto: formData.nomeCompleto.trim(),
      cpf: formData.cpf.trim(),
      cep: formData.cep.trim(),
      rua: formData.rua.trim(),
      numero: formData.numero.trim(),
      complemento: formData.complemento.trim(),
      bairro: formData.bairro.trim(),
      cidade: formData.cidade.trim(),
      estado: formData.estado.trim(),
    };

    if (mode === "edit" && selectedContrato) {
      updateMutation.mutate({ id: selectedContrato.id, ...payload });
    } else {
      createMutation.mutate({ ...payload, isDefault: formData.isDefault });
    }
  };

  const isSaving = createMutation.isPending || updateMutation.isPending;
  const editando = mode !== "view";
  // A lista lateral só aparece quando há mais de um cadastro (ou um novo sendo criado ao lado de outros).
  const mostrarLista = contratos.length > 1 || (mode === "create" && contratos.length > 0);

  const tituloDetalhe =
    mode === "create"
      ? contratos.length === 0
        ? "Cadastre seus dados"
        : "Novo cadastro"
      : mode === "edit"
        ? "Editar cadastro"
        : selectedContrato?.nomeCompleto || "Dados cadastrais";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title={
          <span className="inline-flex items-center gap-3">
            Contratos
            {(isLoading || isFetching) && <Loader2 className="size-5 animate-spin text-terracotta-deep" />}
          </span>
        }
        description="Seus dados como contratada e o texto usado nos contratos gerados."
      />

      {!canUseContracts && (
        <div className="flex items-start gap-3 rounded-[1.25rem] border border-terracotta/30 bg-terracotta-mist/40 p-4 text-sm">
          <Info className="mt-0.5 size-4 shrink-0 text-terracotta-deep" />
          <p>
            A emissão de contratos está desativada. Para editar, ative{" "}
            <button
              type="button"
              onClick={() => navigate("/perfil")}
              className="font-medium text-terracotta-deep underline underline-offset-2"
            >
              “Emitir contrato automaticamente” no perfil
            </button>
            .
          </p>
        </div>
      )}

      <Tabs value={aba} onValueChange={trocarAba} className="gap-5">
        <TabsList className="grid h-11 w-full grid-cols-2 sm:inline-flex sm:w-fit">
          <TabsTrigger value="dados" className="gap-2 px-3 text-[0.8125rem] sm:px-5 sm:text-sm">
            <IdCard className="hidden sm:block" /> Dados cadastrais
            {editando && <PontoAlterado />}
          </TabsTrigger>
          <TabsTrigger value="modelo" className="gap-2 px-3 text-[0.8125rem] sm:px-5 sm:text-sm">
            <FileText className="hidden sm:block" /> Modelo do contrato
            {modeloAlterado && <PontoAlterado />}
          </TabsTrigger>
        </TabsList>

        {/* As duas abas ficam montadas: trocar de aba não perde o que está sendo editado. */}
        <TabsContent value="dados" forceMount className="space-y-4 data-[state=inactive]:hidden">
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 text-sm text-muted-foreground">
              Quem assina como contratada.
            </p>
            {contratos.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                className="shrink-0 whitespace-nowrap"
                onClick={startCreate}
                disabled={!canUseContracts || editando}
              >
                <Plus className="size-4" /> Novo cadastro
              </Button>
            )}
          </div>

          <div className={cn("grid gap-5", mostrarLista && "lg:grid-cols-[300px_minmax(0,1fr)]")}>
            {mostrarLista && (
              <div
                role="list"
                aria-label="Cadastros"
                className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] lg:mx-0 [&::-webkit-scrollbar]:hidden lg:flex-col lg:overflow-visible lg:px-0"
              >
                {orderedContratos.map(contrato => {
                  const ativo = selectedId === contrato.id && mode !== "create";
                  return (
                    <button
                      key={contrato.id}
                      role="listitem"
                      type="button"
                      onClick={() => selectContrato(contrato.id)}
                      aria-current={ativo ? "true" : undefined}
                      className={cn(
                        "w-[15rem] shrink-0 rounded-[1.25rem] border p-4 text-left transition-all hover:bg-linen lg:w-full dark:hover:bg-muted/50",
                        ativo
                          ? "border-terracotta/50 bg-terracotta-mist/60 shadow-[var(--shadow-soft)] dark:bg-terracotta/15"
                          : "border-border/70 bg-card/60"
                      )}
                    >
                      <span className="block truncate font-medium leading-tight">{contrato.nomeCompleto}</span>
                      <span className="mt-1.5 block text-xs text-muted-foreground">{contrato.cpf}</span>
                      <span className="mt-0.5 flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-xs text-muted-foreground">
                          {contrato.cidade} - {contrato.estado}
                        </span>
                        {contrato.isDefault && (
                          <Badge className="shrink-0 bg-terracotta text-ink">
                            <Star className="size-3 fill-current" /> Padrão
                          </Badge>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <Card className="gap-5">
              <CardHeader>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <SectionLabel>{editando ? "Contratada" : "Contratada nos contratos"}</SectionLabel>
                    <CardTitle className="flex flex-wrap items-center gap-2 font-display text-xl font-semibold">
                      <span className="min-w-0 break-words">{tituloDetalhe}</span>
                    </CardTitle>
                    {editando && (
                      <CardDescription>
                        {mode === "create" && contratos.length === 0
                          ? "Eles aparecem como contratada em todos os contratos gerados."
                          : "Campos com * são obrigatórios. Pelo CEP o endereço é preenchido sozinho."}
                      </CardDescription>
                    )}
                  </div>
                  {selectedContrato && !editando && (
                    <div className="flex shrink-0 flex-wrap gap-2">
                      {!selectedContrato.isDefault && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="whitespace-nowrap"
                          onClick={() => setDefaultMutation.mutate({ id: selectedContrato.id })}
                          disabled={!canUseContracts || setDefaultMutation.isPending}
                        >
                          {setDefaultMutation.isPending ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <Star className="size-4" />
                          )}
                          Tornar padrão
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="whitespace-nowrap"
                        onClick={() => setMode("edit")}
                        disabled={!canUseContracts}
                      >
                        <Pencil className="size-4" /> Editar
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        onClick={() => setDeleteId(selectedContrato.id)}
                        disabled={!canUseContracts}
                        aria-label="Excluir cadastro"
                        title="Excluir cadastro"
                      >
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    </div>
                  )}
                </div>
              </CardHeader>

              <CardContent>
                {isLoading ? (
                  <div className="flex justify-center py-8">
                    <Loader2 className="size-5 animate-spin" />
                  </div>
                ) : !editando && selectedContrato ? (
                  // Leitura: dados limpos, sem campos desabilitados.
                  <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                    <Dado rotulo={rotuloDocumento(selectedContrato.cpf)}>{selectedContrato.cpf}</Dado>
                    <Dado rotulo="Endereço" className="sm:col-span-2">
                      {selectedContrato.rua}, {selectedContrato.numero}
                      {selectedContrato.complemento ? ` - ${selectedContrato.complemento}` : ""}
                      <span className="mt-0.5 block text-sm font-normal text-muted-foreground">
                        {selectedContrato.bairro} · {selectedContrato.cidade} - {selectedContrato.estado}
                        {selectedContrato.cep ? ` · CEP ${selectedContrato.cep}` : ""}
                      </span>
                    </Dado>
                  </dl>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-6">
                    <div className="grid grid-cols-6 gap-4">
                      <Campo id="nomeCompleto" rotulo="Nome completo" obrigatorio className="col-span-6">
                        <Input
                          id="nomeCompleto"
                          value={formData.nomeCompleto}
                          onChange={e => handleChange("nomeCompleto", e.target.value)}
                          disabled={!canUseContracts || isSaving}
                          autoComplete="name"
                        />
                      </Campo>
                      <Campo id="cpf" rotulo="CPF ou CNPJ" obrigatorio className="col-span-6 sm:col-span-3">
                        <Input
                          id="cpf"
                          value={formData.cpf}
                          onChange={e => handleCpfChange(e.target.value)}
                          placeholder="CPF ou CNPJ"
                          maxLength={DOCUMENTO_MAX}
                          autoCapitalize="characters"
                          disabled={!canUseContracts || isSaving}
                        />
                      </Campo>
                      <Campo id="cep" rotulo="CEP" className="col-span-6 sm:col-span-3">
                        <div className="relative">
                          <Input
                            id="cep"
                            value={formData.cep}
                            onChange={e => handleCepChange(e.target.value)}
                            placeholder="00000-000"
                            inputMode="numeric"
                            autoComplete="postal-code"
                            disabled={!canUseContracts || isSaving}
                          />
                          {isSearchingCep && (
                            <Search className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-pulse text-muted-foreground" />
                          )}
                        </div>
                      </Campo>
                      <Campo id="rua" rotulo="Rua" obrigatorio className="col-span-6 sm:col-span-4">
                        <Input
                          id="rua"
                          value={formData.rua}
                          onChange={e => handleChange("rua", e.target.value)}
                          disabled={!canUseContracts || isSaving}
                        />
                      </Campo>
                      <Campo id="numero" rotulo="Número" obrigatorio className="col-span-2">
                        <Input
                          id="numero"
                          value={formData.numero}
                          onChange={e => handleChange("numero", e.target.value)}
                          disabled={!canUseContracts || isSaving}
                        />
                      </Campo>
                      <Campo id="complemento" rotulo="Complemento" className="col-span-4 sm:col-span-3">
                        <Input
                          id="complemento"
                          value={formData.complemento}
                          onChange={e => handleChange("complemento", e.target.value)}
                          disabled={!canUseContracts || isSaving}
                        />
                      </Campo>
                      <Campo id="bairro" rotulo="Bairro" obrigatorio className="col-span-6 sm:col-span-3">
                        <Input
                          id="bairro"
                          value={formData.bairro}
                          onChange={e => handleChange("bairro", e.target.value)}
                          disabled={!canUseContracts || isSaving}
                        />
                      </Campo>
                      <Campo id="cidade" rotulo="Cidade" obrigatorio className="col-span-4">
                        <Input
                          id="cidade"
                          value={formData.cidade}
                          onChange={e => handleChange("cidade", e.target.value)}
                          disabled={!canUseContracts || isSaving}
                        />
                      </Campo>
                      <Campo id="estado" rotulo="UF" obrigatorio className="col-span-2">
                        <Input
                          id="estado"
                          value={formData.estado}
                          onChange={e => handleChange("estado", e.target.value.toUpperCase())}
                          maxLength={2}
                          disabled={!canUseContracts || isSaving}
                        />
                      </Campo>
                    </div>

                    {mode === "create" && contratos.length > 0 && (
                      <label className="flex cursor-pointer items-center justify-between gap-4 rounded-[1.25rem] border border-border/70 p-4">
                        <span className="min-w-0">
                          <span className="block text-sm font-medium">Usar como padrão</span>
                          <span className="block text-xs text-muted-foreground">
                            Entra nos contratos novos no lugar do padrão atual.
                          </span>
                        </span>
                        <Switch
                          checked={formData.isDefault}
                          onCheckedChange={v => handleChange("isDefault", v)}
                          disabled={!canUseContracts || isSaving}
                        />
                      </label>
                    )}

                    <div className="grid grid-cols-2 gap-2 border-t border-border/60 pt-4 sm:flex sm:justify-end">
                      {contratos.length > 0 && (
                        <Button type="button" variant="outline" onClick={cancelForm} disabled={isSaving}>
                          Cancelar
                        </Button>
                      )}
                      <Button
                        type="submit"
                        disabled={!canUseContracts || isSaving}
                        className={cn("sm:min-w-32", contratos.length === 0 && "col-span-2")}
                      >
                        {isSaving && <Loader2 className="size-4 animate-spin" />}
                        Salvar
                      </Button>
                    </div>
                  </form>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="modelo" forceMount className="data-[state=inactive]:hidden">
          <ModeloContratoCard disabled={!canUseContracts} onAlteradoChange={aoMudarModelo} />
        </TabsContent>
      </Tabs>

      <AlertDialog open={deleteId !== null} onOpenChange={open => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir este cadastro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. Se este for o padrão, outro cadastro será escolhido automaticamente.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90"
              onClick={() => deleteId && deleteMutation.mutate({ id: deleteId })}
            >
              {deleteMutation.isPending && <Loader2 className="size-4 animate-spin" />} Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
