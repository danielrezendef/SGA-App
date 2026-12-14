// Gera o HTML das páginas públicas a partir do bundle SSR de client/src/prerender.tsx.
// Roda no build, depois do `vite build` do cliente e do bundle SSR.
// Saída: dist/prerendered/<página>.html e dist/prerendered/manifest.json, que o
// servidor usa para entregar essas rotas já preenchidas (ver server/_core/vite.ts).
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const ssrEntry = path.resolve(root, "dist/prerender-ssr/prerender.js");
const templatePath = path.resolve(root, "dist/public/index.html");
const outDir = path.resolve(root, "dist/prerendered");

const { PRERENDER_PAGES, renderPage } = await import(pathToFileURL(ssrEntry).href);
const template = fs.readFileSync(templatePath, "utf-8");

const ROOT_TAG = '<div id="root"></div>';
if (!template.includes(ROOT_TAG)) {
  throw new Error(`[prerender] ${ROOT_TAG} não encontrado em ${templatePath}`);
}

const escapeHtml = value =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const manifest = {};
for (const page of PRERENDER_PAGES) {
  const markup = renderPage(page);
  const html = template
    .replace(ROOT_TAG, `<div id="root">${markup}</div>`)
    .replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(page.title)}</title>`);
  fs.writeFileSync(path.join(outDir, page.file), html, "utf-8");
  manifest[page.path] = page.file;
  console.log(`[prerender] ${page.path} -> dist/prerendered/${page.file}`);
}

fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2), "utf-8");
fs.rmSync(path.resolve(root, "dist/prerender-ssr"), { recursive: true, force: true });
