-- ============================================================================
-- Migração 0003 — Concorrência otimista real (Fase 1 do plano de melhorias)
--
-- O schema original tem `version integer` e um trigger que o incrementa, mas o
-- cliente faz `upsert` sem enviar nem validar a versão. Resultado: last-write-
-- wins silencioso — se o Call Center e o técnico editam a mesma PON, a edição
-- mais recente sobrescreve a outra sem nenhum aviso.
--
-- Estratégia desta migração (transição para o modelo relacional alvo):
--   - Função `apply_analysis_update` que só aplica a alteração se a versão que o
--     cliente leu continua sendo a versão atual. Caso contrário, devolve o
--     conflito e o cliente decide (mesclar ou reenviar).
--   - `hierarchy` recebe a mesma função, controlando edições concorrentes da
--     árvore cidades→POPs→OLTs→placas→portas.
--
-- O cliente chama estas funções via RPC em vez de `upsert` direto.
-- ============================================================================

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
-- 4. Função de substituição completa da hierarquia (restauração / force-sync)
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
