-- ============================================================================
-- Migração 0001 — Contenção de segurança (Fase 0 do plano de melhorias)
--
-- Fecha a superfície de ataque do schema original:
--   1. Escrita anônima em `hierarchy` e `analyses` via `auth.role() in (... 'anon')`.
--      Qualquer portador da `anon_key` (que está no bundle público) podia criar,
--      alterar e apagar toda a base.
--
-- Após esta migração:
--   - SELECT continua público: o técnico em campo consulta a hierarquia e as
--     análises sem sessão autenticada (requisito do modo offline do PWA).
--   - INSERT/UPDATE/DELETE exigem sessão autenticada (`auth.role() = 'authenticated'`).
--   - Os privilégios de escrita do papel `anon` são revogados diretamente.
--
-- LIMITE CONHECIDO: a leitura pública de `analyses` continua expondo dados
-- pessoais de assinantes. Isso é tratado na migração 0004, que move o payload
-- de clientes para fora do acesso anônimo. Esta migração é o passo 1 de 2.
-- ============================================================================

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
create policy "Leitura publica das analises" on public.analises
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
