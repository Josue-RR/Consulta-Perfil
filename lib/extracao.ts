// Lê os campos de CNH e CRLV a partir do texto de um PDF digital (CNH-e e CRLV-e
// exportados dos apps oficiais). Não "adivinha": quando um campo não aparece com
// um formato válido, devolve null e a tela pede para conferir no original.
// Roda no navegador; o documento não é enviado a nenhum serviço de terceiros.

import { CNHF, CRLVF, type Campo, type TipoDoc } from "./dominio";

/** Maiúsculas, sem acentos, espaços simples por linha. Mantém as quebras de linha. */
export function normalizar(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .split(/\r?\n/)
    .map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

const soDig = (s: string) => s.replace(/\D/g, "");

export function cpfValido(cpf: string) {
  const d = soDig(cpf);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (n: number) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += +d[i] * (n + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === +d[9] && dv(10) === +d[10];
}

export function cnpjValido(cnpj: string) {
  const d = soDig(cnpj);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const dv = (n: number) => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const s = pesos.reduce((a, p, i) => a + +d[i] * p, 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === +d[12] && dv(13) === +d[13];
}

const fmtCpf = (d: string) => `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
const fmtCnpj = (d: string) => `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;

const RE_CPF = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g;
const RE_CNPJ = /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g;
const RE_DATA = /\b(\d{2})\/(\d{2})\/(\d{4})\b/;
const RE_PLACA = /\b([A-Z]{3})-?(\d[A-Z0-9]\d{2})\b/;
// VIN: 17 caracteres, sem I, O e Q, com letras e números.
const RE_CHASSI = /\b(?=[A-HJ-NPR-Z0-9]*\d)(?=[A-HJ-NPR-Z0-9]*[A-HJ-NPR-Z])[A-HJ-NPR-Z0-9]{17}\b/;
const UFS =
  "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
const RE_NOME = /^[A-Z][A-Z'. ]{3,}[A-Z]$/;

/** Texto que vem depois do primeiro rótulo encontrado (até `janela` caracteres). */
function aposRotulo(t: string, rotulos: RegExp[], janela = 160): string | null {
  for (const r of rotulos) {
    const m = r.exec(t);
    if (m) return t.slice(m.index + m[0].length, m.index + m[0].length + janela);
  }
  return null;
}

/** Primeira linha que parece um nome depois do rótulo. */
function nomeApos(t: string, rotulos: RegExp[], proibidas: RegExp, linhas = 3): string | null {
  const resto = aposRotulo(t, rotulos, 400);
  if (resto == null) return null;
  const ls = resto.split("\n").map((l) => l.trim());
  // O valor pode estar na mesma linha do rótulo (resto da linha) ou nas seguintes.
  for (const l of ls.slice(0, linhas + 1)) {
    const c = l.replace(/^[\s:\-]+/, "").trim();
    if (c && RE_NOME.test(c) && c.includes(" ") && !proibidas.test(c)) return c;
  }
  return null;
}

function data(s: string | null) {
  const m = s && RE_DATA.exec(s);
  if (!m) return null;
  const [, d, mo, a] = m;
  if (+d < 1 || +d > 31 || +mo < 1 || +mo > 12) return null;
  return `${d}/${mo}/${a}`;
}

function maiorData(s: string | null) {
  if (!s) return null;
  const ds = [...s.matchAll(new RegExp(RE_DATA, "g"))]
    .map((m) => data(m[0]))
    .filter((d): d is string => !!d);
  if (!ds.length) return null;
  const chave = (d: string) => d.split("/").reverse().join("");
  return ds.sort((a, b) => chave(b).localeCompare(chave(a)))[0];
}

function primeiroCpf(s: string | null) {
  if (!s) return null;
  for (const m of s.matchAll(RE_CPF)) if (cpfValido(m[0])) return fmtCpf(soDig(m[0]));
  return null;
}

const ROTULOS_CNH =
  /NOME|FILIACAO|VALIDADE|EMISSAO|CATEGORIA|REGISTRO|CPF|NASCIMENTO|PERMISSAO|ASSINATURA|DOC\.|IDENTIDADE|LOCAL|HABILITACAO|REPUBLICA|MINISTERIO|DEPARTAMENTO|SECRETARIA|NACIONAL|BRASIL|OBSERVACOES|ACC|DETRAN|TRANSITO/;

export function extrairCNH(texto: string): Campo[] {
  const t = normalizar(texto);
  const v: Record<string, string | null> = {};

  v["Nome"] = nomeApos(t, [/NOME E SOBRENOME/, /\bNOME\b(?! SOCIAL)/], ROTULOS_CNH);

  v["CPF"] = primeiroCpf(aposRotulo(t, [/\bCPF\b/], 80)) ?? primeiroCpf(t);

  const reg = aposRotulo(t, [/N[º°O]? ?(DO )?REGISTRO/, /\bREGISTRO\b/], 80);
  const mReg = reg && /\b(\d{11})\b/.exec(reg);
  v["Nº registro CNH"] = mReg ? mReg[1] : null;

  const cat = aposRotulo(t, [/CAT\.? ?HAB\.?/, /CATEGORIA/], 60);
  const mCat = cat && /(?:^|[\s:])(ACC|AB|AC|AD|AE|A|B|C|D|E)(?=$|[\s\n])/m.exec(cat);
  v["Categoria"] = mCat ? mCat[1] : null;

  // Rótulos "EMISSÃO VALIDADE" costumam vir na mesma linha, com as duas datas embaixo:
  // a validade é sempre a data mais distante.
  v["Validade"] = maiorData(aposRotulo(t, [/VALIDADE/], 60));
  v["Nascimento"] = data(aposRotulo(t, [/NASCIMENTO/], 80));

  // Filiação: até dois nomes (o documento não diz qual é pai e qual é mãe).
  const fil = aposRotulo(t, [/FILIACAO/], 200);
  if (fil) {
    const nomes = fil
      .split("\n")
      .slice(0, 4)
      .map((l) => l.trim())
      .filter((l) => RE_NOME.test(l) && l.includes(" ") && !ROTULOS_CNH.test(l))
      .slice(0, 2);
    v["Filiação"] = nomes.length ? nomes.join(" / ") : null;
  } else v["Filiação"] = null;

  return CNHF.map((k) => ({ k, v: v[k] ?? null }));
}

const ROTULOS_CRLV =
  /NOME|CPF|CNPJ|PLACA|RENAVAM|CHASSI|LOCAL|DATA|ASSINATURA|CERTIFICADO|EXERCICIO|MARCA|MODELO|ESPECIE|COMBUSTIVEL|COR|CATEGORIA|CAPACIDADE|POTENCIA|PESO|CARROCERIA|OBSERVACOES|MINISTERIO|SECRETARIA|NACIONAL|DEPARTAMENTO|REPUBLICA|BRASIL|DETRAN|TRANSITO|LICENCIAMENTO|DOCUMENTO|CODIGO|ANO/;

export function extrairCRLV(texto: string): Campo[] {
  const t = normalizar(texto);
  const v: Record<string, string | null> = {};

  const mPlaca = RE_PLACA.exec(aposRotulo(t, [/\bPLACA\b/], 60) ?? "") ?? RE_PLACA.exec(t);
  v["Placa"] = mPlaca ? mPlaca[1] + mPlaca[2] : null;

  const ren = aposRotulo(t, [/RENAVAM/], 60);
  const mRen = ren && /\b(\d{9,11})\b/.exec(ren);
  v["RENAVAM"] = mRen ? mRen[1].padStart(11, "0") : null;

  const mCh = RE_CHASSI.exec(aposRotulo(t, [/CHASSI/], 60) ?? "") ?? RE_CHASSI.exec(t);
  v["Chassi"] = mCh ? mCh[0] : null;

  // UF: no CRLV-e aparece em "LOCAL" (CIDADE UF) ou num campo "UF" próprio.
  const local = aposRotulo(t, [/\bLOCAL\b/, /\bUF\b/], 60);
  let uf: string | null = null;
  if (local) {
    for (const m of local.matchAll(/\b([A-Z]{2})\b/g)) if (UFS.includes(m[1])) { uf = m[1]; break; }
  }
  v["UF"] = uf;

  v["Proprietário"] = nomeApos(t, [/NOME DO PROPRIETARIO/, /\bNOME\b/], ROTULOS_CRLV);

  const doc = aposRotulo(t, [/CPF ?\/ ?CNPJ/, /\bCNPJ\b/, /\bCPF\b/], 80) ?? "";
  let id: string | null = null;
  for (const m of doc.matchAll(RE_CNPJ)) if (cnpjValido(m[0])) { id = fmtCnpj(soDig(m[0])); break; }
  if (!id) id = primeiroCpf(doc);
  v["CPF/CNPJ proprietário"] = id;

  // "ANO FABRICAÇÃO ANO MODELO" podem vir na mesma linha com os dois anos embaixo.
  const RE_ANO = /\b(?:19|20)\d{2}\b/g;
  const janFab = aposRotulo(t, [/ANO (DE )?FABRICACAO/, /ANO FAB/], 60) ?? "";
  const anosFab = [...janFab.matchAll(RE_ANO)];
  let fab: string | null = anosFab[0]?.[0] ?? null;
  let mod: string | null = null;
  if (anosFab.length >= 2 && /MODELO/.test(janFab.slice(0, anosFab[0].index))) mod = anosFab[1][0];
  else mod = (aposRotulo(t, [/ANO (DO )?MODELO/, /ANO MOD/], 40) ?? "").match(RE_ANO)?.[0] ?? null;
  if (!anosFab.length) fab = null;
  v["Ano fab./modelo"] = fab && mod ? `${fab}/${mod}` : null;

  return CRLVF.map((k) => ({ k, v: v[k] ?? null }));
}

export type ResultadoExtracao = { campos: Campo[]; leitura: string | null };

/** Monta o resultado final a partir do texto (ou da falta dele). */
export function extrairDeTexto(tipo: TipoDoc, texto: string | null, motivo?: string): ResultadoExtracao {
  const vazio = (tipo === "CNH" ? CNHF : CRLVF).map((k) => ({ k, v: null }));
  if (texto == null || texto.replace(/\s/g, "").length < 20) {
    return {
      campos: vazio,
      leitura: motivo ?? "O arquivo não tem texto legível (provavelmente é foto ou digitalização). Pegue as informações no arquivo original.",
    };
  }
  const campos = tipo === "CNH" ? extrairCNH(texto) : extrairCRLV(texto);
  if (campos.every((c) => c.v == null)) {
    return {
      campos,
      leitura: `Nenhum campo de ${tipo} foi reconhecido. Confira se o arquivo é mesmo uma ${tipo} e pegue as informações no original.`,
    };
  }
  return { campos, leitura: null };
}
