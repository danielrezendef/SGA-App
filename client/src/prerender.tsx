/**
 * Pré-renderização das páginas públicas (página inicial, Política de Privacidade e
 * Termos de Serviço).
 *
 * O SGA App é montado por JavaScript, então o HTML servido traz só um `#root` vazio.
 * Robôs que não executam JavaScript, como o verificador de marca do OAuth do Google,
 * viam essas páginas em branco. No build, este módulo gera o HTML dessas rotas a partir
 * dos próprios componentes React; o servidor entrega esse HTML já preenchido e, no
 * navegador, o React monta a página normalmente por cima dele.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import type { ComponentType } from "react";
import { renderToString } from "react-dom/server";
import superjson from "superjson";
import { Router } from "wouter";
import { trpc } from "@/lib/trpc";
import Home from "./pages/Home";
import PoliticaPrivacidade from "./pages/PoliticaPrivacidade";
import TermosServico from "./pages/TermosServico";

type PrerenderPage = {
  path: string;
  file: string;
  title: string;
  component: ComponentType;
};

export const PRERENDER_PAGES: PrerenderPage[] = [
  {
    path: "/",
    file: "home.html",
    title: "SGA App | Gestão de agendamentos",
    component: Home,
  },
  {
    path: "/politica-de-privacidade",
    file: "politica-de-privacidade.html",
    title: "Política de Privacidade | SGA App",
    component: PoliticaPrivacidade,
  },
  {
    path: "/termos-de-servico",
    file: "termos-de-servico.html",
    title: "Termos de Serviço | SGA App",
    component: TermosServico,
  },
];

/** Gera o HTML de uma página pública, como um visitante sem login a veria. */
export function renderPage(page: PrerenderPage): string {
  // Nenhuma consulta é executada durante o renderToString; o cliente só satisfaz
  // os hooks do tRPC usados por componentes como a logo.
  const queryClient = new QueryClient();
  const trpcClient = trpc.createClient({
    links: [httpBatchLink({ url: "/api/trpc", transformer: superjson })],
  });
  const Page = page.component;

  return renderToString(
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        <Router ssrPath={page.path}>
          <Page />
        </Router>
      </QueryClientProvider>
    </trpc.Provider>
  );
}
