import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Anexos de CNH/CRLV podem passar de 1 MB; o upload vai direto do navegador
  // para o Supabase Storage, então não passa por aqui.
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
