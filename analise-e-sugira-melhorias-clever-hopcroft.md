# Plano de Melhorias — Almanaque NOC FTTH

> Documento de análise e plano de implementação, gerado a partir de inspeção direta do repositório
> em 2026-11-30. Todas as afirmações abaixo foram verificadas no código desta worktree; onde um
> achado não se confirmou, isso está registrado na seção "Correções à análise preliminar".

## 1. Contexto e escopo

O Almanaque é um PWA de diagnóstico óptico FTTH usado por técnicos de campo e pelo Call Center/NOC.
O fluxo central é: ingerir relatórios TOPSAPP, UNM2000 e telemetria → cruzar clientes por PON/endereço →
detectar degraus de atenuação e defeitos → exibir mapa, ranking de ruas, saúde da PON e relatórios.

Stack: React 19 + TypeScript + Vite 7 + TanStack Router/Query + Tailwind/shadcn + Supabase +
Leaflet/Turf/Supercluster + IndexedDB (`idb-keyval`) + service worker manual. Deploy em Vercel
(`vercel.json`, apenas rewrites). ~21 mil linhas em 105 arquivos de `src/`.

## 2. Diagnóstico por severidade

### P0 — Segurança (bloqueadores de produção)

| # | Achado | Evidência |
|---|--------|-----------|
| P0.1 | **RLS permite escrita anônima** em `hierarchy` e `analyses`: qualquer portador da `anon_key` pública (que está no bundle) pode criar, alterar e apagar tudo. | `supabase_schema.sql:84-94` — `using (auth.role() in ('authenticated','anon'))` |
| P0.2 | **PIN de acesso é apenas cosmético e contornável**: 4 dígitos, SHA-256 sem salt, hash em `localStorage` e PIN padrão `1234`. Apagar a chave do `localStorage` faz o app cair no PIN padrão; e o PIN não protege nenhuma operação no banco, pois a escrita é anônima. | `src/utils/pinAuth.ts:15-18,34-68` |
| P0.3 | **Chave Google Geocoding exposta no bundle** e usada direto do browser sem restrição documentada. | `src/services/geocodingService.ts:141-148` |
| P0.4 | **Sem CSP nem cabeçalhos de segurança**: `index.html` não define CSP e `vercel.json` só tem rewrites (nenhum `headers`). | `index.html:1-15`, `vercel.json:1-4` |
| P0.5 | **Leitura pública de dados pessoais de assinantes**: `select using (true)` em `analyses` expõe nome, PPPoE, endereço e potência óptica de todos os clientes a qualquer portador da `anon_key`. Combinado com P0.1, é exposição de dados pessoais (risco LGPD) e não apenas de escrita indevida. | `supabase_schema.sql:74-79`; `dataService.ts:115-154` |

Impacto combinado: acesso não autenticado a dados de assinantes (nome, PPPoE, endereço, potência óptica)
e capacidade de destruir a base. Deve ser tratado antes de qualquer melhoria de produto.

### P1 — Integridade de dados e sincronização

