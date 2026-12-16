import Link from "next/link";
import { redirect } from "next/navigation";
import Atualizar from "@/components/Atualizar";
import Badge from "@/components/Badge";
import Topo from "@/components/Topo";
import Detalhe from "./Detalhe";
import { dataHora, resumo, type Solicitacao } from "@/lib/dominio";
import { buscarSolicitacao, perfilAtual, SELECT_SOLICITACAO } from "@/lib/consultas";
import { supabaseServidor } from "@/lib/supabase/server";

const FILTROS = [
  ["abertas", "Em aberto"],
  ["fechadas", "Concluídas"],
  ["todas", "Todas"],
] as const;

export default async function PaginaConsultor({
  searchParams,
}: {
  searchParams: Promise<{ f?: string; sel?: string }>;
}) {
  const sb = await supabaseServidor();
  const p = await perfilAtual(sb);
  if (!p) redirect("/login");
  if (p.papel !== "consultor") redirect("/solicitante");

  const { f = "abertas", sel } = await searchParams;
  let q = sb.from("solicitacoes").select(SELECT_SOLICITACAO).order("criado_em", { ascending: f === "abertas" }).limit(100);
  if (f === "abertas") q = q.in("status", ["pend", "cons"]);
  else if (f === "fechadas") q = q.in("status", ["ok", "bad"]);
  const { data } = await q;
  const lista = (data ?? []) as Solicitacao[];
  const { count: abertas } = await sb
    .from("solicitacoes")
    .select("id", { count: "exact", head: true })
    .in("status", ["pend", "cons"]);

  const selId = sel ? Number(sel) : lista[0]?.id;
  const atual = selId ? await buscarSolicitacao(sb, selId) : null;
  const href = (x: Record<string, string | number | undefined>) =>
    "/consultor?" + new URLSearchParams(Object.entries({ f, ...x }).filter(([, v]) => v != null) as [string, string][]);

  return (
    <>
      <Topo nome={p.nome} papel={p.papel} />
      <Atualizar segundos={20} />
      <main>
        <div className="desk">
          <aside>
            <h2 style={{ fontSize: 22, marginBottom: 10 }}>
              Fila <span className="note" style={{ fontSize: 15 }}>{abertas ?? 0} em aberto</span>
            </h2>
            <nav className="filters">
              {FILTROS.map(([k, v]) => (
                <Link key={k} href={"/consultor?f=" + k} aria-current={f === k}>
                  {v}
                </Link>
              ))}
            </nav>
            <div className="reqs">
              {lista.length ? (
                lista.map((x) => (
                  <Link key={x.id} className="req" href={href({ sel: x.id })} aria-current={atual?.id === x.id}>
                    <div className="r1">
                      <b>{x.codigo}</b>
                      <Badge s={x.status} />
                    </div>
                    <div className="r2">{resumo(x)}</div>
                    <div className="r2">
                      {x.carga} · {x.valor}
                    </div>
                    <div className="r2">
                      {x.solicitante?.nome} · {dataHora(x.criado_em)}
                    </div>
                  </Link>
                ))
              ) : (
                <div className="empty">Nada aqui.</div>
              )}
            </div>
          </aside>
          <section className="card">
            {atual ? <Detalhe key={atual.id + atual.status} r={atual} /> : <div className="empty">Selecione uma solicitação.</div>}
          </section>
        </div>
      </main>
    </>
  );
}
