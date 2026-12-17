/**
 * Tempo de reação nos flicks: detecção do início do movimento e estatísticas (funções puras). Fontes em
 * docs/pesquisa.md (seção "Tempo de reação").
 */
import type { AlvoRegistro } from '../aim/types';
import { mediana } from '../core/numeros';

/** Parâmetros da detecção (decisões em docs/decisoes.md). */
export const CONFIG_REACAO = {
  /** velocidade mínima de aproximação do alvo que conta como reação, em graus/ms (15°/s) */
  velMinGraus: 0.015,
  /** abaixo disso é antecipação (chute), não reação */
  reacaoMinimaMs: 100,
} as const;

export interface Ponto {
  x: number;
  y: number;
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
