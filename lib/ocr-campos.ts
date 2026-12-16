// Lê CNH e CRLV a partir do resultado do OCR (palavras com posição na imagem).
// Os documentos digitais do gov.br costumam vir como PDF só com imagem, então
// o texto precisa ser reconhecido. Cada valor só é aceito se passar na validação
// do seu formato (dígito verificador de CPF, CNPJ e RENAVAM, placa, chassi, datas);
// na dúvida o campo fica vazio e a tela pede para conferir no original.

import { CNHF, CRLVF, type Campo } from "./dominio";
import { cnpjValido, cpfValido } from "./extracao";

export type Caixa = { x0: number; y0: number; x1: number; y1: number };
export type Palavra = { text: string; bbox: Caixa };
export type Linha = { text: string; bbox: Caixa; words: Palavra[] };

const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[«»‹›]/g, "<").trim();

const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");

// ---------- correções típicas de OCR ----------
const DIGITO: Record<string, string> = { O: "0", D: "0", Q: "0", U: "0", I: "1", L: "1", "|": "1", "!": "1", Z: "2", S: "5", B: "8", G: "6", T: "7" };
const LETRA: Record<string, string> = { "0": "O", "1": "I", "2": "Z", "5": "S", "8": "B", "6": "G", "4": "A", "7": "T" };
const paraDigitos = (s: string) => [...norm(s)].map((c) => DIGITO[c] ?? c).join("");

export function renavamValido(r: string) {
  const d = r.replace(/\D/g, "").padStart(11, "0");
  if (d.length !== 11 || /^0+$/.test(d)) return false;
  const base = d.slice(0, 10).split("").reverse();
  const pesos = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3];
  const s = base.reduce((a, c, i) => a + +c * pesos[i], 0);
  const dv = (s * 10) % 11 % 10;
  return dv === +d[10];
}

function placa(s: string): string | null {
  const t = norm(s).replace(/[^A-Z0-9]/g, "");
  if (t.length !== 7) return null;
  const l = (c: string) => (/[A-Z]/.test(c) ? c : LETRA[c] ?? c);
  const d = (c: string) => (/\d/.test(c) ? c : DIGITO[c] ?? c);
  const p = l(t[0]) + l(t[1]) + l(t[2]) + d(t[3]) + t[4] + d(t[5]) + d(t[6]);
  return /^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(p) ? p : null;
}

function chassi(s: string): string | null {
  const t = norm(s).replace(/[^A-Z0-9]/g, "").replace(/[IOQ]/g, (c) => (c === "I" ? "1" : "0"));
  return t.length === 17 && /\d/.test(t) && /[A-Z]/.test(t) ? t : null;
}

function renavam(s: string): string | null {
  const t = paraDigitos(s).replace(/[^0-9]/g, "");
  if (t.length < 9 || t.length > 11) return null;
  const p = t.padStart(11, "0");
  return renavamValido(p) ? p : null;
}

function cpfCnpj(s: string): string | null {
  const t = paraDigitos(s).replace(/[^0-9]/g, "");
  if (t.length === 14 && cnpjValido(t)) return `${t.slice(0, 2)}.${t.slice(2, 5)}.${t.slice(5, 8)}/${t.slice(8, 12)}-${t.slice(12)}`;
  if (t.length === 11 && cpfValido(t)) return `${t.slice(0, 3)}.${t.slice(3, 6)}.${t.slice(6, 9)}-${t.slice(9)}`;
  return null;
}
const cpf = (s: string) => {
  const v = cpfCnpj(s);
  return v && v.length === 14 ? v : null;
};

function ano(s: string): string | null {
  const t = paraDigitos(s).replace(/[^0-9]/g, "");
  return /^(19|20)\d{2}$/.test(t) ? t : null;
}

