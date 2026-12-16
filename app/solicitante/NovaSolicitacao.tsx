"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "@/components/copiar";
import { CONJ, TIPOS, slotsFor, type Campo, type Conjunto, type TipoConsulta } from "@/lib/dominio";
import { extrairDeTexto } from "@/lib/extracao";
import { textoDoPdf } from "@/lib/pdf-texto";
import { lerPorOcr } from "@/lib/ocr-navegador";
import { supabaseNavegador } from "@/lib/supabase/client";

type Anexo = { file: File; campos: Campo[]; leitura: string | null; lendo: boolean };

const MAX = 10 * 1024 * 1024;

export default function NovaSolicitacao({ usuarioId }: { usuarioId: string }) {
  const router = useRouter();
  const [tipo, setTipo] = useState<TipoConsulta>("ambos");
  const [conj, setConj] = useState<Conjunto>("rodotrem");
  const [form, setForm] = useState({ carga: "", valor: "", origem: "", destino: "", obs: "" });
  const [att, setAtt] = useState<Record<string, Anexo>>({});
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const slots = slotsFor(tipo, conj);

  const campo = (k: keyof typeof form) => ({
    id: k,
    value: form[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value }),
  });

  async function anexar(papel: string, tipoDoc: "CNH" | "CRLV", file: File | undefined) {
    if (!file) return;
    if (file.size > MAX) {
      toast("Arquivo maior que 10 MB");
      return;
    }
    setAtt((a) => ({ ...a, [papel]: { file, campos: [], leitura: null, lendo: true } }));
    const ehPdf = /pdf$/i.test(file.type) || /\.pdf$/i.test(file.name);
    let r = extrairDeTexto(tipoDoc, null);
    // 1) PDF com texto: leitura direta, instantânea.
    if (ehPdf) {
      try {
        r = extrairDeTexto(tipoDoc, await textoDoPdf(file));
      } catch {}
    }
    // 2) PDF só com imagem (comum nos documentos do gov.br) ou foto: OCR.
    const lidos = (x: typeof r) => x.campos.filter((c) => c.v != null).length;
    if (lidos(r) < r.campos.length) {
      try {
        const campos = await lerPorOcr(tipoDoc, file);
        const juntos = r.campos.map((c, i) => ({ k: c.k, v: c.v ?? campos[i]?.v ?? null }));
        const n = juntos.filter((c) => c.v != null).length;
        r = {
          campos: juntos,
          leitura: n === 0
            ? "Não foi possível ler este documento. Pegue as informações no arquivo original."
            : lidos(r) === 0
              ? "Dados lidos da imagem do documento: confira com o original antes de consultar."
              : null,
        };
      } catch {
        if (!lidos(r)) r = extrairDeTexto(tipoDoc, null, "Não foi possível ler este documento. Pegue as informações no arquivo original.");
      }
    }
    setAtt((a) => (a[papel]?.file === file ? { ...a, [papel]: { file, ...r, lendo: false } } : a));
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    if (!form.carga.trim() || !form.valor.trim()) return setErro("Preencha carga e valor.");
    const falta = slots.filter((s) => !att[s.papel]).map((s) => s.papel);
    if (falta.length) return setErro("Falta anexar: " + falta.join(", "));
    if (slots.some((s) => att[s.papel].lendo)) return setErro("Aguarde a leitura dos documentos.");

    setEnviando(true);
    const sb = supabaseNavegador();
    try {
      const docs = [];
      for (const s of slots) {
        const a = att[s.papel];
        const ext = (a.file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
        const path = `${usuarioId}/${crypto.randomUUID()}.${ext}`;
        const { error } = await sb.storage.from("documentos").upload(path, a.file, { contentType: a.file.type || undefined });
        if (error) throw new Error(`Falha ao enviar ${s.papel}: ${error.message}`);
        docs.push({ papel: s.papel, tipo: s.tipo, arquivo_path: path, arquivo_nome: a.file.name, mime: a.file.type, campos: a.campos, leitura: a.leitura });
      }
      const { data, error } = await sb.rpc("criar_solicitacao", {
        dados: { tipo, conjunto: conj, ...form },
        docs,
      });
      if (error) throw new Error(error.message);
      toast(`S-${data} enviada para consulta`);
      setForm({ carga: "", valor: "", origem: "", destino: "", obs: "" });
      setAtt({});
      router.refresh();
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Erro ao enviar.");
    } finally {
      setEnviando(false);
    }
  }

  const rig =
    tipo === "motorista" ? null : (
      <div className="rig" aria-hidden="true">
        {[...CONJ[conj].parts].reverse().map((p) => {
          const cab = /Cavalo|Veículo/.test(p);
          return (
            <div key={p} className={cab ? "cab" : ""} style={{ width: p === "Dolly" ? 54 : cab ? 70 : 120 }}>
              {p}
            </div>
          );
        })}
      </div>
    );

  return (
    <form className="card" onSubmit={enviar} noValidate>
      <h2>Nova solicitação</h2>
      <label className="f">O que precisa consultar</label>
      <div className="seg">
        {(Object.keys(TIPOS) as TipoConsulta[]).map((k) => (
          <button type="button" key={k} aria-pressed={tipo === k} onClick={() => setTipo(k)}>
            {TIPOS[k]}
          </button>
        ))}
      </div>
      {tipo !== "motorista" && (
        <>
          <label className="f">Tipo de conjunto</label>
          <div className="seg">
            {(Object.keys(CONJ) as Conjunto[]).map((k) => (
              <button type="button" key={k} aria-pressed={conj === k} onClick={() => setConj(k)}>
                {CONJ[k].nome}
              </button>
            ))}
          </div>
          {rig}
        </>
      )}
      <div className="campos4">
        <div>
          <label className="f" htmlFor="carga">Carga / material</label>
          <input type="text" placeholder="Ex.: cobre em cátodos" {...campo("carga")} />
        </div>
        <div>
          <label className="f" htmlFor="valor">Valor da carga</label>
          <input type="text" placeholder="R$" inputMode="decimal" {...campo("valor")} />
        </div>
        <div>
          <label className="f" htmlFor="origem">Origem</label>
          <input type="text" placeholder="Cidade/UF" {...campo("origem")} />
        </div>
        <div>
          <label className="f" htmlFor="destino">Destino</label>
          <input type="text" placeholder="Cidade/UF" {...campo("destino")} />
        </div>
      </div>
      <label className="f">Documentos (PDF ou foto)</label>
      <div className="slots">
        {slots.map((s, i) => {
          const a = att[s.papel];
          const lidos = a?.campos.filter((c) => c.v != null).length ?? 0;
          return (
            <div key={s.papel} className={`slot ${a ? (a.lendo ? "" : lidos < a.campos.length ? "warn" : "has") : ""}`}>
              <b>
                {s.papel}
                <small>{s.tipo}</small>
              </b>
              <div className="pick">
                <input
                  type="file"
                  id={`up${i}`}
                  accept=".pdf,image/*"
                  onChange={(e) => anexar(s.papel, s.tipo, e.target.files?.[0])}
                />
                <label className="btn sm" htmlFor={`up${i}`}>
                  {a ? "Trocar" : "Anexar"} {s.tipo}
                </label>
                {a ? (
                  <span className="fn">
                    {a.file.name}
                    <br />
                    <span className="note">
                      {a.lendo
                        ? "Lendo documento… (pode levar até 30 segundos)"
                        : lidos === 0
                          ? "Não deu para ler automaticamente; o consultor vai conferir no original."
                          : `${lidos} de ${a.campos.length} campos lidos`}
                    </span>
                  </span>
                ) : (
                  <span className="fn note">Nenhum arquivo</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <label className="f" htmlFor="obs">Observação para o consultor</label>
      <textarea placeholder="Opcional" {...campo("obs")} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16, alignItems: "center" }}>
        <button className="btn pri" type="submit" disabled={enviando}>
          {enviando ? "Enviando…" : "Enviar para consulta"}
        </button>
        <span className="err" role="alert">{erro}</span>
      </div>
      <p className="note" style={{ marginTop: 14 }}>
        Os documentos ficam guardados com acesso restrito e só a mesa de consulta pode abri-los.
      </p>
    </form>
  );
}
