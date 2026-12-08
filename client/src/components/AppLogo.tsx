import defaultDocumentLogo from "@/assets/logo.png";
import defaultArt from "@/assets/logo-sga-app.webp";
import { useAppAuth } from "@/contexts/AuthContext";
import { resolveDocumentLogo } from "@/lib/documentLogo";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";

/** Logo escolhida pelo usuário em Perfil → Logotipo, ou null se não houver. */
function useUserLogo(): string | null {
  const { user } = useAppAuth();
  const key = user?.documentLogoKey;
  const query = trpc.documentLogo.get.useQuery(
    { key: key ?? "" },
    { enabled: Boolean(key), staleTime: 60_000, retry: false }
  );
  if (!key || !query.data) return null;
  const resolved = resolveDocumentLogo(query.data);
  return resolved === defaultDocumentLogo ? null : resolved;
}

/**
 * Marca do app: mostra a logo do usuário e, sem ela, a arte padrão do SGA App.
 * `compact` mostra só o símbolo (menu recolhido, cabeçalho do celular).
 */
export default function AppLogo({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const userLogo = useUserLogo();

  if (compact) {
    return userLogo ? (
      <img
        src={userLogo}
        alt="Logotipo"
        className={cn("size-10 shrink-0 rounded-xl object-contain", className)}
      />
    ) : (
      // Recorte só do "S" da arte padrão (fundo branco some com multiply).
      <span
        role="img"
        aria-label="SGA App"
        className={cn(
          "block size-10 shrink-0 rounded-xl bg-no-repeat mix-blend-multiply dark:bg-white dark:mix-blend-normal",
          className
        )}
        style={{
          backgroundImage: `url("${defaultArt}")`,
          backgroundSize: "370% auto",
          backgroundPosition: "6.8% 47%",
        }}
      />
    );
  }

  return (
    <img
      src={userLogo ?? defaultArt}
      alt={userLogo ? "Logotipo" : "SGA App — Gestão de agendamentos"}
      className={cn(
        "block h-14 w-auto max-w-full object-contain",
        !userLogo && "mix-blend-multiply dark:rounded-xl dark:bg-white dark:mix-blend-normal",
        className
      )}
    />
  );
}
