# GUIA DE DESIGN E ARQUITETURA DE INTERFACE — ALMANAQUE
> **Sistema Operacional de Telecomunicações, Diagnóstico FTTH/GPON e Gestão de NOC**
> *Revisão atualizada com padrões ITU-T G.984.2, Modo Sol de Alto Contraste e Descolisão Semântica*

Este documento detalha todos os padrões de design, ergonomia, paleta de cores, tipografia, arquitetura de informação e componentes da aplicação **Almanaque**, discriminando de forma clara e aprofundada as duas visões centrais do sistema:
- **`/tecnico`** (Visão Tática de Campo / Smartphone & Tablet)
- **`/callcenter`** (Visão Operacional de NOC & Atendimento / Desktop Panorâmico)

---

## 1. VISÃO GERAL E FILOSOFIA DE PROJETO

O Almanaque foi desenvolvido sob a premissa de **Design de Missão Crítica (Telecom Operational Design)**. O sistema não se comporta como um dashboard administrativo comum, mas como uma ferramenta de trabalho em tempo real para dois públicos com necessidades operacionais opostas:

```
┌────────────────────────────────────────────────────────────────────────┐
│                               ALMANAQUE                                │
├──────────────────────────────────┬─────────────────────────────────────┤
│         ROTA: /tecnico           │         ROTA: /callcenter           │
│    (Operação Tática de Campo)    │      (NOC & Central de Apoio)       │
├──────────────────────────────────┼─────────────────────────────────────┤
│ • Foco: Smartphone (1 mão)       │ • Foco: Desktop / Múltiplos Monitores│
│ • Contexto: Sol pleno, escada    │ • Contexto: Sala de controle / NOC  │
│ • Iluminação: Modo Sol / Noturno │ • Dados: Visão em massa e cascata   │
│ • Dados: Nível 1 & 2 imediatos   │ • Veredito: Massivo vs Isolado 1s   │
│ • Ações: Rota Maps, Copiar PPPoE │ • Ações: Migração, upload, relatórios│
│ • Layout: Vertical, cartões 6px  │ • Layout: Tabelas densas e árvores  │
└──────────────────────────────────┴─────────────────────────────────────┘
```

---

## 2. ROTA `/tecnico` — OPERAÇÃO DE CAMPO E DIAGNÓSTICO TÁTICO

A rota `/tecnico` (e `/` como atalho principal) é a interface projetada especificamente para o técnico que está na rua, subindo em postes, atuando em caixas de emenda (CEO), caixas de terminação óptica (CTO) ou na residência do assinante.

### 2.1. Cenário e Desafios de Campo
- **Luminosidade Extrema (Sol Direto) & "Modo Sol":**
  - Sob luz solar direta, telas OLED/IPS refletem intensamente e o fundo ultra-escuro vira um espelho, derrubando o contraste real.
  - O Almanaque dispõe do **Modo Sol** (`.sun-mode`), alternável em um toque no cabeçalho e persistido em `localStorage`.
  - No Modo Sol: o fundo torna-se claro (`#f8fafc`), os textos assumem contraste preto absoluto (`#020617`), bordas tornam-se sólidas (sem transparências translúcidas que somem no sol) e animações desnecessárias são desligadas.
- **Faixas Laterais de Status de 6px (`border-l-[6px]`):**
  - Cada cartão de cliente/imóvel possui uma tarja lateral espessa colorida permitindo ao técnico varrer a lista visualmente a metros de distância na escada, sem precisar aproximar a tela dos olhos.
- **Operação Monomanual com o Polegar:**
  - O técnico frequentemente segura ferramentas ou a escada com uma mão e opera o smartphone com o polegar da outra.
  - Todas as áreas de toque críticas possuem **altura de 42px a 48px** com feedback tátil/visual ativo.
- **Conectividade Móvel Oscilante (3G/4G):**
  - Processamento local, renderização instantânea via React, sem bloqueios de rede.
- **Zero Digitação em Campo:**
  - Cópia do login PPPoE em 1 toque (para configurar em roteador ou ONT).
  - Abertura de rota no Google Maps em 1 toque.
  - Alerta pré-formatado no WhatsApp para a supervisão em 1 toque.

### 2.2. Arquitetura de Informação em 4 Níveis
A tela do técnico é rigorosamente ordenada em 4 camadas de prioridade:

