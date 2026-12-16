import { redirect } from "next/navigation";
import { perfilAtual } from "@/lib/consultas";
import { supabaseServidor } from "@/lib/supabase/server";

export default async function Inicio() {
  const p = await perfilAtual(await supabaseServidor());
  if (!p) redirect("/login");
  redirect(p.papel === "consultor" ? "/consultor" : "/solicitante");
}
