import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { trpc } from "@/lib/trpc";

export type AuthUser = {
  id: number;
  name: string | null;
  email: string | null;
  profilePhoto?: string | null;
  documentLogoKey?: string | null;
  role: "user" | "admin";
  gerarContratoAutomaticamente?: number | boolean | null;
};

type AuthContextType = {
  user: AuthUser | null;
  loading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  refetch: () => Promise<unknown>;
  setUser: (user: AuthUser | null) => void;
};

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  isAuthenticated: false,
  isAdmin: false,
  refetch: async () => undefined,
  setUser: () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const { data: user, isLoading, refetch } = trpc.auth.me.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });
  // Ajuste local feito via setUser (login, atualização otimista do perfil).
  // `undefined` significa "usar o dado do servidor". O usuário é derivado no
  // mesmo render em que a query termina, evitando um render com loading=false
  // e usuário ainda nulo (que redirecionava rotas protegidas para /login).
  const [override, setOverride] = useState<AuthUser | null | undefined>(undefined);

  useEffect(() => {
    // Um novo valor do servidor volta a ser a fonte da verdade.
    setOverride(undefined);
  }, [user]);

  const sessionUser: AuthUser | null =
    override !== undefined ? override : ((user as AuthUser | null) ?? null);
  const setSessionUser = (next: AuthUser | null) => setOverride(next);

  const value: AuthContextType = {
    user: sessionUser,
    loading: isLoading,
    isAuthenticated: !!sessionUser,
    isAdmin: sessionUser?.role === "admin",
    refetch,
    setUser: setSessionUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAppAuth() {
  return useContext(AuthContext);
}
