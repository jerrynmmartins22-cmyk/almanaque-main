-- ============================================================================
-- Migração 0002 — Tabela `work_groups` (Fase 1 do plano de melhorias)
--
-- O serviço `dataService.fetchWorkGroupsFromDb/saveWorkGroupsToDb` consulta e
-- escreve em `public.work_groups`, mas a tabela nunca existiu no schema. Como os
-- erros eram engolidos com fallback para IndexedDB, os grupos de trabalho
-- funcionavam apenas no dispositivo local — o Call Center criava um grupo e o
-- técnico não o via. Esta migração cria a tabela que o código já espera.
-- ============================================================================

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
