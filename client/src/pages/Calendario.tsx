import { useState, useMemo, useCallback } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation } from "wouter";
import { 
  ChevronLeft, 
  ChevronRight, 
  Plus,
  Calendar as CalendarIcon,
  Clock,
  MapPin,
  AlertCircle
} from "lucide-react";
import AgendamentoModal from "@/components/AgendamentoModal";
import { formatDateSafe, toISODateString } from "@shared/dateUtils";
import StatusBadge, { getStatusAccentClass, getStatusClass, getStatusFillClass } from "@/components/StatusBadge";
import PageHeader from "@/components/PageHeader";

type ViewType = "month" | "week" | "day";

function isPastEvent(dataEvento: string | Date, horario?: string | null) {
  const dateKey = toISODateString(dataEvento);
  if (!dateKey) return false;

  const [year, month, day] = dateKey.split("-").map(Number);
  const [hours = 23, minutes = 59] = (horario || "23:59").slice(0, 5).split(":").map(Number);
  const eventDate = new Date(year, month - 1, day, hours, minutes);

  return eventDate.getTime() < Date.now();
}

export default function Calendario() {
  const [, navigate] = useLocation();
  const [showCreate, setShowCreate] = useState(false);
  const [selectedDateForCreate, setSelectedDateForCreate] = useState<Date | null>(null);
  const [view, setView] = useState<ViewType>("month");
  const utils = trpc.useUtils();
  
  const [currentDate, setCurrentDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
  });

  // Cálculo do intervalo de datas visível para filtrar no servidor
  const dateRange = useMemo(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    
    if (view === "month") {
      // Pega do dia 1 ao último dia do mês
      const start = new Date(year, month, 1, 12, 0, 0);
      const end = new Date(year, month + 1, 0, 12, 0, 0);
      return { start: toISODateString(start), end: toISODateString(end) };
    } else if (view === "week") {
      // Pega o início e fim da semana
      const start = new Date(currentDate);
      start.setDate(currentDate.getDate() - currentDate.getDay());
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      return { start: toISODateString(start), end: toISODateString(end) };
    } else {
      // Apenas o dia atual
      const dayStr = toISODateString(currentDate);
      return { start: dayStr, end: dayStr };
    }
  }, [currentDate, view]);

  // Busca agendamentos filtrados pelo período visível
  // Isso garante que mesmo com o limite de 50 por página, os eventos do mês/semana apareçam
  const { data, isLoading, error, refetch } = trpc.agendamentos.list.useQuery({
    dataInicio: dateRange.start,
    dataFim: dateRange.end,
    pageSize: 50, 
  }, {
    staleTime: 1000 * 60 * 2,
  });

  // Agrupamento de eventos por data (YYYY-MM-DD)
  const eventsByDate = useMemo(() => {
    const grouped: Record<string, any[]> = {};
    if (!data?.items) return grouped;
    
    data.items.forEach((ag) => {
      // Sempre usar toISODateString para garantir consistência
      const dateKey = toISODateString(ag.dataEvento);

      if (dateKey) {
        if (!grouped[dateKey]) grouped[dateKey] = [];
        grouped[dateKey].push(ag);
      }
    });
    return grouped;
  }, [data]);

  const handlePrev = useCallback(() => {
    setCurrentDate(prev => {
      const d = new Date(prev);
      if (view === "month") d.setMonth(d.getMonth() - 1);
      else if (view === "week") d.setDate(d.getDate() - 7);
      else d.setDate(d.getDate() - 1);
      return d;
    });
  }, [view]);

  const handleNext = useCallback(() => {
    setCurrentDate(prev => {
      const d = new Date(prev);
      if (view === "month") d.setMonth(d.getMonth() + 1);
      else if (view === "week") d.setDate(d.getDate() + 7);
      else d.setDate(d.getDate() + 1);
      return d;
    });
  }, [view]);

  const handleToday = useCallback(() => {
    const now = new Date();
    setCurrentDate(new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0));
  }, []);

  // --- RENDERIZAÇÃO MÊS ---
  const renderMonthView = () => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const firstDayIdx = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const todayStr = toISODateString(new Date());
    const daysInPrevMonth = new Date(year, month, 0).getDate();
    const cells = [];

    // Dias do mês anterior, apenas como referência visual (esmaecidos).
    for (let i = 0; i < firstDayIdx; i++) {
      const d = daysInPrevMonth - firstDayIdx + 1 + i;
      cells.push(
        <div key={`p-${i}`} className="h-24 sm:h-32 p-1 sm:p-2 flex flex-col items-center">
          <span className="flex size-8 items-center justify-center text-[0.85rem] tabular text-muted-foreground/35">
            {String(d).padStart(2, "0")}
          </span>
        </div>
      );
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(year, month, d, 12, 0, 0);
      const dateStr = toISODateString(date);
      const events = eventsByDate[dateStr] || [];
      const isToday = dateStr === todayStr;

      cells.push(
        <div
          key={dateStr}
          className="group h-24 sm:h-32 p-1 sm:p-2 rounded-2xl transition-all duration-200 hover:bg-linen/70 dark:hover:bg-muted/40 cursor-pointer flex flex-col items-center overflow-hidden"
          onClick={() => {
            setCurrentDate(date);
            setView("day");
          }}
        >
          <span className={`mb-1.5 flex size-8 shrink-0 items-center justify-center rounded-full text-[0.85rem] tabular transition-all ${
            isToday
              ? "bg-terracotta text-ink font-medium shadow-[0_8px_18px_-8px_var(--sga-terracotta)]"
              : "text-foreground/80 group-hover:bg-card group-hover:shadow-[var(--shadow-soft)]"
          }`}>
            {String(d).padStart(2, "0")}
          </span>
          <div className="w-full flex-1 space-y-1 overflow-y-auto scrollbar-hide">
            {events.map(ev => {
              const pastEvent = isPastEvent(ev.dataEvento, ev.horario);

              return (
              <div
                key={ev.id}
                className={`text-[9px] sm:text-[10.5px] px-2 py-0.5 rounded-full truncate font-medium ${getStatusClass(ev.status)} ${pastEvent ? "opacity-60" : ""}`}
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(`/agendamentos/${ev.id}`);
                }}
              >
                {ev.horario?.slice(0, 5)} {ev.descricao}
              </div>
              );
            })}
          </div>
        </div>
      );
    }

    // Completa a última semana com os dias do mês seguinte (esmaecidos).
    const trailing = (7 - ((firstDayIdx + daysInMonth) % 7)) % 7;
    for (let i = 0; i < trailing; i++) {
      cells.push(
        <div key={`t-${i}`} className="h-24 sm:h-32 p-1 sm:p-2 flex flex-col items-center">
          <span className="flex size-8 items-center justify-center text-[0.85rem] tabular text-muted-foreground/35">
            {String(i + 1).padStart(2, "0")}
          </span>
        </div>
      );
    }

    return (
      <div className="grid grid-cols-7 gap-1 sm:gap-2">
        {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map(day => (
          <div key={day} className="pb-12 pt-4 text-center text-[0.8rem] sm:text-[0.9rem] font-medium uppercase tracking-[0.16em] text-foreground/75">
            {day}
          </div>
        ))}
        {cells}
      </div>
    );
  };

  // --- RENDERIZAÇÃO SEMANA ---
  const renderWeekView = () => {
    const start = new Date(currentDate);
    start.setDate(currentDate.getDate() - currentDate.getDay());
    const todayStr = toISODateString(new Date());

    return (
      <div className="grid grid-cols-7 gap-2 sm:gap-4">
        {Array.from({ length: 7 }).map((_, i) => {
          const date = new Date(start);
          date.setDate(start.getDate() + i);
          const dateStr = toISODateString(date);
          const events = eventsByDate[dateStr] || [];
          const isToday = dateStr === todayStr;

          return (
            <div key={dateStr} className="space-y-3">
              <div className={`text-center px-1 py-3 rounded-[1.25rem] border transition-all ${
                isToday ? "bg-terracotta text-ink border-terracotta shadow-[0_10px_24px_-12px_var(--sga-terracotta)]" : "bg-linen/60 border-border/60 dark:bg-muted/30"
              }`}>
                <div className="text-[0.6rem] font-medium uppercase opacity-75 tracking-[0.12em]">{formatDateSafe(date, "EEE")}</div>
                <div className="mt-0.5 text-2xl font-normal tabular">{date.getDate()}</div>
              </div>
              <div className="space-y-2">
                {events.map(ev => {
                  const pastEvent = isPastEvent(ev.dataEvento, ev.horario);

                  return (
                  <div
                    key={ev.id}
                    className={`p-3 rounded-2xl transition-all cursor-pointer group hover:-translate-y-0.5 hover:shadow-[var(--shadow-soft)] ${getStatusClass(ev.status)} ${pastEvent ? "opacity-60 hover:opacity-90" : ""}`}
                    onClick={() => navigate(`/agendamentos/${ev.id}`)}
                  >
                    <div className="flex items-center gap-1 text-[10px] font-medium tabular mb-1 text-inherit">
                      <Clock className="w-3 h-3" />
                      {ev.horario?.slice(0, 5)}
                    </div>
                    <div className="text-xs font-medium leading-tight line-clamp-2 text-inherit">
                      {ev.descricao}
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  // --- RENDERIZAÇÃO DIA ---
  const renderDayView = () => {
    const dateStr = toISODateString(currentDate);
    const events = (eventsByDate[dateStr] || []).sort((a, b) => (a.horario || "").localeCompare(b.horario || ""));

    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="text-center space-y-1">
          <div className="eyebrow text-terracotta-deep">
            {formatDateSafe(currentDate, "EEEE")}
          </div>
          <div className="display-title text-5xl">
            {formatDateSafe(currentDate, "dd 'de' MMMM")}
          </div>
        </div>

        {events.length === 0 ? (
          <div className="py-20 text-center border border-dashed rounded-[1.75rem] border-border bg-linen/50 dark:bg-muted/20">
            <CalendarIcon className="w-12 h-12 text-sand mx-auto mb-4" strokeWidth={1.2} />
            <p className="font-display text-xl font-semibold text-foreground">Nenhum compromisso para hoje</p>
            <Button variant="outline" onClick={() => {
              setSelectedDateForCreate(currentDate);
              setShowCreate(true);
            }} className="mt-5">
              Agendar agora
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {events.map(ev => {
              const pastEvent = isPastEvent(ev.dataEvento, ev.horario);

              return (
              <Card
                key={ev.id}
                className={`group gap-0 py-0 transition-all cursor-pointer overflow-hidden rounded-[1.5rem] ${
                  pastEvent
                    ? "opacity-65 text-muted-foreground hover:opacity-90"
                    : "hover:-translate-y-0.5 hover:shadow-[var(--shadow-float)]"
                }`}
                onClick={() => navigate(`/agendamentos/${ev.id}`)}
              >
                <CardContent className="p-0 flex">
                  <div className={`w-1.5 transition-opacity ${getStatusFillClass(ev.status)} ${pastEvent ? "opacity-40" : "opacity-70 group-hover:opacity-100"}`} />
                  <div className="p-5 flex-1 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-6">
                      <div className={`text-3xl font-normal tabular-nums tracking-tight ${pastEvent ? "text-foreground/60" : getStatusAccentClass(ev.status)}`}>
                        {ev.horario?.slice(0, 5)}
                      </div>
                      <div className="space-y-1">
                        <div className={`font-medium text-lg leading-tight ${pastEvent ? "text-muted-foreground" : ""}`}>{ev.descricao}</div>
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium">
                          <MapPin className="w-3 h-3" />
                          {ev.enderecoCerimonia}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-4">
                      <div className={`text-sm font-medium tabular ${pastEvent ? "text-muted-foreground" : "text-foreground/80"}`}>
                        R$ {Number(ev.valorServico).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                      </div>
                      <StatusBadge status={ev.status} />
                    </div>
                  </div>
                </CardContent>
              </Card>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 page-enter pb-10">
      {/* Header */}
      <PageHeader
        className="sm:items-center"
        title={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="capitalize">
              {formatDateSafe(currentDate, "MMMM")}{" "}
              <span className="font-sans font-normal text-muted-foreground">{formatDateSafe(currentDate, "yyyy")}</span>
            </span>
            <span className="flex items-center gap-1">
              <Button variant="ghost" size="icon" onClick={handlePrev} aria-label="Anterior">
                <ChevronLeft className="w-5 h-5" strokeWidth={1.6} />
              </Button>
              <Button variant="outline" size="sm" onClick={handleToday} className="px-4 text-[0.68rem] uppercase tracking-[0.12em]">
                Hoje
              </Button>
              <Button variant="ghost" size="icon" onClick={handleNext} aria-label="Próximo">
                <ChevronRight className="w-5 h-5" strokeWidth={1.6} />
              </Button>
            </span>
          </span>
        }
        actions={<>
          <div className="flex rounded-full bg-muted/80 p-1 shadow-[inset_0_1px_2px_rgb(36_35_31/0.06)]" role="tablist" aria-label="Visualização">
            {(["month", "week", "day"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                className={`h-8 rounded-full px-4 text-[0.68rem] font-medium uppercase tracking-[0.12em] transition-all ${
                  view === v ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                }`}
                onClick={() => setView(v)}
              >
                {v === "month" ? "Mês" : v === "week" ? "Semana" : "Dia"}
              </button>
            ))}
          </div>
          <Button onClick={() => setShowCreate(true)} className="gap-2">
            <Plus className="w-4 h-4" />
            <span>Novo evento</span>
          </Button>
        </>}
      />

      {/* Erro de Carregamento */}
      {error && (
        <div className="bg-destructive/8 border border-destructive/20 p-4 rounded-[1.25rem] flex items-center gap-3 text-destructive">
          <AlertCircle className="w-5 h-5" />
          <div className="flex-1 text-sm font-medium">Erro ao carregar agendamentos: {error.message}</div>
          <Button variant="outline" size="sm" onClick={() => refetch()}>Tentar novamente</Button>
        </div>
      )}

      {/* Área Principal */}
      <div className="min-h-[650px]">
        {isLoading ? (
          <div className="space-y-6">
            <Skeleton className="h-[640px] w-full rounded-[2rem]" />
          </div>
        ) : (
          <div className="surface-soft rounded-[2rem] p-3 sm:p-7 animate-in fade-in zoom-in-[0.98] duration-500">
            {view === "month" && renderMonthView()}
            {view === "week" && renderWeekView()}
            {view === "day" && renderDayView()}
          </div>
        )}
      </div>

      {showCreate && (
        <AgendamentoModal 
          open={showCreate} 
          onClose={() => {
            setShowCreate(false);
            setSelectedDateForCreate(null);
          }} 
          onSuccess={() => {
            utils.agendamentos.list.invalidate();
            refetch();
            setSelectedDateForCreate(null);
          }}
          dataInicial={selectedDateForCreate || undefined}
        />
      )}
    </div>
  );
}
