import { useAppAuth } from "@/contexts/AuthContext";
import { trpc } from "@/lib/trpc";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  LayoutDashboard,
  Calendar,
  Users,
  LogOut,
  Clock,
  Settings,
  CreditCard,
  PanelLeft,
  FileText,
  Lightbulb,
  Menu,
} from "lucide-react";
import { CSSProperties, useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useIsMobile } from "@/hooks/useMobile";
import { DashboardLayoutSkeleton } from "./DashboardLayoutSkeleton";
import AppLogo from "./AppLogo";
import { cn } from "@/lib/utils";
import AssinaturaAviso from "./AssinaturaAviso";

const menuItems = [
  { icon: LayoutDashboard, label: "Dashboard", short: "Início", path: "/dashboard" },
  { icon: Calendar, label: "Calendário", short: "Agenda", path: "/calendario" },
  { icon: Clock, label: "Agendamentos", short: "Eventos", path: "/agendamentos" },
  { icon: Lightbulb, label: "Sugestões", short: "Ideias", path: "/sugestoes" },
  { icon: FileText, label: "Contratos", short: "Contratos", path: "/contratos", requiresAutoContract: true },
];

const adminMenuItems = [
  { icon: Users, label: "Usuários", path: "/usuarios" },
];

const SIDEBAR_WIDTH_KEY = "wedding-sidebar-width";
const DEFAULT_WIDTH = 272;
const MIN_WIDTH = 220;
const MAX_WIDTH = 400;

export default function WeddingLayout({ children }: { children: React.ReactNode }) {
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = localStorage.getItem(SIDEBAR_WIDTH_KEY);
    return saved ? parseInt(saved, 10) : DEFAULT_WIDTH;
  });
  const { user, loading } = useAppAuth();
  const [, navigate] = useLocation();

  useEffect(() => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, sidebarWidth.toString());
  }, [sidebarWidth]);

  if (loading) return <DashboardLayoutSkeleton />;

  if (!user) {
    navigate("/login");
    return null;
  }

  return (
    <SidebarProvider
      className="app-backdrop"
      style={{ "--sidebar-width": `${sidebarWidth}px` } as CSSProperties}
    >
      <WeddingLayoutContent setSidebarWidth={setSidebarWidth}>
        {children}
      </WeddingLayoutContent>
    </SidebarProvider>
  );
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

