// Extrai o texto de um PDF no próprio navegador, montando as linhas pela posição
// de cada trecho na página (mais confiável que a ordem interna do arquivo).

export type ItemTexto = { str: string; transform: number[] };

export function montarLinhas(itens: ItemTexto[]): string {
  const linhas: { y: number; partes: { x: number; s: string }[] }[] = [];
  for (const it of itens) {
    if (typeof it.str !== "string" || !it.str.trim()) continue;
    const x = it.transform[4], y = it.transform[5];
    let l = linhas.find((l) => Math.abs(l.y - y) < 3);
    if (!l) linhas.push((l = { y, partes: [] }));
    l.partes.push({ x, s: it.str });
  }
  linhas.sort((a, b) => b.y - a.y);
  return linhas.map((l) => l.partes.sort((a, b) => a.x - b.x).map((p) => p.s).join(" ")).join("\n");
}

export async function textoDoPdf(arquivo: File, maxPaginas = 3): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) });
  const doc = await tarefa.promise;
  const paginas: string[] = [];
  try {
    for (let n = 1; n <= Math.min(doc.numPages, maxPaginas); n++) {
      const tc = await (await doc.getPage(n)).getTextContent();
      paginas.push(montarLinhas(tc.items as ItemTexto[]));
    }
  } finally {
    await tarefa.destroy();
  }
  return paginas.join("\n");
}
