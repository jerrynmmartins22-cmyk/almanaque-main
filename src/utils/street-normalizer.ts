import type { ClientData } from "@/types/olt";

/**
 * Utilitário de Normalização e Clusterização Inteligente de Ruas para Técnicos FTTH
 *
 * Unifica variações cadastrais do ERP/TOPSAPP como:
 * - "Rua Vereador Sebastiao Lisboa"
 * - "Rua Vereador Sebastiao Lisboa de Andrade"
 * - "Rua Vereador Sebastiao Lisboa de Andrad" (truncado por limite de caracteres)
 * - "R. Ver. Sebastiao Lisboa" (abreviações de títulos e prefixos)
 *
 * Permite que clientes na mesma via física fiquem agrupados juntos, mantendo a
 * continuidade do posteamento e viabilizando o diagnóstico de degrau de atenuação real.
 */

// Prefixos comuns de logradouros brasileiros
export const PREFIX_MAP: Record<string, string> = {
  R: "Rua",
  "R.": "Rua",
  RUA: "Rua",
  AV: "Av.",
  "AV.": "Av.",
  AVENIDA: "Av.",
  TV: "Tv.",
  "TV.": "Tv.",
  TRAV: "Tv.",
  "TRAV.": "Tv.",
  TRAVESSA: "Tv.",
  AL: "Al.",
  "AL.": "Al.",
  ALAMEDA: "Al.",
  ROD: "Rod.",
  "ROD.": "Rod.",
  RODOVIA: "Rod.",
  ESTR: "Estrada",
  "ESTR.": "Estrada",
  ESTRADA: "Estrada",
  PCA: "Praça",
  "PCA.": "Praça",
  PÇA: "Praça",
  "PÇA.": "Praça",
  PRACA: "Praça",
  PRAÇA: "Praça",
  VIELA: "Viela",
  VL: "Vila",
  "VL.": "Vila",
  VILA: "Vila",
  COND: "Condomínio",
  "COND.": "Condomínio",
  CONDOMINIO: "Condomínio",
  CONDOMÍNIO: "Condomínio",
  PQ: "Parque",
  "PQ.": "Parque",
  PARQUE: "Parque",
  LOT: "Loteamento",
  "LOT.": "Loteamento",
  LOTEAMENTO: "Loteamento",
};

// Títulos e honoríficos comuns em logradouros no Brasil
export const TITLE_MAP: Record<string, string> = {
  VER: "VEREADOR",
  "VER.": "VEREADOR",
  VEREADOR: "VEREADOR",
  VERA: "VEREADORA",
  "VERA.": "VEREADORA",
  VEREADORA: "VEREADORA",
  DR: "DOUTOR",
  "DR.": "DOUTOR",
  DOUTOR: "DOUTOR",
  DRA: "DOUTORA",
  "DRA.": "DOUTORA",
  DOUTORA: "DOUTORA",
  PROF: "PROFESSOR",
  "PROF.": "PROFESSOR",
  PROFESSOR: "PROFESSOR",
  PROFA: "PROFESSORA",
  "PROFA.": "PROFESSORA",
  PROFESSORA: "PROFESSORA",
  PREF: "PREFEITO",
  "PREF.": "PREFEITO",
  PREFEITO: "PREFEITO",
  CEL: "CORONEL",
  "CEL.": "CORONEL",
  CORONEL: "CORONEL",
  GEN: "GENERAL",
  "GEN.": "GENERAL",
  GAL: "GENERAL",
  "GAL.": "GENERAL",
  GENERAL: "GENERAL",
  MAL: "MARECHAL",
  "MAL.": "MARECHAL",
  MARECHAL: "MARECHAL",
  DEP: "DEPUTADO",
  "DEP.": "DEPUTADO",
  DEPUTADO: "DEPUTADO",
  GOV: "GOVERNADOR",
  "GOV.": "GOVERNADOR",
  GOVERNADOR: "GOVERNADOR",
  SGT: "SARGENTO",
  "SGT.": "SARGENTO",
  SARGENTO: "SARGENTO",
  CAP: "CAPITAO",
  "CAP.": "CAPITAO",
  CAPITAO: "CAPITAO",
  CAPITÃO: "CAPITAO",
  TEN: "TENENTE",
  "TEN.": "TENENTE",
  TENENTE: "TENENTE",
  MAJ: "MAJOR",
  "MAJ.": "MAJOR",
  MAJOR: "MAJOR",
  COM: "COMENDADOR",
  "COM.": "COMENDADOR",
  COMENDADOR: "COMENDADOR",
  PE: "PADRE",
  "PE.": "PADRE",
  PADRE: "PADRE",
  DOM: "DOM",
  D: "DOM",
  "D.": "DOM",
  STA: "SANTA",
  "STA.": "SANTA",
  SANTA: "SANTA",
  STO: "SANTO",
  "STO.": "SANTO",
  SANTO: "SANTO",
  SAO: "SAO",
  SÃO: "SAO",
  S: "SAO",
  "S.": "SAO",
  ENG: "ENGENHEIRO",
  "ENG.": "ENGENHEIRO",
  ENGENHEIRO: "ENGENHEIRO",
  ARQ: "ARQUITETO",
  "ARQ.": "ARQUITETO",
  ARQUITETO: "ARQUITETO",
  MIN: "MINISTRO",
  "MIN.": "MINISTRO",
  MINISTRO: "MINISTRO",
  DES: "DESEMBARGADOR",
  "DES.": "DESEMBARGADOR",
  DESEMBARGADOR: "DESEMBARGADOR",
  PRES: "PRESIDENTE",
  "PRES.": "PRESIDENTE",
  PRESIDENTE: "PRESIDENTE",
};

