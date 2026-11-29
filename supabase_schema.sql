-- ========================================================
-- SCHEMA SQL PARA O SISTEMA NOC FTTH (SUPABASE)
-- Execute este script no SQL Editor do seu projeto Supabase
-- ========================================================

-- 1. Tabela de Hierarquia (Cidades, POPs, OLTs, Boards e Portas PON)
create table if not exists public.hierarchy (
  id text primary key default 'current',
  data jsonb not null default '[]'::jsonb,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Inserir registro inicial se não existir
insert into public.hierarchy (id, data)
values ('current', '[]'::jsonb)
on conflict (id) do nothing;

-- 2. Tabela de Análises das PONs (com ONUs, telemetria e dados TOPSAPP/UNM2000)
create table if not exists public.analyses (
  id text primary key,
  port_id text,
  name text,
  olt_name text,
  slot integer,
  pon integer,
  clients jsonb not null default '[]'::jsonb,
  topsapp_uploaded_at text,
  unm_uploaded_at text,
  telemetry_uploaded_at text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Índices para buscas rápidas pelo técnico em campo
create index if not exists idx_analyses_port_id on public.analyses (port_id);
create index if not exists idx_analyses_olt_name on public.analyses (olt_name);

-- 3. Habilitar Row Level Security (RLS) permitindo leitura e escrita pública com a chave Anon
alter table public.hierarchy enable row level security;
alter table public.analyses enable row level security;

-- Políticas de acesso aberto para os clientes autenticados com anon_key
drop policy if exists "Permitir tudo na hierarquia" on public.hierarchy;
create policy "Permitir tudo na hierarquia" on public.hierarchy
  for all using (true) with check (true);

drop policy if exists "Permitir tudo nas analises" on public.analyses;
create policy "Permitir tudo nas analises" on public.analyses
  for all using (true) with check (true);

-- 4. Habilitar sincronização Realtime para avisar o celular do técnico quando o Call Center atualizar
do $$
begin
  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'hierarchy'
  ) then
    alter publication supabase_realtime add table public.hierarchy;
  end if;

  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'analyses'
  ) then
    alter publication supabase_realtime add table public.analyses;
  end if;
end $$;
