# Consulta Perfil

Plataforma para consultar motoristas e veículos antes de liberar cargas de valor alto.

- **Solicitante** preenche a solicitação e anexa a CNH e o CRLV de cada implemento (cavalo, carretas, dolly).
- O sistema **lê os PDFs no próprio navegador** e extrai os dados. Quando não consegue (foto, digitalização, campo ilegível), avisa para pegar a informação no original.
- **Consultor** recebe a fila, copia cada dado com um clique, abre o arquivo original ao lado dos dados lidos, marca "Nada consta" ou "Pendência" por item (ou "Nada consta em todos") e gera o **comprovante em PDF**.

Stack: Next.js (hospedado na Vercel) + Supabase (login, banco e arquivos).

## Colocar no ar (uma vez)

### 1. Supabase
1. Crie uma conta em [supabase.com](https://supabase.com) e um projeto novo. Em **Region**, escolha **South America (São Paulo)** (os dados ficam no Brasil).
2. No projeto, abra **SQL Editor > New query**, cole todo o conteúdo de [`supabase/migrations/0001_inicial.sql`](supabase/migrations/0001_inicial.sql) e clique **Run**. Repita com [`0002_restringir_funcoes.sql`](supabase/migrations/0002_restringir_funcoes.sql).
3. Em **Authentication > Sign In / Providers**, desligue **Allow new users to sign up** (só o administrador cria logins).
4. Em **Project Settings > API Keys**, anote:
   - a **Project URL**
   - a **Publishable key** (pode ir para a Vercel)
   - a **Secret key** (fica só no seu computador, para criar usuários)

### 2. Vercel
1. Crie uma conta em [vercel.com](https://vercel.com) entrando com o GitHub.
2. **Add New > Project**, escolha este repositório.
3. Em **Environment Variables**, cadastre:
   - `NEXT_PUBLIC_SUPABASE_URL` = Project URL
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = Publishable key
4. **Deploy**. O endereço gerado (ex.: `consulta-perfil.vercel.app`) é o do sistema.

> Nunca cadastre a Secret key na Vercel nem coloque no código.

### 3. Criar os logins
No seu computador, com [Node.js](https://nodejs.org) instalado:

```bash
git clone https://github.com/Josue-RR/Consulta-Perfil.git
cd Consulta-Perfil
npm install
cp .env.example .env.local   # preencha URL, Publishable key e Secret key

npm run criar-usuario -- mesa@empresa.com.br "Mesa de consulta" consultor
npm run criar-usuario -- carla@empresa.com.br "Carla" solicitante
# ...repita para cada solicitante
```

Cada comando mostra uma senha provisória. Passe para a pessoa por um canal seguro; ela troca em **Trocar senha** depois de entrar.

## Desenvolvimento

```bash
npm install
npm run dev        # http://localhost:3000 (precisa do .env.local)
npm test           # testes da leitura de CNH/CRLV e do comprovante
npm run typecheck
```

## Como funciona a leitura dos documentos

- PDFs digitais (CNH-e e CRLV-e baixados dos apps oficiais) têm texto. O sistema lê esse texto com o pdf.js **no navegador do solicitante**: o documento não passa por nenhum serviço de terceiros.
- Cada campo só é preenchido se tiver o formato certo (CPF e CNPJ com dígito verificador válido, placa, RENAVAM, chassi de 17 caracteres, datas). Na dúvida, fica em branco com o aviso "confira no original".
- **PDFs só com imagem** (é o caso da CNH-e e do CRLV-e baixados do gov.br) **e fotos** passam por OCR (tesseract.js), também no navegador. Leva de 5 a 15 segundos por documento.
  - CRLV: os campos são achados pela posição dos rótulos (PLACA, CHASSI, NOME...).
  - CNH: nome, registro, nascimento e validade vêm da faixa MRZ do verso, que tem dígitos verificadores; o cartão é lido de novo ampliado para CPF, categoria e filiação.
  - Nomes não têm como ser validados e podem vir com uma letra trocada; por isso o consultor vê o aviso "dados lidos da imagem: confira com o original".
- Os padrões estão em [`lib/extracao.ts`](lib/extracao.ts) (PDF com texto) e [`lib/ocr-campos.ts`](lib/ocr-campos.ts) (OCR). Se algum documento real vier com campo não lido, ajuste ali e acrescente um caso em `lib/extracao.test.ts`.

## Segurança e LGPD

- Regras de acesso no próprio banco (RLS): cada solicitante só vê as próprias solicitações e arquivos; só o consultor vê todos e pode registrar resultado. O papel de consultor só pode ser dado com a Secret key.
- Arquivos em bucket **privado**; o consultor abre por link temporário (5 minutos).
- Tabela `historico` registra criação e cada mudança de status, com usuário e horário.
- Cadastro público desligado; páginas marcadas para não aparecer em buscadores.
- **A definir com a empresa:** por quanto tempo guardar os arquivos de CNH/CRLV depois da consulta concluída (o comprovante e os dados podem ficar). A exclusão pode ser feita no painel do Supabase em **Storage** ou automatizada numa próxima etapa.
