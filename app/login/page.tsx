"use client";
import { useState } from "react";
import Topo from "@/components/Topo";
import { supabaseNavegador } from "@/lib/supabase/client";

export default function Login() {
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function entrar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setErro("");
    setEnviando(true);
    const { error } = await supabaseNavegador().auth.signInWithPassword({
      email: String(fd.get("email")).trim(),
      password: String(fd.get("senha")),
    });
    setEnviando(false);
    if (error) {
      setErro(error.message.includes("Invalid") ? "E-mail ou senha incorretos." : "Não foi possível entrar: " + error.message);
      return;
    }
    window.location.href = "/";
  }

  return (
    <>
      <Topo />
      <div className="login">
        <form className="lcard" onSubmit={entrar}>
          <h1>Entrar</h1>
          <p className="note" style={{ fontSize: 15 }}>Use o e-mail e a senha que o administrador cadastrou para você.</p>
          <label className="f" htmlFor="email">E-mail</label>
          <input type="email" id="email" name="email" autoComplete="username" required />
          <label className="f" htmlFor="senha">Senha</label>
          <input type="password" id="senha" name="senha" autoComplete="current-password" required />
          <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 18, flexWrap: "wrap" }}>
            <button className="btn pri" disabled={enviando}>{enviando ? "Entrando…" : "Entrar"}</button>
            <span className="err" role="alert">{erro}</span>
          </div>
        </form>
      </div>
    </>
  );
}
