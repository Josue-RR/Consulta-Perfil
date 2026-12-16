import { describe, expect, it } from "vitest";
import { cnpjValido, cpfValido, extrairCNH, extrairCRLV, extrairDeTexto } from "./extracao";

const val = (cs: { k: string; v: string | null }[], k: string) => cs.find((c) => c.k === k)?.v;

// Texto no formato que o pdf.js devolve de uma CNH-e (rótulo numa linha, valor na seguinte).
const CNH = `REPÚBLICA FEDERATIVA DO BRASIL
MINISTÉRIO DOS TRANSPORTES
CARTEIRA NACIONAL DE HABILITAÇÃO
2 e 1 NOME E SOBRENOME
ROBERTO ALVES DA SILVA
3 DATA, LOCAL E UF DE NASCIMENTO
02/07/1981, CURITIBA, PR
4a DATA EMISSÃO 4b VALIDADE
10/03/2024 14/03/2029
4d CPF 5 Nº REGISTRO
529.982.247-25 05827741963
9 CAT. HAB.
E
FILIAÇÃO
JOSE CARLOS DA SILVA
MARIA APARECIDA ALVES`;

const CRLV = `REPÚBLICA FEDERATIVA DO BRASIL
CERTIFICADO DE REGISTRO E LICENCIAMENTO DE VEÍCULO - DIGITAL
CÓDIGO RENAVAM
01283746592
PLACA EXERCÍCIO
RTA4B12 2026
ANO FABRICAÇÃO ANO MODELO
2023 2023
CHASSI
9BM958074PB123456
NOME
TRANSPORTES VALE AZUL LTDA
CPF / CNPJ
11.222.333/0001-81
LOCAL
CURITIBA PR`;

describe("CNH", () => {
  const c = extrairCNH(CNH);
  it("lê os campos", () => {
    expect(val(c, "Nome")).toBe("ROBERTO ALVES DA SILVA");
    expect(val(c, "CPF")).toBe("529.982.247-25");
    expect(val(c, "Nº registro CNH")).toBe("05827741963");
    expect(val(c, "Categoria")).toBe("E");
    expect(val(c, "Validade")).toBe("14/03/2029");
    expect(val(c, "Nascimento")).toBe("02/07/1981");
    expect(val(c, "Filiação")).toBe("JOSE CARLOS DA SILVA / MARIA APARECIDA ALVES");
  });
  it("não aceita CPF com dígito errado", () => {
    expect(val(extrairCNH(CNH.replace("529.982.247-25", "529.982.247-26")), "CPF")).toBeNull();
  });
});

describe("CRLV", () => {
  const c = extrairCRLV(CRLV);
  it("lê os campos", () => {
    expect(val(c, "Placa")).toBe("RTA4B12");
    expect(val(c, "RENAVAM")).toBe("01283746592");
    expect(val(c, "Chassi")).toBe("9BM958074PB123456");
    expect(val(c, "UF")).toBe("PR");
    expect(val(c, "Proprietário")).toBe("TRANSPORTES VALE AZUL LTDA");
    expect(val(c, "CPF/CNPJ proprietário")).toBe("11.222.333/0001-81");
    expect(val(c, "Ano fab./modelo")).toBe("2023/2023");
  });
  it("placa no formato antigo com hífen", () => {
    expect(val(extrairCRLV(CRLV.replace("RTA4B12", "ABC-1234")), "Placa")).toBe("ABC1234");
  });
  it("campo faltando fica null", () => {
    expect(val(extrairCRLV(CRLV.replace("9BM958074PB123456", "ilegível")), "Chassi")).toBeNull();
  });
});

describe("extrairDeTexto", () => {
  it("sem texto pede para olhar o original", () => {
    const r = extrairDeTexto("CNH", "  ");
    expect(r.leitura).toMatch(/original/);
    expect(r.campos.every((c) => c.v == null)).toBe(true);
  });
  it("documento errado avisa", () => {
    expect(extrairDeTexto("CNH", "um texto qualquer sem nada de habilitação aqui").leitura).toMatch(/CNH/);
  });
});

describe("validadores", () => {
  it("cpf e cnpj", () => {
    expect(cpfValido("529.982.247-25")).toBe(true);
    expect(cpfValido("111.111.111-11")).toBe(false);
    expect(cnpjValido("11.222.333/0001-81")).toBe(true);
    expect(cnpjValido("11.222.333/0001-82")).toBe(false);
  });
});
