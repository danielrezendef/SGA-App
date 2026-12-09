import { useAppAuth } from "@/contexts/AuthContext";
import {
  ArrowRight,
  BarChart3,
  CalendarCheck2,
  Check,
  FileText,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useEffect } from "react";
import { Link } from "wouter";
import officialLogo from "@/assets/logo-sga-app.webp";

const features = [
  {
    icon: CalendarCheck2,
    title: "Agendamentos organizados",
    description:
      "Centralize datas, horários, clientes e detalhes de cada evento em um único lugar.",
  },
  {
    icon: BarChart3,
    title: "Visão clara da operação",
    description:
      "Acompanhe compromissos e indicadores em um painel criado para facilitar decisões.",
  },
  {
    icon: FileText,
    title: "Contratos e informações",
    description:
      "Mantenha os dados importantes do atendimento acessíveis para a sua equipe.",
  },
  {
    icon: Users,
    title: "Gestão de usuários",
    description:
      "Organize o acesso da equipe e concentre o trabalho no mesmo ambiente seguro.",
  },
];

const primaryCta =
  "inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-7 text-sm font-medium tracking-[0.04em] text-primary-foreground shadow-[0_10px_24px_-12px_var(--sga-terracotta)] transition-all hover:-translate-y-0.5 hover:bg-terracotta-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export default function Home() {
  const { user } = useAppAuth();

  useEffect(() => {
    document.title = "SGA App | Gestão de agendamentos";
  }, []);

  return (
    <div className="app-backdrop min-h-screen text-foreground">
      <header className="sticky top-0 z-40 px-3 pt-3">
        <div className="dock-glass mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-3 rounded-full px-4 py-2 sm:px-5 md:gap-4 lg:gap-6">
          <Link
            href="/"
            className="flex shrink-0 items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Página inicial do SGA App"
          >
            <img
              src={officialLogo}
              alt="SGA App — Gestão de agendamentos"
              className="block h-11 w-auto object-contain mix-blend-multiply sm:h-12 dark:rounded-xl dark:bg-white dark:mix-blend-normal"
            />
          </Link>

          <nav className="hidden items-center gap-5 whitespace-nowrap text-[0.68rem] font-medium uppercase tracking-[0.14em] text-muted-foreground md:flex lg:gap-8 lg:tracking-[0.2em]" aria-label="Navegação principal">
            <a href="#recursos" className="transition-colors hover:text-foreground">
              Recursos
            </a>
            <a href="#google-agenda" className="transition-colors hover:text-foreground">
              Google Agenda
            </a>
            <Link href="/politica-de-privacidade" className="transition-colors hover:text-foreground">
              Privacidade
            </Link>
          </nav>

          <Link
            href={user ? "/dashboard" : "/login"}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-ink px-5 text-sm font-medium text-white transition-all hover:-translate-y-0.5 hover:shadow-[var(--shadow-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-paper dark:text-ink"
          >
            {/* Rótulo completo só a partir de lg: entre md e lg o menu divide o espaço com o botão. */}
            <span className="hidden lg:inline">{user ? "Ir ao painel" : "Acessar o SGA App"}</span>
            <span className="lg:hidden">{user ? "Painel" : "Entrar"}</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </header>

      <main>
        <section className="relative isolate overflow-hidden">
          <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 py-20 sm:px-6 sm:py-24 lg:grid-cols-[1.1fr_0.9fr] lg:px-8 lg:py-28">
            <div>
              <div className="mb-7 inline-flex items-center rounded-full bg-terracotta-mist px-4 py-1.5 text-[0.65rem] font-medium uppercase tracking-[0.24em] text-terracotta-deep dark:bg-terracotta/25 dark:text-sand">
                Gestão simples e eficiente
              </div>
              <h1 className="display-title max-w-3xl text-6xl sm:text-7xl">
                Seus agendamentos,
                <span className="block italic text-terracotta-deep dark:text-sand">todos no lugar certo<span className="accent-dot" /></span>
              </h1>
              <p className="mt-7 max-w-2xl text-lg font-light leading-8 text-muted-foreground sm:text-xl">
                O <strong className="font-medium text-foreground">SGA App</strong> é uma
                plataforma de gestão de agendamentos que ajuda empresas a organizar eventos,
                clientes, contratos, equipe e compromissos em um só ambiente.
              </p>
              <div className="mt-9 flex flex-col gap-3 sm:flex-row">
                <Link href={user ? "/dashboard" : "/login"} className={primaryCta}>
                  {user ? "Acessar meu painel" : "Entrar na plataforma"}
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href="#como-funciona"
                  className="inline-flex h-12 items-center justify-center rounded-full border border-border bg-card/80 px-7 text-sm font-medium transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Conhecer o SGA App
                </a>
              </div>
              <p className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
                <ShieldCheck className="h-4 w-4 text-terracotta" />
                A integração com o Google Agenda é opcional e controlada por você.
              </p>
            </div>

            {/* Cartão "Hoje" (Soft/Day) */}
            <div className="relative mx-auto w-full max-w-md">
              <div className="surface-soft rounded-[2rem] p-6 sm:p-8">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="eyebrow">Visão do dia</p>
                    <p className="mt-2 font-display text-4xl">Tudo organizado</p>
                  </div>
                  <span className="flex size-11 items-center justify-center rounded-full bg-terracotta-mist text-terracotta">
                    <CalendarCheck2 className="h-5 w-5" strokeWidth={1.6} />
                  </span>
                </div>
                <div className="mt-6 divide-y divide-border/70">
                  {[
                    ["Agenda centralizada", "Eventos e compromissos", true],
                    ["Informações completas", "Clientes e contratos", true],
                    ["Equipe alinhada", "Acessos organizados", false],
                  ].map(([title, description, done]) => (
                    <div key={String(title)} className="flex items-center gap-4 py-4">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                          done ? "bg-terracotta text-white" : "border border-border bg-card"
                        }`}
                      >
                        {done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                      </span>
                      <div>
                        <p className="font-medium">{title}</p>
                        <p className="text-sm text-muted-foreground">{description}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-2 rounded-[1.25rem] bg-linen/80 p-4 dark:bg-muted/50">
                  <div className="flex items-center justify-between text-sm">
                    <span>Progresso do dia</span>
                    <span className="tabular text-muted-foreground">2 / 3</span>
                  </div>
                  <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-stone dark:bg-muted">
                    <div className="h-full w-2/3 rounded-full bg-terracotta" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="como-funciona" className="py-6 sm:py-10">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="surface-soft grid gap-8 rounded-[2rem] p-8 sm:p-12 lg:grid-cols-[0.8fr_1.2fr] lg:items-end">
              <div>
                <p className="eyebrow">Finalidade do aplicativo</p>
                <h2 className="display-title mt-3 text-5xl sm:text-6xl">
                  Menos tarefas dispersas. Mais controle.
                </h2>
              </div>
              <p className="text-lg font-light leading-8 text-muted-foreground">
                O SGA App foi criado para apoiar a rotina de empresas que trabalham com
                agendamentos e eventos. A plataforma reúne o acompanhamento do serviço — da
                organização inicial ao compromisso confirmado — e reduz a dependência de
                anotações e ferramentas separadas.
              </p>
            </div>
          </div>
        </section>

        <section id="recursos" className="py-16 sm:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <p className="eyebrow">Recursos</p>
              <h2 className="display-title mt-3 text-5xl sm:text-6xl">
                A operação em uma visão única
              </h2>
              <p className="mt-4 text-lg font-light leading-8 text-muted-foreground">
                Informações essenciais para trabalhar com mais clareza, consistência e
                agilidade.
              </p>
            </div>
            <div className="mt-12 grid gap-4 sm:grid-cols-2">
              {features.map((feature) => {
                const Icon = feature.icon;
                return (
                  <article
                    key={feature.title}
                    className="surface-soft rounded-[1.75rem] p-7 transition-all hover:-translate-y-1 hover:shadow-[var(--shadow-float)] sm:p-8"
                  >
                    <div className="mb-6 inline-flex size-12 items-center justify-center rounded-full bg-terracotta-mist text-terracotta-deep dark:bg-terracotta/25 dark:text-sand">
                      <Icon className="h-5 w-5" strokeWidth={1.6} />
                    </div>
                    <h3 className="font-display text-3xl">{feature.title}</h3>
                    <p className="mt-2 leading-7 text-muted-foreground">
                      {feature.description}
                    </p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section id="google-agenda" className="px-3 sm:px-4">
          <div className="surface-ink mx-auto grid max-w-6xl gap-10 rounded-[2.25rem] px-6 py-14 sm:px-12 sm:py-20 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
            <div>
              <div className="inline-flex size-14 items-center justify-center rounded-full bg-white/8">
                <CalendarCheck2 className="h-6 w-6 text-sand" strokeWidth={1.5} />
              </div>
              <h2 className="display-title mt-6 text-5xl text-white sm:text-6xl">
                Integração opcional com o Google Agenda
              </h2>
            </div>
            <div className="space-y-5 text-base font-light leading-7 text-white/70 sm:text-lg sm:leading-8">
              <p>
                Se o usuário escolher conectar sua conta Google, o SGA App solicita acesso
                para listar as agendas disponíveis e criar ou atualizar eventos na agenda
                selecionada pelo próprio usuário.
              </p>
              <p>
                A conexão pode ser removida pelo perfil a qualquer momento. O SGA App não
                importa nem exibe eventos preexistentes da agenda e não compartilha esses
                dados para publicidade.
              </p>
              <Link
                href="/politica-de-privacidade"
                className="inline-flex items-center gap-2 font-medium text-sand underline decoration-sand/40 underline-offset-4 hover:decoration-sand"
              >
                Saiba como tratamos seus dados
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>

        <section className="py-20 sm:py-28">
          <div className="mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
            <img
              src={officialLogo}
              alt="SGA App"
              className="mx-auto mb-4 block h-20 w-auto object-contain mix-blend-multiply dark:rounded-xl dark:bg-white dark:mix-blend-normal"
            />
            <h2 className="display-title mt-3 text-5xl sm:text-6xl">
              Pronto para organizar sua rotina?
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-lg font-light leading-8 text-muted-foreground">
              Acesse sua conta e concentre a gestão dos seus agendamentos em um ambiente
              simples e seguro.
            </p>
            <Link href={user ? "/dashboard" : "/login"} className={`${primaryCta} mt-8`}>
              {user ? "Ir ao painel" : "Acessar o SGA App"}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/70">
        <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-8 text-sm text-muted-foreground sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <p>
            © {new Date().getFullYear()} SGA App. Plataforma de gestão de agendamentos.
          </p>
          <nav className="flex flex-wrap gap-x-6 gap-y-2 text-[0.65rem] uppercase tracking-[0.2em]" aria-label="Links institucionais">
            <Link href="/politica-de-privacidade" className="hover:text-foreground">
              Política de Privacidade
            </Link>
            <Link href="/termos-de-servico" className="hover:text-foreground">
              Termos de Serviço
            </Link>
            <Link href="/login" className="hover:text-foreground">
              Acessar
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
