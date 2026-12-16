"use client";
// Lê CNH e CRLV que chegam como imagem (PDF escaneado, PDF do gov.br sem texto ou foto).
// O OCR roda no navegador com arquivos servidos pelo próprio site.

import type { Campo, TipoDoc } from "./dominio";
import { extrairCRLV } from "./extracao";
import { cnhDoOcr, crlvDoOcr, juntar, lerMrz, soVerificaveis, type Linha } from "./ocr-campos";

type Worker = Awaited<ReturnType<typeof import("tesseract.js").createWorker>>;
let workerPromise: Promise<Worker> | null = null;

function obterWorker() {
  if (!workerPromise) {
    workerPromise = import("tesseract.js").then(({ createWorker }) =>
      createWorker("por", 1, {
        workerPath: "/tesseract/worker.min.js",
        corePath: "/tesseract/core",
        langPath: "/tesseract/lang",
      }),
    );
    workerPromise.catch(() => (workerPromise = null));
  }
  return workerPromise;
}

const LARGURA = 2480; // ~300 dpi numa folha A4 (testado: ampliar mais piorou a leitura do CRLV)

/** Desenha a primeira página do PDF (ou a foto) num canvas de ~2480 px de largura. */
async function paraCanvas(arquivo: File): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const ehPdf = /pdf$/i.test(arquivo.type) || /\.pdf$/i.test(arquivo.name);
  if (ehPdf) {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    const tarefa = pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) });
    try {
      const pg = await (await tarefa.promise).getPage(1);
      const vp = pg.getViewport({ scale: LARGURA / pg.getViewport({ scale: 1 }).width });
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await pg.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
    } finally {
      await tarefa.destroy();
    }
  } else {
    const img = await createImageBitmap(arquivo);
    const esc = Math.min(3, Math.max(LARGURA, Math.min(img.width, 3200)) / img.width);
    canvas.width = Math.round(img.width * esc);
    canvas.height = Math.round(img.height * esc);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    img.close();
  }
  return canvas;
}

function recorte(src: HTMLCanvasElement, x: number, y: number, w: number, h: number, escala: number) {
  x = Math.max(0, Math.round(x));
  y = Math.max(0, Math.round(y));
  w = Math.min(src.width - x, Math.round(w));
  h = Math.min(src.height - y, Math.round(h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * escala);
  c.height = Math.round(h * escala);
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
  return c;
}

async function ocr(canvas: HTMLCanvasElement, soMrz = false): Promise<Linha[]> {
  const w = await obterWorker();
  await w.setParameters({ tessedit_char_whitelist: soMrz ? "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<" : "" });
  const { data } = await w.recognize(canvas, {}, { blocks: true });
  const linhas: Linha[] = [];
  for (const b of data.blocks ?? [])
    for (const p of b.paragraphs)
      for (const l of p.lines) linhas.push({ text: l.text, bbox: l.bbox, words: l.words.map((x) => ({ text: x.text, bbox: x.bbox })) });
  return linhas;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

export async function lerPorOcr(tipo: TipoDoc, arquivo: File): Promise<Campo[]> {
  const pagina = await paraCanvas(arquivo);
  const linhas = await ocr(pagina);

  if (tipo === "CRLV") {
    const texto = linhas.map((l) => l.text).join("\n");
    return juntar(crlvDoOcr(linhas), soVerificaveis(extrairCRLV(texto)));
  }

  // CNH-e: o texto do cartão é pequeno. Acha o título "CARTEIRA NACIONAL DE HABILITAÇÃO"
  // e lê de novo só o cartão, ampliado. A faixa MRZ (verso) vem da página inteira.
  const ws = linhas.flatMap((l) => l.words);
  const cart = ws.find((w) => norm(w.text) === "CARTEIRA");
  const hab = cart && ws.find((w) => /^HABILITA/.test(norm(w.text)) && Math.abs(w.bbox.y0 - cart.bbox.y0) < 40);
  const listas = [cnhDoOcr(linhas)];
  if (cart && hab) {
    const W = hab.bbox.x1 - cart.bbox.x0;
    const c = recorte(pagina, cart.bbox.x0 - 0.6 * W, cart.bbox.y0 - 0.45 * W, 3 * W, 2.25 * W, 2);
    listas.push(cnhDoOcr(await ocr(c)));
  }

  // Faixa MRZ: relê só ela, ampliada e limitada aos caracteres possíveis.
  const iMrz = linhas.findIndex((l) => /<{4,}|^[I1][<«]BRA/.test(l.text.replace(/\s/g, "")));
  if (iMrz >= 0) {
    const l = linhas[iMrz];
    const h = l.bbox.y1 - l.bbox.y0;
    const c = recorte(pagina, l.bbox.x0 - 3 * h, l.bbox.y0 - 1.5 * h, l.bbox.x1 - l.bbox.x0 + 6 * h, 7 * h, 2);
    const mrz = lerMrz((await ocr(c, true)).map((x) => x.text));
    if (mrz) {
      const m: Record<string, string | null> = {
        Nome: mrz.nome, "Nº registro CNH": mrz.registro, Nascimento: mrz.nascimento, Validade: mrz.validade,
      };
      listas.unshift(listas[0].map((x) => ({ k: x.k, v: m[x.k] ?? null })));
    }
  }
  // Se duas leituras deram valores diferentes para datas ou registro, não escolhe:
  // deixa em branco para o consultor conferir no original.
  const final = juntar(...listas);
  for (const k of ["Nascimento", "Validade", "Nº registro CNH"]) {
    const vals = new Set(listas.map((l) => l.find((c) => c.k === k)?.v).filter(Boolean));
    if (vals.size > 1) final.find((c) => c.k === k)!.v = null;
  }
  return final;
}
