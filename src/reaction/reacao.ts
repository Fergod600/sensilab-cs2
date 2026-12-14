/**
 * Tempo de reação: funções puras (sorteio, detecção do início do movimento, estatísticas), usadas na aba Reação e
 * nos flicks do teste de sensibilidade. Referências e fontes em docs/pesquisa.md (seção "Tempo de reação").
 */
import type { AlvoRegistro } from '../aim/types';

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
  /** velocidade mínima de aproximação que conta como reação, na aba Reação (px/ms) */
  velMinPx: 0.1,
  /** o mesmo para o teste de sensibilidade, em graus/ms (15°/s) */
  velMinGraus: 0.015,
  /** abaixo disso é antecipação (chute), não reação */
  reacaoMinimaMs: 100,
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

export type SemReacao = 'antecipou' | 'sem-movimento';

export interface ResultadoReacao {
  reacaoMs: number | null;
  motivo?: SemReacao;
}

/** Janela usada para calcular a velocidade (ms). */
const JANELA_MS = 16;
/** Antes disso nenhuma pessoa reage: serve para medir o movimento que já existia (ms). */
const BASE_MS = 90;

/**
 * Tempo de reação com o mouse parado OU em movimento.
 *
 * Mede a velocidade de aproximação do alvo (quanto a distância até ele diminui por ms). Nos primeiros 90 ms depois
 * de o alvo aparecer ninguém consegue reagir, então essa velocidade é o "movimento que já existia". A reação é o
 * primeiro momento em que a aproximação passa desse valor por uma margem clara:
 * max(velMin, 25% do ganho até o pico). Com o mouse parado, isso é simplesmente o início do movimento.
 *
 * @param pontos posições (inclua a última posição antes do alvo aparecer, se houver)
 * @param tAparece instante em que o alvo apareceu
 * @param alvo posição do alvo (px, ou graus yaw/pitch)
 * @param tFim até quando olhar (ex.: o clique de acerto)
 * @param velMin velocidade mínima de aproximação que conta (mesma unidade de `alvo` por ms)
 */
export function detectarReacao(
  pontos: readonly Movimento[],
  tAparece: number,
  alvo: Ponto,
  tFim: number,
  velMin: number,
): ResultadoReacao {
  const pts = pontos.filter((p) => p.t <= tFim);
  if (pts.length < 2) return { reacaoMs: null, motivo: 'sem-movimento' };
  const dist = (p: Movimento): number => Math.hypot(p.x - alvo.x, p.y - alvo.y);

  // velocidade de aproximação de cada ponto, sobre uma janela de ~16 ms
  const vel: { i: number; t: number; v: number }[] = [];
  let j = 0;
  for (let i = 1; i < pts.length; i++) {
    const pi = pts[i]!;
    while (j + 1 < i && pts[j + 1]!.t <= pi.t - JANELA_MS) j++;
    const pj = pts[j]!;
    const dt = pi.t - pj.t;
    if (dt <= 0) continue;
    vel.push({ i, t: pi.t, v: (dist(pj) - dist(pi)) / dt });
  }

  const base = vel.filter((x) => x.t >= tAparece && x.t <= tAparece + BASE_MS).map((x) => x.v);
  const v0 = base.length ? mediana(base) : 0;
  const depois = vel.filter((x) => x.t >= tAparece);
  const pico = Math.max(-Infinity, ...depois.map((x) => x.v));
  if (!depois.length || pico - v0 < velMin) return { reacaoMs: null, motivo: 'sem-movimento' };
  const limiar = v0 + Math.max(velMin, 0.25 * (pico - v0));
  const achado = depois.find((x) => x.v >= limiar && x.t > tAparece + BASE_MS * 0.5);
  if (!achado) return { reacaoMs: null, motivo: 'sem-movimento' };
  // volta ponto a ponto até onde a aproximação começou a subir (velocidade entre pontos vizinhos)
  const passo = (k: number): number => (dist(pts[k - 1]!) - dist(pts[k]!)) / Math.max(1e-6, pts[k]!.t - pts[k - 1]!.t);
  const meio = v0 + 0.5 * (limiar - v0);
  let k = achado.i;
  while (k > 1 && pts[k - 1]!.t > tAparece && passo(k - 1) > meio) k--;
  const r = Math.max(pts[k - 1]!.t, tAparece) - tAparece;
  if (r < CONFIG_REACAO.reacaoMinimaMs) return { reacaoMs: null, motivo: 'antecipou' };
  return { reacaoMs: r };
}

function mediana(v: readonly number[]): number {
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2;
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

/**
 * Reação nos flicks do teste de sensibilidade: do alvo aparecer até a mira começar a ir em direção a ele.
 * Usa as amostras de yaw/pitch (graus) de cada alvo. Alvos sem medida válida são ignorados.
 */
export function reacoesDosFlicks(alvos: readonly AlvoRegistro[]): number[] {
  const r: number[] = [];
  for (const a of alvos) {
    if (a.tipo !== 'flick' || a.tAcerto === undefined) continue;
    const pts = a.amostras.map((m) => ({ t: m.t, x: m.yaw, y: m.pitch }));
    const res = detectarReacao(pts, a.tInicio, { x: a.yaw, y: a.pitch }, a.tAcerto, CONFIG_REACAO.velMinGraus);
    if (res.reacaoMs !== null) r.push(res.reacaoMs);
  }
  return r;
}
