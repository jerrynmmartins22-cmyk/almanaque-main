-- ============================================================================
-- Migração 0007 — Fila de solicitações de atualização de telemetria
--
-- Fluxo: o técnico de estrutura, ao terminar uma manutenção, pede ao Call
-- Center para atualizar a telemetria de uma PON específica. O pedido entra
-- nesta fila; o Call Center vê o card na tela, faz o upload e marca como
-- concluído. O técnico é avisado em tempo real (Realtime do Supabase) e
-- compara o antes × depois na visão "Melhorias".
--
-- Segue o mesmo padrão da migração 0002 (work_groups): leitura pública para
-- o técnico anônimo, escrita somente com sessão autenticada, realtime
-- habilitado para que o pedido apareça na outra ponta sem recarregar.
-- ============================================================================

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

-- Leitura pública: técnico anônimo precisa ver o status do próprio pedido.
drop policy if exists "Leitura das solicitacoes de atualizacao" on public.update_requests;
create policy "Leitura das solicitacoes de atualizacao" on public.update_requests
  for select using (true);

-- Escrita: o técnico anônimo pode criar o pedido (a fila perde utilidade se
-- exigir login em campo). Concluir/cancelar é trabalho do Call Center, que
-- roda autenticado — restringimos UPDATE por coluna com uma policy de USING.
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

-- Defesa em profundidade: anon não apaga nem atualiza.
revoke update, delete on public.update_requests from anon;
grant select, insert on public.update_requests to anon, authenticated;
grant update, delete on public.update_requests to authenticated;

-- Realtime: o callcenter vê o pedido novo sem recarregar; o técnico vê a
-- conclusão do pedido e pode comparar na hora.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'update_requests'
  ) then
    alter publication supabase_realtime add table public.update_requests;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Verificação manual após aplicar:
-- select tablename, policyname, cmd, qual, with_check
--   from pg_policies where tablename = 'update_requests';
-- select privilege_type from information_schema.role_table_grants
--   where table_name = 'update_requests' and grantee = 'anon';
-- Deve retornar apenas SELECT e INSERT para anon.
-- ---------------------------------------------------------------------------