```
┌────────────────────────────────────────────────────────────────────────┐
│ NÍVEL 1: CRÍTICO (Destaque Imediato)                                   │
│ • Faixa lateral de status de 6px (Verde, Âmbar, Vermelho ou Cinza)     │
│ • Status de Sincronismo (ON LINE, LOS / SEM LUZ, ROMPIMENTO)          │
│ • Potência Óptica RX em dBm com margem operacional explícita           │
├────────────────────────────────────────────────────────────────────────┤
│ NÍVEL 2: OPERACIONAL (Localização Física)                              │
│ • Nome da Rua e Número Predial em destaque (16–18px bold)              │
│ • Bairro, Ponto de Referência e Identificação de Edifício              │
│ • CTO, Porta PON e Slot da OLT                                         │
├────────────────────────────────────────────────────────────────────────┤
│ NÍVEL 3: TÉCNICO (Métricas Físicas de Enlace ITU-T G.984.2)            │
│ • Medidor OpticalPowerGauge com escala calibrada e saturação (-8 dBm)  │
│ • Margem Operacional em dB acima do limiar de corte de sensibilidade   │
│ • Sentido do Enlace: ONU_RX (Downstream) ou OLT_RX (Upstream)          │
│ • Frescor da telemetria ("há 12 min", "ontem")                         │
│ • Distância óptica real calculada pela OLT (metros / km)               │
│ • Variação de Degradação Temporal (Δ dB)                               │
├────────────────────────────────────────────────────────────────────────┤
│ NÍVEL 4: COMPLEMENTAR (Dados de Cadastro e Equipamento)                │
│ • Login PPPoE (botão tátil de cópia com feedback)                      │
│ • ONU ID / Número de posição na porta                                  │
│ • Endereço MAC e Serial de Hardware                                    │
└────────────────────────────────────────────────────────────────────────┘
```

### 2.3. Controles Separados: Visão Estrutural vs Diagnóstico Tático
Para eliminar ambiguidades de interface, as ferramentas foram segregadas em dois grupos claros:
1. **Visão Estrutural da Rede (Segmented Control 44px):**
   - **Por Ruas & Numeração (`STREETS`):** Agrupamento inteligente com tolerância ortográfica, identificação automática de condomínios/prédios (`Building2`) e diagnóstico de interrupção entre postes (*cable cut*).
   - **Cascata CTO (`CASCADE`):** Ordenação topológica por nível de atenuação e caixas de distribuição.
   - **Diagrama Unifilar (`TOPOLOGY`):** Diagrama esquemático em blocos da saída da OLT até as vias públicas.
   - **Mapa Operacional FTTH (`MAP`):** Visualização geográfica interativa de clientes e postes no Google Maps / Leaflet com cores semafóricas, detecção de falha coletiva em tempo real, traçado de ruas, drawer de detalhes com telemetria e botões para traçar rota direta no app do Google Maps.
2. **Diagnóstico Especializado & Triagem no Poste:**
   - **Foco em Críticos & LOS (`CRITICAL`):** Isola pontos com atenuação severa ($\le -27\text{ dBm}$) ou sem sinal (LOS).
   - **Preventivo Temporal (`PREVENTIVE`):** Rastreia degradação óptica gradual ($\Delta \ge 1.5\text{ dB}$) para prevenir chamados antes do corte.
   - **Chips de Triagem Rápida:** Filtros instantâneos de 38px por status no poste (`Todos`, `LOS`, `Crítico`, `Alerta`, `Normal`).

### 2.4. Mapa Operacional FTTH (GIS de Campo)
Projetado como uma ferramenta tática de navegação e diagnóstico espacial:
- **Camadas de Mapa Alternáveis:** Google Maps Ruas (Roadmap), Google Maps Satélite / Híbrido, CartoDB Dark (Noturno) e CartoDB Light (Modo Sol).
- **Semáforo Físico de Marcadores:**
  - 🟢 **Verde:** Online com sinal saudável ($\ge -23\text{ dBm}$)
  - 🟡 **Amarelo:** Online com sinal atenuado ($-23.1\text{ a }-26.9\text{ dBm}$)
  - 🔴 **Vermelho:** Offline (LOS / DyingGasp) ou Sinal Crítico ($\le -27\text{ dBm}$ ou saturação)
  - ⚪ **Cinza:** Dados indisponíveis
