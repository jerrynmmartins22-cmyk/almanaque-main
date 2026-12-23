-- ============================================================================
-- SCRIPT DE APLICAÇÃO DE CORREÇÃO DE CONCORRÊNCIA OTIMISTA
-- Almanaque NOC FTTH
--
-- O que este script faz:
--   1. Corrige `apply_analysis_update` para incrementar `version = version + 1`
--      no UPDATE (antes nunca atualizava, então a checagem de versão nunca
--      detectava conflito — last-write-wins silencioso).
--   2. Corrige `apply_hierarchy_update` para incrementar `version = version + 1`
--      no UPDATE (mesmo problema acima).
--   3. Adiciona a função `replace_all_hierarchy` para substituição forçada da
--      hierarquia (usada por "Enviar tudo para a nuvem" e restauração de backup,
--      onde o operador afirma que o estado local é o autoritativo).
--
-- Uso: cole este conteúdo no SQL Editor do projeto Supabase e execute.
-- Idempotente: pode ser executado novamente sobre o mesmo banco sem erro.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Corrige `apply_analysis_update`: incrementa versão no UPDATE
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
-- 2. Corrige `apply_hierarchy_update`: incrementa versão no UPDATE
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
-- 3. Adiciona `replace_all_hierarchy` para substituição forçada (backup/restore)
--
-- A hierarquia é um documento único (id='current'). O payload é o próprio
-- array de cidades (ou, para compatibilidade, um objeto {data, version}).
-- Usada SOMENTE quando o operador pede para substituir o estado remoto.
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

-- ---------------------------------------------------------------------------
-- 4. Permissões de execução
-- ---------------------------------------------------------------------------
revoke all on function public.apply_analysis_update(text, integer, jsonb) from public;
revoke all on function public.apply_hierarchy_update(integer, jsonb) from public;
revoke all on function public.replace_all_hierarchy(jsonb) from public;

grant execute on function public.apply_analysis_update(text, integer, jsonb) to authenticated;
grant execute on function public.apply_hierarchy_update(integer, jsonb) to authenticated;
grant execute on function public.replace_all_hierarchy(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Verificação manual após aplicar:
--   select proname from pg_proc where proname like 'apply_%';
--   select id, version, updated_at from public.hierarchy;
--   select id, version from public.analyses limit 5;
-- ---------------------------------------------------------------------------

select 'Correções de concorrência aplicadas com sucesso.' as status;
