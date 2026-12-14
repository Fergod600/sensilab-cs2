/**
 * Teste de tempo de reação: funções puras (sorteio, detecção do início do movimento, estatísticas).
 * Referências e fontes em docs/pesquisa.md (seção "Tempo de reação").
 */

/** Valores de referência publicados. Não são metas oficiais, só comparação. */
export const REFERENCIAS = {
  /** Human Benchmark, teste de reação simples: mediana e média (inclui a latência do monitor/mouse de quem testou). */
  reacaoMedianaMs: 273,
  reacaoMediaMs: 284,
  /** Human Benchmark, Aim Trainer (tempo médio por alvo, mediana dos usuários). Fonte secundária (Insider Gaming). */
  aimTrainerMedianaMs: 400,
  /** Univ. de Sheffield: jogadores semi/profissionais de CS foram ~89 ms mais rápidos que iniciantes (tarefa de escolha). */
  vantagemExpertsMs: 88.94,
} as const;

/** Parâmetros do teste (decisões em docs/decisoes.md). */
export const CONFIG_REACAO = {
  totalAlvos: 20,
  raioPx: 26,
  /** espera aleatória antes de cada alvo, para não dar para antecipar o ritmo */
  atrasoMinMs: 400,
  atrasoMaxMs: 1400,
  /** deslocamento acumulado que conta como "começou a mover" */
  limiarMovimentoPx: 3,
  /** abaixo disso é antecipação (chute), não reação */
  reacaoMinimaMs: 100,
  /** se o mouse se mexeu neste intervalo antes do alvo aparecer, não dá para medir a reação daquele alvo */
  quietoAntesMs: 100,
  margemPx: 12,
} as const;

export type Rng = () => number;

/** mulberry32: gerador simples e determinístico (permite testar o sorteio). */
export function criarRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sortearAtraso(rng: Rng, min: number = CONFIG_REACAO.atrasoMinMs, max: number = CONFIG_REACAO.atrasoMaxMs): number {
  return min + rng() * (max - min);
}

export interface Ponto {
  x: number;
  y: number;
}

/**
 * Posição aleatória dentro da área, longe o bastante do alvo anterior para exigir um movimento de verdade.
 * Distância mínima = max(4 raios, 25% do menor lado).
 */
export function sortearPosicao(
  rng: Rng,
  largura: number,
  altura: number,
  anterior: Ponto | null,
  raio: number = CONFIG_REACAO.raioPx,
  margem: number = CONFIG_REACAO.margemPx,
): Ponto {
  const borda = raio + margem;
  const w = Math.max(0, largura - 2 * borda);
  const h = Math.max(0, altura - 2 * borda);
  const distMin = Math.max(4 * raio, 0.25 * Math.min(largura, altura));
  let melhor: Ponto = { x: borda + rng() * w, y: borda + rng() * h };
  if (!anterior) return melhor;
  let melhorD = Math.hypot(melhor.x - anterior.x, melhor.y - anterior.y);
  for (let i = 0; i < 30 && melhorD < distMin; i++) {
    const p = { x: borda + rng() * w, y: borda + rng() * h };
    const d = Math.hypot(p.x - anterior.x, p.y - anterior.y);
    if (d > melhorD) {
      melhor = p;
      melhorD = d;
    }
  }
  return melhor;
}

export interface Movimento {
  /** timestamp (ms, mesmo relógio de performance.now) */
  t: number;
  x: number;
  y: number;
}

export type SemReacao = 'movendo' | 'antecipou' | 'sem-movimento';

export interface ResultadoReacao {
  reacaoMs: number | null;
  motivo?: SemReacao;
}

/**
 * Tempo de reação = do alvo aparecer até o mouse começar a se mover em direção a ele
 * (primeiro ponto em que o deslocamento acumulado passa do limiar).
 */
export function detectarReacao(
  movimentos: readonly Movimento[],
  tAparece: number,
  ultimoMovimentoAntes: number | null,
  limiar: number = CONFIG_REACAO.limiarMovimentoPx,
): ResultadoReacao {
  if (ultimoMovimentoAntes !== null && tAparece - ultimoMovimentoAntes < CONFIG_REACAO.quietoAntesMs) {
    return { reacaoMs: null, motivo: 'movendo' };
  }
  const depois = movimentos.filter((m) => m.t >= tAparece);
  const origem = depois[0];
  if (!origem) return { reacaoMs: null, motivo: 'sem-movimento' };
  for (const m of depois) {
    if (Math.hypot(m.x - origem.x, m.y - origem.y) >= limiar) {
      const r = m.t - tAparece;
      if (r < CONFIG_REACAO.reacaoMinimaMs) return { reacaoMs: null, motivo: 'antecipou' };
      return { reacaoMs: r };
    }
  }
  return { reacaoMs: null, motivo: 'sem-movimento' };
}

export interface Estatisticas {
  n: number;
  media: number;
  mediana: number;
  melhor: number;
  pior: number;
  /** desvio-padrão amostral */
  desvio: number;
}

export function estatisticas(valores: readonly number[]): Estatisticas | null {
  const v = valores.filter((x) => Number.isFinite(x));
  if (!v.length) return null;
  const ord = [...v].sort((a, b) => a - b);
  const n = ord.length;
  const media = ord.reduce((s, x) => s + x, 0) / n;
  const meio = Math.floor(n / 2);
  const mediana = n % 2 ? ord[meio]! : (ord[meio - 1]! + ord[meio]!) / 2;
  const desvio = n > 1 ? Math.sqrt(ord.reduce((s, x) => s + (x - media) ** 2, 0) / (n - 1)) : 0;
  return { n, media, mediana, melhor: ord[0]!, pior: ord[n - 1]!, desvio };
}

export interface Comparacao {
  /** positivo = mais lento que a referência */
  diffMs: number;
  diffPct: number;
  texto: string;
}

export function comparar(valorMs: number, referenciaMs: number): Comparacao {
  const diffMs = valorMs - referenciaMs;
  const diffPct = diffMs / referenciaMs;
  const abs = Math.round(Math.abs(diffMs));
  const texto =
    abs < 5
      ? 'praticamente igual à referência'
      : diffMs < 0
        ? `${abs} ms mais rápido que a referência`
        : `${abs} ms mais lento que a referência`;
  return { diffMs, diffPct, texto };
}

export interface Tentativa {
  indice: number;
  x: number;
  y: number;
  atrasoMs: number;
  reacaoMs: number | null;
  motivoSemReacao?: SemReacao;
  /** do alvo aparecer até o clique certo */
  cliqueMs: number;
  /** cliques fora do alvo enquanto ele estava na tela */
  cliquesFora: number;
}

export interface ResumoReacao {
  reacao: Estatisticas | null;
  clique: Estatisticas | null;
  cliquesFora: number;
  antecipacoes: number;
  /** alvos em que não deu para medir a reação */
  semReacao: number;
}

export function resumir(tentativas: readonly Tentativa[], antecipacoes: number): ResumoReacao {
  const reacoes = tentativas.map((t) => t.reacaoMs).filter((r): r is number => r !== null);
  return {
    reacao: estatisticas(reacoes),
    clique: estatisticas(tentativas.map((t) => t.cliqueMs)),
    cliquesFora: tentativas.reduce((s, t) => s + t.cliquesFora, 0),
    antecipacoes,
    semReacao: tentativas.length - reacoes.length,
  };
}