| # | Achado | Evidência |
|---|--------|-----------|
| P1.1 | **`version` existe mas não é usado**: o trigger incrementa no servidor, o cliente faz `upsert` sem enviar/validar versão. Resultado: last-write-wins e perda silenciosa quando Call Center e técnico editam a mesma PON. | `supabase_schema.sql:41-58`; `src/services/dataService.ts:98-102,169-181` |
| P1.2 | **Hierarquia inteira em uma única linha JSONB** (`id='current'`): qualquer edição reescreve o documento completo; não há granularidade, nem auditoria, nem merge por cidade/POP/OLT/placa/porta. | `supabase_schema.sql:7-17`; `dataService.ts:90-113` |
| P1.3 | **`work_groups` não existe no schema**, mas é consultado e escrito; os erros são engolidos e caem em cache local. | `dataService.ts:12-59`; ausente em `supabase_schema.sql` |
| P1.4 | **`workGroupsQuery` é stub** (`queryFn: async () => []`), então o painel de grupos persiste só no IndexedDB e nunca aparece para outro dispositivo. | `src/hooks/useNocData.ts:44-49`; `WorkGroupPanel.tsx:42,57-60` |
| P1.5 | **Sem validação de entrada**: `zod` está instalado mas não é importado em lugar nenhum; payloads de Supabase, parsers e backup JSON entram sem schema. | `package.json:75`; nenhuma ocorrência de `from "zod"` em `src/` |
| P1.6 | **Gravações fire-and-forget**: `updateActive` chama `saveAnalysisToDb` sem `await`/`void` e sem tratar falha; `handleMigrate` dispara `Promise.all` sem await. Erros de sync podem se perder. | `src/routes/callcenter.tsx:265-280,313-320` |
| P1.7 | **Dois `QueryClient` independentes**: um no router, outro em `__root`; o contexto do router não é o provider usado pela UI. | `src/router.tsx:6`; `src/routes/__root.tsx:9,76` |

### P2 — Arquitetura e manutenção

- **Rotas monolíticas**: `src/routes/index.tsx` (1790 linhas) e `src/routes/callcenter.tsx` (1208 linhas)
  concentram UI, estado, parsing, diagnóstico e persistência. `tecnico.tsx` apenas reexporta `TecnicoView`
  de `./index`, acoplando duas rotas ao mesmo módulo (`src/routes/tecnico.tsx:1-2`).
- **Duas implementações divergentes de normalização de endereço**: `getCanonicalStreetKey` em
  `src/utils/street-normalizer.ts:469` (remove acentos, mapa de prefixos) e em
  `src/services/addressNormalizationService.ts:506` (expande abreviações). A mesma rua pode gerar chaves
  diferentes no mapa, na busca global, no ranking e no diagnóstico de falhas.
- **Ausência de camada de mutação**: a UI altera o cache do React Query via `setQueryData` e depois
  chama serviços imperativamente; não há `useMutation`, retry, invalidação garantida nem rollback.
- **Busca global / sincronização**: realtime invalida a query, refetch sobrescreve cache e pode apagar
  edição local ainda não sincronizada.

### P3 — Dependências, build e qualidade

- **Dois lockfiles versionados** (`bun.lock` e `package-lock.json`), dois gerenciadores possíveis com
  árvores diferentes.
- **Dependências mortas/não usadas**: `components/ui` inteiros sem importador (table, dropdown-menu,
  switch, slider, collapsible, accordion, avatar, breadcrumb, sidebar, toggle, toggle-group,
  radio-group, navigation-menu, menubar, hover-card, aspect-ratio, chart, command, input-otp,
  context-menu, resizable, pagination, calendar, carousel, form) e os pacotes correspondentes.
  `date-fns` e `supercluster` (+`@types/supercluster`) não são importados em `src/`; `@types/leaflet`
  e `@types/supercluster` estão em `dependencies` de runtime, onde não pertencem.
- **Cobertura de testes mínima**: 2 arquivos (`services/__tests__/addressNormalization.test.ts` e
  `utils/__tests__/nocCore.test.ts`), nenhuma configuração de Vitest/jsdom/coverage.
- **Sem CI/CD**: nenhum `.github/workflows`.
- **Sem migrações**: um único `supabase_schema.sql` executado manualmente.
- **PWA manual sem versionamento**: `public/sw.js` usa `CACHE_NAME = "almanaque-v1"`, `skipWaiting()` e
  cacheia `/` e `/index.html` com stale-while-revalidate — usuários tendem a ficar presos em versão
  antiga (HTML do shell em cache). `main.tsx` registra o SW sem fluxo de atualização.
- **Sem testes de contrato com o banco** e sem tipagem gerada do Supabase.

### Correções à análise preliminar

