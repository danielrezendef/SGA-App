import { Button } from "@/components/ui/button";
import { Home } from "lucide-react";
import { useLocation } from "wouter";
import officialLogo from "@/assets/logo-sga-app.webp";

export default function NotFound() {
  const [, setLocation] = useLocation();

  const handleGoHome = () => {
    setLocation("/");
  };

  return (
    <div className="app-backdrop relative flex min-h-screen w-full items-center justify-center overflow-hidden px-4">
      <div className="surface-soft relative w-full max-w-lg rounded-[2rem] px-8 py-12 text-center">
        <img
          src={officialLogo}
          alt="SGA App"
          className="mx-auto mb-6 block h-16 w-auto object-contain mix-blend-multiply dark:rounded-xl dark:bg-white dark:mix-blend-normal"
        />

        <p className="eyebrow">Página não encontrada</p>
        <h1 className="mt-3 text-8xl font-normal leading-none tabular text-foreground">
          404<span className="accent-dot" />
        </h1>

        <p className="mx-auto mt-6 max-w-sm leading-relaxed text-muted-foreground">
          A página que você procura não existe. Ela pode ter sido movida ou removida.
        </p>

        <div id="not-found-button-group" className="mt-8 flex justify-center">
          <Button onClick={handleGoHome} className="px-6">
            <Home className="w-4 h-4" />
            Voltar ao início
          </Button>
        </div>
      </div>
    </div>
  );
}
