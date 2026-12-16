import Link from "next/link";
import Sair from "./Sair";

export default function Topo({ nome, papel }: { nome?: string; papel?: string }) {
  return (
    <header className="top">
      <Link href="/" className="brand">
        <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
          <rect x="1" y="7" width="18" height="14" rx="2" fill="var(--ink)" />
          <path d="M19 11h5l4 5v5h-9z" fill="var(--acc)" />
          <circle cx="7" cy="23" r="3" fill="var(--acc)" />
          <circle cx="23" cy="23" r="3" fill="var(--ink)" />
        </svg>
        Consulta Perfil
      </Link>
      {nome && (
        <div className="who">
          <span>
            {nome} · {papel === "consultor" ? "Consultor" : "Solicitante"}
          </span>
          <Link className="btn sm" href="/senha">Trocar senha</Link>
          <Sair />
        </div>
      )}
    </header>
  );
}