- O relato inicial dizia "queries silently fail" para `work_groups`; na prática há `console.warn` e
  fallback para IndexedDB, mas o recurso continua inoperante na nuvem (P1.3/P1.4 confirmam o problema de
  produto).
- `zod` não está "instalado e não usado por esquecimento de import": não há nenhuma referência no código,
  então é dependência declarada sem uso — confirmado.
- O service worker **não** é "sem cache de assets"; ele faz stale-while-revalidate, porém sem hash ou
  versão de precache do shell, o que é pior para atualização. O texto original estava impreciso no
  mecanismo, não no risco.
- `@turf/turf` **é usado** em `streetGeometryService.ts` (consumido pelo mapa), então não deve ser
  removido — apenas carregado sob demanda. Já `supercluster` não tem nenhum importador.

## 3. Plano de implementação

### Fase 0 — Contenção de segurança (1–2 dias, prioridade máxima)

1. **Fechar escrita e leitura anônima**: nova migração `supabase/migrations/0001_lockdown.sql` que:
   - recria as policies com `auth.role() = 'authenticated'` para escrita;
   - decide explicitamente a leitura: ou exige auth, ou mantém SELECT público apenas para campos não
     pessoais (ex.: IDs de hierarquia) e protege `analyses.clients` por autenticação;
   - revoga `insert/update/delete` de `anon`;
   - documenta o comportamento do modo offline (leitura em cache local, fila de escrita autenticada).
2. **Substituir o PIN por autenticação real**: Supabase Auth (e-mail/senha ou magic link) com tabela
   `profiles` e claim de papel (`technician`, `callcenter`, `admin`). O PIN, se mantido, passa a ser
   apenas bloqueio local de conveniência e **não** autoriza operações no banco; sua ausência não pode
   cair em um PIN padrão. Remover hash do `localStorage`; se o PIN permanecer como bloqueio local, usar
   PBKDF2/Argon2 com salt e limite de tentativas.
3. **Proteger a chave Google**: mover a chamada para uma Edge Function (`/geocode`) que injeta a chave no
   servidor; no mínimo, restringir a chave por HTTP referrer e por API no Google Cloud Console e não
   exibi-la em `import.meta.env`.
4. **Cabeçalhos de segurança** em `vercel.json`: `Content-Security-Policy` (com `connect-src` para o
   Supabase e `img-src` para tiles), `X-Content-Type-Options: nosniff`, `Referrer-Policy`,
   `Permissions-Policy`, `Strict-Transport-Security`.
5. **Critério de aceite**: requisição com `anon_key` retorna 401/403 em escrita; CSP bloqueia script
   inline não autorizado; a aplicação continua operando offline em leitura; PIN padrão não existe em
   produção.

### Fase 1 — Base de dados relacional e sincronização confiável (3–5 dias)

1. Migrações versionadas em `supabase/migrations/`:
   - `0002_work_groups.sql` — tabela utilizada por `dataService` (`id`, `name`, `description`,
     `pon_refs jsonb`, `created_by`, `status`, `view_mode`, timestamps) com RLS e índices.
   - `0003_relational_model.sql` — `cities`, `pops`, `olts`, `boards`, `ports`, `analyses` (metadados da
     PON) e `clients` (uma linha por assinante). `hierarchy.data` e `analyses.clients` viram snapshot de
     exportação/backup apenas.
   - Alternativa de transição, se o escopo relacional for grande demais agora: manter JSONB e impor
     concorrência otimista real (`update ... where id=? and version=? returning version`, 409 para o
     cliente). O modelo relacional continua sendo o alvo.
2. **Concorrência e auditoria**: tabela `audit_log` (quem, quando, entidade, antes/depois) e
   `updated_by` nas entidades mutáveis.
3. **Camada única de mutação**: `useMutation` no React Query para hierarquia, análises, clientes e grupos;
   invalidação de chave, `onError` com toast e retry; remover `setQueryData` seguido de escrita
   imperativa e as chamadas fire-and-forget.