// Normalização de números ordinais/extenso comuns em ruas
export const NUMBER_WORDS_MAP: Record<string, string> = {
  PRIMEIRO: "1",
  "1O": "1",
  "1A": "1",
  SEGUNDO: "2",
  "2O": "2",
  "2A": "2",
  TERCEIRO: "3",
  "3O": "3",
  "3A": "3",
  QUARTO: "4",
  QUINTO: "5",
  SEXTO: "6",
  SETIMO: "7",
  SÉTIMO: "7",
  SETE: "7",
  OITAVO: "8",
  OITO: "8",
  NONO: "9",
  NOVE: "9",
  DECIMO: "10",
  DÉCIMO: "10",
  DEZ: "10",
  QUINZE: "15",
  XV: "15",
  VINTE: "20",
  XX: "20",
};

// Preposições e artigos que não adicionam valor semântico discriminante
const STOP_WORDS = new Set([
  "DE",
  "DA",
  "DO",
  "DAS",
  "DOS",
  "E",
  "EM",
  "NA",
  "NO",
  "NAS",
  "NOS",
  "COM",
  "PARA",
  "A",
  "O",
  "AS",
  "OS",
]);

// Palavras que devem permanecer minúsculas no formatStreetForDisplay
const LOWERCASE_WORDS = new Set([
  "de",
  "da",
  "do",
  "das",
  "dos",
  "e",
  "em",
  "na",
  "no",
  "nas",
  "nos",
  "com",
]);

/**
 * Remove acentos e caracteres especiais para comparação canônica
 */
export function removeAccents(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ç/gi, "c");
}

/**
 * Tokeniza uma rua separando prefixo e tokens semânticos significativos
 */
