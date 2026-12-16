// Gera PDFs de teste (um CRLV-e simulado e o comprovante), lê de volta com o
// pdf.js e confere o resultado, como acontece no navegador.
import { PDFDocument, StandardFonts } from "pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";
import { gerarComprovantePdf } from "./comprovante-pdf";
import type { Solicitacao } from "./dominio";
import { extrairDeTexto } from "./extracao";
import { montarLinhas, type ItemTexto } from "./pdf-texto";

async function texto(bytes: Uint8Array) {
  const doc = await getDocument({ data: bytes }).promise;
  const out: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) out.push(montarLinhas((await (await doc.getPage(n)).getTextContent()).items as ItemTexto[]));
  return out.join("\n");
}

async function crlvSimulado() {
  const pdf = await PDFDocument.create();
  const f = await pdf.embedFont(StandardFonts.Helvetica);
  const p = pdf.addPage([595, 842]);
  // Caixas lado a lado: rótulo em cima, valor embaixo, como no CRLV-e.
  const cx = (x: number, y: number, rot: string, val: string) => {
    p.drawText(rot, { x, y, size: 7, font: f });
    p.drawText(val, { x, y: y - 12, size: 10, font: f });
  };
  p.drawText("CERTIFICADO DE REGISTRO E LICENCIAMENTO DE VEÍCULO - DIGITAL", { x: 40, y: 800, size: 11, font: f });
  cx(40, 760, "CÓDIGO RENAVAM", "01283746592");
  cx(200, 760, "PLACA", "RTA4B12");
  cx(320, 760, "EXERCÍCIO", "2026");
  cx(40, 730, "ANO FABRICAÇÃO", "2023");
  cx(200, 730, "ANO MODELO", "2024");
  cx(40, 700, "CHASSI", "9BM958074PB123456");
  cx(40, 670, "NOME", "TRANSPORTES VALE AZUL LTDA");
  cx(40, 640, "CPF / CNPJ", "11.222.333/0001-81");
  cx(320, 640, "LOCAL", "CURITIBA PR");
  return pdf.save();
}

describe("PDF de CRLV", () => {
  it("lê os campos com o layout de caixas", async () => {
    const r = extrairDeTexto("CRLV", await texto(await crlvSimulado()));
    expect(r.leitura).toBeNull();
    expect(Object.fromEntries(r.campos.map((c) => [c.k, c.v]))).toEqual({
      Placa: "RTA4B12",
      RENAVAM: "01283746592",
      Chassi: "9BM958074PB123456",
      UF: "PR",
      Proprietário: "TRANSPORTES VALE AZUL LTDA",
      "CPF/CNPJ proprietário": "11.222.333/0001-81",
      "Ano fab./modelo": "2023/2024",
    });
  });
});

describe("comprovante", () => {
  it("gera PDF com resultado e itens", async () => {
    const r: Solicitacao = {
      id: 1042, codigo: "S-1042", criado_em: "2026-12-16T11:12:00Z", solicitante_id: "x", tipo: "ambos",
      conjunto: "carreta", carga: "Cobre em cátodos", valor: "R$ 1.850.000", origem: "Camaçari/BA", destino: "Sorocaba/SP",
      obs: "", status: "bad", resultado_obs: "Não carregar → aguardar diretoria", consultor_id: "y",
      concluido_em: "2026-12-16T12:00:00Z", solicitante: { nome: "Carla" }, consultor: { nome: "Mesa" },
      documentos: [
        { id: 1, solicitacao_id: 1042, ordem: 0, papel: "Motorista", tipo: "CNH", arquivo_path: "", arquivo_nome: "a.pdf", mime: "application/pdf", campos: [{ k: "Nome", v: "ROBERTO ALVES" }], leitura: null, resultado: "ok", nota: "" },
        { id: 2, solicitacao_id: 1042, ordem: 1, papel: "Cavalo", tipo: "CRLV", arquivo_path: "", arquivo_nome: "b.pdf", mime: "application/pdf", campos: [{ k: "Placa", v: "RTA4B12" }], leitura: null, resultado: "bad", nota: "Restrição RENAJUD" },
      ],
    };
    const t = await texto(await gerarComprovantePdf(r));
    expect(t).toContain("S-1042");
    expect(t).toContain("Pendência encontrada");
    expect(t).toContain("Cavalo: placa RTA4B12");
    expect(t).toContain("Restrição RENAJUD");
    expect(t).toContain("Camaçari/BA > Sorocaba/SP");
    expect(t).toContain("Não carregar > aguardar diretoria");
  });
});
