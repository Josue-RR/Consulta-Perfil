"use client";

export function toast(msg: string) {
  let t = document.getElementById("toast");
  if (!t) {
    t = document.createElement("div");
    t.id = "toast";
    t.className = "toast";
    t.setAttribute("role", "status");
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add("on");
  const el = t as HTMLElement & { _h?: number };
  window.clearTimeout(el._h);
  el._h = window.setTimeout(() => t!.classList.remove("on"), 1600);
}

export async function copiar(txt: string, btn?: HTMLButtonElement | null) {
  let ok = false;
  try {
    await navigator.clipboard.writeText(txt);
    ok = true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = txt;
    document.body.appendChild(ta);
    ta.select();
    try {
      ok = document.execCommand("copy");
    } catch {}
    ta.remove();
  }
  if (btn) {
    const o = btn.textContent;
    btn.textContent = ok ? "Copiado" : "Falhou";
    btn.classList.toggle("done", ok);
    setTimeout(() => {
      btn.textContent = o;
      btn.classList.remove("done");
    }, 1300);
  }
  toast(ok ? "Copiado para a área de transferência" : "Não foi possível copiar: selecione o texto manualmente");
}