- **Destaque Real da Malha Viária (GIS Avançado):** Ao selecionar uma rua, obtém a geometria real da via via OpenStreetMap (Overpass / Nominatim) e OSRM (Map-Matched Routing), renderizando curvas, esquinas e bifurcações reais com linha cartográfica de contraste. Caso o logradouro não possua geometria cadastrada, o sistema opera em Modo Pontual, destacando os clientes com auras e enquadramento suave — **sem jamais conectar clientes por linhas retas cortando quarteirões**.
- **Detecção de Falhas Coletivas:** Identifica concentrações de $\ge 3$ clientes sem sinal na mesma via pública ou que compartilham a mesma porta PON/CTO, orientando o técnico sobre rompimentos de cabo.
- **Gaveta de Detalhes (`ClientMapDrawer`):** Bottom sheet mobile com identificação completa, infraestrutura, telemetria G.984.2, botão de traçar rota no app do Google Maps e botão para calibrar a coordenada exata com o GPS do celular do técnico.
- **Geocodificação Persistente em Cache:** Cache local permanente (`localStorage`) e salvamento direto no banco de dados (`saveAnalysisToDb`) sem chamadas repetitivas de rede.

---

## 3. COMPONENTE CENTRAL: `OpticalPowerGauge` (PADRÃO ITU-T G.984.2)

O componente [OpticalPowerGauge.tsx](./src/components/noc/OpticalPowerGauge.tsx) foi totalmente refatorado com base nas normas internacionais de redes ópticas passivas (GPON Classe B+ e B+/C+):

### 3.1. Calibração Realista e Não-Invertida de Potência
- Valores de dBm são grandezas logarítmicas negativas: **quanto mais próximo de zero, maior a potência óptica**.
- **Limiares de Sensibilidade de Corte:**
  - `ONU_RX` (Downstream 1490nm): Corte em $-27.0\text{ dBm}$ (Sensibilidade nominal Classe B+: $-27\text{ a }-28\text{ dBm}$).
  - `OLT_RX` (Upstream 1310nm): Corte em $-28.0\text{ dBm}$.
- **Sobrecarga e Risco de Saturação:**
  - Se a potência recebida for superior a $-8.0\text{ dBm}$ (ex: $-6.0\text{ dBm}$), o componente aciona o alarme de **Sobrecarga / Saturação**, que pode queimar o fotodiodo da ONU.

### 3.2. Métrica Central: Margem Operacional em dB
Ao invés de exibir porcentagens genéricas, o medidor apresenta a **Margem Operacional até o Corte**:
- Exemplo 1: Leitura de $-23.8\text{ dBm}$ em `ONU_RX` $\longrightarrow$ **Margem: +3.2 dB corte**.
- Exemplo 2: Leitura de $-28.5\text{ dBm}$ em `ONU_RX` $\longrightarrow$ **Margem: -1.5 dB corte (Abaixo do Limiar)**.

### 3.3. Classificação Semafórica e Daltonismo
Para garantir acessibilidade universal (incluindo técnicos com daltonismo), todos os estados utilizam **Cor + Texto Explícito + Ícone com Forma Distinta**:
- $\text{RX} > -8.0\text{ dBm}$: `SATURAÇÃO` (Ícone `Zap`, Púrpura)
- $-8.0 \ge \text{RX} \ge -20.0\text{ dBm}$: `EXCELENTE` (Ícone `CheckCheck`, Verde Esmeralda)
- $-20.1 \ge \text{RX} \ge -23.0\text{ dBm}$: `SINAL NORMAL` (Ícone `Check`, Ciano)
- $-23.1 \ge \text{RX} \ge -26.9\text{ dBm}$: `ATENÇÃO` (Ícone `AlertTriangle`, Âmbar)
- $\le -27.0\text{ dBm}$: `CRÍTICO` (Ícone `AlertOctagon`, Vermelho)
- $0\text{ dBm}$ ou Offline: `SEM SINAL / LOS` (Ícone `WifiOff`, Cinza Ardósia)

### 3.4. Indicador de Frescor da Telemetria (`capturedAt`)
- O componente exibe a idade da medição para evitar que o técnico tome decisões de campo baseadas em dados defasados:
  - `< 15 min`: `verde/normal` ("há 8 min")
  - `15 a 60 min`: `amarelo/atenção` ("há 42 min")
  - `> 60 min ou dias`: `vermelho/destaque` ("há 3 horas", "ontem")

---

## 4. DESCOLISÃO SEMÂNTICA DE CORES

Nas versões anteriores, as cores âmbar e vermelho colidiam entre três conceitos distintos:
1. Nível de sinal (Atenção / Crítico)
2. Tier de cliente (Tier C âmbar / Tier D vermelho)
3. Status do equipamento (DYINGGASP âmbar / LINK LOSS vermelho)

### Regra Universal Adotada:
- **Verde, Âmbar e Vermelho pertencem EXCLUSIVAMENTE ao estado operacional e físico do enlace** (Saudável, Atenção, Degradação, Crítico, Rompimento).
- **Tiers de Clientes tornaram-se neutros e monocromáticos:**
  - Componente [TierBadge.tsx](./src/components/noc/StatusBadge.tsx): fundo escuro sólido `bg-slate-800 text-slate-100 border-slate-600 font-mono font-bold`.
