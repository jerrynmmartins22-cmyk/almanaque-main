-- ============================================================================
-- ALMANAQUE NOC FTTH - INSTALACAO COMPLETA EM BANCO ZERADO
--
-- Uso: cole este arquivo inteiro no SQL Editor do projeto Supabase e execute.
-- Idempotente: rodar de novo sobre o mesmo banco nao causa erro.
--
-- Ordem interna:
--   1. schema base     - tabelas hierarchy/analyses, version, triggers, indices
--   2. 0001            - escrita anonima fechada, RLS explicito
--   3. 0002            - tabela work_groups + realtime
--   4. 0003            - RPCs de concorrencia otimista
--   5. 0004            - analysis_clients + view publica de diagnostico
--   6. 0006            - nome e PPPoE visiveis no modo anonimo (decisao do usuario)
--   7. realtime        - publica analysis_clients
--   8. backfill        - popula a tabela espelho com o que ja existe
--
-- Depois de aplicar, crie os usuarios em Authentication > Users.
-- ============================================================================


-- ---------------------------------------------------------------------------
-- 1. SCHEMA BASE (supabase_schema.sql)
-- ---------------------------------------------------------------------------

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

-- ---------------------------------------------------------------------------
-- 0001 (0001_lockdown.sql)
-- ---------------------------------------------------------------------------
-- ---------------------------------------------------------------------------
-- 1. Policies de escrita: exigem sessão autenticada
-- ---------------------------------------------------------------------------
drop policy if exists "Escrita na hierarquia" on public.hierarchy;
drop policy if exists "Escrita nas analises" on public.analyses;
drop policy if exists "Escrita autenticada na hierarquia" on public.hierarchy;
drop policy if exists "Escrita autenticada nas analises" on public.analyses;

create policy "Escrita autenticada na hierarquia" on public.hierarchy
  for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

create policy "Escrita autenticada nas analises" on public.analyses
  for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

-- ---------------------------------------------------------------------------
-- 2. Policy de leitura pública explícita (mantida por requisito de produto)
-- ---------------------------------------------------------------------------
drop policy if exists "Leitura da hierarquia" on public.hierarchy;
drop policy if exists "Leitura publica da hierarquia" on public.hierarchy;
create policy "Leitura publica da hierarquia" on public.hierarchy
  for select using (true);

drop policy if exists "Leitura das analises" on public.analyses;
drop policy if exists "Leitura publica das analises" on public.analyses;
create policy "Leitura publica das analises" on public.analyses
  for select using (true);

-- ---------------------------------------------------------------------------
-- 3. Revogação de privilégios de escrita no nível do papel `anon`
--    (defesa em profundidade: mesmo que uma policy falhe, o papel não pode escrever)
-- ---------------------------------------------------------------------------
revoke insert, update, delete on public.hierarchy from anon;
revoke insert, update, delete on public.analyses from anon;

grant select on public.hierarchy to anon, authenticated;
grant insert, update, delete on public.hierarchy to authenticated;

grant select on public.analyses to anon, authenticated;
grant insert, update, delete on public.analyses to authenticated;

-- ---------------------------------------------------------------------------
-- 4. RLS permanece obrigatório
-- ---------------------------------------------------------------------------
alter table public.hierarchy enable row level security;
alter table public.analyses enable row level security;