4. **Validação**: schemas zod compartilhados em `src/schemas/` para payloads de Supabase, parsers
   TOPSAPP/UNM2000/telemetria, importação de backup e config de Supabase; falhas explícitas com mensagem
   ao usuário.
5. **Um único `QueryClient`**: criar no router e consumir via contexto em `__root.tsx`; remover a segunda
   instância.
6. **`work_groups` na nuvem**: `NOC_QUERY_KEYS.workGroups` usa `fetchWorkGroupsFromDb`, `WorkGroupPanel`
   usa mutações, realtime invalida, e grupos ficam visíveis no técnico.
7. **Critério de aceite**: edição simultânea de duas sessões não perde dados (teste com duas abas);
   grupo criado no Call Center aparece no técnico após realtime; todo save tem estado de erro visível;
   nenhum payload sem zod.

### Fase 2 — Refatoração das rotas e normalização (4–7 dias)

1. `src/routes/index.tsx` → `src/features/tecnico/`:
   `route.tsx` (shell), `components/` (busca, clusters de rua, unidade de campo, drawer, mapa),
   `hooks/useFieldSearch.ts`, `hooks/useStreetClusters.ts`, `hooks/useClientMigration.ts`.
   `src/routes/tecnico.tsx` passa a importar o mesmo shell por um módulo neutro, não por `./index`.
2. `src/routes/callcenter.tsx` → `src/features/callcenter/`: abas viram componentes
   (`pon-health`, `telemetry`, `groups`, `backup`, `hierarchy`), `hooks/useNocAuth.ts`,
   `hooks/useAnalysisActions.ts`, `hooks/useBackup.ts`.
3. **Normalização única**: escolher `addressNormalizationService` como módulo canônico (já é o mais
   completo: parsing, variantes, Jaro-Winkler, grupos prediais), mover o que for exclusivo de
   `street-normalizer` (clusterização, exibição, pontos de endereço) para ele ou para um módulo
   `street-clustering` que dependa dele. Remover a duplicata de `getCanonicalStreetKey` e adicionar teste
   de paridade com um corpus de ruas reais (abreviações, títulos, truncamentos, acentos).
4. **Critério de aceite**: nenhum arquivo em `src/routes/` acima de ~200 linhas; `index` e `tecnico`
   importam o mesmo componente compartilhado sem importar rota; um único `getCanonicalStreetKey` em `src`;
   testes de paridade passam.

### Fase 3 — PWA, offline e atualização (2–3 dias)

1. Substituir `public/sw.js` por `vite-plugin-pwa` (Workbox) com precache hashado, `navigateFallback`,
   runtime cache para tiles com expiração e `registerSW` com prompt de atualização (`onNeedRefresh`).
2. Fila offline de escrita (IndexedDB) com ids idempotentes e flush ao reconectar; indicador de
   pendências e conflito (409) mostrado ao usuário.
3. `manifest.webmanifest`: ícones PNG 192/512 (hoje só SVG) e `update_via_cache` coerente.
4. **Critério de aceite**: novo deploy é detectado e o usuário é convidado a atualizar; app abre offline e
   reproduz a última versão cacheada; escrita offline é reenviada uma única vez.

### Fase 4 — Qualidade, testes e CI (3–4 dias)

1. `vitest.config.ts` com `environment: jsdom`, coverage (v8) e thresholds por diretório de regras de
   negócio (`utils/`, `services/`).
2. Testes prioritários: parsers (TOPSAPP, UNM2000, telemetria), merge de dados, análise de cascata e
   diagnóstico de falhas, resolução de conflito/versão, normalização de endereço, `pinAuth` (após Fase 0),
   importação de backup.
3. GitHub Actions: `bun install --frozen-lockfile && bun run lint && bun run typecheck && bun run test &&
   bun run build` em PRs e `main`; cache de dependências.