function data(s: string): string | null {
  const t = paraDigitos(s).replace(/[^0-9/]/g, "");
  const m = /^(\d{2})\/?(\d{2})\/?(\d{4})$/.exec(t);
  if (!m || +m[1] < 1 || +m[1] > 31 || +m[2] < 1 || +m[2] > 12) return null;
  return `${m[1]}/${m[2]}/${m[3]}`;
}

function categoria(s: string): string | null {
  const t = norm(s).replace(/[^A-Z]/g, "");
  return /^(ACC|AB|AC|AD|AE|A|B|C|D|E)$/.test(t) ? t : null;
}

// ---------- localização por rótulo ----------
type Rotulo = Caixa & { h: number };

/** Acha o rótulo (1 a 4 palavras seguidas numa linha) que casa inteiro com a expressão. */
export function acharRotulo(linhas: Linha[], re: RegExp): Rotulo | null {
  for (const l of linhas) {
    const ws = l.words.filter((w) => norm(w.text).replace(/[^A-Z0-9/.º°]/g, ""));
    for (let i = 0; i < ws.length; i++) {
      for (let n = 1; n <= 4 && i + n <= ws.length; n++) {
        const grupo = ws.slice(i, i + n);
        const txt = grupo.map((w) => norm(w.text).replace(/[^A-Z0-9/.º°]/g, "")).join(" ");
        if (re.test(txt)) {
          const x0 = Math.min(...grupo.map((w) => w.bbox.x0)), x1 = Math.max(...grupo.map((w) => w.bbox.x1));
          const y0 = Math.min(...grupo.map((w) => w.bbox.y0)), y1 = Math.max(...grupo.map((w) => w.bbox.y1));
          return { x0, y0, x1, y1, h: Math.max(8, y1 - y0) };
        }
      }
    }
  }
  return null;
}

/** Linhas de palavras logo abaixo do rótulo, na mesma coluna. */
function abaixo(linhas: Linha[], r: Rotulo, alturas = 4, largura = 0): Palavra[][] {
  const lim = largura || r.h * 60;
  const ws = linhas
    .flatMap((l) => l.words)
    .filter(
      (w) =>
        w.bbox.y0 > r.y0 + r.h * 0.6 &&
        w.bbox.y0 < r.y1 + r.h * alturas &&
        w.bbox.x1 > r.x0 - r.h * 1.5 &&
        w.bbox.x0 < r.x0 + lim &&
        norm(w.text).replace(/[^A-Z0-9]/g, ""),
    );
  // agrupa por linha visual
  const grupos: Palavra[][] = [];
  for (const w of ws.sort((a, b) => a.bbox.y0 - b.bbox.y0)) {
    const g = grupos.find((g) => Math.abs(g[0].bbox.y0 - w.bbox.y0) < r.h * 0.8);
    if (g) g.push(w);
    else grupos.push([w]);
  }
  return grupos.map((g) => g.sort((a, b) => a.bbox.x0 - b.bbox.x0));
}

/** Primeiro trecho (1 a 3 palavras seguidas) abaixo do rótulo que passa na validação. */
function valorAbaixo(linhas: Linha[], re: RegExp, valida: (s: string) => string | null, alturas = 4, largura = 0) {
  const r = acharRotulo(linhas, re);
  if (!r) return null;
  // Valores ficam na mesma coluna do rótulo: limita a busca a ~4 larguras do rótulo
  // e às duas primeiras linhas abaixo dele.
  const lim = largura || Math.max(r.x1 - r.x0, 3 * r.h) * 4;
  for (const g of abaixo(linhas, r, alturas, lim).slice(0, 2)) {
    // prioriza o que começa mais perto do x do rótulo
    const idx = g.map((_, i) => i).sort((a, b) => Math.abs(g[a].bbox.x0 - r.x0) - Math.abs(g[b].bbox.x0 - r.x0));
    for (const i of idx)
      for (let n = 1; n <= 3 && i + n <= g.length; n++) {
        const v = valida(g.slice(i, i + n).map((w) => w.text).join(n > 1 ? "" : " "));
        if (v) return v;
      }
  }
  return null;
}

