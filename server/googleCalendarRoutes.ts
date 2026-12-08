import type { Express, Request, Response } from "express";
import { getUserFromRequest } from "./_core/session";
import {
  connectGoogleCalendar,
  GoogleCalendarConnectError,
  verifyGoogleCalendarState,
} from "./googleCalendar";

function getOrigin(req: Request) {
  const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const protocol = forwardedProto || req.protocol;
  return `${protocol}://${req.get("host")}`;
}

function finish(res: Response, result: string) {
  res.set("Cache-Control", "no-store");
  // Não repassa a URL com code/state adiante (Referer).
  res.set("Referrer-Policy", "no-referrer");
  res.redirect(302, `/perfil?googleCalendar=${encodeURIComponent(result)}`);
}

export function registerGoogleCalendarRoutes(app: Express) {
  app.get("/api/google-calendar/callback", async (req: Request, res: Response) => {
    const code = typeof req.query.code === "string" ? req.query.code : undefined;
    const state = typeof req.query.state === "string" ? req.query.state : undefined;
    const oauthError = typeof req.query.error === "string" ? req.query.error : undefined;

    if (oauthError) return finish(res, "cancelled");
    if (!code || !state) return finish(res, "error");

    try {
      // O state diz para qual usuário o fluxo foi iniciado; o cookie diz quem está
      // concluindo. Precisam ser a mesma pessoa — senão alguém poderia fazer a
      // vítima consentir e gravar a agenda dela na conta de outra pessoa.
      const [stateUserId, sessionUser] = await Promise.all([
        verifyGoogleCalendarState(state).catch(() => null),
        getUserFromRequest(req),
      ]);
      if (!stateUserId) return finish(res, "expired");
      if (!sessionUser) return finish(res, "session");
      if (sessionUser.id !== stateUserId) return finish(res, "mismatch");

      await connectGoogleCalendar(sessionUser.id, code, getOrigin(req));
      return finish(res, "connected");
    } catch (error) {
      if (error instanceof GoogleCalendarConnectError) return finish(res, error.code);
      console.error("[Google Calendar] OAuth callback failed", error);
      return finish(res, "error");
    }
  });
}
