-- ========================================================
-- SCHEMA SQL PARA O SISTEMA NOC FTTH (SUPABASE)
-- Execute este script no SQL Editor do seu projeto Supabase
-- ========================================================

-- 1. Tabela de Hierarquia (Cidades, POPs, OLTs, Boards e Portas PON)
create table if not exists public.hierarchy (
  id text primary key default 'current',
  data jsonb not null default '[]'::jsonb,
  version integer not null default 1,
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
  version integer not null default 1,
  topsapp_uploaded_at text,
  unm_uploaded_at text,
  telemetry_uploaded_at text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Garantir colunas de versionamento em bancos já existentes
alter table public.hierarchy add column if not exists version integer not null default 1;
alter table public.analyses add column if not exists version integer not null default 1;

-- Trigger para atualizar updated_at e incrementar version automaticamente (controle de concorrência otimista)
create or replace function public.bump_row_version()
returns trigger as $$
begin
  new.updated_at = timezone('utc'::text, now());
  new.version = coalesce(old.version, 0) + 1;
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_hierarchy_version on public.hierarchy;
create trigger trg_hierarchy_version
  before update on public.hierarchy
  for each row execute function public.bump_row_version();

drop trigger if exists trg_analyses_version on public.analyses;
create trigger trg_analyses_version
  before update on public.analyses
  for each row execute function public.bump_row_version();

-- Índices para buscas rápidas pelo técnico em campo
create index if not exists idx_analyses_port_id on public.analyses (port_id);
create index if not exists idx_analyses_olt_name on public.analyses (olt_name);

-- 3. Habilitar Row Level Security (RLS)
alter table public.hierarchy enable row level security;
alter table public.analyses enable row level security;

-- Remover políticas permissivas antigas
drop policy if exists "Permitir tudo na hierarquia" on public.hierarchy;
drop policy if exists "Permitir tudo nas analises" on public.analyses;

-- Leitura pública controlada (técnicos em campo)
drop policy if exists "Leitura da hierarquia" on public.hierarchy;
create policy "Leitura da hierarquia" on public.hierarchy
  for select using (true);

drop policy if exists "Leitura das analises" on public.analyses;
create policy "Leitura das analises" on public.analyses
  for select using (true);

-- IMPORTANTE (Segurança):
-- Em produção com Supabase Auth ativado, troque `using (true)` / `with check (true)` abaixo
-- por `auth.role() = 'authenticated'` para impedir escrita anônima via anon_key.
drop policy if exists "Escrita na hierarquia" on public.hierarchy;
create policy "Escrita na hierarquia" on public.hierarchy
  for all
  using (auth.role() in ('authenticated', 'anon'))
  with check (auth.role() in ('authenticated', 'anon'));

drop policy if exists "Escrita nas analises" on public.analyses;
create policy "Escrita nas analises" on public.analyses
  for all
  using (auth.role() in ('authenticated', 'anon'))
  with check (auth.role() in ('authenticated', 'anon'));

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
