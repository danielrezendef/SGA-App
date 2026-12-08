import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { User } from "../../drizzle/schema";
import { garantirTeste } from "../assinatura/service";
import { getUserFromRequest } from "./session";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
};

async function authenticate(req: CreateExpressContextOptions["req"]): Promise<User | null> {
  try {
    const user = await getUserFromRequest(req);
    // Com a cobrança ligada, inicia o teste grátis de quem ainda não tem.
    return user ? await garantirTeste(user) : null;
  } catch {
    return null;
  }
}

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  const user = await authenticate(opts.req);

  return {
    req: opts.req,
    res: opts.res,
    user,
  };
}