/** A data mais distante logo abaixo do rótulo (emissão e validade ficam lado a lado). */
function maiorDataAbaixo(linhas: Linha[], re: RegExp): string | null {
  const r = acharRotulo(linhas, re);
  if (!r) return null;
  const g = abaixo(linhas, r, 3)[0];
  if (!g) return null;
  const ds = g.map((w) => data(w.text)).filter((d): d is string => !!d);
  const chave = (d: string) => d.split("/").reverse().join("");
  return ds.sort((a, b) => chave(b).localeCompare(chave(a)))[0] ?? null;
}

/** Texto da primeira linha abaixo do rótulo, a partir da coluna dele, até um espaço grande. */
function textoAbaixo(linhas: Linha[], re: RegExp, alturas = 4): string | null {
  const r = acharRotulo(linhas, re);
  if (!r) return null;
  for (const g of abaixo(linhas, r, alturas)) {
    const ini = g.findIndex((w) => w.bbox.x1 > r.x0 - r.h);
    if (ini < 0) continue;
    const partes = [g[ini]];
    for (let i = ini + 1; i < g.length; i++) {
      const hw = g[i].bbox.y1 - g[i].bbox.y0;
      if (g[i].bbox.x0 - g[i - 1].bbox.x1 > Math.max(r.h * 3, hw * 2)) break;
      partes.push(g[i]);
    }
    const t = partes.map((w) => w.text).join(" ").trim();
    if (t) return t;
  }
  return null;
}

/** Linha de texto imediatamente acima do rótulo. */
function linhaAcima(linhas: Linha[], re: RegExp): string | null {
  const r = acharRotulo(linhas, re);
  if (!r) return null;
  const ws = linhas.flatMap((l) => l.words).filter((w) => w.bbox.y1 <= r.y0 + r.h * 0.3 && w.bbox.y0 >= r.y0 - r.h * 6);
  if (!ws.length) return null;
  const yMax = Math.max(...ws.map((w) => w.bbox.y0));
  return ws
    .filter((w) => Math.abs(w.bbox.y0 - yMax) < r.h)
    .sort((a, b) => a.bbox.x0 - b.bbox.x0)
    .map((w) => w.text)
    .join(" ");
}

