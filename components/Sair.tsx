"use client";
import { supabaseNavegador } from "@/lib/supabase/client";

export default function Sair() {
  return (
    <button
      className="btn sm"
      onClick={async () => {
        await supabaseNavegador().auth.signOut();
        window.location.href = "/login";
      }}
    >
      Sair
    </button>
  );
}
