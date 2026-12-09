import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { trechosDaClausula } from "@shared/contratoClausulas";

export type ClausulaTextoEditorHandle = {
  /** Insere {chave} onde está o cursor (ou no fim, se o editor nunca foi focado). */
  inserirCampo: (chave: string) => void;
  focus: () => void;
};

type Props = {
  value: string;
  onChange: (texto: string) => void;
  placeholder?: string;
  disabled?: boolean;
  maxLength?: number;
  className?: string;
  "aria-label"?: string;
};

// Campos automáticos aparecem destacados: negrito e 1px maiores que o texto.
const CLASSE_CAMPO = "font-bold text-[length:calc(1em+1px)]";

/** Texto do editor no formato salvo: campos viram {chave}, quebras viram \n. */
function serializar(raiz: Node): string {
  let out = "";
  const visitar = (no: Node) => {
    if (no.nodeType === Node.TEXT_NODE) {
      out += no.textContent ?? "";
      return;
    }
    if (!(no instanceof HTMLElement)) {
      no.childNodes.forEach(visitar);
      return;
    }
    if (no.dataset.campo) {
      out += `{${no.dataset.campo}}`;
      return;
    }
    if (no.tagName === "BR") {
      out += "\n";
      return;
    }
    // Navegadores às vezes criam <div>/<p> ao quebrar linha.
    const bloco = no.tagName === "DIV" || no.tagName === "P";
    if (bloco && out !== "" && !out.endsWith("\n")) out += "\n";
    no.childNodes.forEach(visitar);
  };
  raiz.childNodes.forEach(visitar);
  return out;
}

function criarCampo(chave: string) {
  const span = document.createElement("span");
  span.dataset.campo = chave;
  span.contentEditable = "false";
  span.className = CLASSE_CAMPO;
  span.textContent = `{${chave}}`;
  return span;
}

/** Monta o conteúdo do editor a partir do texto salvo. */
function renderizar(raiz: HTMLElement, texto: string) {
  const nos = trechosDaClausula(texto).map(t =>
    t.tipo === "campo" ? criarCampo(t.chave) : document.createTextNode(t.valor)
  );
  raiz.replaceChildren(...nos);
}

/** Posição (em caracteres do texto salvo) de um ponto do DOM dentro do editor. */
function offsetNoTexto(raiz: HTMLElement, no: Node, offset: number) {
  const range = document.createRange();
  range.setStart(raiz, 0);
  range.setEnd(no, offset);
  return serializar(range.cloneContents()).length;
}

/** Ponto do DOM correspondente a uma posição no texto salvo (conteúdo recém-renderizado). */
function pontoNoDom(raiz: HTMLElement, alvo: number): [Node, number] {
  let restante = alvo;
  const filhos = Array.from(raiz.childNodes);
  for (let i = 0; i < filhos.length; i++) {
    const no = filhos[i];
    const tamanho = serializar(wrap(no)).length;
    if (restante <= tamanho) {
      return no.nodeType === Node.TEXT_NODE ? [no, restante] : [raiz, restante === 0 ? i : i + 1];
    }
    restante -= tamanho;
  }
  return [raiz, filhos.length];
}

function wrap(no: Node) {
  const frag = document.createDocumentFragment();
  frag.appendChild(no.cloneNode(true));
  return frag;
}

function posicionarCursor(raiz: HTMLElement, posicao: number) {
  const [no, offset] = pontoNoDom(raiz, posicao);
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  range.setStart(no, offset);
  range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
}

/**
 * Editor do texto da cláusula. Funciona como um campo de texto comum, mas mostra os campos
 * automáticos ({valor}, {data_evento}...) em negrito e 1px maiores. O valor continua sendo texto
 * simples, com os campos entre chaves.
 */
