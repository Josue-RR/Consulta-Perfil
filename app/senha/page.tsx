"use client";
import Link from "next/link";
import { useState } from "react";
import Topo from "@/components/Topo";
import { supabaseNavegador } from "@/lib/supabase/client";

export default function TrocarSenha() {
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  async function salvar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const s1 = String(fd.get("s1")), s2 = String(fd.get("s2"));
    if (s1.length < 8) return setMsg({ ok: false, t: "Use pelo menos 8 caracteres." });
    if (s1 !== s2) return setMsg({ ok: false, t: "As senhas não são iguais." });
    const { error } = await supabaseNavegador().auth.updateUser({ password: s1 });
    setMsg(error ? { ok: false, t: "Não foi possível trocar: " + error.message } : { ok: true, t: "Senha alterada." });
    if (!error) e.currentTarget.reset();
  }

  return (
    <>
      <Topo />
      <div className="login">
        <form className="lcard" onSubmit={salvar}>
          <h1>Trocar senha</h1>
          <label className="f" htmlFor="s1">Nova senha</label>
          <input type="password" id="s1" name="s1" autoComplete="new-password" required />
          <label className="f" htmlFor="s2">Repita a nova senha</label>
          <input type="password" id="s2" name="s2" autoComplete="new-password" required />
          <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 18, flexWrap: "wrap" }}>
            <button className="btn pri">Salvar</button>
            <Link className="btn" href="/">Voltar</Link>
            {msg && <span className={msg.ok ? "note" : "err"} role="alert">{msg.t}</span>}
          </div>
        </form>
      </div>
    </>
  );
}
