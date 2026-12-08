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

// Google SDK types
interface GoogleAccounts {
  accounts: {
    id: {
      initialize: (config: any) => void;
      renderButton: (element: HTMLElement, config: any) => void;
      prompt: () => void;
    };
  };
}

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
  const googleBtnRef = useRef<HTMLDivElement>(null);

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
      setUser(data.user);
      await refetch();
      toast.success("Login com Google realizado com sucesso!");
      navigate("/dashboard");
    },
    onError: (err) => {
      setSocialLoading(null);
      toast.error(err.message || "Erro ao fazer login com Google");
    },
  });

  // Google Sign-In callback
  const handleGoogleCallback = useCallback((response: any) => {
    if (response.credential) {
      setSocialLoading("google");
      googleLoginMutation.mutate({
        credential: response.credential,
        clientId: GOOGLE_CLIENT_ID,
      });
    }
  }, [googleLoginMutation]);

  // Initialize Google Sign-In
  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;

    const initGoogle = () => {
      const google = getGoogleAccounts();
      if (google?.accounts?.id) {
        google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: handleGoogleCallback,
          auto_select: false,
          cancel_on_tap_outside: true,
        });
      }
    };

    // Try immediately, or wait for script to load
    const google = getGoogleAccounts();
    if (google?.accounts?.id) {
      initGoogle();
    } else {
      const interval = setInterval(() => {
        const g = getGoogleAccounts();
        if (g?.accounts?.id) {
          initGoogle();
          clearInterval(interval);
        }
      }, 200);
      return () => clearInterval(interval);
    }
  }, [handleGoogleCallback]);

  useEffect(() => {
    if (user) {
      navigate("/dashboard");
    }
  }, [user, navigate]);

  // Handle Google button click
  const handleGoogleLogin = () => {
    if (!GOOGLE_CLIENT_ID) {
      toast.error("Login com Google não configurado. Configure o VITE_GOOGLE_CLIENT_ID.");
      return;
    }
    const google = getGoogleAccounts();
    if (google?.accounts?.id) {
      google.accounts.id.prompt();
    } else {
      toast.error("Google Sign-In ainda não carregou. Tente novamente.");
    }
  };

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

  const SocialButtons = () => (
    <div className="mt-4 space-y-3">
      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-foreground/12" />
        <span className="eyebrow text-[0.62rem]">Ou continue com</span>
        <div className="h-px flex-1 bg-foreground/12" />
      </div>

      {/* Google Login */}
      <Button
        variant="outline"
        className="h-10 w-full bg-card"
        onClick={handleGoogleLogin}
        disabled={socialLoading !== null || !GOOGLE_CLIENT_ID}
        type="button"
      >
        {socialLoading === "google" ? (
          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
        ) : (
          <svg className="w-4 h-4 mr-2" viewBox="0 0 24 24">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
          </svg>
        )}
        {socialLoading === "google" ? "Entrando com Google..." : "Continuar com Google"}
      </Button>

      {/* Hidden Google button for rendering */}
      <div ref={googleBtnRef} className="hidden" />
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

            <SocialButtons />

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