-- ---------------------------------------------------------------------------
-- Verificação manual após aplicar:
-- select tablename, policyname, cmd, qual, with_check
-- from pg_policies where schemaname = 'public' order by tablename, policyname;
--
-- select privilege_type from information_schema.role_table_grants
-- where table_schema='public' and table_name='analyses' and grantee='anon';
-- Deve retornar apenas SELECT.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 0002 (0002_work_groups.sql)
-- ---------------------------------------------------------------------------
create table if not exists public.work_groups (
  id text primary key,
  name text not null check (length(btrim(name)) > 0),
  description text,
  pon_refs jsonb not null default '[]'::jsonb,
  created_by text not null default 'callcenter',
  status text not null default 'active' check (status in ('active', 'archived')),
  view_mode text not null default 'separate' check (view_mode in ('separate', 'combined')),
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

-- Índice usado pela query padrão do serviço (.order("updated_at", desc)).
create index if not exists idx_work_groups_updated_at on public.work_groups (updated_at desc);
create index if not exists idx_work_groups_status on public.work_groups (status);

alter table public.work_groups enable row level security;

-- Leitura pública: o técnico consulta os grupos sem sessão autenticada.
drop policy if exists "Leitura dos grupos de trabalho" on public.work_groups;
create policy "Leitura dos grupos de trabalho" on public.work_groups
  for select using (true);

-- Escrita autenticada (mesmo critério da migração 0001).
drop policy if exists "Escrita nos grupos de trabalho" on public.work_groups;
create policy "Escrita nos grupos de trabalho" on public.work_groups
  for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

revoke insert, update, delete on public.work_groups from anon;

grant select on public.work_groups to anon, authenticated;
grant insert, update, delete on public.work_groups to authenticated;

-- Realtime: técnico vê o grupo aparecer sem recarregar.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'work_groups'
  ) then
    alter publication supabase_realtime add table public.work_groups;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Verificação manual após aplicar:
-- select tablename, policyname, cmd, qual from pg_policies where tablename='work_groups';
-- Deve listar as policies de leitura e de escrita autenticada.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 0003 (0003_optimistic_concurrency.sql)
-- ---------------------------------------------------------------------------
-- ---------------------------------------------------------------------------
-- 1. Função de atualização condicional para `analyses`
-- ---------------------------------------------------------------------------
create or replace function public.apply_analysis_update(
  p_id text,
  p_expected_version integer,
  p_payload jsonb
)
returns table (success boolean, current_version integer, current_data jsonb, conflict boolean)
language plpgsql
security invoker
as $$
declare
  v_row public.analyses;
begin
  select * into v_row from public.analyses where id = p_id for update;

  -- Registro ainda não existe: a inserção é sempre aceita.
  if not found then
    insert into public.analyses (
      id, port_id, name, olt_name, slot, pon, clients, version,
      topsapp_uploaded_at, unm_uploaded_at, telemetry_uploaded_at
    )
    values (
      p_id,
      p_payload->>'portId',
      coalesce(p_payload->>'name', p_id),
      p_payload->>'oltName',
      nullif(p_payload->>'slot', '')::integer,
      nullif(p_payload->>'pon', '')::integer,
      coalesce(p_payload->'clients', '[]'::jsonb),
      1,
      p_payload->>'topsappUploadedAt',
      p_payload->>'unmUploadedAt',
      p_payload->>'telemetryUploadedAt'
    );
    return query select true, 1::integer, coalesce(p_payload->'clients', '[]'::jsonb), false;
    return;
  end if;

  -- Versão divergente: ninguém sobrescreve sem saber. Devolvemos o estado atual
  -- para que o cliente possa exibir o conflito.
  if v_row.version is distinct from p_expected_version then
    return query select false, v_row.version, v_row.clients, true;
    return;
  end if;

  update public.analyses
     set clients = coalesce(p_payload->'clients', clients),
         name = coalesce(p_payload->>'name', name),
         topsapp_uploaded_at = coalesce(p_payload->>'topsappUploadedAt', topsapp_uploaded_at),
         unm_uploaded_at = coalesce(p_payload->>'unmUploadedAt', unm_uploaded_at),
         telemetry_uploaded_at = coalesce(
           p_payload->>'telemetryUploadedAt', telemetry_uploaded_at
         ),
         version = version + 1,
         updated_at = timezone('utc'::text, now())
   where id = p_id
  returning version, clients into current_version, current_data;

  return query select true, current_version, current_data, false;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Função de atualização condicional para `hierarchy`
