// Copia o worker do pdf.js para /public, de onde o navegador o carrega.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const origem = require.resolve("pdfjs-dist/build/pdf.worker.min.mjs");
mkdirSync("public", { recursive: true });
copyFileSync(origem, "public/pdf.worker.min.mjs");
