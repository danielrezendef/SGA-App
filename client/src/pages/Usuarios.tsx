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
        <CardHeader className="pb-3">
          <SectionLabel className="flex items-center gap-2">
            <Users className="w-3.5 h-3.5 text-terracotta-deep" /> Equipe
          </SectionLabel>
          <CardTitle className="font-display text-xl font-semibold">
            Usuários cadastrados
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-[1.25rem]" />)}
            </div>
          ) : (
            <div className="divide-y divide-border/60">
              {users?.map((u) => {
                const initials = u.name
                  ? u.name.split(" ").map(n => n[0]).slice(0, 2).join("").toUpperCase()
                  : "U";
                const isSelf = u.id === currentUser?.id;

                return (
                  <div key={u.id} className="flex items-center gap-4 py-4 first:pt-0 last:pb-0">
                    <Avatar className="h-11 w-11 ring-2 ring-card shadow-sm">
                      <AvatarFallback className="text-sm font-medium bg-terracotta-mist text-terracotta-deep dark:bg-terracotta/25 dark:text-sand">
                        {initials}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-medium text-[0.95rem]">{u.name || "Sem nome"}</p>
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
                      <p className="text-xs text-muted-foreground mt-0.5">{u.email || "Sem e-mail"}</p>
                      <p className="text-xs text-muted-foreground/60 mt-0.5">
                        Cadastrado em {format(new Date(u.createdAt), "dd/MM/yyyy", { locale: ptBR })}
                        {" · "}
                        <SituacaoAssinatura u={u} />
                      </p>
                    </div>
                    {!isSelf && (
                      <div className="flex items-center gap-2">
                        {u.role !== "admin" && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 text-xs"
                            onClick={() => isencaoMutation.mutate({
                              userId: u.id,
                              isento: u.assinaturaStatus !== "isenta",
                            })}
                            disabled={isencaoMutation.isPending}
                          >
                            <BadgeCheck className="w-3.5 h-3.5 mr-1.5" />
                            {u.assinaturaStatus === "isenta" ? "Voltar a cobrar" : "Isentar"}
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 text-xs"
                          onClick={() => updateRoleMutation.mutate({
                            userId: u.id,
                            role: u.role === "admin" ? "user" : "admin",
                          })}
                          disabled={updateRoleMutation.isPending}
                        >
                          <Shield className="w-3.5 h-3.5 mr-1.5" />
                          {u.role === "admin" ? "Remover admin" : "Tornar admin"}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                          onClick={() => setDeleteId(u.id)}
                        >
                          <UserX className="w-3.5 h-3.5" />
                        </Button>
                      </div>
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
