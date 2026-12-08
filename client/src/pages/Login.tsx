import { useState, useEffect, useCallback, useRef } from "react";
import { Link, useLocation } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { trpc } from "@/lib/trpc";
import { useAppAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Eye, EyeOff, Calendar, Loader2, CalendarCheck2, FileText, ListMusic, BarChart3 } from "lucide-react";
import AppLogo from "@/components/AppLogo";
import officialLogo from "@/assets/logo-sga-app.webp";
import { LOGIN_PANEL_IMAGE } from "@/lib/appBackground";

// Google Identity Services (script carregado em client/index.html)
interface GoogleAccounts {
  accounts: {
    id: {
      initialize: (config: Record<string, unknown>) => void;
      renderButton: (element: HTMLElement, config: Record<string, unknown>) => void;
      prompt: () => void;
    };
  };
}

const GOOGLE_SCRIPT_TIMEOUT_MS = 15_000;

function getGoogleAccounts(): GoogleAccounts | undefined {
  return (window as any).google;
}

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || "";

const loginSchema = z.object({
  email: z.string().email("E-mail inválido"),
  password: z.string().min(1, "Senha obrigatória"),
});

const registerSchema = z.object({
  name: z.string().min(2, "Nome deve ter ao menos 2 caracteres"),
  email: z.string().email("E-mail inválido"),
  password: z.string().min(6, "Senha deve ter ao menos 6 caracteres"),
  confirmPassword: z.string(),
}).refine((d) => d.password === d.confirmPassword, {
  message: "As senhas não coincidem",
  path: ["confirmPassword"],
});

type LoginForm = z.infer<typeof loginSchema>;
type RegisterForm = z.infer<typeof registerSchema>;

const FEATURES = [
  { icon: Calendar, label: "Agenda e calendário" },
  { icon: CalendarCheck2, label: "Agendamentos" },
  { icon: FileText, label: "Contratos e recibos" },
  { icon: ListMusic, label: "Repertórios" },
  { icon: BarChart3, label: "Indicadores" },
];

/** Painel fotográfico com tipografia no estilo Soft/Day. */
function EditorialPanel() {
  return (
    <div
      className="surface-photo hidden h-full min-h-0 overflow-hidden rounded-[2.25rem] lg:flex lg:flex-col"
      style={{ backgroundImage: `url("${LOGIN_PANEL_IMAGE}")` }}
    >
      <div className="relative flex flex-1 flex-col items-center justify-start px-10 pt-[12vh] text-center xl:px-16">
        <h2>
          <img
            src={officialLogo}
            alt="SGA App"
            className="mx-auto block h-28 w-auto max-w-full object-contain mix-blend-multiply xl:h-36"
          />
        </h2>
        <p className="mt-8 max-w-xs text-lg leading-snug text-ink-soft">
          Organize, agende e confirme cada evento sem perder nenhum detalhe.
        </p>
      </div>

      {/* faixa de recursos, como a barra inferior do planner */}
      <div className="relative m-5 rounded-[1.5rem] bg-paper/92 px-4 py-4 text-ink shadow-[var(--shadow-soft)] backdrop-blur">
        <div className="grid grid-cols-5 divide-x divide-border">
          {FEATURES.map(({ icon: Icon, label }) => (
            <div key={label} className="flex flex-col items-center gap-2 px-1 text-center">
              <Icon className="size-5 text-ink/80" strokeWidth={1.4} />
              <span className="text-[0.66rem] leading-tight text-ink-soft">{label}</span>
            </div>
          ))}
        </div>
        <p className="mt-4 rounded-full bg-terracotta px-3 py-1.5 text-center text-[0.62rem] font-semibold uppercase tracking-[0.12em] text-ink">
          Feito para quem quer mais organização e tempo para o que importa
        </p>
      </div>
    </div>
  );
}