- **DYINGGASP Estabilizado:**
  - Remoção de animações pulsantes contínuas para prevenir fadiga de alarme em telas com dezenas de ONUs caídas por falta de luz elétrica. Ícone `ZapOff` estático com badge âmbar contido.

---

## 5. ROTA `/callcenter` — OPERAÇÃO DE NOC, ATENDIMENTO & ENGENHARIA

A rota `/callcenter` é a estação de trabalho para operadores de call center, analistas de NOC e supervisores técnicos que utilizam telas desktop ou múltiplos monitores.

### 5.1. O Veredito Vem Primeiro (Decisão em 1 Segundo)
Quando o atendente atende o telefone e seleciona a porta PON do cliente, ele visualiza imediatamente no topo o **Banner de Veredito**:
- **🚨 Suspeita de Falha Massiva / Rompimento de Tronco:**
  - Acionado quando $\ge 25\%$ das ONUs da porta estão offline simultaneamente.
  - Instrução explícita ao operador: *"Informe ao assinante que já existe ocorrência coletiva em reparo na região. NÃO abra visita técnica individual de drop."*
- **⚠️ Degradação Óptica Coletiva:**
  - Acionado quando $\ge 25\%$ dos clientes apresentam atenuação severa. Indica conector de OLT sujo ou curvatura em splitter de 1º nível.
- **✓ PON Operacionalmente Saudável:**
  - Indica que a infraestrutura coletiva está estável ($> 85\%$ online). Qualquer reclamação do cliente é classificada como **problema pontual/isolado** (drop, conector interno, ONU ou energia local).

### 5.2. Presets de Tabela: "Atendimento" vs "Engenharia"
No componente [ClientTable.tsx](./src/components/noc/ClientTable.tsx), os operadores podem alternar com um clique:
- **Preset Atendimento:** Foco nas informações de contato e triagem rápida (ONU, Status, Nome do Cliente, PPPoE, Endereço e Sinal RX OLT).
- **Preset Engenharia:** Habilita colunas profundas de telemetria de fibra (TX ONU, Corrente de BIAS do laser em mA, Temperatura interna em °C e Serial do fabricante).

---

## 6. TABELA COMPARATIVA ATUALIZADA: `/tecnico` vs `/callcenter`

| Critério de Design | Rota `/tecnico` (Campo) | Rota `/callcenter` (NOC / Atendimento) |
| :--- | :--- | :--- |
| **Dispositivo Principal** | Smartphone (telas de 5.5" a 6.7") e Tablet | Desktop / Monitores Full HD / Ultrawide |
| **Ambiente de Luz** | Sol pleno (Modo Sol disponível) | Escritório / Sala de Controle interna |
| **Faixa de Status** | Tarja lateral grossa de 6px por cartão | Badges de tabela compactos |
| **Alvo de Toque Mínimo** | **42px a 48px** (confortável com luva) | 28px a 36px (alta densidade) |
| **Métrica Óptica** | Margem em dB até o corte + frescor de leitura | RX OLT, TX ONU, Bias e Temperatura |
| **Veredito de Falha** | Rompimento entre postes (*cable cut*) | Banner de Falha Massiva vs Chamado Isolado |
| **Preset de Tabela** | Visualização em cartões de imóveis | Seletor Atendimento / Engenharia |
| **Ações em 1 Toque** | Rota no Google Maps, Cópia PPPoE, WhatsApp | Migração em lote, Backup nuvem, Relatório |

---

## 7. DIRETRIZES DE ENGENHARIA E VALIDAÇÃO

Para manter a integridade arquitetural do Almanaque em novas versões:

1. **Escala Óptica Não-Invertida:**
   - Sempre utilize as funções centralizadas de classificação de [OpticalPowerGauge.tsx](./src/components/noc/OpticalPowerGauge.tsx) e [pon-analyzer.ts](./src/utils/pon-analyzer.ts).
2. **Preservação dos Tokens Semânticos:**
   - Utilize as variáveis CSS de status declaradas em [styles.css](./src/styles.css) (`--color-status-online`, `--color-status-warning`, etc.).
3. **Caminhos de Arquivos Relativos:**
   - Em documentações e referências internas de projeto, use sempre links markdown relativos (ex: `./src/routes/index.tsx`).
4. **Validação Obrigatória de Compilação:**
   - Execute sempre os comandos de checagem estática antes de submeter alterações:
     ```bash
     npx tsc --noEmit
     npm run build
     ```