const ClausulaTextoEditor = forwardRef<ClausulaTextoEditorHandle, Props>(function ClausulaTextoEditor(
  { value, onChange, placeholder, disabled, maxLength, className, "aria-label": ariaLabel },
  ref
) {
  const raizRef = useRef<HTMLDivElement>(null);
  // Último texto que saiu daqui: se `value` for igual, não re-renderiza (preserva o cursor).
  const ultimoEmitido = useRef<string | null>(null);
  const selecao = useRef<{ inicio: number; fim: number } | null>(null);
  const cursorPendente = useRef<number | null>(null);

  useLayoutEffect(() => {
    const raiz = raizRef.current;
    if (!raiz || value === ultimoEmitido.current) return;
    renderizar(raiz, value);
    ultimoEmitido.current = value;
    if (cursorPendente.current !== null) {
      raiz.focus();
      posicionarCursor(raiz, cursorPendente.current);
      selecao.current = { inicio: cursorPendente.current, fim: cursorPendente.current };
      cursorPendente.current = null;
    }
  }, [value]);

  // Guarda onde está o cursor (em posição de texto), para inserir campos depois.
  useEffect(() => {
    const aoMudarSelecao = () => {
      const raiz = raizRef.current;
      const sel = window.getSelection();
      if (!raiz || !sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      if (!raiz.contains(range.startContainer) || !raiz.contains(range.endContainer)) return;
      selecao.current = {
        inicio: offsetNoTexto(raiz, range.startContainer, range.startOffset),
        fim: offsetNoTexto(raiz, range.endContainer, range.endOffset),
      };
    };
    document.addEventListener("selectionchange", aoMudarSelecao);
    return () => document.removeEventListener("selectionchange", aoMudarSelecao);
  }, []);

  const emitir = useCallback(() => {
    const raiz = raizRef.current;
    if (!raiz) return;
    let texto = serializar(raiz);
    if (maxLength && texto.length > maxLength) {
      // Passou do limite: corta e redesenha com o cursor no fim.
      texto = texto.slice(0, maxLength);
      cursorPendente.current = texto.length;
      ultimoEmitido.current = null;
    } else {
      ultimoEmitido.current = texto;
    }
    onChange(texto);
  }, [onChange, maxLength]);

  useImperativeHandle(
    ref,
    () => ({
      inserirCampo: (chave: string) => {
        const token = `{${chave}}`;
        const { inicio, fim } = selecao.current ?? { inicio: value.length, fim: value.length };
        const novo = value.slice(0, inicio) + token + value.slice(fim);
        if (maxLength && novo.length > maxLength) return;
        cursorPendente.current = inicio + token.length;
        onChange(novo);
      },
      focus: () => raizRef.current?.focus(),
    }),
    [value, onChange, maxLength]
  );

  return (
    <div
      ref={raizRef}
      role="textbox"
      aria-multiline="true"
      aria-label={ariaLabel}
      aria-disabled={disabled || undefined}
      contentEditable={!disabled}
      suppressContentEditableWarning
      spellCheck
      data-placeholder={placeholder}
      onInput={emitir}
      onKeyDown={e => {
        if (e.key === "Enter") {
          e.preventDefault();
          document.execCommand("insertLineBreak");
        }
      }}
      onPaste={e => {
        // Cola só texto (sem formatação de outro lugar).
        e.preventDefault();
        document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
      }}
      onDrop={e => e.preventDefault()}
      onBlur={() => {
        // Campo digitado à mão ({valor}) vira destaque ao sair do editor.
        const raiz = raizRef.current;
        if (raiz && serializar(raiz) === value) renderizar(raiz, value);
      }}
      className={cn(
        "border-input focus-visible:border-ring focus-visible:ring-ring/50 dark:bg-input/30 min-h-16 w-full cursor-text whitespace-pre-wrap break-words rounded-xl border bg-card/80 px-3.5 py-2.5 text-base shadow-[inset_0_1px_2px_rgb(36_35_31/0.04)] transition-[color,box-shadow] outline-none focus-visible:ring-[3px] md:text-sm",
        "empty:before:pointer-events-none empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)]",
        disabled && "cursor-not-allowed opacity-50",
        className
      )}
    />
  );
});

export default ClausulaTextoEditor;
