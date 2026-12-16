// Copia para /public os arquivos que o navegador carrega para ler documentos:
// o worker do pdf.js e o OCR (tesseract.js + dados do português).
// Tudo é servido pelo próprio site: nenhum documento sai para serviços de terceiros.
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
const require = createRequire(import.meta.url);

mkdirSync("public/tesseract/core", { recursive: true });
mkdirSync("public/tesseract/lang", { recursive: true });

copyFileSync(require.resolve("pdfjs-dist/build/pdf.worker.min.mjs"), "public/pdf.worker.min.mjs");

const tess = dirname(require.resolve("tesseract.js/package.json"));
copyFileSync(join(tess, "dist/worker.min.js"), "public/tesseract/worker.min.js");

const core = dirname(require.resolve("tesseract.js-core/package.json"));
for (const f of readdirSync(core)) if (/^tesseract-core.*lstm\.wasm\.js$/.test(f)) copyFileSync(join(core, f), join("public/tesseract/core", f));

const por = dirname(require.resolve("@tesseract.js-data/por/package.json"));
copyFileSync(join(por, "4.0.0_best_int/por.traineddata.gz"), "public/tesseract/lang/por.traineddata.gz");
