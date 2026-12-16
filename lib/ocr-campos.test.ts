import { describe, expect, it } from "vitest";
import { cnhDoOcr, crlvDoOcr, lerMrz, nomeLimpo, razaoSocial, renavamValido, type Linha } from "./ocr-campos";

const val = (cs: { k: string; v: string | null }[], k: string) => cs.find((c) => c.k === k)?.v;

/** Monta linhas de OCR a partir de [x, y, texto] (cada texto vira uma palavra de 20 px de altura). */
function linhas(itens: [number, number, string][]): Linha[] {
  const porY = new Map<number, Linha>();
  for (const [x, y, t] of itens) {
    let x0 = x;
    const words = t.split(" ").map((p) => {
      const w = { text: p, bbox: { x0, y0: y, x1: x0 + p.length * 12, y1: y + 20 } };
      x0 += p.length * 12 + 10;
      return w;
    });
    const l = porY.get(y) ?? { text: "", bbox: { x0: x, y0: y, x1: x0, y1: y + 20 }, words: [] };
    l.words.push(...words);
    l.text += (l.text ? " " : "") + t;
    porY.set(y, l);
  }
  return [...porY.values()];
}

describe("CRLV-e lido por OCR", () => {
  // Layout de caixas do CRLV-e, com ruído típico do OCR em volta.
  const L = linhas([
    [130, 100, "CÓDIGO RENAVAM"],
    [700, 100, "E: a % . ]"],
    [130, 130, "O1234567897"], // O no lugar de 0
    [130, 180, "PLACA"],
    [430, 180, "EXERCÍCIO"],
    [130, 210, "ABC1D23"],
    [430, 210, "2026"],
    [1400, 215, "8200740"], // lixo em outra coluna, não pode virar placa
    [130, 260, "ANO FABRICAÇÃO"],
    [430, 260, "ANO MODELO"],
    [130, 290, "2019"],
    [430, 290, "2020"],
    [1300, 330, "NOME"],
    [1300, 360, "TRANSPORTES EXEMPLO LTDA"],
    [1900, 400, "CPF / CNP)"],
    [1900, 430, "11.222.333/0001-81"],
    [1300, 480, "LOCAL"],
    [2000, 480, "DATA"],
    [1300, 510, "CURITIBA PR"],
    [2000, 510, "21/05/2026"],
    [130, 560, "PLACA ANTERIOR / UF"],
    [500, 560, "CHASSI"],
    [130, 590, "*******/**"],
    [500, 590, "9BWZZZ377VT0O4251"],
  ]);
  const c = crlvDoOcr(L);
  it("lê os campos pela posição dos rótulos", () => {
    expect(Object.fromEntries(c.map((x) => [x.k, x.v]))).toEqual({
      Placa: "ABC1D23",
      RENAVAM: "01234567897",
      Chassi: "9BWZZZ377VT004251",
      UF: "PR",
      Proprietário: "TRANSPORTES EXEMPLO LTDA",
      "CPF/CNPJ proprietário": "11.222.333/0001-81",
      "Ano fab./modelo": "2019/2020",
    });
  });
  it("sem o rótulo NOME, usa a linha acima de CPF / CNPJ", () => {
    const sem = L.filter((l) => l.text !== "NOME");
    expect(val(crlvDoOcr(sem), "Proprietário")).toBe("TRANSPORTES EXEMPLO LTDA");
  });
  it("RENAVAM com dígito errado fica em branco", () => {
    const L2 = L.map((l) => (l.text === "O1234567897" ? { ...l, text: "01234567890", words: [{ ...l.words[0], text: "01234567890" }] } : l));
    expect(val(crlvDoOcr(L2), "RENAVAM")).toBeNull();
  });
});

describe("MRZ da CNH-e", () => {
  const mrz = ["I<BRA123456789<010<<<<<<<<<<<<", "9002155M3301018BRA<<<<<<<<<<<0", "FULANO<<DE<TAL<<<<<<<<<<<<<<<<"];
  it("lê nome, registro e datas conferindo os dígitos", () => {
    expect(lerMrz(mrz)).toEqual({ nome: "FULANO DE TAL", registro: "12345678901", nascimento: "15/02/1990", validade: "01/01/2033" });
  });
  it("aceita « no lugar de < e ignora espaços", () => {
    expect(lerMrz(["I<BRA123456789<010«««<<<", "9002155M 3301018BRA<<<", "FULANO<<DE<TAL<<<"])?.registro).toBe("12345678901");
  });
  it("dígito errado: não usa a data", () => {
    expect(lerMrz([mrz[0], "9002165M3301018BRA<<<<<<<<<<<0", mrz[2]])?.nascimento).toBeNull();
  });
  it("CNH completa com MRZ e cartão", () => {
    const L = linhas([
      [100, 100, "9 CAT HAB"],
      [100, 130, "AE"],
      [100, 200, "4d CPF"],
      [100, 230, "529.982.247-25"],
      [100, 300, "FILIAÇÃO"],
      [100, 330, "E co JOSE DA SILVA"],
      [100, 380, "MARIA DE SOUZA"],
      [100, 900, mrz[0]],
      [100, 930, mrz[1]],
      [100, 960, mrz[2]],
    ]);
    const c = cnhDoOcr(L);
    expect(Object.fromEntries(c.map((x) => [x.k, x.v]))).toEqual({
      Nome: "FULANO DE TAL",
      CPF: "529.982.247-25",
      "Nº registro CNH": "12345678901",
      Categoria: "AE",
      Validade: "01/01/2033",
      Nascimento: "15/02/1990",
      Filiação: "JOSE DA SILVA / MARIA DE SOUZA",
    });
  });
});

describe("auxiliares", () => {
  it("renavam", () => {
    expect(renavamValido("01234567897")).toBe(true);
    expect(renavamValido("01234567890")).toBe(false);
  });
  it("limpa nomes", () => {
    expect(nomeLimpo("sa SE, Ah, MARIA DE SOUZA")).toBe("MARIA DE SOUZA");
    expect(razaoSocial("? ' 12.345.678 FULANA DE TAL")).toBe("12.345.678 FULANA DE TAL");
  });
});