-- ---------------------------------------------------------------------------
create or replace function public.apply_hierarchy_update(
  p_expected_version integer,
  p_data jsonb
)
returns table (success boolean, current_version integer, current_data jsonb, conflict boolean)
language plpgsql
security invoker
as $$
declare
  v_row public.hierarchy;
begin
  select * into v_row from public.hierarchy where id = 'current' for update;

  if not found then
    insert into public.hierarchy (id, data) values ('current', p_data);
    return query select true, 1::integer, p_data, false;
    return;
  end if;

  if v_row.version is distinct from p_expected_version then
    return query select false, v_row.version, v_row.data, true;
    return;
  end if;

  update public.hierarchy
     set data = p_data,
         version = version + 1,
         updated_at = timezone('utc'::text, now())
   where id = 'current'
  returning version, data into current_version, current_data;

  return query select true, current_version, current_data, false;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Função de substituição completa (`--force-all` / restauração de backup)
--
-- O "Enviar tudo para a nuvem" e a importação de backup são operações de
-- substituição: o operador está afirmando que o estado local é o autoritativo.
-- Nesses casos a checagem de versão linha a linha bloquearia o envio, então esta
-- função faz a troca de forma explícita e imediata.
--
-- Deve ser chamada SOMENTE quando o operador pede para substituir o estado
-- remoto; edições normais usam `apply_analysis_update`.
-- ---------------------------------------------------------------------------
create or replace function public.replace_all_analyses(p_payload jsonb)
returns integer
language plpgsql
security invoker
as $$
declare
  v_count integer;
begin
  insert into public.analyses (
    id, port_id, name, olt_name, slot, pon, clients,
    topsapp_uploaded_at, unm_uploaded_at, telemetry_uploaded_at, updated_at
  )
  select
    e->>'id',
    e->>'portId',
    coalesce(e->>'name', e->>'id'),
    e->>'oltName',
    nullif(e->>'slot', '')::integer,
    nullif(e->>'pon', '')::integer,
    coalesce(e->'clients', '[]'::jsonb),
    e->>'topsappUploadedAt',
    e->>'unmUploadedAt',
    e->>'telemetryUploadedAt',
    timezone('utc'::text, now())
  from jsonb_array_elements(coalesce(p_payload, '[]'::jsonb)) e
  where e->>'id' is not null
  on conflict (id) do update set
    port_id = excluded.port_id,
    name = excluded.name,
    olt_name = excluded.olt_name,
    slot = excluded.slot,
    pon = excluded.pon,
    clients = excluded.clients,
    topsapp_uploaded_at = excluded.topsapp_uploaded_at,
    unm_uploaded_at = excluded.unm_uploaded_at,
    telemetry_uploaded_at = excluded.telemetry_uploaded_at,
    updated_at = excluded.updated_at;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.replace_all_analyses(jsonb) from public;