4. Limpeza: um único lockfile (Bun — há `bunfig.toml` com guarda de 24h), remover `package-lock.json`,
   declarar `engines`, remover componentes shadcn e pacotes sem importador (`date-fns`, `supercluster`),
   mover `@types/leaflet` e `@types/supercluster` para `devDependencies` e tirar `supercluster` dos
   `manualChunks` do Vite.
5. ESLint: ativar `noUnusedLocals`/`noUnusedParameters` no `tsconfig`, remover `@typescript-eslint`
   desativado onde não necessário, checar `react-hooks` limpo.
6. **Critério de aceite**: CI verde e obrigatório; cobertura de regras de negócio ≥ 70%; build sem
   dependências não usadas; lint/typecheck sem erros.

### Fase 5 — Desempenho e produto (contínuo)

1. Carregamento sob demanda do mapa e do Turf (rota GIS separada ou `React.lazy`), revisão dos
   `manualChunks` (GIS já isolado — manter), medição de bundle antes/depois.
2. Virtualização de listas grandes de clientes no Call Center (react-window ou `@tanstack/react-virtual`).
3. Tipagem gerada do Supabase (`supabase gen types`) substituindo os tipos manuais de linha.
4. Revisão de produto: painel de grupos de trabalho ponta a ponta, relatório de impressão com dados
   relacionais, retenção/backup automatizado.
5. **Critério de aceite**: rota inicial sem carregar Leaflet/Turf; lista de 5 mil clientes com scroll
   fluido; tipos de banco sincronizados no CI.

## 4. Dependências entre fases e riscos

- Fase 0 deve preceder o deploy de qualquer outra entrega; Fase 1 depende dela para auth e policies.
- Fase 2 pode rodar em paralelo com Fase 1 desde que não toque os mesmos arquivos (rotas vs. serviços).
- A migração relacional (Fase 1) é a de maior risco: exige export de backup, script de migração e
  validação com dados reais; recomenda-se feature flag `VITE_DATA_MODEL=relational` e período de leitura
  dupla antes de desligar o JSONB.
- Mudar `getCanonicalStreetKey` altera agrupamentos exibidos; validar com o time de campo antes de
  publicar e versionar o resultado de diagnóstico.
- Trocar PIN por Auth exige provisionar usuários; planejar convite e senha inicial fora do app.

## 5. Ordem recomendada

1. Fase 0 (P0) — bloqueia tudo.
2. Fase 1 (P1) — base de dados e sync.
3. Fase 4 itens 1–2 (testes das regras de negócio) em paralelo com Fase 1, para dar rede de segurança à
   refatoração.
4. Fase 2 — refatoração de rotas e normalização.
5. Fase 3 — PWA e offline.
6. Fase 4 itens 3–6 — CI e limpeza.
7. Fase 5 — desempenho e evolução de produto.

## 6. Validações a executar (não executadas nesta análise)

Não há `node_modules` nesta worktree, então `lint`, `typecheck`, `test` e `build` não foram rodados.
Antes de iniciar qualquer fase, executar com o gerenciador escolhido (Bun, por `bunfig.toml`):

```powershell
bun install --frozen-lockfile
bun run typecheck
bun run lint
bun run test
```

Registrar a linha de base (erros atuais) para comparar depois de cada fase. Esse resultado também
confirma se o `strict` do TypeScript está passando de fato ou se há erros hoje.

## 7. Métricas de sucesso

- Zero escritas anônimas no banco; zero segredos no bundle.
- Zero perda de dados em edição concorrente (teste de duas sessões).
- Nenhum arquivo de rota acima de 200 linhas; uma única implementação de normalização.
- Atualização do PWA detectada em até um carregamento após o deploy.
- CI obrigatório em PR, cobertura de regras de negócio ≥ 70%.
- Bundle inicial sem Leaflet/Turf; listas de 5 mil clientes utilizáveis.