export function tokenizeStreet(rawStreet: string): {
  prefix: string;
  rawPrefix: string;
  tokens: string[];
  cleanText: string;
} {
  if (!rawStreet) {
    return { prefix: "", rawPrefix: "", tokens: [], cleanText: "" };
  }

  const clean = removeAccents(rawStreet.toUpperCase())
    .replace(/[^A-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const parts = clean.split(" ").filter(Boolean);
  if (parts.length === 0) {
    return { prefix: "", rawPrefix: "", tokens: [], cleanText: "" };
  }

  let prefix = "";
  let rawPrefix = "";
  let startIndex = 0;

  const first = parts[0];
  if (PREFIX_MAP[first]) {
    prefix = PREFIX_MAP[first];
    rawPrefix = first;
    startIndex = 1;
  }

  const tokens: string[] = [];
  for (let i = startIndex; i < parts.length; i++) {
    const p = parts[i];
    if (STOP_WORDS.has(p)) continue;
    const normalizedWord = TITLE_MAP[p] || NUMBER_WORDS_MAP[p] || p;
    tokens.push(normalizedWord);
  }

  return { prefix, rawPrefix, tokens, cleanText: clean };
}

/**
 * Compara dois tokens considerando correspondência exata, prefixo truncado (ex: ANDRAD vs ANDRADE)
 * ou pequenas distâncias de edição.
 */
export function tokensMatch(t1: string, t2: string): boolean {
  if (t1 === t2) return true;

  const minLen = Math.min(t1.length, t2.length);
  const maxLen = Math.max(t1.length, t2.length);

  // Truncamento cadastral (ex: "ANDRAD" vs "ANDRADE", "SILV" vs "SILVA")
  if (minLen >= 4 && (t1.startsWith(t2) || t2.startsWith(t1))) {
    if (minLen / maxLen >= 0.7) {
      return true;
    }
  }

  // Tolerância a pequenas digitações erradas em palavras longas (>= 5 letras)
  if (minLen >= 5 && Math.abs(t1.length - t2.length) <= 1) {
    let diffs = 0;
    for (let i = 0, j = 0; i < t1.length && j < t2.length; ) {
      if (t1[i] !== t2[j]) {
        diffs++;
        if (diffs > 1) return false;
        if (t1.length > t2.length) i++;
        else if (t2.length > t1.length) j++;
        else {
          i++;
          j++;
        }
      } else {
        i++;
        j++;
      }
    }
    return true;
  }

  return false;
}

/**
 * Determina se duas listas de tokens de ruas representam a mesma via física.
 */
export function areStreetTokensEquivalent(
  tokensA: string[],
  tokensB: string[],
  prefixA = "",
  prefixB = "",
): boolean {
  if (tokensA.length === 0 || tokensB.length === 0) return false;

  // Se ambos têm prefixo explicitamente divergente (ex: Rodovia vs Rua), não misturar
  if (prefixA && prefixB && prefixA !== prefixB) {
    const isRodoviaA = prefixA.startsWith("Rod");
    const isRodoviaB = prefixB.startsWith("Rod");
    if (isRodoviaA !== isRodoviaB) return false;
  }

  const [shorter, longer] =
    tokensA.length <= tokensB.length ? [tokensA, tokensB] : [tokensB, tokensA];

  // Caso 1: Rua de palavra única (ex: "Rua Amazonas", "Rua 1", "Rua A")
  if (shorter.length === 1) {
    return longer.length === 1 && tokensMatch(shorter[0], longer[0]);
  }

  // Caso 2: Correspondência direta de sequência inicial (ex: "Ver Sebastiao Lisboa" vs "Vereador Sebastiao Lisboa de Andrade")
  let prefixMatch = true;
  for (let i = 0; i < shorter.length; i++) {
    if (!tokensMatch(shorter[i], longer[i])) {
      prefixMatch = false;
      break;
    }
  }
  if (prefixMatch) return true;

  // Caso 3: Subsequência com omissão de título ou sobrenome inicial
  // (ex: "Sebastiao Lisboa" vs "Vereador Sebastiao Lisboa de Andrade")
  let j = 0;
  let matches = 0;
  for (let i = 0; i < shorter.length; i++) {
    while (j < longer.length && !tokensMatch(shorter[i], longer[j])) {
      j++;
    }
    if (j < longer.length) {
      matches++;
      j++;
    }
  }

  // Para validar como mesma rua por subsequência:
  // Precisa cobrir 100% dos tokens da versão mais curta e ter pelo menos 2 tokens significativos
  if (matches >= 2 && matches === shorter.length) {
    return true;
  }

  return false;
}

/**
 * Compara dois nomes brutos de ruas e retorna se são equivalentes
 */
export function areStreetsEquivalent(streetA: string, streetB: string): boolean {
  if (!streetA || !streetB) return false;
  if (streetA.trim().toUpperCase() === streetB.trim().toUpperCase()) return true;

  const tA = tokenizeStreet(streetA);
  const tB = tokenizeStreet(streetB);
  return areStreetTokensEquivalent(tA.tokens, tB.tokens, tA.prefix, tB.prefix);
}

/**
 * Avalia qual representação de rua é mais completa, de maior qualidade e melhor para exibição
 */
export function isMoreCompleteStreet(
  candDisplay: string,
  candTokens: string[],
  currDisplay: string,
  currTokens: string[],
): boolean {
  // 1. Maior número de tokens significativos
  if (candTokens.length > currTokens.length) return true;
  if (candTokens.length < currTokens.length) return false;

  // 2. Soma do comprimento dos tokens (prefere palavras completas sobre palavras truncadas, ex: ANDRADE > ANDRAD)
  const candLen = candTokens.reduce((acc, t) => acc + t.length, 0);
  const currLen = currTokens.reduce((acc, t) => acc + t.length, 0);
  if (candLen > currLen) return true;
  if (candLen < currLen) return false;

  // 3. Comprimento do texto de exibição
  if (candDisplay.length > currDisplay.length) return true;
  if (candDisplay.length < currDisplay.length) return false;

  // 4. Preferência por versões com acentuação correta
  const hasAccents = (s: string) => /[áàãâéêíóôõúç]/i.test(s);
  if (hasAccents(candDisplay) && !hasAccents(currDisplay)) return true;

  return false;
}

/**
 * Interface de cluster de rua unificada
 */
export interface StreetCluster<T = unknown> {
  canonicalKey: string;
  displayStreet: string;
  rawVariants: string[];
  tokens: string[];
  prefix: string;
  items: T[];
}

/**
 * Clusteriza itens por rua de forma gulosa e tolerante a variações cadastrais e truncamento
 */
export function clusterItemsByStreet<T>(
  items: T[],
  getStreet: (item: T) => string | undefined,
): StreetCluster<T>[] {
  const clusters: StreetCluster<T>[] = [];

  for (const item of items) {
    const rawStreet = (getStreet(item) || "").trim();

    if (!rawStreet) {
      let unassigned = clusters.find((c) => c.canonicalKey === "SEM_ENDERECO");
      if (!unassigned) {
        unassigned = {
          canonicalKey: "SEM_ENDERECO",
          displayStreet: "Endereço Não Identificado",
          rawVariants: [],
          tokens: [],
          prefix: "",
          items: [],
        };
        clusters.push(unassigned);
      }
      unassigned.items.push(item);
      continue;
    }

    const { prefix, tokens } = tokenizeStreet(rawStreet);
    const displayStreet = formatStreetForDisplay(rawStreet);
    const canonicalKey = getCanonicalStreetKey(rawStreet);

    // Busca o melhor cluster existente
    let matchedCluster: StreetCluster<T> | null = null;

    for (const cluster of clusters) {
      if (cluster.canonicalKey === "SEM_ENDERECO") continue;

      if (areStreetTokensEquivalent(tokens, cluster.tokens, prefix, cluster.prefix)) {
        matchedCluster = cluster;
        break;
      }
    }

    if (matchedCluster) {
      matchedCluster.items.push(item);
      if (!matchedCluster.rawVariants.includes(rawStreet)) {
        matchedCluster.rawVariants.push(rawStreet);
      }

      // Se a nova representação de rua for mais rica/completa, adota para o grupo todo
      if (
        isMoreCompleteStreet(
          displayStreet,
          tokens,
          matchedCluster.displayStreet,
          matchedCluster.tokens,
        )
      ) {
        matchedCluster.displayStreet = displayStreet;
        matchedCluster.tokens = tokens;
        matchedCluster.canonicalKey = canonicalKey;
        if (prefix) matchedCluster.prefix = prefix;
      }
    } else {
      clusters.push({
        canonicalKey,
        displayStreet,
        rawVariants: [rawStreet],
        tokens,
        prefix,
        items: [item],
      });
    }
  }

  return clusters;
}

/**
 * Retorna uma chave canônica única para agrupamento
 * Exemplo: "R. São Paulo, 12" e "Rua Sao Paulo" geram "RUA SAO PAULO"
 */
export function getCanonicalStreetKey(rawStreet: string): string {
  if (!rawStreet) return "ENDERECO NAO IDENTIFICADO";

  const clean = removeAccents(rawStreet.toUpperCase().trim())
    .replace(/[.,;:_/\\#-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const parts = clean.split(" ");
  if (parts.length === 0) return "ENDERECO NAO IDENTIFICADO";

  const first = parts[0];
  if (PREFIX_MAP[first]) {
    parts[0] = PREFIX_MAP[first].toUpperCase().replace(".", "");
  }

  return parts.join(" ");
}

/**
 * Normaliza e formata o nome da rua para exibição limpa no app do técnico
 * Exemplo: "RUA SAO PAULO" -> "Rua São Paulo"
 */
export function formatStreetForDisplay(rawStreet: string): string {
  if (!rawStreet || !rawStreet.trim()) return "Endereço Não Identificado";

  const clean = rawStreet.trim().replace(/\s+/g, " ").replace(/[;,]/g, " ");

  const parts = clean.split(" ");
  if (parts.length === 0) return rawStreet;

  // Normaliza o prefixo
  const firstWordUpper = parts[0].toUpperCase().replace(".", "");
  const standardPrefix = PREFIX_MAP[firstWordUpper] || PREFIX_MAP[parts[0].toUpperCase()];

  let startIndex = 0;
  let formattedPrefix = "";

  if (standardPrefix) {
    formattedPrefix = standardPrefix;
    startIndex = 1;
  }

  // Capitaliza o restante das palavras
  const rest = parts.slice(startIndex).map((w, idx) => {
    const lower = w.toLowerCase();
    if (idx > 0 && LOWERCASE_WORDS.has(lower)) {
      return lower;
    }
    // Preserva siglas em maiúsculas (ex: BR, SP, RJ, SN)
    if (w.length <= 3 && w === w.toUpperCase() && !LOWERCASE_WORDS.has(lower)) {
      return w;
    }
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  });

  if (formattedPrefix) {
    return `${formattedPrefix} ${rest.join(" ")}`.trim();
  }

  return rest.join(" ").trim();
}

/**
 * Interface de Ponto de Endereço Físico (Casa vs Edifício/Condomínio)
 */
export interface AddressPoint {
  pointId: string;
  baseNumber: string;
  displayNumber: string;
  isBuilding: boolean;
  clients: ClientData[];
  avgRx: number;
  minRx: number;
  maxRx: number;
  rxSpread: number;
  criticalCount: number;
  warningCount: number;
  goodCount: number;
  offlineCount: number;
  buildingStatus?: "HEALTHY" | "PARTIAL_DEFECT" | "BUILDING_FAILURE" | "ALL_OFFLINE";
  buildingDiagnostic?: {
    title: string;
    description: string;
    action: string;
    severity: "ok" | "warning" | "critical";
  };
}

/**
 * Extrai o número predial base e eventual complemento
 * Ex: "13" -> base "13", "13 A" -> base "13", "13 APTO 101" -> base "13"
 */
export function extractBaseNumber(rawNumber: string): { baseNumber: string; complement: string } {
  if (!rawNumber) return { baseNumber: "S/N", complement: "" };
  const clean = rawNumber.trim().replace(/^N[º°.\s]*/i, "");
  if (!clean || /^(SN|S\/N|0)$/i.test(clean)) {
    return { baseNumber: "S/N", complement: "" };
  }

  const match = clean.match(/^(\d+)(.*)$/);
  if (match) {
    const base = match[1];
    const comp = match[2].trim().replace(/^[-/,\s]+/, "");
    return { baseNumber: base, complement: comp };
  }

  return { baseNumber: clean.toUpperCase(), complement: "" };
}

/**
 * Agrupa clientes da mesma rua física em pontos de endereço (Casas vs Prédios/Condomínios)
 * Detecta automaticamente edifícios quando um mesmo número predial se repete para múltiplos assinantes.
 */
export function groupClientsByAddressPoint(clients: ClientData[]): AddressPoint[] {
  if (!clients || clients.length === 0) return [];

  const map = new Map<
    string,
    { baseNumber: string; displayNumber: string; isSn: boolean; clients: ClientData[] }
  >();

  clients.forEach((c) => {
    const { baseNumber } = extractBaseNumber(c.number || "");
    const isSn = baseNumber === "S/N";
    // Clientes sem número (S/N) não são unificados em um prédio a menos que tenham ID próprio
    const key = isSn ? `SN_${c.id || Math.random()}` : baseNumber;

    if (!map.has(key)) {
      map.set(key, {
        baseNumber,
        displayNumber: baseNumber !== "S/N" ? baseNumber : c.number || "S/N",
        isSn,
        clients: [],
      });
    }
    map.get(key)!.clients.push(c);
  });

  const points: AddressPoint[] = [];

  for (const [key, group] of map.entries()) {
    const isBuilding = !group.isSn && group.clients.length >= 2;
    const list = group.clients;

    const validRx = list
      .map((c) => c.onuRxPower || c.oltReceivePower || 0)
      .filter((rx) => rx !== 0);

    const avgRx = validRx.length > 0 ? validRx.reduce((a, b) => a + b, 0) / validRx.length : 0;
    const minRx = validRx.length > 0 ? Math.min(...validRx) : 0;
    const maxRx = validRx.length > 0 ? Math.max(...validRx) : 0;
    const rxSpread = validRx.length > 0 ? maxRx - minRx : 0;

    const criticalCount = list.filter((c) => {
      const rx = c.onuRxPower || c.oltReceivePower || 0;
      return rx !== 0 && rx < -26.9;
    }).length;

    const warningCount = list.filter((c) => {
      const rx = c.onuRxPower || c.oltReceivePower || 0;
      return rx !== 0 && rx >= -26.9 && rx < -23;
    }).length;

    const goodCount = list.filter((c) => {
      const rx = c.onuRxPower || c.oltReceivePower || 0;
      return rx !== 0 && rx >= -23;
    }).length;

    const offlineCount = list.filter(
      (c) => c.status !== "ON LINE" || (c.onuRxPower === 0 && c.oltReceivePower === 0),
    ).length;

    let buildingStatus: AddressPoint["buildingStatus"] = undefined;
    let buildingDiagnostic: AddressPoint["buildingDiagnostic"] = undefined;

    if (isBuilding) {
      const total = list.length;
      if (offlineCount === total) {
        buildingStatus = "ALL_OFFLINE";
        buildingDiagnostic = {
          title: `Todos os ${total} aptos sem sinal (LOS)`,
          description: `Nenhum cliente do condomínio nº ${group.displayNumber} está recebendo sinal óptico. Suspeita de corte/rompimento no cabo drop que alimenta o prédio ou na porta da CTO externa.`,
          action:
            "Subir no poste externo e verificar o cabo drop de alimentação que entra no condomínio.",
          severity: "critical",
        };
      } else if (criticalCount + offlineCount === total) {
        buildingStatus = "BUILDING_FAILURE";
        buildingDiagnostic = {
          title: `Alimentação geral do condomínio com atenuação severa`,
          description: `Todos os ${total} apartamentos do prédio nº ${group.displayNumber} apresentam sinal crítico (< -27 dBm) ou queda.`,
          action:
            "Verificar a caixa geral de emenda interna do prédio (CDO/TAR) ou conector na CTO externa.",
          severity: "critical",
        };
      } else if (criticalCount > 0 || offlineCount > 0) {
        const goodRxList = validRx.filter((r) => r >= -26.9);
        const avgGood =
          goodRxList.length > 0 ? goodRxList.reduce((a, b) => a + b, 0) / goodRxList.length : avgRx;
        buildingStatus = "PARTIAL_DEFECT";
        buildingDiagnostic = {
          title: `Prumada OK · Atenuação interna de apartamento`,
          description: `No prédio nº ${group.displayNumber}, há apartamentos funcionando perfeitamente (sinal de ${avgGood.toFixed(1)} dBm) e ${criticalCount + offlineCount} com defeito. A luz chega forte ao prédio; a falha é interna ao apartamento atenuado.`,
          action:
            "Não mexer no poste da rua! Verificar a caixa de distribuição do andar (shaft) ou cabo interno e conector do apartamento com problema.",
          severity: "warning",
        };
      } else {
        buildingStatus = "HEALTHY";
        buildingDiagnostic = {
          title: `Condomínio Saudável (${total} apartamentos)`,
          description: `Todos os ${total} apartamentos do condomínio estão com potência óptica estabilizada (média: ${avgRx.toFixed(1)} dBm).`,
          action: "Nenhuma ação necessária na estrutura deste prédio.",
          severity: "ok",
        };
      }
    }

    points.push({
      pointId: key,
      baseNumber: group.baseNumber,
      displayNumber: group.displayNumber,
      isBuilding,
      clients: list,
      avgRx,
      minRx,
      maxRx,
      rxSpread,
      criticalCount,
      warningCount,
      goodCount,
      offlineCount,
      buildingStatus,
      buildingDiagnostic,
    });
  }

  // Ordenar pontos prediais pelo número crescente (acompanha o traçado da rua)
  points.sort((a, b) => {
    const numA = parseInt(a.baseNumber) || 0;
    const numB = parseInt(b.baseNumber) || 0;
    if (numA !== numB) return numA - numB;
    return a.displayNumber.localeCompare(b.displayNumber);
  });

  return points;
}
