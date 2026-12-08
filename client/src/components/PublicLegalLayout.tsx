import { ArrowLeft, ShieldCheck } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import AppLogo from "./AppLogo";

type PublicLegalLayoutProps = {
  title: string;
  description: string;
  updatedAt: string;
  children: ReactNode;
};

const LEGAL_LINKS = [
  { href: "/politica-de-privacidade", label: "Política de Privacidade" },
  { href: "/termos-de-servico", label: "Termos de Serviço" },
];

export default function PublicLegalLayout({
  title,
  description,
  updatedAt,
  children,
}: PublicLegalLayoutProps) {
  const [location] = useLocation();

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${title} | SGA App`;
    return () => {
      document.title = previousTitle;
    };
  }, [title]);

  return (
    <div className="app-backdrop min-h-screen text-foreground">
      <header className="sticky top-0 z-30 px-3 pt-3">
        <div className="dock-glass mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-4 rounded-full px-4 py-2 sm:px-5">
          <Link href="/login" className="flex items-center gap-3 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <AppLogo className="h-10" />
            <span className="eyebrow hidden border-l border-border pl-3 text-[0.6rem] md:block">
              Central de transparência
            </span>
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-linen hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:bg-muted"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Voltar ao acesso</span>
          </Link>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden">
          <div className="relative mx-auto max-w-4xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full bg-terracotta-mist px-4 py-1.5 text-[0.65rem] font-medium uppercase tracking-[0.12em] text-terracotta-deep dark:bg-terracotta/25 dark:text-sand">
              <ShieldCheck className="h-3.5 w-3.5" />
              SGA App
            </div>
            <h1 className="display-title max-w-3xl text-4xl text-foreground sm:text-5xl">
              {title}
              <span className="accent-dot" />
            </h1>
            <p className="mt-5 max-w-2xl text-base font-normal leading-7 text-muted-foreground sm:text-lg">
              {description}
            </p>
            <p className="eyebrow mt-6 text-[0.62rem]">
              Última atualização · <time dateTime="2026-07-23">{updatedAt}</time>
            </p>
          </div>
        </section>

        <div className="mx-auto grid max-w-6xl gap-8 px-4 pb-14 sm:px-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:px-8">
          <aside className="lg:sticky lg:top-28 lg:self-start">
            <div className="surface-soft rounded-[1.5rem] p-3">
              <p className="eyebrow px-3 pt-2 pb-3 text-[0.6rem]">Documentos legais</p>
              <nav aria-label="Documentos legais" className="flex flex-col gap-1">
                {LEGAL_LINKS.map(link => {
                  const active = location === link.href;
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      className={`flex items-center justify-between rounded-full px-4 py-2.5 text-sm transition-colors ${
                        active
                          ? "bg-terracotta-mist font-medium text-terracotta-deep dark:bg-terracotta/25 dark:text-sand"
                          : "text-muted-foreground hover:bg-linen hover:text-foreground dark:hover:bg-muted"
                      }`}
                    >
                      {link.label}
                      {active && <span className="size-1.5 rounded-full bg-terracotta" />}
                    </Link>
                  );
                })}
              </nav>
            </div>
          </aside>

          <article className="legal-document surface-soft min-w-0 rounded-[2rem] px-6 py-8 sm:px-11 sm:py-12">
            {children}
          </article>
        </div>
      </main>

      <footer className="border-t border-border/70">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-7 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>© {new Date().getFullYear()} SGA App. Gestão de agendamentos com clareza e segurança.</p>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-[0.65rem] uppercase tracking-[0.12em]">
            <Link href="/politica-de-privacidade" className="hover:text-foreground">
              Privacidade
            </Link>
            <Link href="/termos-de-servico" className="hover:text-foreground">
              Termos
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
