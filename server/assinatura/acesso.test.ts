import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { calcularAcesso, novoPagoAte, somarMeses, type UsuarioAssinatura } from "./acesso";
import { lerReferencia, referenciaAssinatura, referenciaAvulso, webhookAssinaturaValida } from "./mercadoPago";

const agora = new Date("2026-12-03T12:00:00Z");
const dias = (n: number) => new Date(agora.getTime() + n * 24 * 60 * 60 * 1000);
const cfg = { ativa: true, carenciaDias: 3 };
const base: UsuarioAssinatura = { role: "user", assinaturaStatus: "teste", testeAte: null, pagoAte: null };

describe("calcularAcesso", () => {
  it("libera tudo com a cobrança desligada", () => {
    expect(calcularAcesso({ ...base, testeAte: dias(-30) }, { ...cfg, ativa: false }, agora).situacao).toBe("liberado");
  });

  it("admin e isento nunca são bloqueados", () => {
    expect(calcularAcesso({ ...base, role: "admin", testeAte: dias(-30) }, cfg, agora).podeEditar).toBe(true);
    expect(calcularAcesso({ ...base, assinaturaStatus: "isenta" }, cfg, agora).situacao).toBe("isenta");
  });

  it("teste grátis em andamento e vencido", () => {
    const emTeste = calcularAcesso({ ...base, testeAte: dias(5) }, cfg, agora);
    expect(emTeste).toMatchObject({ situacao: "teste", podeEditar: true, diasRestantes: 5 });
    // Fim do teste não tem carência.
    expect(calcularAcesso({ ...base, testeAte: dias(-1) }, cfg, agora)).toMatchObject({
      situacao: "somente_leitura",
      podeEditar: false,
    });
  });

  it("assinatura ativa, carência e somente leitura", () => {
    const ativa: UsuarioAssinatura = { ...base, assinaturaStatus: "ativa", testeAte: dias(-40) };
    expect(calcularAcesso({ ...ativa, pagoAte: dias(10) }, cfg, agora).situacao).toBe("ativa");
    expect(calcularAcesso({ ...ativa, pagoAte: dias(-2) }, cfg, agora)).toMatchObject({ situacao: "carencia", podeEditar: true });
    expect(calcularAcesso({ ...ativa, pagoAte: dias(-4) }, cfg, agora)).toMatchObject({ situacao: "somente_leitura", podeEditar: false });
  });

  it("cancelada usa até o fim do período pago, sem carência", () => {
    const cancelada: UsuarioAssinatura = { ...base, assinaturaStatus: "cancelada" };
    expect(calcularAcesso({ ...cancelada, pagoAte: dias(3) }, cfg, agora).situacao).toBe("ativa");
    expect(calcularAcesso({ ...cancelada, pagoAte: dias(-1) }, cfg, agora).situacao).toBe("somente_leitura");
  });
});

describe("período pago", () => {
  it("soma meses respeitando o fim do mês", () => {
    expect(somarMeses(new Date(2026, 0, 31), 1).getDate()).toBe(28);
    expect(somarMeses(new Date(2026, 0, 15), 12).getFullYear()).toBe(2027);
  });

  it("quem paga no teste não perde os dias grátis", () => {
    const fim = novoPagoAte({ testeAte: dias(10), pagoAte: null }, 1, agora);
    expect(fim.getTime()).toBe(somarMeses(dias(10), 1).getTime());
  });

  it("renovação soma a partir do fim do período já pago", () => {
    const fim = novoPagoAte({ testeAte: null, pagoAte: dias(20) }, 12, agora);
    expect(fim.getTime()).toBe(somarMeses(dias(20), 12).getTime());
  });
});

describe("referências do Mercado Pago", () => {
  it("lê e valida as referências", () => {
    expect(lerReferencia(referenciaAssinatura(7))).toEqual({ tipo: "assinatura", userId: 7 });
    expect(lerReferencia(referenciaAvulso(7, "anual"))).toEqual({ tipo: "avulso", userId: 7, plano: "anual" });
    expect(lerReferencia(referenciaAvulso(7, "trimestral"))).toEqual({ tipo: "avulso", userId: 7, plano: "trimestral" });
    expect(lerReferencia(referenciaAvulso(7, "semestral"))).toEqual({ tipo: "avulso", userId: 7, plano: "semestral" });
    expect(lerReferencia("sga-avulso:7:vitalicio")).toBeNull();
    expect(lerReferencia("sga_avulso_7_vitalicio")).toBeNull();
    // A API de Orders recusa ":" no external_reference.
    expect(referenciaAvulso(7, "mensal")).toMatch(/^[A-Za-z0-9_-]+$/);
    // Formato antigo continua sendo lido.
    expect(lerReferencia("sga-avulso:7:mensal")).toEqual({ tipo: "avulso", userId: 7, plano: "mensal" });
    expect(lerReferencia("outra-coisa")).toBeNull();
    expect(lerReferencia(null)).toBeNull();
  });
});

describe("assinatura do webhook", () => {
  const secret = "segredo";
  const assinar = (manifest: string) => createHmac("sha256", secret).update(manifest).digest("hex");

  it("aceita assinatura correta e recusa adulterada", () => {
    const v1 = assinar("id:123;request-id:req-1;ts:1700000000;");
    const ok = webhookAssinaturaValida({ secret, xSignature: `ts=1700000000,v1=${v1}`, xRequestId: "req-1", dataId: "123" });
    expect(ok).toBe(true);
    const ruim = webhookAssinaturaValida({ secret, xSignature: `ts=1700000000,v1=${v1}`, xRequestId: "req-1", dataId: "999" });
    expect(ruim).toBe(false);
    expect(webhookAssinaturaValida({ secret, xSignature: undefined, xRequestId: "x", dataId: "1" })).toBe(false);
  });
});
