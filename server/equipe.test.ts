import { describe, expect, it } from "vitest";
import { normalizarEquipe } from "../shared/equipe";

describe("normalizarEquipe", () => {
  it("returns an empty list for missing data", () => {
    expect(normalizarEquipe(null)).toEqual([]);
    expect(normalizarEquipe(undefined)).toEqual([]);
  });

  it("trims text, drops blank rows and omits an empty musician", () => {
    expect(
      normalizarEquipe([
        { instrumento: " Violino ", musico: "  Ana   Souza " },
        { instrumento: "  ", musico: "" },
        { instrumento: "Piano", musico: "   " },
        { instrumento: "Voz", musico: null },
      ])
    ).toEqual([
      { instrumento: "Violino", musico: "Ana Souza" },
      { instrumento: "Piano" },
      { instrumento: "Voz" },
    ]);
  });

  it("keeps a musician without instrument so the caller can reject it", () => {
    expect(normalizarEquipe([{ instrumento: "", musico: "Ana" }])).toEqual([{ instrumento: "", musico: "Ana" }]);
  });
});
