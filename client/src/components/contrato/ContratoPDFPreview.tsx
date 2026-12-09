import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DadosContratoPDF } from "@/lib/contratoPdf";
import type { ClausulaContrato } from "@shared/contratoClausulas";

type Props = {
  dados: DadosContratoPDF;
  clausulas: ClausulaContrato[];
  className?: string;
};

type Pagina = { url: string; largura: number; altura: number };

/**
 * Leitor de PDF (pdf.js, versão "legacy" para funcionar também em celulares/tablets mais antigos).
 * Carregado só quando a pré-visualização abre.
 */
let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;
function carregarPdfJs() {
  pdfjsPromise ??= Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
  ]).then(([pdfjs, worker]) => {
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    return pdfjs as unknown as typeof import("pdfjs-dist");
  });
  return pdfjsPromise;
}

/** Nitidez: desenha a página na largura em que aparece × densidade da tela (com limites). */
function escalaPara(larguraTela: number, larguraPdf: number) {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  return Math.min(4, Math.max(1.5, (larguraTela * dpr) / larguraPdf));
}

/**
 * Pré-visualização fiel do contrato: gera o MESMO PDF do botão "Baixar Contrato e Recibo"
 * (mesmo componente, mesmos dados) e desenha cada página dele. Funciona igual em qualquer
 * navegador, inclusive celular.
 */
export default function ContratoPDFPreview({ dados, clausulas, className }: Props) {
  const [paginas, setPaginas] = useState<Pagina[]>([]);
  const [gerando, setGerando] = useState(true);
  const [erro, setErro] = useState(false);
  const geracao = useRef(0);
  const urlsAtuais = useRef<string[]>([]);
  const caixaRef = useRef<HTMLDivElement>(null);

  // Chave estável: só regera quando os dados ou as cláusulas mudam de fato.
  const chave = JSON.stringify({ dados: { ...dados, contratada: { ...dados.contratada, dataAssinatura: undefined } }, clausulas });

  useEffect(() => {
    const minha = ++geracao.current;
    setGerando(true);
    setErro(false);
    // Espera a digitação parar antes de regerar.
    const timer = window.setTimeout(async () => {
      const novas: string[] = [];
      try {
        const [{ PDFRecibo }, { pdf }, pdfjs] = await Promise.all([
          import("@/components/PDFRecibo"),
          import("@react-pdf/renderer"),
          carregarPdfJs(),
        ]);
        const blob = await pdf(<PDFRecibo tipoDocumento="contrato" {...dados} clausulas={clausulas} />).toBlob();
        if (minha !== geracao.current) return;

        const tarefa = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
        const doc = await tarefa.promise;
        const larguraTela = caixaRef.current?.clientWidth || 600;
        const resultado: Pagina[] = [];
        try {
          for (let n = 1; n <= doc.numPages; n++) {
            const pagina = await doc.getPage(n);
            const base = pagina.getViewport({ scale: 1 });
            const viewport = pagina.getViewport({ scale: escalaPara(larguraTela, base.width) });
            const canvas = document.createElement("canvas");
            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);
            await pagina.render({ canvas, viewport }).promise;
            const imagem = await new Promise<Blob | null>(r => canvas.toBlob(r, "image/png"));
            if (!imagem) throw new Error("falha ao desenhar a página");
            const url = URL.createObjectURL(imagem);
            novas.push(url);
            resultado.push({ url, largura: base.width, altura: base.height });
            if (minha !== geracao.current) break;
          }
        } finally {
          await tarefa.destroy();
        }
        if (minha !== geracao.current) {
          novas.forEach(u => URL.revokeObjectURL(u));
          return;
        }
        urlsAtuais.current.forEach(u => URL.revokeObjectURL(u));
        urlsAtuais.current = novas;
        setPaginas(resultado);
      } catch (e) {
        novas.forEach(u => URL.revokeObjectURL(u));
        console.error("[contrato] falha na pré-visualização", e);
        if (minha === geracao.current) setErro(true);
      } finally {
        if (minha === geracao.current) setGerando(false);
      }
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  // Libera as imagens ao sair.
  useEffect(
    () => () => {
      geracao.current++;
      urlsAtuais.current.forEach(u => URL.revokeObjectURL(u));
    },
    []
  );

  if (erro) {
    return (
      <p className="rounded-[1.25rem] border border-destructive/30 p-6 text-center text-sm text-destructive">
        Não foi possível gerar a pré-visualização do contrato.
      </p>
    );
  }

  return (
    <div
      ref={caixaRef}
      className={cn(
        "relative overflow-y-auto overscroll-contain rounded-[1.25rem] border border-border/70 bg-neutral-300/60 p-3 sm:p-5 dark:bg-neutral-800/60",
        className
      )}
    >
      {paginas.length > 0 ? (
        <div className="mx-auto flex max-w-[860px] flex-col gap-3 sm:gap-5">
          {paginas.map((p, i) => (
            <img
              key={p.url}
              src={p.url}
              alt={`Página ${i + 1} de ${paginas.length} do contrato`}
              width={p.largura}
              height={p.altura}
              className="block h-auto w-full bg-white shadow-[0_2px_10px_rgb(0_0_0/0.18)]"
              draggable={false}
            />
          ))}
        </div>
      ) : (
        // Folha A4 vazia enquanto gera pela primeira vez.
        <div className="mx-auto aspect-[210/297] w-full max-w-[860px] animate-pulse bg-white/70" />
      )}
      {gerando && (
        <div className="pointer-events-none sticky bottom-2 flex justify-center">
          <span className="flex items-center gap-2 rounded-full bg-card/95 px-3 py-1.5 text-xs text-muted-foreground shadow">
            <Loader2 className="size-3.5 animate-spin" /> {paginas.length ? "Atualizando…" : "Gerando contrato…"}
          </span>
        </div>
      )}
    </div>
  );
}
