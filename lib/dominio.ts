// Regras e rótulos compartilhados pelas telas, pelo PDF e pelos testes.

export type Papel = "solicitante" | "consultor";
export type TipoConsulta = "ambos" | "motorista" | "veiculo";
export type Conjunto = "truck" | "carreta" | "bitrem" | "rodotrem";
export type Status = "pend" | "cons" | "ok" | "bad";
export type TipoDoc = "CNH" | "CRLV";
export type ResultadoItem = "ok" | "bad";

export const CONJ: Record<Conjunto, { nome: string; parts: string[] }> = {
  truck: { nome: "Truck / toco", parts: ["Veículo"] },
  carreta: { nome: "Cavalo + carreta", parts: ["Cavalo", "Carreta 1"] },
  bitrem: { nome: "Bitrem", parts: ["Cavalo", "Carreta 1", "Carreta 2"] },
  rodotrem: { nome: "Rodotrem", parts: ["Cavalo", "Carreta 1", "Dolly", "Carreta 2"] },
};

export const TIPOS: Record<TipoConsulta, string> = {
  ambos: "Motorista e veículo",
  motorista: "Só motorista",
  veiculo: "Só veículo",
};

export const ST: Record<Status, [string, string]> = {
  pend: ["Aguardando consulta", "b-pend"],
  cons: ["Em consulta", "b-cons"],
  ok: ["Liberado", "b-ok"],
  bad: ["Pendência encontrada", "b-bad"],
};

export const CNHF = ["Nome", "CPF", "Nº registro CNH", "Categoria", "Validade", "Nascimento", "Filiação"] as const;
export const CRLVF = ["Placa", "RENAVAM", "Chassi", "UF", "Proprietário", "CPF/CNPJ proprietário", "Ano fab./modelo"] as const;

export type Campo = { k: string; v: string | null };

export type Documento = {
  id: number;
  solicitacao_id: number;
  ordem: number;
  papel: string;
  tipo: TipoDoc;
  arquivo_path: string;
  arquivo_nome: string;
  mime: string | null;
  campos: Campo[];
  leitura: string | null; // motivo quando a leitura automática falhou
  resultado: ResultadoItem | null;
  nota: string | null;
};

export type Solicitacao = {
  id: number;
  codigo: string;
  criado_em: string;
  solicitante_id: string;
  tipo: TipoConsulta;
  conjunto: Conjunto | null;
  carga: string;
  valor: string;
  origem: string;
  destino: string;
  obs: string;
  status: Status;
  resultado_obs: string;
  consultor_id: string | null;
  concluido_em: string | null;
  solicitante?: { nome: string } | null;
  consultor?: { nome: string } | null;
  documentos?: Documento[];
};

export function slotsFor(tipo: TipoConsulta, conj: Conjunto): { papel: string; tipo: TipoDoc }[] {
  const s: { papel: string; tipo: TipoDoc }[] = [];
  if (tipo !== "veiculo") s.push({ papel: "Motorista", tipo: "CNH" });
  if (tipo !== "motorista") CONJ[conj].parts.forEach((p) => s.push({ papel: p, tipo: "CRLV" }));
  return s;
}

export const resumo = (r: Pick<Solicitacao, "tipo" | "conjunto">) =>
  `${TIPOS[r.tipo]}${r.conjunto ? " · " + CONJ[r.conjunto].nome : ""}`;

export function itemNome(d: Pick<Documento, "tipo" | "papel" | "campos">) {
  const v = (k: string) => d.campos.find((c) => c.k === k)?.v;
  return d.tipo === "CNH"
    ? `Motorista: ${v("Nome") || "nome não lido"}`
    : `${d.papel}: placa ${v("Placa") || "não lida"}`;
}

export const linhaTexto = (d: Pick<Documento, "campos">) =>
  d.campos.map((c) => `${c.k}: ${c.v ?? "(ver no original)"}`).join("\n");

const fmt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
export const dataHora = (iso: string | null | undefined) => (iso ? fmt.format(new Date(iso)).replace(",", "") : "");

export function textoComprovante(r: Solicitacao) {
  const ok = r.status === "ok";
  const docs = r.documentos ?? [];
  return (
    `COMPROVANTE DE CONSULTA ${r.codigo}\n` +
    `Resultado: ${ok ? "LIBERADO, nada consta" : "PENDÊNCIA ENCONTRADA"}\n` +
    `${resumo(r)} · ${r.carga} · ${r.valor} · ${r.origem} > ${r.destino}\n` +
    `Solicitado por ${r.solicitante?.nome ?? ""} em ${dataHora(r.criado_em)} · ` +
    `Consultado por ${r.consultor?.nome ?? ""} em ${dataHora(r.concluido_em)}\n\n` +
    docs
      .map((d) => `${itemNome(d)}: ${d.resultado === "bad" ? "PENDÊNCIA" : "Nada consta"}${d.nota ? " · " + d.nota : ""}`)
      .join("\n") +
    (r.resultado_obs ? `\n\nObservação: ${r.resultado_obs}` : "")
  );
}
