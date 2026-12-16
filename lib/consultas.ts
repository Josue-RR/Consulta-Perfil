import type { SupabaseClient } from "@supabase/supabase-js";
import type { Papel, Solicitacao } from "./dominio";

export const SELECT_SOLICITACAO =
  "*, solicitante:perfis!solicitacoes_solicitante_id_fkey(nome), consultor:perfis!solicitacoes_consultor_id_fkey(nome)";

export async function buscarSolicitacao(sb: SupabaseClient, id: number): Promise<Solicitacao | null> {
  if (!Number.isFinite(id)) return null;
  const { data } = await sb
    .from("solicitacoes")
    .select(`${SELECT_SOLICITACAO}, documentos(*)`)
    .eq("id", id)
    .order("ordem", { referencedTable: "documentos" })
    .maybeSingle();
  return (data as Solicitacao | null) ?? null;
}

export async function perfilAtual(sb: SupabaseClient): Promise<{ id: string; nome: string; papel: Papel } | null> {
  const { data: u } = await sb.auth.getUser();
  if (!u.user) return null;
  const { data } = await sb.from("perfis").select("id, nome, papel").eq("id", u.user.id).maybeSingle();
  return data as { id: string; nome: string; papel: Papel } | null;
}
