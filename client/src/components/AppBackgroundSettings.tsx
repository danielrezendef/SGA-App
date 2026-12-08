import { useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";
import { Loader2, Trash2, Upload, Wallpaper } from "lucide-react";
import { Button } from "@/components/ui/button";
import SettingsSection from "@/components/SettingsSection";
import { DEFAULT_BACKGROUND, removeBackground, uploadBackground, useAppBackground } from "@/lib/appBackground";
import { cn } from "@/lib/utils";

/** Envio da imagem de fundo. Fica salva só neste navegador. */
export default function AppBackgroundSettings() {
  const current = useAppBackground();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      await uploadBackground(file);
      toast.success("Fundo atualizado.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível usar esta imagem.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function onDrop(e: DragEvent<HTMLButtonElement>) {
    e.preventDefault();
    setDragging(false);
    void handleFile(e.dataTransfer.files?.[0]);
  }

  return (
    <SettingsSection icon={Wallpaper} title="Fundo do aplicativo" description="Envie uma imagem para usar como fundo. Ela fica salva neste navegador.">
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={e => void handleFile(e.target.files?.[0])}
        />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-stretch">
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            onDragOver={e => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            aria-label={current ? "Trocar imagem de fundo" : "Enviar imagem de fundo"}
            className={cn(
              "group relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed bg-linen/60 bg-cover bg-center text-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-72 dark:bg-muted/40",
              "border-transparent",
              dragging && "border-terracotta ring-2 ring-terracotta/40"
            )}
            style={{ backgroundImage: `url("${current ?? DEFAULT_BACKGROUND}")` }}
          >
            <span
              className={cn(
                "flex flex-col items-center gap-2 rounded-xl px-4 py-3 text-xs font-medium transition-opacity",
                "bg-black/45 text-white opacity-0 backdrop-blur-sm group-hover:opacity-100 group-focus-visible:opacity-100",
                (busy || dragging) && "opacity-100"
              )}
            >
              {busy ? (
                <Loader2 className="size-5 animate-spin" />
              ) : (
                <Upload className="size-5" strokeWidth={1.7} />
              )}
              {busy ? "Processando…" : "Trocar imagem"}
            </span>
          </button>

          <div className="flex flex-col justify-between gap-3 text-sm">
            <p className="text-muted-foreground">
              {current
                ? "Esta imagem está sendo usada como fundo."
                : "Usando o fundo padrão do aplicativo."}
              <br />
              <span className="text-xs">JPG, PNG ou WEBP, até 15 MB. Imagens grandes são reduzidas automaticamente.</span>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
                <Upload className="size-4" />
                {current ? "Trocar imagem" : "Enviar imagem"}
              </Button>
              {current && (
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={removeBackground}>
                  <Trash2 className="size-4" />
                  Voltar ao padrão
                </Button>
              )}
            </div>
          </div>
        </div>
      </SettingsSection>
  );
}
