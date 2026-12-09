import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Lock, Plus, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import ClausulaTextoEditor, { type ClausulaTextoEditorHandle } from "@/components/contrato/ClausulaTextoEditor";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  CAMPOS_CONTRATO,
  LIMITES_CLAUSULAS,
  TITULO_PADRAO,
  camposDesconhecidos,
  clausulasNumeradas,
  ehTitulo,
  novoIdClausula,
  type ClausulaContrato,
} from "@shared/contratoClausulas";
import ContratoPDFPreview from "@/components/contrato/ContratoPDFPreview";
import type { DadosContratoPDF } from "@/lib/contratoPdf";

type Props = {
  value: ClausulaContrato[];
  onChange: (clausulas: ClausulaContrato[]) => void;
  /** Dados do contrato na pré-visualização (exemplo no modelo; dados reais no agendamento). */
  dadosPreview: DadosContratoPDF;
  /** Altura da pré-visualização do PDF. */
  classePreview?: string;
  disabled?: boolean;
};

/**
 * Editor das cláusulas do contrato: adicionar, remover, reordenar, desativar e editar
 * título da seção e texto, com campos automáticos ({valor}, {data_evento}, ...).
 */
export default function ClausulasEditor({ value, onChange, dadosPreview, classePreview, disabled }: Props) {
  const [preview, setPreview] = useState(false);
  // Editor de texto de cada cláusula, para inserir o campo automático onde está o cursor.
  const textareas = useRef(new Map<string, ClausulaTextoEditorHandle>());
  const numeros = new Map(clausulasNumeradas(value).map(c => [c.id, c.numero]));
  // O título fica sempre em primeiro: as cláusulas começam depois dele e não sobem acima dele.
  const inicio = value[0] && ehTitulo(value[0]) ? 1 : 0;
  const totalClausulas = value.length - inicio;

  const atualizar = (id: string, patch: Partial<ClausulaContrato>) =>
    onChange(value.map(c => (c.id === id ? { ...c, ...patch } : c)));

  const mover = (indice: number, delta: -1 | 1) => {
    const destino = indice + delta;
    if (destino < inicio || destino >= value.length) return;
    const nova = [...value];
    [nova[indice], nova[destino]] = [nova[destino], nova[indice]];
    onChange(nova);
  };

  const remover = (id: string) => onChange(value.filter(c => c.id !== id));

  const adicionar = (depoisDe?: number) => {
    const nova: ClausulaContrato = { id: novoIdClausula(), secao: "", texto: "", ativa: true };
    const lista = [...value];
    lista.splice(depoisDe === undefined ? lista.length : depoisDe + 1, 0, nova);
    onChange(lista);
    // Foca o texto da cláusula nova assim que ela aparecer.
    window.setTimeout(() => textareas.current.get(nova.id)?.focus(), 50);
  };

  const inserirCampo = (clausula: ClausulaContrato, chave: string) =>
    textareas.current.get(clausula.id)?.inserirCampo(chave);

  const ativas = numeros.size;
  const limiteAtingido = totalClausulas >= LIMITES_CLAUSULAS.quantidade;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {ativas} {ativas === 1 ? "cláusula ativa" : "cláusulas ativas"}
          {totalClausulas !== ativas && ` · ${totalClausulas - ativas} fora do contrato`}
        </p>
        <Button type="button" variant="outline" size="sm" className="shrink-0 whitespace-nowrap" onClick={() => setPreview(p => !p)}>
          {preview ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          {preview ? (
            <>
              <span className="sm:hidden">Editar</span>
              <span className="hidden sm:inline">Voltar à edição</span>
            </>
          ) : (
            "Pré-visualizar"
          )}
        </Button>
      </div>

      {preview ? (
        <ContratoPDFPreview
          dados={dadosPreview}
          clausulas={value}
          className={classePreview ?? "h-[75dvh] min-h-[420px]"}
        />
      ) : (
        <div className="space-y-3">
          {value.map((clausula, indice) => {
            if (ehTitulo(clausula)) {
              return (
                <div key={clausula.id} className="rounded-[1.25rem] border border-terracotta/30 bg-terracotta-mist/30 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="whitespace-nowrap text-xs font-semibold uppercase tracking-[0.14em] text-terracotta-deep">
                      Título do contrato
                    </p>
                    <span
                      className="flex items-center gap-1 whitespace-nowrap text-xs text-muted-foreground"
                      title="O título fica sempre no topo do contrato"
                    >
                      <Lock className="size-3.5" />
                      <span className="hidden sm:inline">Fixo no topo</span>
                    </span>
                  </div>
                  {/* Cresce em altura para mostrar o título inteiro (no celular ele quebra a linha). */}
                  <Textarea
                    value={clausula.texto}
                    onChange={e => atualizar(clausula.id, { texto: e.target.value.replace(/\s*\n\s*/g, " ") })}
                    onKeyDown={e => e.key === "Enter" && e.preventDefault()}
                    rows={1}
                    placeholder={TITULO_PADRAO}
                    maxLength={LIMITES_CLAUSULAS.titulo}
                    disabled={disabled}
                    aria-label="Título do contrato"
                    className="mt-3 min-h-0 resize-none rounded-[1.25rem] text-center font-semibold uppercase placeholder:font-normal"
                  />
                  {!clausula.texto.trim() && (
                    <p className="mt-2 text-xs text-muted-foreground">Em branco, sai o título padrão.</p>
                  )}
                </div>
              );
            }
            const numero = numeros.get(clausula.id);
            const desconhecidos = camposDesconhecidos(clausula.texto);
            return (
              <div
                key={clausula.id}
                className={cn(
                  "rounded-[1.25rem] border border-border/70 bg-card/60 p-4 transition-opacity",
                  !clausula.ativa && "opacity-60"
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terracotta-deep">
                    {numero ? `Cláusula ${numero}` : clausula.ativa ? "Sem texto" : "Fora do contrato"}
                  </p>
                  <div className="flex items-center gap-1">
                    <label className="mr-2 flex items-center gap-2 text-xs text-muted-foreground">
                      <Switch
                        checked={clausula.ativa}
                        onCheckedChange={ativa => atualizar(clausula.id, { ativa })}
                        disabled={disabled}
                        aria-label="Incluir no contrato"
                      />
                      <span className="whitespace-nowrap">No contrato</span>
                    </label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      onClick={() => mover(indice, -1)}
                      disabled={disabled || indice <= inicio}
                      title="Subir"
                      aria-label="Subir cláusula"
                    >
                      <ArrowUp className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      onClick={() => mover(indice, 1)}
                      disabled={disabled || indice === value.length - 1}
                      title="Descer"
                      aria-label="Descer cláusula"
                    >
                      <ArrowDown className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => remover(clausula.id)}
                      disabled={disabled}
                      title="Remover"
                      aria-label="Remover cláusula"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>

                <div className="mt-3 space-y-2.5">
                  <Input
                    value={clausula.secao}
                    onChange={e => atualizar(clausula.id, { secao: e.target.value })}
                    placeholder="Título da seção (ex.: DA MULTA) — vazio continua a seção anterior"
                    maxLength={LIMITES_CLAUSULAS.secao}
                    disabled={disabled}
                    aria-label="Título da seção"
                    className="font-medium uppercase placeholder:normal-case"
                  />
                  <ClausulaTextoEditor
                    ref={el => {
                      if (el) textareas.current.set(clausula.id, el);
                      else textareas.current.delete(clausula.id);
                    }}
                    value={clausula.texto}
                    onChange={texto => atualizar(clausula.id, { texto })}
                    placeholder="Texto da cláusula…"
                    maxLength={LIMITES_CLAUSULAS.texto}
                    disabled={disabled}
                    aria-label="Texto da cláusula"
                    className="min-h-20 leading-relaxed"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 text-[0.7rem] text-muted-foreground">Inserir:</span>
                    {CAMPOS_CONTRATO.map(campo => (
                      <button
                        key={campo.chave}
                        type="button"
                        onClick={() => inserirCampo(clausula, campo.chave)}
                        disabled={disabled}
                        className="whitespace-nowrap rounded-full border border-border/70 px-2.5 py-0.5 text-[0.7rem] text-muted-foreground transition-colors hover:border-terracotta/50 hover:bg-terracotta/10 hover:text-terracotta-deep disabled:pointer-events-none disabled:opacity-50"
                        title={`Insere {${campo.chave}} — no contrato vira o ${campo.label.toLowerCase()}`}
                      >
                        {campo.label}
                      </button>
                    ))}
                  </div>
                  {desconhecidos.length > 0 && (
                    <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                      Campo não reconhecido: {desconhecidos.map(d => `{${d}}`).join(", ")}. Ele sairá como texto.
                      Use os botões acima para inserir campos válidos.
                    </p>
                  )}
                </div>

                <div className="mt-3 flex justify-end">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs text-muted-foreground"
                    onClick={() => adicionar(indice)}
                    disabled={disabled || limiteAtingido}
                  >
                    <Plus className="size-3.5" /> Cláusula abaixo desta
                  </Button>
                </div>
              </div>
            );
          })}

          <Button
            type="button"
            variant="outline"
            className="w-full border-dashed"
            onClick={() => adicionar()}
            disabled={disabled || limiteAtingido}
          >
            <Plus className="size-4" /> Adicionar cláusula
          </Button>
        </div>
      )}
    </div>
  );
}
