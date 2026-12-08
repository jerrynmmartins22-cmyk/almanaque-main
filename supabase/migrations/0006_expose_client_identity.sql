-- ============================================================================
-- Migracao 0006 - Identidade do assinante no modo anonimo
--
-- DECISAO EXPLICITA DO USUARIO (2026-12-01), contra a recomendacao da 0004.
--
-- Motivacao operacional: o tecnico de campo, sem login, precisa informar ao
-- Call Center QUAL assinante vai atender, e por isso precisa ver nome e login
-- PPPoE no aparelho.
--
-- CONSEQUENCIA ACEITA: a chave publica (sb_publishable_/anon) esta no bundle
-- do app. Qualquer pessoa que a obtenha passa a ler nome e PPPoE de TODOS os
-- assinantes por esta view. Continuam restritos a sessao: MAC, serial,
-- reference, serviceCode, signalHistory, telemetria e o JSONB completo.
--
-- Reversao: remova as colunas client_name e ppoe desta view e reaplique a 0004.
-- ============================================================================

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
