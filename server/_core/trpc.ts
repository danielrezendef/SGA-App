import { ASSINATURA_NECESSARIA_MSG, NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from '@shared/const';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { acessoDoUsuario } from "../assinatura/service";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
});

export const router = t.router;
export const publicProcedure = t.procedure;

/**
 * Ações que continuam liberadas com a assinatura vencida: conta e perfil,
 * a própria assinatura e a gestão de usuários (admin).
 */
const LIBERADO_SEM_ASSINATURA = ["auth.", "assinatura.", "users.", "system."];

const requireUser = t.middleware(async opts => {
  const { ctx, next, type, path } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  // Assinatura vencida: modo somente leitura (consultas passam, alterações não).
  if (type === "mutation" && !LIBERADO_SEM_ASSINATURA.some(p => path.startsWith(p))) {
    if (!acessoDoUsuario(ctx.user).podeEditar) {
      throw new TRPCError({ code: "FORBIDDEN", message: ASSINATURA_NECESSARIA_MSG });
    }
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = t.procedure.use(requireUser);

export const adminProcedure = t.procedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user || ctx.user.role !== 'admin') {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);
