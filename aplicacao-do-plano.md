# Aplicação do Plano — Progresso

> Registro do que foi efetivamente implementado. Complementa
> `analise-e-sugira-melhorias-clever-hopcroft.md` (o plano original).
> Última atualização: 2026-11-30.

## Decisão de produto registrada

**Opção 2 escolhida pelo usuário em 2026-11-30.**

- O técnico continua **sem login** (requisito do PWA de campo).
- Sem sessão ele enxerga apenas **diagnóstico + localização**: status da ONU,
  potência Rx/Tx, slot/PON, número da ONU, distância, rua, número, bairro e
  coordenadas. Isso é o necessário para localizar rompimento no poste.
- **Nome, PPPoE, referência, código de serviço, MAC, série, modelo e telemetria
  por cliente** exigem sessão autenticada (Supabase Auth).
- Toda **escrita** exige sessão. O técnico anônimo pode aplicar coordenadas, mas
  elas ficam apenas no aparelho e a interface avisa isso explicitamente.

## Status: verificado

| Verificação | Resultado |
|---|---|
| `bun run typecheck` | exit 0 |
| `bun run lint` | **0 erros** (121 warnings de `exhaustive-deps` pré-existentes) |
| `bun run test` | 2 arquivos, 4 testes, todos passando |
| `bun run build` | sucesso (12s), rota `/tecnico` continua em chunk separado |

## O que mudou

### Saneamento da linha de base

- `.prettierrc`: `endOfLine: "auto"`. Os 21 mil erros de lint eram CRLF do
  checkout Windows contra LF do repositório — não eram defeitos de código.
- `.gitattributes`: `* text=auto eol=lf`.
- Correções reais de lint: casts `as any` em `MapFiltersSheet.tsx` e
  `SupabaseConfigDialog.tsx`; `catch (err: any)` em `streetGeometryService.ts`;
  escapes desnecessários em regex (`parsers.ts`, `addressNormalizationService.ts`,
  `street-normalizer.ts`); `let` → `const` em `getCanonicalStreetKey`.
- `bun.lock` atualizado (o lockfile estava dessincronizado de `package.json`).

### Fase 0 — Segurança

| Arquivo | Mudança |
|---|---|
| `supabase/migrations/0001_lockdown.sql` | Escrita exige `authenticated`; privilégios de escrita de `anon` revogados. SELECT permanece público nesta etapa. |
| `src/utils/pinAuth.ts` | PBKDF2-SHA-256 + salt por PIN (210k iterações), comparação em tempo constante, 5 tentativas por sessão, migração do PIN legado. **Sem PIN padrão `1234`.** |
| `src/routes/callcenter.tsx` | Login em duas etapas: PIN libera o aparelho, Supabase Auth libera dados e escrita. Tela de criação de PIN quando não há nenhum. |
| `vercel.json` | CSP, HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`; `Cache-Control` para `/sw.js` e `/assets`. |

### Fase 1 — Dados

| Arquivo | Mudança |
|---|---|
| `supabase/migrations/0002_work_groups.sql` | Cria a tabela que o código já consultava mas não existia. |
| `supabase/migrations/0003_optimistic_concurrency.sql` | Funções `apply_analysis_update` / `apply_hierarchy_update` com checagem de versão. |
| `supabase/migrations/0004_client_data_protection.sql` | `analysis_clients` (espelho por trigger), view `analysis_client_diagnostics` (projeção segura) e revogação de `analyses.clients` para `anon` no nível de coluna. |
| `src/lib/auth.ts` (novo) | `getSession`, `isAuthenticated`, `signInWithPassword`, `signOut`, `onSessionChange`, com tradução de erros. |
| `src/services/dataService.ts` | Escopo **explícito** (`"public"`/`"auth"`); leitura anônima pela view; toda escrita recusa sem sessão. |
| `src/utils/storage.ts` | Cache público em chave separada (`olt-analyses-public`). |
| `src/hooks/useNocData.ts` | `authScope` opcional; chaves de cache incluem o escopo; `workGroupsQuery` deixou de ser stub e usa `fetchWorkGroupsFromDb`. |
| `src/components/gis/*.tsx` | Toasts de GPS/geocodificação diferenciam "gravado no servidor" de "só neste aparelho". |

### Fase 1 (continuação) — Concorrência e cache

| Arquivo | Mudança |
|---|---|
| `src/routes/__root.tsx` | Removido o `QueryClient` duplicado: `RootComponent` usa `Route.useRouteContext()`, a mesma instância criada em `router.tsx`. |
| `supabase/migrations/0003_optimistic_concurrency.sql` | RPCs agora devolvem `conflict boolean`; inserção inicial preenche todas as colunas de `analyses` (antes só `clients`); nova RPC `replace_all_analyses` para operações explícitas de substituição. |
| `src/services/dataService.ts` | `saveAnalysisToDb` e `saveHierarchyToDb` passam a devolver `WriteResult` (`ok`/`conflict`/`error`) e usam RPC com versão. Cache local só é gravado depois do aceite do servidor. Versão da hierarquia é mantida no módulo (`setHierarchyVersion`). |
| `src/types/olt.ts` | `Analysis.version?: number`. |
| `src/routes/callcenter.tsx` | Nova `persistAnalysis`: chamada **fora** do updater do React (antes era efeito colateral dentro de `setAnalyses`, que o StrictMode executa duas vezes) e com tratamento explícito de conflito, erro e sucesso. `handleUpdateCities`, `handleForceSyncAll` e a migração de ONUs adaptados ao `WriteResult`. |

## O que NÃO foi feito / não foi verificado

- **Nenhuma migração foi aplicada em banco real.** Estão revisadas por leitura;
  rodar em um projeto Supabase de teste e executar os blocos de verificação
  comentados no fim de cada arquivo.
- **CSP não testada em navegador.** Fazer deploy de preview e inspecionar o console.
- **Supabase Auth não provisionado.** Sem criar usuários, o painel fica na etapa
  de login e não carrega dados pessoais — comportamento esperado, mas requer ação.
- **Fase 1 ainda pendente:** `saveAllAnalysesToDb` usa a RPC de substituição
  (`replace_all_analyses`) — proposital para "Enviar tudo/restaurar backup", que
  são operações explícitas de substituição; edições normais passam pela checagem
  de versão. As chamadas restantes em `geocodingService.ts` ainda não exibem
  conflito na UI.
- **Fase 2:** rotas monolíticas e duplicação de `getCanonicalStreetKey` intactas.
- **Fase 3:** `public/sw.js` ainda sem versionamento de precache.
- **Fase 4/5:** sem `vitest.config.ts`, sem CI, sem lockfile único.
- **Proxy da chave Google** (`geocodingService.ts`) não feito — exige Edge Function
  publicada pelo usuário.

## Nota de revisão de segurança

`analysis_client_diagnostics` usa `security_invoker = false` de propósito, para
ler `analysis_clients` (que exige sessão) e expor apenas a projeção segura. O
linter do Supabase sinaliza views SECURITY DEFINER; aqui é intencional e está
documentado na migração 0004.