-- Consulta Perfil: banco, regras de acesso (RLS) e armazenamento de arquivos.
-- Rode uma vez no Supabase: SQL Editor > New query > cole tudo > Run.

-- ---------- perfis ----------
create table public.perfis (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null,
  papel text not null default 'solicitante' check (papel in ('solicitante', 'consultor')),
  criado_em timestamptz not null default now()
);

-- Cria o perfil automaticamente quando um usuário é criado.
create function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.perfis (id, nome, papel)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'nome', ''), split_part(new.email, '@', 1)),
    case when new.raw_app_meta_data ->> 'papel' = 'consultor' then 'consultor' else 'solicitante' end
  );
  return new;
end $$;

create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public.novo_usuario();

create function public.eh_consultor() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfis where id = auth.uid() and papel = 'consultor');
$$;

-- ---------- solicitações ----------
create table public.solicitacoes (
  id bigint generated always as identity (start with 1001) primary key,
  codigo text generated always as ('S-' || id::text) stored,
  criado_em timestamptz not null default now(),
  solicitante_id uuid not null default auth.uid() references public.perfis (id),
  tipo text not null check (tipo in ('ambos', 'motorista', 'veiculo')),
  conjunto text check (conjunto in ('truck', 'carreta', 'bitrem', 'rodotrem')),
  carga text not null,
  valor text not null,
  origem text not null default '',
  destino text not null default '',
  obs text not null default '',
  status text not null default 'pend' check (status in ('pend', 'cons', 'ok', 'bad')),
  resultado_obs text not null default '',
  consultor_id uuid references public.perfis (id),
  concluido_em timestamptz
);
create index on public.solicitacoes (solicitante_id, criado_em desc);
create index on public.solicitacoes (status, criado_em desc);

create table public.documentos (
  id bigint generated always as identity primary key,
  solicitacao_id bigint not null references public.solicitacoes (id) on delete cascade,
  ordem int not null,
  papel text not null,
  tipo text not null check (tipo in ('CNH', 'CRLV')),
  arquivo_path text not null,
  arquivo_nome text not null,
  mime text,
  campos jsonb not null default '[]',
  leitura text,
  resultado text check (resultado in ('ok', 'bad')),
  nota text,
  unique (solicitacao_id, ordem)
);

-- Registro de quem fez o quê (LGPD: rastreabilidade do tratamento).
create table public.historico (
  id bigint generated always as identity primary key,
  em timestamptz not null default now(),
  usuario_id uuid default auth.uid(),
  solicitacao_id bigint references public.solicitacoes (id) on delete cascade,
  acao text not null
);

create function public.registrar_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.historico (solicitacao_id, acao) values (new.id, 'criada');
  elsif new.status is distinct from old.status then
    insert into public.historico (solicitacao_id, acao) values (new.id, 'status: ' || old.status || ' > ' || new.status);
  end if;
  return new;
end $$;
create trigger historico_status after insert or update on public.solicitacoes
  for each row execute function public.registrar_status();

-- Cria a solicitação e os documentos numa única transação.
-- Os arquivos já foram enviados para a pasta do próprio usuário no Storage.
create function public.criar_solicitacao(dados jsonb, docs jsonb) returns bigint
language plpgsql security invoker set search_path = '' as $$
declare novo bigint; d jsonb; i int := 0;
begin
  insert into public.solicitacoes (tipo, conjunto, carga, valor, origem, destino, obs)
  values (
    dados ->> 'tipo',
    case when dados ->> 'tipo' = 'motorista' then null else dados ->> 'conjunto' end,
    trim(dados ->> 'carga'), trim(dados ->> 'valor'),
    trim(coalesce(dados ->> 'origem', '')), trim(coalesce(dados ->> 'destino', '')),
    trim(coalesce(dados ->> 'obs', ''))
  ) returning id into novo;

  for d in select * from jsonb_array_elements(docs) loop
    if split_part(d ->> 'arquivo_path', '/', 1) <> auth.uid()::text then
      raise exception 'arquivo fora da pasta do usuário';
    end if;
    insert into public.documentos (solicitacao_id, ordem, papel, tipo, arquivo_path, arquivo_nome, mime, campos, leitura)
    values (novo, i, d ->> 'papel', d ->> 'tipo', d ->> 'arquivo_path', d ->> 'arquivo_nome', d ->> 'mime',
            coalesce(d -> 'campos', '[]'), d ->> 'leitura');
    i := i + 1;
  end loop;
  if i = 0 then raise exception 'envie pelo menos um documento'; end if;
  return novo;
end $$;

-- ---------- regras de acesso ----------
alter table public.perfis enable row level security;
alter table public.solicitacoes enable row level security;
alter table public.documentos enable row level security;
alter table public.historico enable row level security;

-- Nomes são visíveis para quem está logado (aparecem no comprovante).
create policy "perfis: leitura" on public.perfis for select to authenticated using (true);

-- Solicitante vê e cria só as próprias; consultor vê e atualiza todas.
create policy "solicitacoes: leitura" on public.solicitacoes for select to authenticated
  using (solicitante_id = auth.uid() or public.eh_consultor());
create policy "solicitacoes: criar" on public.solicitacoes for insert to authenticated
  with check (solicitante_id = auth.uid() and status = 'pend' and consultor_id is null);
create policy "solicitacoes: consultor atualiza" on public.solicitacoes for update to authenticated
  using (public.eh_consultor()) with check (public.eh_consultor());

create policy "documentos: leitura" on public.documentos for select to authenticated
  using (public.eh_consultor() or exists (
    select 1 from public.solicitacoes s where s.id = solicitacao_id and s.solicitante_id = auth.uid()));
create policy "documentos: criar" on public.documentos for insert to authenticated
  with check (resultado is null and exists (
    select 1 from public.solicitacoes s where s.id = solicitacao_id and s.solicitante_id = auth.uid() and s.status = 'pend'));
create policy "documentos: consultor atualiza" on public.documentos for update to authenticated
  using (public.eh_consultor()) with check (public.eh_consultor());

create policy "historico: consultor lê" on public.historico for select to authenticated
  using (public.eh_consultor());

-- ---------- arquivos (bucket privado) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos', 'documentos', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

-- Cada solicitante envia para a pasta com o próprio id; consultor lê tudo.
create policy "documentos: enviar na própria pasta" on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "documentos: ler" on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and ((storage.foldername(name))[1] = auth.uid()::text or public.eh_consultor()));
