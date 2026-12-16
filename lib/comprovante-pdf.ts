import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { dataHora, itemNome, resumo, type Solicitacao } from "./dominio";

// As fontes padrão do PDF usam WinAnsi: acentos do português funcionam,
// mas caracteres fora dessa tabela (setas, emojis) precisam ser trocados.
const limpa = (s: string) =>
  (s ?? "")
    .replace(/[→⇒]/g, ">")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E\xA0-\xFF·–—•…]/g, "");

function quebrar(txt: string, font: PDFFont, size: number, largura: number) {
  const linhas: string[] = [];
  for (const par of limpa(txt).split("\n")) {
    let atual = "";
    for (const p of par.split(" ")) {
      const t = atual ? atual + " " + p : p;
      if (font.widthOfTextAtSize(t, size) > largura && atual) {
        linhas.push(atual);
        atual = p;
      } else atual = t;
    }
    linhas.push(atual);
  }
  return linhas;
}

export async function gerarComprovantePdf(r: Solicitacao): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Comprovante ${r.codigo}`);
  pdf.setCreator("Consulta Perfil");
  const reg = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const A4: [number, number] = [595.28, 841.89];
  const M = 48;
  const W = A4[0] - 2 * M;
  let page: PDFPage = pdf.addPage(A4);
  let y = A4[1] - M;
  const cinza = rgb(0.4, 0.4, 0.4);
  const tinta = rgb(0.08, 0.08, 0.08);
  const ok = r.status === "ok";
  const verde = rgb(0.06, 0.48, 0.24);
  const verm = rgb(0.7, 0.15, 0.12);

  const precisa = (h: number) => {
    if (y - h < M) {
      page = pdf.addPage(A4);
      y = A4[1] - M;
    }
  };
  const texto = (s: string, x: number, size: number, font = reg, color = tinta, largura = W - (x - M)) => {
    const ls = quebrar(s, font, size, largura);
    for (const l of ls) {
      precisa(size + 4);
      page.drawText(l, { x, y: y - size, size, font, color });
      y -= size + 4;
    }
  };

  // Cabeçalho
  page.drawText("Consulta Perfil · comprovante de consulta", { x: M, y: y - 10, size: 10, font: reg, color: cinza });
  const emit = `Emitido em ${dataHora(r.concluido_em)}`;
  page.drawText(limpa(emit), { x: M + W - reg.widthOfTextAtSize(limpa(emit), 10), y: y - 10, size: 10, font: reg, color: cinza });
  y -= 16;
  page.drawText(r.codigo, { x: M, y: y - 26, size: 26, font: bold, color: tinta });
  y -= 36;
  page.drawLine({ start: { x: M, y }, end: { x: M + W, y }, thickness: 2.5, color: tinta });
  y -= 16;

  // Resultado
  const docs = r.documentos ?? [];
  const np = docs.filter((d) => d.resultado === "bad").length;
  const sub = ok
    ? "Nenhuma restrição encontrada para os itens consultados."
    : `${np} ${np > 1 ? "itens com pendência" : "item com pendência"}. Não liberar o carregamento sem autorização.`;
  const subL = quebrar(sub, reg, 11, W - 28);
  const hBox = 18 + 20 + subL.length * 15 + 6;
  page.drawRectangle({ x: M, y: y - hBox, width: W, height: hBox, color: ok ? rgb(0.89, 0.96, 0.92) : rgb(0.98, 0.9, 0.9) });
  page.drawText(ok ? "Liberado: nada consta" : "Pendência encontrada", { x: M + 14, y: y - 30, size: 18, font: bold, color: ok ? verde : verm });
  subL.forEach((l, i) => page.drawText(l, { x: M + 14, y: y - 50 - i * 15, size: 11, font: reg, color: tinta }));
  y -= hBox + 20;

  // Itens
  const cx = [M, M + W * 0.45, M + W * 0.62];
  page.drawText("Item consultado", { x: cx[0], y: y - 10, size: 10, font: bold, color: cinza });
  page.drawText("Resultado", { x: cx[1], y: y - 10, size: 10, font: bold, color: cinza });
  page.drawText("Observação", { x: cx[2], y: y - 10, size: 10, font: bold, color: cinza });
  y -= 18;
  for (const d of docs) {
    const a = quebrar(itemNome(d), reg, 10.5, cx[1] - cx[0] - 8);
    const c = quebrar(d.nota ?? "", reg, 10.5, M + W - cx[2]);
    const h = Math.max(a.length, c.length, 1) * 14 + 8;
    precisa(h);
    page.drawLine({ start: { x: M, y }, end: { x: M + W, y }, thickness: 0.5, color: rgb(0.85, 0.85, 0.85) });
    a.forEach((l, i) => page.drawText(l, { x: cx[0], y: y - 14 - i * 14, size: 10.5, font: reg, color: tinta }));
    const bad = d.resultado === "bad";
    page.drawText(bad ? "Pendência" : "Nada consta", { x: cx[1], y: y - 14, size: 10.5, font: bold, color: bad ? verm : verde });
    c.forEach((l, i) => page.drawText(l, { x: cx[2], y: y - 14 - i * 14, size: 10.5, font: reg, color: tinta }));
    y -= h;
  }
  y -= 10;

  if (r.resultado_obs) {
    texto(`Observação geral: ${r.resultado_obs}`, M, 11);
    y -= 6;
  }

  // Dados da solicitação
  const dados: [string, string][] = [
    ["Tipo", resumo(r)],
    ["Carga", r.carga],
    ["Valor", r.valor],
    ["Rota", `${r.origem} > ${r.destino}`],
    ["Solicitado por", `${r.solicitante?.nome ?? ""} · ${dataHora(r.criado_em)}`],
    ["Consultado por", r.consultor?.nome ?? ""],
  ];
  y -= 6;
  for (const [k, v] of dados) {
    precisa(30);
    page.drawText(k, { x: M, y: y - 9, size: 9, font: reg, color: cinza });
    y -= 12;
    texto(v, M, 11);
    y -= 4;
  }

  y -= 10;
  precisa(40);
  page.drawLine({ start: { x: M, y }, end: { x: M + W, y }, thickness: 0.5, color: rgb(0.85, 0.85, 0.85) });
  y -= 6;
  texto(
    "Documento gerado pelo sistema a partir da consulta registrada. Válido somente para o conjunto e o motorista listados acima, na data de emissão.",
    M,
    9,
    reg,
    cinza,
  );

  return pdf.save();
}