function WeddingLayoutContent({
  children,
  setSidebarWidth,
}: {
  children: React.ReactNode;
  setSidebarWidth: (w: number) => void;
}) {
  const { user } = useAppAuth();
  const logoutMutation = trpc.auth.logout.useMutation({
    onSuccess: () => { window.location.href = "/login"; },
  });
  const [location, setLocation] = useLocation();
  const { state, toggleSidebar } = useSidebar();
  const isCollapsed = state === "collapsed";
  const [isResizing, setIsResizing] = useState(false);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();
  const isAdmin = user?.role === "admin";
  const now = useClock();

  const allItems = [...menuItems, ...adminMenuItems];
  const activeLabel =
    allItems.find(i => location === i.path || location.startsWith(i.path + "/"))?.label ?? "Menu";
  const canAccessContracts = Boolean(user?.gerarContratoAutomaticamente);

  useEffect(() => {
    if (isCollapsed) setIsResizing(false);
  }, [isCollapsed]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!isResizing) return;
      const left = sidebarRef.current?.getBoundingClientRect().left ?? 0;
      const w = e.clientX - left;
      if (w >= MIN_WIDTH && w <= MAX_WIDTH) setSidebarWidth(w);
    };
    const onUp = () => setIsResizing(false);
    if (isResizing) {
      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    }
    return () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [isResizing, setSidebarWidth]);

  const initials = user?.name
    ? user.name.split(" ").map(n => n[0]).slice(0, 2).join("").toUpperCase()
    : "WM";

  // Ícone do item selecionado com o fundo preenchido (o traço continua visível por cima).
  const activeIconFill = "fill-terracotta/35 dark:fill-sand/30";

  const navButtonClass =
    "h-11 rounded-full px-3.5 text-[0.92rem] text-muted-foreground transition-all hover:bg-[rgb(74_52_40/0.07)] hover:text-foreground data-[active=true]:bg-terracotta-mist data-[active=true]:text-terracotta-deep data-[active=true]:font-medium dark:hover:bg-white/8 dark:data-[active=true]:bg-terracotta/25 dark:data-[active=true]:text-sand group-data-[collapsible=icon]:size-11! group-data-[collapsible=icon]:p-3.5!";

  const userMenu = (
    <DropdownMenuContent align="end" className="w-56">
      <div className="px-2.5 py-2">
        <p className="text-sm font-medium">{user?.name}</p>
        <p className="text-xs text-muted-foreground">{user?.email}</p>
      </div>
      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={() => setLocation("/perfil")}>
        <Settings className="mr-2 h-4 w-4" />
        Meu Perfil
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => setLocation("/assinatura")}>
        <CreditCard className="mr-2 h-4 w-4" />
        Minha assinatura
      </DropdownMenuItem>
      <DropdownMenuItem
        onClick={() => logoutMutation.mutate()}
        className="text-destructive focus:text-destructive"
      >
        <LogOut className="mr-2 h-4 w-4" />
        Sair
      </DropdownMenuItem>
    </DropdownMenuContent>
  );

  const userAvatar = (size: string) => (
    <Avatar className={cn(size, "shrink-0 ring-2 ring-card shadow-sm")}>
      {user?.profilePhoto && (
        <img src={user.profilePhoto} alt={user.name || "Usuário"} className="w-full h-full object-cover" />
      )}
      <AvatarFallback className="text-xs font-medium bg-terracotta-mist text-terracotta-deep dark:bg-terracotta/25 dark:text-sand">
        {initials}
      </AvatarFallback>
    </Avatar>
  );

  return (
    <>
      <div className="relative" ref={sidebarRef}>
        <Sidebar collapsible="icon" variant="floating" disableTransition={isResizing}>
          {/* Header */}
          <SidebarHeader className="px-3 pt-5 pb-2 group-data-[collapsible=icon]:px-1.5">
            <div className="flex w-full items-center justify-between gap-2 group-data-[collapsible=icon]:flex-col">
              <button
                type="button"
                onClick={() => setLocation("/dashboard")}
                className="min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Ir para o dashboard"
              >
                <AppLogo compact={isCollapsed && !isMobile} className={isCollapsed && !isMobile ? undefined : "h-16"} />
              </button>
            </div>
          </SidebarHeader>

          {/* Navigation */}
          <SidebarContent className="gap-0 px-1 py-4 group-data-[collapsible=icon]:px-0">
            {/* "Menu" com o botão de recolher ao lado; recolhido, fica só o botão */}
            <div className="flex items-center gap-1 px-4 pb-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
              {(!isCollapsed || isMobile) && <p className="eyebrow">Menu</p>}
              <button
                type="button"
                onClick={toggleSidebar}
                className="hidden size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-[rgb(74_52_40/0.07)] hover:text-foreground md:flex dark:hover:bg-white/8"
                aria-label={isCollapsed ? "Expandir menu" : "Recolher menu"}
              >
                <PanelLeft className="h-4 w-4" />
              </button>
            </div>
            <SidebarMenu className="px-2 space-y-1 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:px-0">
              {menuItems.map(item => {
                const isActive = location === item.path || location.startsWith(item.path + "/");
                const isDisabled = Boolean(item.requiresAutoContract) && !canAccessContracts;
                return (
                  <SidebarMenuItem key={item.path}>
                    <SidebarMenuButton
                      isActive={isActive}
                      onClick={() => {
                        if (isDisabled) return;
                        setLocation(item.path);
                      }}
                      tooltip={isDisabled ? "Ative a emissão automática de contrato no perfil" : item.label}
                      className={navButtonClass}
                      disabled={isDisabled}
                    >
                      <item.icon className={cn("h-[1.1rem] w-[1.1rem] transition-[fill]", isActive && activeIconFill)} strokeWidth={1.6} />
                      <span className="group-data-[collapsible=icon]:hidden">{item.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>

            {isAdmin && (
              <>
                <SidebarMenu className="mt-4 px-2 space-y-1 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:px-0">
                  {adminMenuItems.map(item => {
                    const isActive = location === item.path;
                    return (
                      <SidebarMenuItem key={item.path}>
                        <SidebarMenuButton
                          isActive={isActive}
                          onClick={() => setLocation(item.path)}
                          tooltip={item.label}
                          className={navButtonClass}
                        >
                          <item.icon className={cn("h-[1.1rem] w-[1.1rem] transition-[fill]", isActive && activeIconFill)} strokeWidth={1.6} />
                          <span className="group-data-[collapsible=icon]:hidden">{item.label}</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </>
            )}
          </SidebarContent>

          {/* Footer */}
          <SidebarFooter className="p-3 group-data-[collapsible=icon]:p-1.5">
            {(!isCollapsed || isMobile) && (
              <nav
                aria-label="Links legais"
                className="flex items-center justify-center gap-3 px-2 text-[10px] uppercase tracking-[0.12em] text-muted-foreground"
              >
                <button
                  type="button"
                  onClick={() => setLocation("/politica-de-privacidade")}
                  className="transition-colors hover:text-foreground"
                >
                  Privacidade
                </button>
                <span aria-hidden="true" className="size-1 rounded-full bg-border" />
                <button
                  type="button"
                  onClick={() => setLocation("/termos-de-servico")}
                  className="transition-colors hover:text-foreground"
                >
                  Termos
                </button>
              </nav>
            )}
          </SidebarFooter>
        </Sidebar>

        {/* Resize handle */}
        {!isCollapsed && (
          <div
            className="absolute top-6 bottom-6 right-1 w-1 cursor-col-resize rounded-full hover:bg-primary/20 transition-colors"
            style={{ zIndex: 50 }}
            onMouseDown={() => setIsResizing(true)}
          />
        )}
      </div>

      <SidebarInset>
        {isMobile ? (
          /* Mobile header */
          <div className="sticky top-0 z-40 flex h-16 items-center justify-between gap-3 bg-background/85 px-4 backdrop-blur-xl">
            <div className="flex min-w-0 items-center gap-3">
              <AppLogo compact />
              <div className="min-w-0">
                <p className="eyebrow text-[0.58rem]">{format(now, "EEE, d MMM", { locale: ptBR })}</p>
                <p className="truncate font-display text-lg font-semibold leading-tight">{activeLabel}</p>
              </div>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Menu do usuário">
                  {userAvatar("h-9 w-9")}
                </button>
              </DropdownMenuTrigger>
              {userMenu}
            </DropdownMenu>
          </div>
        ) : (
          /* Desktop top bar */
          <div className="flex h-16 items-center justify-between px-6 pt-3 lg:px-8">
            <p className="eyebrow">
              {format(now, "EEEE, d 'de' MMMM 'de' yyyy", { locale: ptBR })}
            </p>
            <div className="flex items-center gap-4">
              <span className="font-normal text-lg tabular text-foreground/80">{format(now, "HH:mm")}</span>
              <span className="h-5 w-px bg-border" aria-hidden="true" />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="flex items-center gap-2 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Menu do usuário">
                    {userAvatar("h-9 w-9")}
                  </button>
                </DropdownMenuTrigger>
                {userMenu}
              </DropdownMenu>
            </div>
          </div>
        )}

        <main className={cn("flex-1 px-4 pt-2 pb-8 sm:px-6 lg:px-8 page-enter", isMobile && "pb-32")}>
          <div className="mx-auto w-full max-w-[1400px]">
            <AssinaturaAviso />
            {children}
          </div>
        </main>

        {/* Mobile floating dock */}
        {isMobile && (
          <nav
            aria-label="Navegação principal"
            className="dock-glass fixed inset-x-3 bottom-3 z-40 flex items-center justify-around rounded-[2rem] px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
          >
            {menuItems.slice(0, 4).map(item => {
              const isActive = location === item.path || location.startsWith(item.path + "/");
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => setLocation(item.path)}
                  className={cn(
                    "flex min-w-0 flex-1 flex-col items-center gap-1 rounded-2xl py-1.5 transition-colors",
                    isActive ? "text-terracotta-deep" : "text-muted-foreground"
                  )}
                  aria-current={isActive ? "page" : undefined}
                >
                  <item.icon className={cn("h-5 w-5 transition-[fill]", isActive && activeIconFill)} strokeWidth={isActive ? 2 : 1.6} />
                  <span className="text-[0.56rem] font-medium uppercase tracking-[0.12em]">{item.short}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={toggleSidebar}
              className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-2xl py-1.5 text-muted-foreground"
            >
              <Menu className="h-5 w-5" strokeWidth={1.6} />
              <span className="text-[0.56rem] font-medium uppercase tracking-[0.12em]">Mais</span>
            </button>
          </nav>
        )}
      </SidebarInset>
    </>
  );
}