/** Nome de pessoa ou empresa: maior sequência de palavras "limpas" com pelo menos duas palavras de letras. */
export function razaoSocial(s: string | null): string | null {
  if (!s) return null;
  const toks = norm(s).split(/\s+/);
  const ok = (t: string) => /^[A-Z0-9][A-Z0-9.&/'-]*$/.test(t) && (t.length >= 2 || /^[EA]$/.test(t));
  let melhor: string[] = [], atual: string[] = [];
  for (const t of [...toks, "§"]) {
    if (ok(t)) atual.push(t);
    else {
      if (atual.filter((x) => /[A-Z]{2,}/.test(x)).length >= 2 && atual.join(" ").length > melhor.join(" ").length) melhor = atual;
      atual = [];
    }
  }
  while (melhor.length && /^[A-Z]{1,2}$/.test(melhor[0]) && !/^\d/.test(melhor[0])) melhor = melhor.slice(1);
  return melhor.length >= 2 ? melhor.join(" ") : null;
}

/** Maior sequência de palavras em maiúsculas (nome próprio), sem lixo do OCR. */
export function nomeLimpo(s: string | null): string | null {
  if (!s) return null;
  const seqs = norm(s).match(/(?:\b[A-Z][A-Z'.]*[A-Z]\b ?){2,}/g) ?? [];
  // descarta "palavras" de 1-2 letras no começo (lixo do OCR antes do nome)
  const m = seqs.map((x) => x.trim().replace(/^(?:[A-Z]{1,2} )+/, "")).sort((a, b) => b.length - a.length)[0];
  return m && m.length >= 5 ? m : null;
}

// ---------- MRZ (faixa de leitura automática no verso da CNH-e) ----------
const MRZ_PESOS = [7, 3, 1];
const mrzValor = (c: string) => (c === "<" ? 0 : /\d/.test(c) ? +c : c.charCodeAt(0) - 55);
const mrzDV = (s: string) => [...s].reduce((a, c, i) => a + mrzValor(c) * MRZ_PESOS[i % 3], 0) % 10;

export type Mrz = { nome: string | null; registro: string | null; nascimento: string | null; validade: string | null };

export function lerMrz(textos: string[]): Mrz | null {
  const ls = textos.map((t) => norm(t).replace(/\s/g, "").replace(/[^A-Z0-9<]/g, ""));
  const i1 = ls.findIndex((l) => /^[I1][<C]BRA/.test(l));
  if (i1 < 0) return null;
  const out: Mrz = { nome: null, registro: null, nascimento: null, validade: null };

  // Linha 1: número do documento (9) + DV; se for maior, continua no campo opcional.
  const l1 = ls[i1].replace(/^[I1][<C]BRA/, "");
  const doc9 = paraDigitos(l1.slice(0, 9)).replace(/[^0-9]/g, "");
  if (doc9.length === 9) {
    if (l1[9] === "<") {
      const resto = /^(\d+?)(\d)</.exec(paraDigitos(l1.slice(10)) + "<");
      if (resto) {
        const num = doc9 + resto[1];
        if (mrzDV(num) === +resto[2]) out.registro = num;
      }
    } else if (mrzDV(doc9) === +paraDigitos(l1[9])) out.registro = doc9;
  }

  // Linha 2: nascimento AAMMDD + DV, sexo, validade AAMMDD + DV.
  const l2 = ls.slice(i1 + 1, i1 + 3).find((l) => /^\S{7}[MF<]\S{7}/.test(l));
  if (l2) {
    const nasc = paraDigitos(l2.slice(0, 6)), dvN = paraDigitos(l2[6]);
    const val = paraDigitos(l2.slice(8, 14)), dvV = paraDigitos(l2[14]);
    const anoAtual = new Date().getFullYear() % 100;
    const fmt = (s: string, futuro: boolean) => {
      const a = +s.slice(0, 2);
      const sec = futuro ? 2000 : a > anoAtual ? 1900 : 2000;
      return data(`${s.slice(4, 6)}/${s.slice(2, 4)}/${sec + a}`);
    };
    if (/^\d{6}$/.test(nasc) && mrzDV(nasc) === +dvN) out.nascimento = fmt(nasc, false);
    if (/^\d{6}$/.test(val) && mrzDV(val) === +dvV) out.validade = fmt(val, true);
  }

  // Linha 3: nome, partes separadas por "<<" e palavras por "<".
  const l3 = ls.slice(i1 + 1, i1 + 4).find((l) => /^[A-Z]+<<?[A-Z<]+$/.test(l.replace(/<+$/, "")) && l.includes("<<"));
  if (l3) {
    const n = l3.replace(/<+$/, "").split(/<+/).filter(Boolean).join(" ");
    if (/^[A-Z ]{5,}$/.test(n)) out.nome = n;
  }
  return out;
}

// ---------- montagem por tipo de documento ----------
const mapa = (ks: readonly string[], v: Record<string, string | null>): Campo[] => ks.map((k) => ({ k, v: v[k] ?? null }));

export function crlvDoOcr(linhas: Linha[]): Campo[] {
  const v: Record<string, string | null> = {};
  v["RENAVAM"] = valorAbaixo(linhas, /RENAVAM$/, renavam);
  v["Placa"] = valorAbaixo(linhas, /^PLACA$/, placa);
  v["Chassi"] = valorAbaixo(linhas, /^CHASSI$/, chassi);
  const fab = valorAbaixo(linhas, /^ANO FABRICACAO$|^ANO FAB/, ano);
  const mod = valorAbaixo(linhas, /^ANO MODELO$/, ano);
  v["Ano fab./modelo"] = fab && mod ? `${fab}/${mod}` : null;
  v["CPF/CNPJ proprietário"] = valorAbaixo(linhas, /^CPF ?\/? ?CNP.?$|^CPF\/CNP/, cpfCnpj);
  // O rótulo "NOME" é pequeno e às vezes o OCR não o reconhece; aí usa a linha
  // logo acima do rótulo "CPF / CNPJ", que é onde fica o nome do proprietário.
  v["Proprietário"] = razaoSocial(textoAbaixo(linhas, /^NOME$/)) ?? razaoSocial(linhaAcima(linhas, /^CPF ?\/? ?CNP.?$|^CPF\/CNP/));
  const local = textoAbaixo(linhas, /^LOCAL$/);
  const ufs = local ? norm(local).split(/[^A-Z]+/).filter((t) => UFS.includes(t)) : [];
  v["UF"] = ufs.length ? ufs[ufs.length - 1] : null;
  return mapa(CRLVF, v);
}

export function cnhDoOcr(linhas: Linha[]): Campo[] {
  const v: Record<string, string | null> = {};
  const mrz = lerMrz(linhas.map((l) => l.text));
  v["Nome"] = mrz?.nome ?? nomeLimpo(textoAbaixo(linhas, /NOME E SOBRENOME|^NOME$/, 3));
  v["Nº registro CNH"] =
    mrz?.registro ?? valorAbaixo(linhas, /REGISTRO$/, (s) => (/^\d{11}$/.test(paraDigitos(s)) ? paraDigitos(s) : null));
  v["Validade"] = mrz?.validade ?? maiorDataAbaixo(linhas, /VALIDADE$/);
  v["Nascimento"] = mrz?.nascimento ?? valorAbaixo(linhas, /NASCIMENTO$/, (t) => data(t.split(",")[0]));
  v["Categoria"] = valorAbaixo(linhas, /^CAT\.? ?HA.$|^CAT$/, categoria);
  // CPF: o único CPF válido do documento.
  v["CPF"] = valorAbaixo(linhas, /^C.?P.?F$/, cpf);
  if (!v["CPF"]) {
    for (const l of linhas) {
      for (const m of paraDigitos(l.text).matchAll(/\d{3}\.? ?\d{3}\.? ?\d{3}-? ?\d{2}/g)) {
        const c = cpf(m[0]);
        if (c) { v["CPF"] = c; break; }
      }
      if (v["CPF"]) break;
    }
  }
  const r = acharRotulo(linhas, /FILIACAO$/);
  if (r) {
    const nomes = abaixo(linhas, r, 8)
      .map((g) => nomeLimpo(g.map((w) => w.text).join(" ")))
      .filter((n): n is string => !!n && n.length >= 8 && !/ASSINATURA|PORTADOR/.test(n))
      .slice(0, 2);
    v["Filiação"] = nomes.length ? nomes.join(" / ") : null;
  }
  return mapa(CNHF, v);
}

/** Do texto corrido do OCR, aproveita só os campos com dígito verificador. */
export function soVerificaveis(campos: Campo[]): Campo[] {
  const ok = new Set(["RENAVAM", "CPF/CNPJ proprietário", "CPF"]);
  return campos.map((c) => (ok.has(c.k) ? c : { k: c.k, v: null }));
}

/** Junta resultados de várias leituras: o primeiro valor encontrado vence. */
export function juntar(...listas: Campo[][]): Campo[] {
  const [base, ...resto] = listas;
  return base.map((c) => ({ k: c.k, v: c.v ?? resto.map((l) => l.find((x) => x.k === c.k)?.v).find((x) => x) ?? null }));
}