export default function Login() {
  const [, navigate] = useLocation();
  const { user, refetch, setUser } = useAppAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [showPassword, setShowPassword] = useState(false);
  const [socialLoading, setSocialLoading] = useState<"google" | null>(null);
  const [googleState, setGoogleState] = useState<"loading" | "ready" | "failed">(
    GOOGLE_CLIENT_ID ? "loading" : "failed"
  );
  // Conta com senha e sem vínculo: guarda a credencial até a senha ser digitada.
  const [pendingGoogleCredential, setPendingGoogleCredential] = useState<string | null>(null);
  const [linkPassword, setLinkPassword] = useState("");

  const loginMutation = trpc.auth.login.useMutation({
    onSuccess: async (data) => {
      setUser(data.user);
      await refetch();
      toast.success("Bem-vindo ao SGA App!");
      navigate("/dashboard");
    },
    onError: (err) => toast.error(err.message || "Credenciais inválidas"),
  });

  const registerMutation = trpc.auth.register.useMutation({
    onSuccess: async (data) => {
      setUser(data.user);
      await refetch();
      toast.success("Conta criada com sucesso!");
      navigate("/dashboard");
    },
    onError: (err) => toast.error(err.message || "Erro ao criar conta"),
  });

  const googleLoginMutation = trpc.auth.googleLogin.useMutation({
    onSuccess: async (data) => {
      setSocialLoading(null);
      setPendingGoogleCredential(null);
      setLinkPassword("");
      setUser(data.user);
      await refetch();
      toast.success("Login com Google realizado com sucesso!");
      navigate("/dashboard");
    },
    onError: (err, variables) => {
      setSocialLoading(null);
      if (err.data?.code === "PRECONDITION_FAILED" && !variables.password) {
        setPendingGoogleCredential(variables.credential);
        return;
      }
      toast.error(err.message || "Erro ao fazer login com Google");
    },
  });

  // O callback do Google é registrado uma vez só; o ref aponta sempre para o mutate atual.
  const mutateGoogleRef = useRef(googleLoginMutation.mutate);
  mutateGoogleRef.current = googleLoginMutation.mutate;

  // Inicializa o Google Identity Services uma única vez.
  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    let done = false;

    const init = () => {
      const google = getGoogleAccounts();
      if (!google?.accounts?.id) return false;
      google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (response: { credential?: string }) => {
          if (!response.credential) return;
          setPendingGoogleCredential(null);
          setSocialLoading("google");
          mutateGoogleRef.current({ credential: response.credential });
        },
        auto_select: false,
        cancel_on_tap_outside: true,
        ux_mode: "popup",
      });
      done = true;
      setGoogleState("ready");
      return true;
    };

    if (init()) return;
    const interval = setInterval(() => {
      if (init()) clearInterval(interval);
    }, 200);
    const timeout = setTimeout(() => {
      clearInterval(interval);
      if (!done) setGoogleState("failed");
    }, GOOGLE_SCRIPT_TIMEOUT_MS);
    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, []);

  // Botão oficial do Google: abre sempre o seletor de contas (o One Tap via
  // prompt() pode ser suprimido pelo navegador e o clique não faria nada).
  const googleButtonRef = useCallback(
    (element: HTMLDivElement | null) => {
      const google = getGoogleAccounts();
      if (!element || googleState !== "ready" || !google?.accounts?.id) return;
      element.innerHTML = "";
      google.accounts.id.renderButton(element, {
        type: "standard",
        theme: "outline",
        size: "large",
        text: "continue_with",
        shape: "rectangular",
        logo_alignment: "center",
        locale: "pt-BR",
        width: Math.min(400, Math.max(200, Math.floor(element.getBoundingClientRect().width) || 320)),
      });
    },
    [googleState]
  );

  const submitGoogleLink = (event: React.FormEvent) => {
    event.preventDefault();
    if (!pendingGoogleCredential || !linkPassword) return;
    setSocialLoading("google");
    googleLoginMutation.mutate({ credential: pendingGoogleCredential, password: linkPassword });
  };

  useEffect(() => {
    if (user) {
      navigate("/dashboard");
    }
  }, [user, navigate]);

  const loginForm = useForm<LoginForm>({ resolver: zodResolver(loginSchema) });
  const registerForm = useForm<RegisterForm>({ resolver: zodResolver(registerSchema) });

  const onLogin = (data: LoginForm) => loginMutation.mutate(data);
  const onRegister = (data: RegisterForm) => registerMutation.mutate({
    name: data.name,
    email: data.email,
    password: data.password,
  });

  const PasswordToggle = () => (
    <button
      type="button"
      onClick={() => setShowPassword(!showPassword)}
      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
      aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
    >
      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
    </button>
  );

  // JSX (e não componente interno): o div do botão do Google não pode ser
  // recriado a cada render, senão o botão desenhado pelo Google some.
  const socialButtons = (
    <div className="mt-4 space-y-3">
      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-foreground/12" />
        <span className="eyebrow text-[0.62rem]">Ou continue com</span>
        <div className="h-px flex-1 bg-foreground/12" />
      </div>

      {/* Google Login — botão oficial desenhado pelo Google Identity Services */}
      <div className="relative flex min-h-10 w-full justify-center">
        <div ref={googleButtonRef} className="flex w-full justify-center" />
        {googleState === "loading" && (
          <Button variant="outline" className="absolute inset-0 h-10 w-full bg-card" disabled type="button">
            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            Carregando Google...
          </Button>
        )}
        {socialLoading === "google" && (
          <div className="absolute inset-0 flex items-center justify-center rounded-md bg-card/90 text-sm">
            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            Entrando com Google...
          </div>
        )}
      </div>
      {googleState === "failed" && (
        <p className="text-center text-xs text-muted-foreground">
          Login com Google indisponível no momento. Use e-mail e senha.
        </p>
      )}

      {pendingGoogleCredential && (
        <form onSubmit={submitGoogleLink} className="space-y-2 rounded-xl border border-border bg-card p-3">
          <p className="text-xs text-muted-foreground">
            Já existe uma conta com este e-mail. Digite a senha dela uma vez para vincular o login com
            Google.
          </p>
          <Input
            type="password"
            autoComplete="current-password"
            placeholder="Senha da conta"
            value={linkPassword}
            onChange={event => setLinkPassword(event.target.value)}
            className="h-10 bg-card"
            autoFocus
          />
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={!linkPassword || googleLoginMutation.isPending}>
              {googleLoginMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Vincular e entrar
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setPendingGoogleCredential(null);
                setLinkPassword("");
              }}
            >
              Cancelar
            </Button>
          </div>
        </form>
      )}
    </div>
  );

  const fieldClass = "h-10 bg-card";
  const errorClass = "text-xs text-destructive";

  return (
    <div className="app-backdrop relative grid min-h-dvh grid-cols-1 gap-4 p-3 sm:p-4 lg:h-dvh lg:grid-cols-[1.05fr_1fr]">
      <EditorialPanel />

      {/* Formulário */}
      <div className="relative flex min-h-0 flex-col items-center justify-center overflow-y-auto px-2 py-2 sm:px-8">

        <div className="surface-soft relative z-10 w-full max-w-[26rem] rounded-[2rem] px-6 py-5 sm:px-8 sm:py-6">
          <Link href="/" className="mx-auto mb-4 flex w-fit rounded-full lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Página inicial do SGA App">
            <AppLogo className="h-12" />
          </Link>

          <h1 className="display-title mt-1 text-[1.8rem] sm:text-[2rem]">
            {mode === "login" ? "Bem-vindo de volta" : "Crie sua conta"}
            <span className="accent-dot" />
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {mode === "login"
              ? "Seus agendamentos, contratos e repertórios em um só lugar."
              : "Preencha os dados para começar"}
          </p>

          {/* Seletor Entrar / Criar conta */}
          <div className="mt-4 grid grid-cols-2 rounded-full bg-muted/80 p-1 shadow-[inset_0_1px_2px_rgb(36_35_31/0.06)]" role="tablist">
            {(["login", "register"] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={mode === value}
                onClick={() => setMode(value)}
                className={`h-9 rounded-full text-[0.72rem] font-semibold uppercase tracking-[0.1em] transition-all ${
                  mode === value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {value === "login" ? "Entrar" : "Criar conta"}
              </button>
            ))}
          </div>

          <div className="mt-4">
            {mode === "login" ? (
              <form onSubmit={loginForm.handleSubmit(onLogin)} className="space-y-3">
                <div className="space-y-2">
                  <Label htmlFor="email">E-mail</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="seu@email.com"
                    className={fieldClass}
                    {...loginForm.register("email")}
                  />
                  {loginForm.formState.errors.email && (
                    <p className={errorClass}>{loginForm.formState.errors.email.message}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">Senha</Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      placeholder="••••••••"
                      className={`${fieldClass} pr-10`}
                      {...loginForm.register("password")}
                    />
                    <PasswordToggle />
                  </div>
                  {loginForm.formState.errors.password && (
                    <p className={errorClass}>{loginForm.formState.errors.password.message}</p>
                  )}
                </div>
                <Button
                  type="submit"
                  className="mt-1 h-11 w-full text-[0.72rem] uppercase tracking-[0.12em]"
                  disabled={loginMutation.isPending}
                >
                  {loginMutation.isPending ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Entrando...
                    </>
                  ) : (
                    "Entrar"
                  )}
                </Button>
              </form>
            ) : (
              <form onSubmit={registerForm.handleSubmit(onRegister)} className="space-y-3">
                <div className="space-y-2">
                  <Label htmlFor="name">Nome completo</Label>
                  <Input
                    id="name"
                    placeholder="Seu nome"
                    className={fieldClass}
                    {...registerForm.register("name")}
                  />
                  {registerForm.formState.errors.name && (
                    <p className={errorClass}>{registerForm.formState.errors.name.message}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">E-mail</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="seu@email.com"
                    className={fieldClass}
                    {...registerForm.register("email")}
                  />
                  {registerForm.formState.errors.email && (
                    <p className={errorClass}>{registerForm.formState.errors.email.message}</p>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="password">Senha</Label>
                    <div className="relative">
                      <Input
                        id="password"
                        type={showPassword ? "text" : "password"}
                        placeholder="••••••••"
                        className={`${fieldClass} pr-10`}
                        {...registerForm.register("password")}
                      />
                      <PasswordToggle />
                    </div>
                    {registerForm.formState.errors.password && (
                      <p className={errorClass}>{registerForm.formState.errors.password.message}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="confirmPassword">Confirmar senha</Label>
                    <Input
                      id="confirmPassword"
                      type={showPassword ? "text" : "password"}
                      placeholder="••••••••"
                      className={fieldClass}
                      {...registerForm.register("confirmPassword")}
                    />
                    {registerForm.formState.errors.confirmPassword && (
                      <p className={errorClass}>{registerForm.formState.errors.confirmPassword.message}</p>
                    )}
                  </div>
                </div>
                <Button
                  type="submit"
                  className="mt-1 h-11 w-full text-[0.72rem] uppercase tracking-[0.12em]"
                  disabled={registerMutation.isPending}
                >
                  {registerMutation.isPending ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Criando...
                    </>
                  ) : (
                    "Criar conta"
                  )}
                </Button>
              </form>
            )}

            {socialButtons}

          </div>

          <nav
            aria-label="Links legais"
            className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-[0.62rem] uppercase tracking-[0.12em] text-muted-foreground"
          >
            <Link href="/politica-de-privacidade" className="transition-colors hover:text-foreground">
              Política de Privacidade
            </Link>
            <span aria-hidden="true" className="size-1 rounded-full bg-border" />
            <Link href="/termos-de-servico" className="transition-colors hover:text-foreground">
              Termos de Serviço
            </Link>
          </nav>
        </div>
      </div>
    </div>
  );
}
