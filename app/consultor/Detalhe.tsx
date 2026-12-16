"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import Badge from "@/components/Badge";
import { copiar, toast } from "@/components/copiar";
import {
  dataHora,
  itemNome,
  linhaTexto,
  resumo,
  textoComprovante,
  type Documento,
  type ResultadoItem,
  type Solicitacao,
} from "@/lib/dominio";
import { supabaseNavegador } from "@/lib/supabase/client";

type Item = { st: ResultadoItem | null; nota: string };

export default function Detalhe({ r }: { r: Solicitacao }) {
  const router = useRouter();
  const sb = supabaseNavegador();
  const docs = r.documentos ?? [];
  const [itens, setItens] = useState<Item[]>(docs.map((d) => ({ st: d.resultado, nota: d.nota ?? "" })));
  const [obs, setObs] = useState(r.resultado_obs);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [orig, setOrig] = useState<{ d: Documento; url: string | null } | null>(null);
  const dlg = useRef<HTMLDialogElement>(null);
  const miss = docs.reduce((n, d) => n + d.campos.filter((c) => c.v == null).length, 0);

  async function salvarItem(i: number, it: Item) {
    const { error } = await sb.from("documentos").update({ resultado: it.st, nota: it.nota }).eq("id", docs[i].id);
    if (error) toast("Não foi possível salvar: " + error.message);
  }
  function marcar(i: number, st: ResultadoItem) {
    const novo = itens.map((x, j) => (j === i ? { ...x, st } : x));
    setItens(novo);
    salvarItem(i, novo[i]);
  }
  async function todosOk() {
    const novo = itens.map((x) => ({ ...x, st: "ok" as const }));
    setItens(novo);
    const { error } = await sb.from("documentos").update({ resultado: "ok" }).eq("solicitacao_id", r.id);
    toast(error ? "Não foi possível salvar: " + error.message : "Todos os itens marcados como nada consta");
  }
  async function mudarStatus(status: "pend" | "cons") {
    setOcupado(true);
    const { error } = await sb
      .from("solicitacoes")
      .update({ status, consultor_id: null, concluido_em: null })
      .eq("id", r.id);
    setOcupado(false);
    if (error) return toast("Erro: " + error.message);
    router.refresh();
  }
  async function concluir() {
    setErro("");
    const falta = docs.filter((_, i) => !itens[i].st);
    if (falta.length) return setErro("Marque o resultado de: " + falta.map(itemNome).join(", "));
    if (itens.some((x) => x.st === "bad" && !x.nota.trim())) return setErro("Descreva cada pendência antes de concluir.");
    setOcupado(true);
    try {
      for (let i = 0; i < docs.length; i++) {
        const { error } = await sb.from("documentos").update({ resultado: itens[i].st, nota: itens[i].nota.trim() }).eq("id", docs[i].id);
        if (error) throw error;
      }
      const { data: u } = await sb.auth.getUser();
      const { error } = await sb
        .from("solicitacoes")
        .update({
          status: itens.some((x) => x.st === "bad") ? "bad" : "ok",
          resultado_obs: obs.trim(),
          consultor_id: u.user?.id,
          concluido_em: new Date().toISOString(),
        })
        .eq("id", r.id);
      if (error) throw error;
      window.open(`/api/comprovante/${r.id}`, "_blank");
      router.refresh();
    } catch (e) {
      setErro("Não foi possível concluir: " + (e as Error).message);
    } finally {
      setOcupado(false);
    }
  }
  async function abrirOriginal(d: Documento) {
    let url: string | null = null;
    if (d.arquivo_path) {
      const { data } = await sb.storage.from("documentos").createSignedUrl(d.arquivo_path, 300);
      url = data?.signedUrl ?? null;
    }
    setOrig({ d, url });
    dlg.current?.showModal();
  }

  const copiaTudo = () =>
    `${r.codigo} · ${resumo(r)}\n\n` + docs.map((d) => `${d.papel} (${d.tipo})\n` + linhaTexto(d)).join("\n\n");

  return (
    <>
      <div className="dhead">
        <div>
          <h2>{r.codigo}</h2>
          <div className="meta">
            <span>{resumo(r)}</span>
            <span>Carga <b>{r.carga}</b></span>
            <span>Valor <b>{r.valor}</b></span>
            <span>{r.origem} → {r.destino}</span>
            <span>Por <b>{r.solicitante?.nome}</b> em {dataHora(r.criado_em)}</span>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Badge s={r.status} />
          <button className="btn sm" onClick={(e) => copiar(copiaTudo(), e.currentTarget)}>Copiar tudo</button>
        </div>
      </div>
      {r.obs && <p style={{ margin: "0 0 6px" }}><b>Observação:</b> {r.obs}</p>}
      {miss > 0 && (
        <p className="badge b-pend" style={{ whiteSpace: "normal" }}>
          {miss} campo{miss > 1 ? "s" : ""} não {miss > 1 ? "puderam" : "pôde"} ser lido{miss > 1 ? "s" : ""}: pegue no arquivo original
        </p>
      )}

      {docs.map((d) => (
        <div className="doc" key={d.id}>
          <div className="dh">
            <h3>
              {d.papel}
              <small>{d.tipo} · {d.arquivo_nome}</small>
            </h3>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button className="btn sm" onClick={(e) => copiar(`${d.papel} (${d.tipo})\n` + linhaTexto(d), e.currentTarget)}>Copiar bloco</button>
              <button className="btn sm" onClick={() => abrirOriginal(d)}>Ver original</button>
            </div>
          </div>
          {d.leitura && <div className="alert">{d.leitura}</div>}
          <div className="fields">
            {d.campos.map((c) =>
              c.v == null ? (
                <div className="fld miss" key={c.k}>
                  <span className="l">{c.k}</span>
                  <span className="v">Não lido: confira no original</span>
                  <button className="copy" onClick={() => abrirOriginal(d)}>Abrir</button>
                </div>
              ) : (
                <div className="fld" key={c.k}>
                  <span className="l">{c.k}</span>
                  <span className="v">{c.v}</span>
                  <button className="copy" onClick={(e) => copiar(c.v!, e.currentTarget)}>Copiar</button>
                </div>
              ),
            )}
          </div>
        </div>
      ))}

      <div className="verdict card">
        <h3 style={{ fontSize: 18 }}>Resultado da consulta</h3>
        {r.status === "pend" ? (
          <>
            <p className="note" style={{ fontSize: 15, margin: "6px 0 0" }}>
              Ao começar, a solicitação aparece como &quot;Em consulta&quot; para quem enviou.
            </p>
            <div className="row">
              <button className="btn pri" disabled={ocupado} onClick={() => mudarStatus("cons")}>Iniciar consulta</button>
            </div>
          </>
        ) : r.status === "cons" ? (
          <>
            <p className="note" style={{ fontSize: 15, margin: "6px 0 4px" }}>
              Marque cada item. Se algum tiver pendência, o comprovante sai como &quot;Pendência encontrada&quot;.
            </p>
            <div className="row" style={{ margin: "4px 0 6px" }}>
              <button className="btn okb sm" onClick={todosOk}>Nada consta em todos</button>
            </div>
            {docs.map((d, i) => (
              <div className="it" key={d.id}>
                <b style={{ fontSize: 15 }}>{itemNome(d)}</b>
                <div className="seg">
                  <button className="okp" aria-pressed={itens[i].st === "ok"} onClick={() => marcar(i, "ok")}>Nada consta</button>
                  <button className="badp" aria-pressed={itens[i].st === "bad"} onClick={() => marcar(i, "bad")}>Pendência</button>
                </div>
                <input
                  type="text"
                  aria-label={`Anotação sobre ${itemNome(d)}`}
                  value={itens[i].nota}
                  placeholder={itens[i].st === "bad" ? "Descreva a pendência (ex.: processo, restrição judicial, RENAJUD)" : "Anotação (opcional)"}
                  onChange={(e) => setItens(itens.map((x, j) => (j === i ? { ...x, nota: e.target.value } : x)))}
                  onBlur={() => salvarItem(i, itens[i])}
                />
              </div>
            ))}
            <label className="f" htmlFor="res">Observação geral</label>
            <textarea
              id="res"
              value={obs}
              placeholder="Ex.: liberado para carregamento"
              onChange={(e) => setObs(e.target.value)}
              onBlur={() => sb.from("solicitacoes").update({ resultado_obs: obs }).eq("id", r.id).then()}
            />
            <div className="row">
              <button className="btn pri" disabled={ocupado} onClick={concluir}>Concluir e gerar comprovante</button>
              <button className="btn" disabled={ocupado} onClick={() => mudarStatus("pend")}>Devolver para a fila</button>
              <span className="err" role="alert">{erro}</span>
            </div>
          </>
        ) : (
          <>
            <p style={{ margin: "8px 0 0" }}>
              <Badge s={r.status} />{" "}
              <span className="note" style={{ fontSize: 14 }}>
                Concluída em {dataHora(r.concluido_em)} por {r.consultor?.nome}
              </span>
            </p>
            <div className="row">
              <a className="btn pri" href={`/api/comprovante/${r.id}`} target="_blank">Ver comprovante (PDF)</a>
              <button className="btn" onClick={(e) => copiar(textoComprovante(r), e.currentTarget)}>Copiar texto</button>
              <button className="btn" disabled={ocupado} onClick={() => mudarStatus("cons")}>Reabrir</button>
            </div>
          </>
        )}
      </div>

      <dialog ref={dlg} onClose={() => setOrig(null)}>
        <div className="mh">
          <h3>{orig ? `${orig.d.papel} · ${orig.d.tipo} · ${orig.d.arquivo_nome}` : ""}</h3>
          <div style={{ display: "flex", gap: 6 }}>
            {orig?.url && <a className="btn sm" href={orig.url} target="_blank" rel="noreferrer">Abrir em nova aba</a>}
            <button className="btn sm" onClick={() => dlg.current?.close()}>Fechar</button>
          </div>
        </div>
        {orig && (
          <div className="mb">
            <div className="viewer">
              {!orig.url ? (
                <div className="empty" style={{ color: "inherit" }}>
                  O arquivo original não está mais disponível (foi apagado pela regra de retenção ou não foi encontrado).
                </div>
              ) : orig.d.mime?.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={orig.url} alt="Arquivo original" />
              ) : (
                <iframe src={orig.url} title="Arquivo original" />
              )}
            </div>
            <div className="side">
              <h3>Dados lidos</h3>
              <p className="note" style={{ marginTop: 0 }}>Confira lado a lado com o documento.</p>
              <div className="fields" style={{ border: "1px solid var(--line)", borderRadius: 10 }}>
                {orig.d.campos.map((c) => (
                  <div key={c.k} className={`fld ${c.v == null ? "miss" : ""}`} style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
                    <span className="l" style={{ gridColumn: "1/-1" }}>{c.k}</span>
                    <span className="v">{c.v ?? "Não lido"}</span>
                    {c.v == null ? <span /> : <button className="copy" onClick={(e) => copiar(c.v!, e.currentTarget)}>Copiar</button>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
