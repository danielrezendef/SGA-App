import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { loadPrerenderedPages } from "./_core/vite";

const tempDirs: string[] = [];

function makeDir(files: Record<string, string>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "prerendered-"));
  tempDirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("loadPrerenderedPages", () => {
  it("mapeia cada rota do manifest para o arquivo HTML existente", () => {
    const dir = makeDir({
      "manifest.json": JSON.stringify({
        "/": "home.html",
        "/politica-de-privacidade": "politica-de-privacidade.html",
      }),
      "home.html": "<html></html>",
      "politica-de-privacidade.html": "<html></html>",
    });

    const pages = loadPrerenderedPages(dir);

    expect(pages.get("/")).toBe(path.join(dir, "home.html"));
    expect(pages.get("/politica-de-privacidade")).toBe(path.join(dir, "politica-de-privacidade.html"));
  });

  it("ignora rotas cujo arquivo não existe e caminhos fora da pasta", () => {
    const dir = makeDir({
      "manifest.json": JSON.stringify({ "/": "home.html", "/x": "../../segredo.html" }),
    });

    expect(loadPrerenderedPages(dir).size).toBe(0);
  });

  it("fica vazio sem build pré-renderizado ou com manifest inválido", () => {
    expect(loadPrerenderedPages(path.join(os.tmpdir(), "nao-existe-prerender")).size).toBe(0);
    expect(loadPrerenderedPages(makeDir({ "manifest.json": "{" })).size).toBe(0);
  });
});
