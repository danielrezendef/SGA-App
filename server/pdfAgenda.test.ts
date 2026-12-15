import { mkdirSync, writeFileSync } from "node:fs";
import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/assets/logo.png", async () => {
  const { readFileSync } = await import("node:fs");
  return {
    default: `data:image/png;base64,${readFileSync("client/src/assets/logo.png").toString("base64")}`,
  };
});

import { preparePDFAgenda } from "../client/src/components/PDFAgenda";
import {
  MAX_EVENTOS_POR_BLOCO,
  distribuirBlocos,
  montarBlocos,
  totaisPorAno,
  totaisPorStatus,
  type BlocoRelatorio,
} from "../shared/agendaRelatorio";

const evento = (id: number, dataEvento: string | Date, horario = "16:00:00") => ({
  id,
  descricao: `Evento ${id} com título suficientemente longo para testar a composição`,
  dataEvento,
  horario,
  enderecoCerimonia: "Local com endereço longo para validar quebras de linha sem separar o agendamento.",
  status: "confirmado",
});

const resumo = (blocos: BlocoRelatorio<{ id: number }>[]) =>
  blocos.map(b => (b.tipo === "ano" ? `${b.ano}${b.continuacao ? "+" : ""}=${b.total}` : `${b.mes}:${b.eventos.map(e => e.id)}`));

const paginas = (pdf: Buffer) => pdf.toString("latin1").match(/\/Type \/Page\b(?!s)/g)?.length;

describe("relatório de agendamentos: agrupamento", () => {
  it("agrupa por ano e mês, em ordem de data e horário", () => {
    const eventos = [
      evento(1, "2027-01-10"),
      evento(2, "2026-12-31", "18:00:00"),
      evento(3, "2026-12-31", "09:30:00"),
      evento(4, "2026-12-05"),
      // Campo DATE do banco: meia-noite UTC não pode virar o dia/mês/ano anterior.
      evento(5, new Date("2027-01-01T00:00:00.000Z")),
      evento(6, "2027-03-02"),
    ];
    expect(resumo(montarBlocos(eventos))).toEqual(["2026=3", "12:4,3,2", "2027=3", "1:5,1", "3:6"]);
    expect(totaisPorAno(eventos)).toEqual([{ ano: 2026, total: 3 }, { ano: 2027, total: 3 }]);
  });

  it("conta por status só os que aparecem, sempre na mesma ordem", () => {
    const com = (...status: string[]) => status.map(s => ({ status: s }));
    expect(totaisPorStatus(com("concluido", "orcamento", "confirmado", "orcamento"))).toEqual([
      { status: "confirmado", total: 1 },
      { status: "orcamento", total: 2 },
      { status: "concluido", total: 1 },
    ]);
    expect(totaisPorStatus(com("confirmado"))).toEqual([{ status: "confirmado", total: 1 }]);
    expect(totaisPorStatus([])).toEqual([]);
  });

  it("divide um mês grande demais sem perder eventos", () => {
    const n = MAX_EVENTOS_POR_BLOCO + 3;
    const [, a, b, ...resto] = montarBlocos(Array.from({ length: n }, (_, i) => evento(i + 1, "2026-12-20")));
    expect(resto).toEqual([]);
    expect(a).toMatchObject({ tipo: "mes" });
    expect(b).toMatchObject({ tipo: "mes", continuacao: true });
    expect((a as any).eventos.length + (b as any).eventos.length).toBe(n);
  });
});

describe("relatório de agendamentos: folhas", () => {
  const blocos = montarBlocos([evento(1, "2026-11-01"), evento(2, "2026-12-01"), evento(3, "2027-01-01")]);

  it("repete o ano quando ele continua na outra folha", () => {
    expect(distribuirBlocos(blocos, [10, 50, 50, 10, 50], 70, 200).map(resumo)).toEqual([
      ["2026=2", "11:1"],
      ["2026+=2", "12:2", "2027=1", "1:3"],
    ]);
  });

  it("não deixa o título do ano sozinho no fim da folha", () => {
    expect(distribuirBlocos(blocos, [10, 50, 50, 10, 50], 125, 200).map(resumo)).toEqual([
      ["2026=2", "11:1", "12:2"],
      ["2027=1", "1:3"],
    ]);
  });
});

describe("PDFAgenda", () => {
  it("cabe numa folha um ano com 24 eventos de nome e endereço comuns", async () => {
    const buffer = await renderToBuffer(await preparePDFAgenda({
      appointments: Array.from({ length: 24 }, (_, i) => ({
        ...evento(i + 1, `2027-${String((i % 12) + 1).padStart(2, "0")}-${i < 12 ? "08" : "22"}`),
        descricao: "Casamento Marina e Rafael",
        enderecoCerimonia: "Espaço Villa Verde, Rod. dos Lagos, km 12 - Zona Rural, Valinhos - SP",
      })),
    }));
    expect(buffer.subarray(0, 5).toString()).toBe("%PDF-");
    expect(paginas(buffer)).toBe(1);
  });

  it("gera tantas páginas quantas folhas calculadas, sem vazar para uma página extra", async () => {
    const documento = await preparePDFAgenda({
      appointments: Array.from({ length: 150 }, (_, i) =>
        evento(i + 1, `${2026 + Math.floor(i / 60)}-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`)),
      generatedAt: new Date("2026-09-15T14:25:00"),
    });
    const buffer = await renderToBuffer(documento);
    const folhas = (documento.props as { folhas: unknown[] }).folhas;
    expect(folhas.length).toBeGreaterThan(1);
    expect(paginas(buffer)).toBe(folhas.length);
    if (process.env.PDF_QA_OUTPUT) {
      mkdirSync("output/pdf", { recursive: true });
      writeFileSync("output/pdf/agenda-preview.pdf", buffer);
    }
  });

  it("gera o relatório vazio", async () => {
    const buffer = await renderToBuffer(await preparePDFAgenda({ appointments: [] }));
    expect(paginas(buffer)).toBe(1);
  });
});
