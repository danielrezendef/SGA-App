import type { Express, Request, Response } from "express";
import { getAssinaturaConfig } from "./config";
import { webhookAssinaturaValida } from "./mercadoPago";
import { processarAvisoMercadoPago } from "./service";

/**
 * Avisos do Mercado Pago (Suas integrações → Webhooks):
 *   URL: https://SEU-DOMINIO/api/webhooks/mercadopago
 *   Eventos: Order (Mercado Pago) — pagamento avulso — e Planos e assinaturas
 *   — cartão recorrente.
 */
export function registerMercadoPagoWebhook(app: Express) {
  app.post("/api/webhooks/mercadopago", async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { type?: string; topic?: string; action?: string; data?: { id?: string | number } };
    const tipo = String(body.type ?? body.topic ?? req.query.type ?? req.query.topic ?? "");
    const id = String(req.query["data.id"] ?? body.data?.id ?? req.query.id ?? "");
    if (!tipo || !id) {
      res.sendStatus(200);
      return;
    }

    const { mpWebhookSecret } = getAssinaturaConfig();
    if (mpWebhookSecret) {
      const valida = webhookAssinaturaValida({
        secret: mpWebhookSecret,
        xSignature: req.get("x-signature"),
        xRequestId: req.get("x-request-id"),
        dataId: typeof req.query["data.id"] === "string" ? req.query["data.id"] : id,
      });
      if (!valida) {
        console.warn("[Assinatura] Webhook com assinatura inválida ignorado", { tipo, id });
        res.sendStatus(401);
        return;
      }
    }

    try {
      await processarAvisoMercadoPago(tipo, id);
      res.sendStatus(200);
    } catch (error) {
      // 500 faz o Mercado Pago reenviar o aviso mais tarde.
      console.error("[Assinatura] Falha ao processar aviso do Mercado Pago", { tipo, id }, error);
      res.sendStatus(500);
    }
  });
}
