import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { useAppAuth } from "@/contexts/AuthContext";
import { useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import PageHeader, { SectionLabel } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { Users, Shield, UserX, ArrowLeft, BadgeCheck } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

export default function Usuarios() {
  const { isAdmin, user: currentUser } = useAppAuth();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const [deleteId, setDeleteId] = useState<number | null>(null);

  const { data: users, isLoading } = trpc.users.list.useQuery();

  const updateRoleMutation = trpc.users.updateRole.useMutation({
    onSuccess: () => {
      toast.success("Perfil atualizado com sucesso");
      utils.users.list.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const isencaoMutation = trpc.assinatura.definirIsencao.useMutation({
    onSuccess: () => {
      toast.success("Assinatura atualizada");
      utils.users.list.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const deleteMutation = trpc.users.delete.useMutation({
    onSuccess: () => {
      toast.success("Usuário removido com sucesso");
      utils.users.list.invalidate();
      setDeleteId(null);
    },
    onError: (err) => toast.error(err.message),
  });

  if (!isAdmin) {
    navigate("/dashboard");
    return null;
  }

  return (
    <div className="space-y-5 page-enter">
      <PageHeader
        eyebrow="Administração"
        title="Usuários"
        description="Gerencie os usuários do sistema"
      />

      <Card>
        <CardHeader className="pb-3 px-4 sm:px-6">
          <SectionLabel className="flex items-center gap-2">
            <Users className="w-3.5 h-3.5 text-terracotta-deep" /> Equipe
          </SectionLabel>
          <CardTitle className="font-display text-xl font-semibold">
            Usuários cadastrados
          </CardTitle>
        </CardHeader>
        <CardContent className="px-4 sm:px-6">
          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-[1.25rem]" />)}
            </div>
          ) : (
            // @container: a linha responde à largura do próprio cartão (que muda com a barra lateral),
            // empilhando as ações abaixo dos dados quando não cabem lado a lado.
            <div className="@container divide-y divide-border/60">
              {users?.map((u) => {
                const initials = u.name
                  ? u.name.split(" ").map(n => n[0]).slice(0, 2).join("").toUpperCase()
                  : "U";
                const isSelf = u.id === currentUser?.id;

                return (
                  // Estreito: dados + lixeira no topo, ações numa linha embaixo.
                  // Largo (@2xl): dados | ações | lixeira, tudo numa linha.
                  <div
                    key={u.id}
                    className={isSelf
                      ? "py-4 first:pt-0 last:pb-0"
                      : "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-3 py-4 first:pt-0 last:pb-0 [grid-template-areas:'info_del'_'actions_actions'] @2xl:grid-cols-[minmax(0,1fr)_auto_auto] @2xl:items-center @2xl:[grid-template-areas:'info_actions_del']"}
                  >
                    <div className="flex min-w-0 items-start gap-3 [grid-area:info] @md:gap-4 @2xl:items-center">
                      <Avatar className="h-10 w-10 shrink-0 ring-2 ring-card shadow-sm @md:h-11 @md:w-11">
                        <AvatarFallback className="text-sm font-medium bg-terracotta-mist text-terracotta-deep dark:bg-terracotta/25 dark:text-sand">
                          {initials}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <p className="min-w-0 break-words font-medium text-[0.95rem]">{u.name || "Sem nome"}</p>
                          <Badge
                            variant="outline"
                            className={u.role === "admin"
                              ? "text-terracotta-deep border-terracotta/30 bg-terracotta-mist/60 text-[10px] uppercase tracking-wider"
                              : "text-muted-foreground text-[10px] uppercase tracking-wider"}
                          >
                            {u.role === "admin" ? "Admin" : "Usuário"}
                          </Badge>
                          {isSelf && (
                            <Badge variant="secondary" className="text-xs">Você</Badge>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground" title={u.email || undefined}>
                          {u.email || "Sem e-mail"}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground/60">
                          <span className="block @md:inline">
                            Cadastrado em {format(new Date(u.createdAt), "dd/MM/yyyy", { locale: ptBR })}
                          </span>
                          <span className="hidden @md:inline">{" · "}</span>
                          <span className="block @md:inline">
                            <SituacaoAssinatura u={u} />
                          </span>
                        </p>
                      </div>
                    </div>
                    {!isSelf && (
                      <>
                        {/* Ações: 1 coluna em telas mínimas (<15rem), 2 colunas iguais no celular,
                            tamanho natural a partir de @md. Rótulos longos encurtam abaixo de 18rem. */}
                        <div className="grid grid-cols-1 gap-2 [grid-area:actions] @[15rem]:grid-cols-2 @md:flex @md:flex-wrap @md:pl-[3.75rem] @2xl:flex-nowrap @2xl:pl-0">
                          {u.role !== "admin" && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 px-2 text-xs @[18rem]:px-2.5 @md:px-3"
                              onClick={() => isencaoMutation.mutate({
                                userId: u.id,
                                isento: u.assinaturaStatus !== "isenta",
                              })}
                              disabled={isencaoMutation.isPending}
                            >
                              <BadgeCheck className="w-3.5 h-3.5" />
                              {u.assinaturaStatus === "isenta" ? (
                                <RotuloAdaptavel curto="Cobrar" longo="Voltar a cobrar" />
                              ) : "Isentar"}
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 px-2 text-xs only:col-span-full @[18rem]:px-2.5 @md:px-3"
                            onClick={() => updateRoleMutation.mutate({
                              userId: u.id,
                              role: u.role === "admin" ? "user" : "admin",
                            })}
                            disabled={updateRoleMutation.isPending}
                          >
                            <Shield className="w-3.5 h-3.5" />
                            {u.role === "admin" ? (
                              <RotuloAdaptavel curto="Tirar admin" longo="Remover admin" />
                            ) : "Tornar admin"}
                          </Button>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0 [grid-area:del] text-destructive hover:text-destructive hover:bg-destructive/10"
                          onClick={() => setDeleteId(u.id)}
                          aria-label="Remover usuário"
                          title="Remover usuário"
                        >
                          <UserX className="w-3.5 h-3.5" />
                        </Button>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={deleteId !== null} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover usuário</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. O usuário será permanentemente removido do sistema.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90"
              onClick={() => deleteId && deleteMutation.mutate({ userId: deleteId })}
            >
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/**
 * Rótulo de botão que encurta quando a lista fica entre 15rem e 18rem de largura
 * (duas colunas de botões em celulares de ~320px), para o texto nunca quebrar linha.
 * Abaixo de 15rem os botões ficam em uma coluna e o rótulo longo volta a caber.
 */
function RotuloAdaptavel({ curto, longo }: { curto: string; longo: string }) {
  return (
    <>
      <span className="hidden whitespace-nowrap @[15rem]:inline @[18rem]:hidden">{curto}</span>
      <span className="whitespace-nowrap @[15rem]:hidden @[18rem]:inline">{longo}</span>
    </>
  );
}

/** Situação da assinatura em texto curto, para a lista de usuários. */
function SituacaoAssinatura({ u }: {
  u: { role: string; assinaturaStatus: string; assinaturaPlano: string | null; testeAte: string | Date | null; pagoAte: string | Date | null };
}) {
  if (u.role === "admin") return <span>Admin (não paga)</span>;
  if (u.assinaturaStatus === "isenta") return <span>Isento</span>;
  const agora = new Date();
  const fmt = (d: string | Date) => format(new Date(d), "dd/MM/yyyy", { locale: ptBR });
  if (u.pagoAte && new Date(u.pagoAte) > agora) {
    return <span>Plano {u.assinaturaPlano ?? "mensal"}, pago até {fmt(u.pagoAte)}{u.assinaturaStatus === "cancelada" ? " · cancelada" : ""}</span>;
  }
  if (u.testeAte && new Date(u.testeAte) > agora) return <span>Teste até {fmt(u.testeAte)}</span>;
  if (!u.testeAte && !u.pagoAte) return <span>Teste ainda não iniciado</span>;
  return <span className="text-destructive">Vencido{u.pagoAte ? ` em ${fmt(u.pagoAte)}` : ""}</span>;
}
