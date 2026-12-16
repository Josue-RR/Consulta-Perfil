import { gerarComprovantePdf } from "@/lib/comprovante-pdf";
import { buscarSolicitacao } from "@/lib/consultas";
import { supabaseServidor } from "@/lib/supabase/server";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const supabase = await supabaseServidor();
  // As regras do banco (RLS) garantem que o solicitante só baixa os próprios.
  const r = await buscarSolicitacao(supabase, Number(id));
  if (!r) return new Response("Não encontrado", { status: 404 });
  if (r.status !== "ok" && r.status !== "bad") return new Response("Consulta ainda não concluída", { status: 409 });
  const bytes = await gerarComprovantePdf(r);
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="comprovante-${r.codigo}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
