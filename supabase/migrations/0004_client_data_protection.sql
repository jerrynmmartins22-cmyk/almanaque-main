-- ============================================================================
-- Migração 0004 — Proteção de dados pessoais dos assinantes (Fase 0/1)
--
-- Decisão de produto (2026-11-30):
--   O técnico de campo continua sem login e enxerga o diagnóstico e a LOCALIZAÇÃO
--   (rua + número + bairro + coordenadas), que é o necessário para localizar um
--   rompimento no poste. Nome, PPPoE, referência, código de serviço, MAC/série,
--   modelo da ONU, histórico de sinal e telemetria por cliente NÃO são públicos.
--
-- Como isso é garantido:
--   1. `analyses.clients` (o JSONB completo) deixa de ser legível por `anon`
--      por meio de privilégio de COLUNA — a linha continua visível, o payload não.
--   2. Os clientes são espelhados para `analysis_clients` por trigger.
--   3. `analysis_client_diagnostics` é a única porta pública, projetando apenas
--      colunas de diagnóstico/localização.
--
-- Observação de segurança: a view usa `security_invoker = false` de propósito,
-- para ler `analysis_clients` (que exige sessão) e expor somente a projeção
-- segura. É o padrão "public projection view"; o Supabase linter sinaliza views
-- SECURITY DEFINER, e aqui isso é intencional.
-- ============================================================================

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