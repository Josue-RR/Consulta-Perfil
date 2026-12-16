import { redirect } from "next/navigation";
import Badge from "@/components/Badge";
import Topo from "@/components/Topo";
import Atualizar from "@/components/Atualizar";
import NovaSolicitacao from "./NovaSolicitacao";
import { dataHora, resumo, type Solicitacao } from "@/lib/dominio";
import { perfilAtual } from "@/lib/consultas";
import { supabaseServidor } from "@/lib/supabase/server";

export default async function PaginaSolicitante() {
  const sb = await supabaseServidor();
  const p = await perfilAtual(sb);
  if (!p) redirect("/login");
  if (p.papel === "consultor") redirect("/consultor");

  const { data } = await sb
    .from("solicitacoes")
    .select("id, codigo, criado_em, tipo, conjunto, carga, valor, status")
    .eq("solicitante_id", p.id)
    .order("criado_em", { ascending: false })
    .limit(50);
  const mine = (data ?? []) as Solicitacao[];

  return (
    <>
      <Topo nome={p.nome} papel={p.papel} />
      <Atualizar segundos={30} />
      <main>
        <div className="grid2">
          <NovaSolicitacao usuarioId={p.id} />
          <section className="card">
            <h2>Minhas solicitações</h2>
            {mine.length ? (
              <div className="reqs">
                {mine.map((r) => (
                  <div className="req" key={r.id}>
                    <div className="r1">
                      <b>{r.codigo}</b>
                      <Badge s={r.status} />
                    </div>
                    <div className="r2">
                      {resumo(r)} · {r.carga}
                    </div>
                    <div className="r2">{dataHora(r.criado_em)}</div>
                    {(r.status === "ok" || r.status === "bad") && (
                      <div>
                        <a className="btn sm" style={{ marginTop: 4 }} href={`/api/comprovante/${r.id}`} target="_blank">
                          Ver comprovante (PDF)
                        </a>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty">Você ainda não enviou nenhuma solicitação.</div>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
