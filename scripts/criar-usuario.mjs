// Cria um login. Rode no seu computador (nunca na Vercel):
//   npm run criar-usuario -- carla@empresa.com.br "Carla Souza" solicitante
//   npm run criar-usuario -- mesa@empresa.com.br "Mesa de consulta" consultor
// Lê NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SECRET_KEY do arquivo .env.local.
// Gera uma senha provisória e mostra na tela; passe para a pessoa por um canal seguro.
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";

const [email, nome, papel = "solicitante"] = process.argv.slice(2);
if (!email || !nome || !["solicitante", "consultor"].includes(papel)) {
  console.error('Uso: npm run criar-usuario -- email "Nome" solicitante|consultor');
  process.exit(1);
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const chave = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !chave) {
  console.error("Defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SECRET_KEY no .env.local");
  process.exit(1);
}

const senha = randomBytes(9).toString("base64url");
const sb = createClient(url, chave, { auth: { persistSession: false } });
const { data, error } = await sb.auth.admin.createUser({
  email,
  password: senha,
  email_confirm: true,
  user_metadata: { nome },
  app_metadata: { papel }, // só a chave secreta consegue definir o papel
});
if (error) {
  console.error("Erro:", error.message);
  process.exit(1);
}
console.log(`Criado: ${data.user.email} (${papel})\nSenha provisória: ${senha}`);