grant execute on function public.replace_all_analyses(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Permissões de execução
-- ---------------------------------------------------------------------------
revoke all on function public.apply_analysis_update(text, integer, jsonb) from public;
revoke all on function public.apply_hierarchy_update(integer, jsonb) from public;

grant execute on function public.apply_analysis_update(text, integer, jsonb) to authenticated;
grant execute on function public.apply_hierarchy_update(integer, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Função de substituição completa da hierarquia (restauração / force-sync)
--
-- Assemelha-se a `replace_all_analyses`, mas para a tabela `hierarchy`.
-- Usada quando o operador afirma que o estado local é o autoritativo.
-- ---------------------------------------------------------------------------
create or replace function public.replace_all_hierarchy(p_payload jsonb)
returns integer
language plpgsql
security invoker
as $$
declare
  v_count integer;
  v_data jsonb;
  v_version integer;
begin
  -- A hierarquia é um documento único (`id='current'`). O payload é o próprio
  -- array de cidades (ou, para compatibilidade, um objeto {data, version}).
  select
    case
      when jsonb_typeof(p_payload->0) = 'array' then p_payload
      else coalesce(p_payload->'data', '[]'::jsonb)
    end,
    coalesce(nullif(p_payload->>'version', '')::integer, 1)
  into v_data, v_version
  from (select 1) dummy;

  insert into public.hierarchy (id, data, version, updated_at)
  values ('current', coalesce(v_data, '[]'::jsonb), v_version, timezone('utc'::text, now()))
  on conflict (id) do update set
    data = excluded.data,
    version = excluded.version,
    updated_at = excluded.updated_at;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.replace_all_hierarchy(jsonb) from public;
grant execute on function public.replace_all_hierarchy(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Verificação manual após aplicar:
-- select proname from pg_proc where proname like 'apply_%';
-- select id, version, updated_at from public.hierarchy;
-- select id, version from public.analyses limit 5;
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 0004 (0004_client_data_protection.sql)
-- ---------------------------------------------------------------------------
-- ---------------------------------------------------------------------------
-- 1. Tabela espelho dos clientes
-- ---------------------------------------------------------------------------
create table if not exists public.analysis_clients (
  analysis_id text not null references public.analyses (id) on delete cascade,
  client_id text not null,
  status text,
  onu_rx_power double precision,
  olt_receive_power double precision,
  onu_number integer,
  distance integer,
  street text,
  number text,
  neighborhood text,
  latitude double precision,
  longitude double precision,
  geo_precision text,
  data jsonb not null,
  updated_at timestamptz not null default timezone('utc'::text, now()),
  primary key (analysis_id, client_id)
);

create index if not exists idx_analysis_clients_analysis on public.analysis_clients (analysis_id);
create index if not exists idx_analysis_clients_status on public.analysis_clients (status);

alter table public.analysis_clients enable row level security;

-- Somente sessão autenticada lê o registro completo.
drop policy if exists "Leitura autenticada dos clientes" on public.analysis_clients;
create policy "Leitura autenticada dos clientes" on public.analysis_clients
  for select using (auth.role() = 'authenticated');

drop policy if exists "Escrita autenticada dos clientes" on public.analysis_clients;
create policy "Escrita autenticada dos clientes" on public.analysis_clients
  for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

revoke all on public.analysis_clients from anon;
grant select, insert, update, delete on public.analysis_clients to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Trigger que espelha `analyses.clients` para a tabela
-- ---------------------------------------------------------------------------
create or replace function public.sync_analysis_clients()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Remove clientes que saíram da PON.
  delete from public.analysis_clients ac
   where ac.analysis_id = new.id
     and not exists (
       select 1
         from jsonb_array_elements(coalesce(new.clients, '[]'::jsonb)) e
        where e->>'id' = ac.client_id
     );

  -- Insere/atualiza os presentes, mantendo a projeção de colunas em dia.
  insert into public.analysis_clients (
    analysis_id, client_id, status, onu_rx_power, olt_receive_power,
    onu_number, distance, street, number, neighborhood,
    latitude, longitude, geo_precision, data, updated_at
  )
  select
    new.id,
    e->>'id',
    e->>'status',
    nullif(e->>'onuRxPower', '')::double precision,
    nullif(e->>'oltReceivePower', '')::double precision,
    nullif(e->>'onuNumber', '')::integer,
    nullif(e->>'distance', '')::integer,
    e->>'street',
    e->>'number',
    e->>'neighborhood',
    nullif(e->>'latitude', '')::double precision,
    nullif(e->>'longitude', '')::double precision,
    e->>'geoPrecision',
    e,
    timezone('utc'::text, now())
  from jsonb_array_elements(coalesce(new.clients, '[]'::jsonb)) e
  where e->>'id' is not null
  on conflict (analysis_id, client_id) do update set
    status = excluded.status,
    onu_rx_power = excluded.onu_rx_power,
    olt_receive_power = excluded.olt_receive_power,
    onu_number = excluded.onu_number,
    distance = excluded.distance,
    street = excluded.street,
    number = excluded.number,
    neighborhood = excluded.neighborhood,
    latitude = excluded.latitude,
    longitude = excluded.longitude,
    geo_precision = excluded.geo_precision,
    data = excluded.data,
    updated_at = excluded.updated_at;

  return null;
end;
$$;

drop trigger if exists trg_sync_analysis_clients on public.analyses;
create trigger trg_sync_analysis_clients
  after insert or update of clients on public.analyses
  for each row execute function public.sync_analysis_clients();

-- ---------------------------------------------------------------------------
-- 3. View pública de diagnóstico (sem dados pessoais)
-- ---------------------------------------------------------------------------
create or replace view public.analysis_client_diagnostics
with (security_invoker = false) as
select
  ac.analysis_id,
  ac.client_id,
  ac.status,
  ac.onu_rx_power,
  ac.olt_receive_power,
  ac.onu_number,
  ac.distance,
  ac.street,
  ac.number,
  ac.neighborhood,
  ac.latitude,
  ac.longitude,
  ac.geo_precision
from public.analysis_clients ac;

grant select on public.analysis_client_diagnostics to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Fecha o JSONB para `anon` no nível de coluna
--    (a linha continua legível; `clients` não)
-- ---------------------------------------------------------------------------
revoke select on public.analyses from anon;

grant select (
  id, port_id, name, olt_name, slot, pon, version,
  topsapp_uploaded_at, unm_uploaded_at, telemetry_uploaded_at,
  created_at, updated_at
) on public.analyses to anon;

grant select on public.analyses to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Backfill do que já existe (a trigger só roda em mudanças futuras)
--    Executar uma única vez após a migração:
--      update public.analyses set clients = clients;
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Verificação manual:
--   -- anon NÃO deve ver clients:
--   set role anon;
--   select clients from public.analyses limit 1;   -- deve falhar
--   select client_id, status, street, number from public.analysis_client_diagnostics limit 5;
--   reset role;
--
--   -- authenticated vê tudo:
--   select count(*) from public.analysis_clients;
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 0006 (0006_expose_client_identity.sql)
-- ---------------------------------------------------------------------------
-- ---------------------------------------------------------------------------
-- 1. Colunas de identificacao na tabela espelho
-- ---------------------------------------------------------------------------
alter table public.analysis_clients add column if not exists client_name text;
alter table public.analysis_clients add column if not exists ppoe text;

-- ---------------------------------------------------------------------------
-- 2. Trigger passa a preencher as duas colunas
-- ---------------------------------------------------------------------------
create or replace function public.sync_analysis_clients()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.analysis_clients ac
   where ac.analysis_id = new.id
     and not exists (
       select 1
         from jsonb_array_elements(coalesce(new.clients, '[]'::jsonb)) e
        where e->>'id' = ac.client_id
     );

  insert into public.analysis_clients (
    analysis_id, client_id, client_name, ppoe, status,
    onu_rx_power, olt_receive_power, onu_number, distance,
    street, number, neighborhood, latitude, longitude,
    geo_precision, data, updated_at
  )
  select
    new.id,
    e->>'id',
    e->>'clientName',
    e->>'ppoe',
    e->>'status',
    nullif(e->>'onuRxPower', '')::double precision,
    nullif(e->>'oltReceivePower', '')::double precision,
    nullif(e->>'onuNumber', '')::integer,
    nullif(e->>'distance', '')::integer,
    e->>'street',
    e->>'number',
    e->>'neighborhood',
    nullif(e->>'latitude', '')::double precision,
    nullif(e->>'longitude', '')::double precision,
    e->>'geoPrecision',
    e,
    timezone('utc'::text, now())
  from jsonb_array_elements(coalesce(new.clients, '[]'::jsonb)) e
  where e->>'id' is not null
  on conflict (analysis_id, client_id) do update set
    client_name = excluded.client_name,
    ppoe = excluded.ppoe,
    status = excluded.status,
    onu_rx_power = excluded.onu_rx_power,
    olt_receive_power = excluded.olt_receive_power,
    onu_number = excluded.onu_number,
    distance = excluded.distance,
    street = excluded.street,
    number = excluded.number,
    neighborhood = excluded.neighborhood,
    latitude = excluded.latitude,
    longitude = excluded.longitude,
    geo_precision = excluded.geo_precision,
    data = excluded.data,
    updated_at = excluded.updated_at;

  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. View publica com nome e PPPoE
-- ---------------------------------------------------------------------------
create or replace view public.analysis_client_diagnostics
with (security_invoker = false) as
select
  ac.analysis_id,
  ac.client_id,
  ac.client_name,
  ac.ppoe,
  ac.status,
  ac.onu_rx_power,
  ac.olt_receive_power,
  ac.onu_number,
  ac.distance,
  ac.street,
  ac.number,
  ac.neighborhood,
  ac.latitude,
  ac.longitude,
  ac.geo_precision
from public.analysis_clients ac;

grant select on public.analysis_client_diagnostics to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Backfill: preenche as colunas novas a partir do JSONB ja existente
-- ---------------------------------------------------------------------------
update public.analyses set clients = clients;

-- ---------------------------------------------------------------------------
-- Verificacao:
--   set role anon;
--   select client_name, ppoe, street, number from public.analysis_client_diagnostics limit 5;
--   reset role;
--   -- deve falhar: continua sem acesso ao JSONB completo
--   set role anon; select clients from public.analyses limit 1; reset role;
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 7. REALTIME para analysis_clients
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'analysis_clients'
  ) then
    alter publication supabase_realtime add table public.analysis_clients;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 8. BACKFILL obrigatorio
-- ---------------------------------------------------------------------------
update public.analyses set clients = clients;

select tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
order by tablename, policyname;

-- ---------------------------------------------------------------------------
-- 0007 (0007_update_requests.sql)
-- ---------------------------------------------------------------------------
create table if not exists public.update_requests (
  id text primary key,
  analysis_id text not null,
  pon_label text not null,
  city_name text,
  olt_name text,
  pon integer,
  slot integer,
  street_focus text,
  note text,
  status text not null default 'pending' check (status in ('pending', 'done', 'cancelled')),
  requested_by text not null default 'tecnico',
  requested_at timestamptz not null default timezone('utc'::text, now()),
  completed_at timestamptz,
  completed_by text
);

create index if not exists idx_update_requests_status
  on public.update_requests (status, requested_at desc);
create index if not exists idx_update_requests_analysis
  on public.update_requests (analysis_id);

alter table public.update_requests enable row level security;

drop policy if exists "Leitura das solicitacoes de atualizacao" on public.update_requests;
create policy "Leitura das solicitacoes de atualizacao" on public.update_requests
  for select using (true);

drop policy if exists "Tecnico cria solicitacao" on public.update_requests;
create policy "Tecnico cria solicitacao" on public.update_requests
  for insert with check (true);

drop policy if exists "Callcenter atualiza solicitacao" on public.update_requests;
create policy "Callcenter atualiza solicitacao" on public.update_requests
  for update using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

drop policy if exists "Callcenter exclui solicitacao" on public.update_requests;
create policy "Callcenter exclui solicitacao" on public.update_requests
  for delete using (auth.role() = 'authenticated');

revoke update, delete on public.update_requests from anon;
grant select, insert on public.update_requests to anon, authenticated;
grant update, delete on public.update_requests to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'update_requests'
  ) then
    alter publication supabase_realtime add table public.update_requests;
  end if;
end $$;

select tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
order by tablename, policyname;
