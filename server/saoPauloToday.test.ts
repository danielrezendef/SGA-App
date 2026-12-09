import { describe, expect, it } from "vitest";
import { saoPauloToday } from "./db";

describe("saoPauloToday", () => {
  it("no último dia do mês após 21h de Brasília (já é outro dia em UTC) continua no mês atual", () => {
    // 01/12/2026 01:30 UTC = 30/11/2026 22:30 em São Paulo (UTC-3)
    expect(saoPauloToday(new Date("2026-12-01T01:30:00Z"))).toEqual({ iso: "2026-11-30", year: 2026, month: 11 });
  });

  it("na virada do ano usa o ano de São Paulo", () => {
    // 01/01/2027 02:59 UTC = 31/12/2026 23:59 em São Paulo
    expect(saoPauloToday(new Date("2027-01-01T02:59:00Z"))).toEqual({ iso: "2026-12-31", year: 2026, month: 12 });
  });

  it("depois da meia-noite em São Paulo já é o novo mês", () => {
    // 01/12/2026 03:00 UTC = 01/12/2026 00:00 em São Paulo
    expect(saoPauloToday(new Date("2026-12-01T03:00:00Z"))).toEqual({ iso: "2026-12-01", year: 2026, month: 12 });
  });
});
