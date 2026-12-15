/**
 * Curva pessoal: junta os alvos de todos os testes recentes do jogador (rápidos e precisos) e ajusta o desempenho
 * em função do cm/360. É o método do estudo da NVIDIA (Boudaoud et al.) aplicado a uma pessoa: medir o desempenho
 * em vários ganhos e achar onde ele é máximo, em vez de inferir o ótimo pelos sinais de uma rodada só.
 *
 * Modelo, por alvo acertado (sem o aquecimento):
 *
 *   ln(pontos) = b0 + b1·x + b2·x² + b3·micro,   x = log2(cm/360)
 *
 * - pontos = `pontosComparacao` (throughput de Fitts sem a reação × penalidade dos cliques fora daquele alvo);
 * - parábola em log, como a curva em U/L dos estudos (NVIDIA, Casiez, Lin);
 * - `micro` separa o nível dos alvos pequenos e curtos (rendem diferente dos flicks em qualquer sensi).
 *
 * Nas gravações reais de um jogador (9 rodadas, 26,6–59,7 cm, 102 alvos) o pico ficou em ~38 cm e a ordem das
 * rodadas não mudou nada (sem efeito de aprendizado), por isso não há termo de tempo.
 *
 * O ajuste é feito por rodada (ver `ajustarPorRodada`) e a incerteza vem de sortear curvas compatíveis com os dados
 * (normal multivariada × fator t): é ela que diz se a curva já pode decidir a sugestão (`recomendacaoDaCurva`).
 *
 * A curva só vale dentro do que foi testado: o pico nunca é extrapolado. Se o melhor está na ponta testada,
 * `noLimite` avisa que o ótimo pode estar além, e o teste preciso a partir dali mede o próximo trecho.
 */
import { CURVA_VERSAO, type ItemHistorico, type RodadaCurva } from '../storage/history';
import type { MetricasAlvo } from './metrics';
import { pontosComparacaoIds } from './suggest';

export { recomendacaoDaCurva } from './suggest';

/** Testes recentes que entram na curva (os mais antigos podem ser de outra fase do jogador). */
export const CURVA_MAX_TESTES = 12;
/** Mínimos para ajustar a curva: alvos, níveis de cm/360 diferentes e distância entre o menor e o maior (log2). */
export const CURVA_MIN_ALVOS = 40;
export const CURVA_MIN_NIVEIS = 3;
export const CURVA_MIN_AMPLITUDE = 0.5;
/** Platô pessoal: cm/360 com desempenho ≥ 97% do pico (o mesmo critério do simulador). */
export const CURVA_PLATO = 0.97;
/** Largura máxima (log2) do intervalo p10–p90 do pico para confiança alta e média. */
export const CURVA_IC_ALTA = 0.6;
export const CURVA_IC_MEDIA = 1.2;
const REAMOSTRAS = 400;
/** Rodadas mínimas: a curva tem 3 parâmetros e a incerteza vem da diferença entre rodadas. */
export const CURVA_MIN_RODADAS = 5;

export interface NivelCurva {
  cm: number;
  /** desempenho médio dos alvos desse nível, relativo ao pico ajustado (corrigido pelo tipo de alvo) */
  rel: number;
  alvos: number;
}

export interface CurvaPessoal {
  /** cm/360 de melhor desempenho (dentro do que foi testado) */
  picoCm: number;
  /** cm/360 com desempenho ≥ 97% do pico, dentro do que foi testado */
  plato: [number, number];
  /** menor e maior cm/360 testados */
  testado: [number, number];
  /** o melhor ficou na ponta do que foi testado: 'cm-baixo' = sensi mais alta pode ser melhor; 'cm-alto' = mais baixa */
  noLimite: 'cm-baixo' | 'cm-alto' | null;
  /** p10–p90 do pico entre as curvas sorteadas compatíveis com os dados (cm/360) */
  intervalo: [number, number];
  confianca: 'baixa' | 'media' | 'alta';
  alvos: number;
  rodadas: number;
  testes: number;
  niveis: NivelCurva[];
  /** coeficientes [b0, b1, b2, b3] do ajuste (x = log2 cm) */
  coef: number[];
  /**
   * Em cada cm/360 do trecho testado, a fração das curvas sorteadas em que ele fica FORA do platô (< 97% do pico da
   * própria curva). Perto de 1 = a curva tem certeza de que ali se rende menos; perto de 0 = certeza de que está no
   * platô.
   */
  foraDoPlato: { cm: number; p: number }[];
  /** desvio-padrão (em log) do ruído entre rodadas e do ruído de um alvo, estimados no ajuste */
  ruido: { entreRodadas: number; porAlvo: number };
}

/** Desempenho relativo ao pico (0–1) num cm/360 qualquer, pela curva ajustada. */
export function relativoCurva(c: CurvaPessoal, cm: number): number {
  return Math.exp(quad(c.coef, Math.log2(cm)) - quad(c.coef, Math.log2(c.picoCm)));
}

/** Rodada no formato guardado no histórico. Só alvos acertados, sem o aquecimento. */
export function rodadaParaCurva(alvos: readonly MetricasAlvo[], cm: number): RodadaCurva {
  const micro = new Set(alvos.filter((a) => a.tipo === 'micro').map((a) => a.id));
  return {
    cm: Math.round(cm * 100) / 100,
    alvos: pontosComparacaoIds(alvos).map((p) => [Math.round(p.pontos * 1000) / 1000, micro.has(p.id) ? 1 : 0]),
  };
}

/** Rodadas dos testes recentes do jogo, mais recente primeiro (como sai de `lerHistorico`). Só com raw input. */
export function rodadasDoHistorico(h: readonly ItemHistorico[], jogoId: string): RodadaCurva[][] {
  return h
    .filter((i) => i.jogoId === jogoId && i.rawInput && i.curvaVersao === CURVA_VERSAO && i.rodadas?.length)
    .slice(0, CURVA_MAX_TESTES)
    .map((i) => i.rodadas!);
}

interface Ponto {
  x: number;
  y: number;
  micro: 0 | 1;
  rodada: number;
}

/** Curva pessoal de uma lista de testes (cada um com suas rodadas). Null sem dados suficientes. */
export function curvaPessoal(testes: readonly (readonly RodadaCurva[])[]): CurvaPessoal | null {
  const rodadas = testes.slice(0, CURVA_MAX_TESTES).flat().filter((r) => r.cm > 0 && r.alvos.length);
  const pts: Ponto[] = [];
  rodadas.forEach((r, k) => {
    for (const [p, m] of r.alvos) if (p > 0) pts.push({ x: Math.log2(r.cm), y: Math.log(p), micro: m, rodada: k });
  });
  const xs = rodadas.map((r) => Math.log2(r.cm));
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);
  const niveis = agruparNiveis(rodadas);
  if (pts.length < CURVA_MIN_ALVOS || niveis.length < CURVA_MIN_NIVEIS || hi - lo < CURVA_MIN_AMPLITUDE) return null;

  if (rodadas.length < CURVA_MIN_RODADAS) return null;
  const ajuste = ajustarPorRodada(pts, rodadas.length);
  const coef = ajuste.coef;
  const { pico, noLimite } = picoDaCurva(coef, lo, hi);

  // incerteza: sorteia curvas compatíveis com o ajuste (normal multivariada × fator t, com R − 3 graus de liberdade)
  let semente = 1234567;
  const unif = (): number => (semente = (semente * 16807) % 2147483647) / 2147483647;
  const normal = (): number => Math.sqrt(-2 * Math.log(Math.max(unif(), 1e-12))) * Math.cos(2 * Math.PI * unif());
  const L = cholesky3(ajuste.cov);
  const picos: number[] = [];
  const gradeFora = Array.from({ length: 41 }, (_, i) => lo + ((hi - lo) * i) / 40);
  const contaFora = gradeFora.map(() => 0);
  const lnPlato = Math.log(CURVA_PLATO);
  for (let b = 0; b < REAMOSTRAS; b++) {
    const z = [normal(), normal(), normal()];
    let qui = 0;
    for (let k = 0; k < ajuste.gl; k++) qui += normal() ** 2;
    const t = Math.sqrt(ajuste.gl / Math.max(qui, 1e-9));
    const du = [0, 1, 2].map((i) => t * (L[i]![0]! * z[0]! + L[i]![1]! * z[1]! + L[i]![2]! * z[2]!));
    const cb = deU(
      [ajuste.cu[0]! + du[0]!, ajuste.cu[1]! + du[1]!, ajuste.cu[2]! + du[2]!],
      ajuste.xm,
      coef[3]!,
    );
    const pb = picoDaCurva(cb, lo, hi).pico;
    picos.push(pb);
    const topoB = quad(cb, pb);
    gradeFora.forEach((x, i) => {
      if (quad(cb, x) - topoB < lnPlato) contaFora[i]!++;
    });
  }
  picos.sort((a, b) => a - b);
  const q = (f: number): number => picos[Math.floor(f * (picos.length - 1))] ?? pico;
  const largura = q(0.9) - q(0.1);
  const confianca = largura <= CURVA_IC_ALTA ? 'alta' : largura <= CURVA_IC_MEDIA ? 'media' : 'baixa';

  // platô na grade do trecho testado
  const topo = quad(coef, pico);
  const grade = Array.from({ length: 101 }, (_, i) => lo + ((hi - lo) * i) / 100).filter(
    (x) => quad(coef, x) - topo >= lnPlato,
  );

  // desempenho medido em cada nível, tirando o efeito do tipo de alvo, relativo ao pico ajustado
  const niveisRel = niveis.map((n) => {
    const doNivel = pts.filter((p) => Math.abs(p.x - Math.log2(n.cm)) < 0.05);
    const medio = doNivel.reduce((s, p) => s + p.y - coef[3]! * p.micro, 0) / doNivel.length;
    return { cm: n.cm, alvos: doNivel.length, rel: Math.exp(medio - (coef[0]! + coef[1]! * pico + coef[2]! * pico * pico)) };
  });

  return {
    picoCm: 2 ** pico,
    plato: [2 ** Math.min(...grade), 2 ** Math.max(...grade)],
    testado: [2 ** lo, 2 ** hi],
    noLimite,
    intervalo: [2 ** q(0.1), 2 ** q(0.9)],
    confianca,
    alvos: pts.length,
    rodadas: rodadas.length,
    testes: testes.slice(0, CURVA_MAX_TESTES).filter((t) => t.length).length,
    niveis: niveisRel,
    coef,
    ruido: { entreRodadas: Math.sqrt(ajuste.tau2), porAlvo: Math.sqrt(ajuste.s2w) },
    foraDoPlato: gradeFora.map((x, i) => ({ cm: 2 ** x, p: picos.length ? contaFora[i]! / picos.length : 0 })),
  };
}

function quad(c: readonly number[], x: number): number {
  return c[0]! + c[1]! * x + c[2]! * x * x;
}

/** Pico da parábola, sem sair de [lo, hi]. Sem curvatura (b2 ≥ 0), a melhor ponta. */
function picoDaCurva(c: readonly number[], lo: number, hi: number): { pico: number; noLimite: CurvaPessoal['noLimite'] } {
  let pico: number;
  if (c[2]! < 0) pico = Math.min(hi, Math.max(lo, -c[1]! / (2 * c[2]!)));
  else pico = quad(c, lo) >= quad(c, hi) ? lo : hi;
  // "na ponta" = a menos de 5% (0,07 em log2) do limite testado
  const noLimite = pico <= lo + 0.07 ? 'cm-baixo' : pico >= hi - 0.07 ? 'cm-alto' : null;
  return { pico, noLimite };
}

/** Rodadas com cm/360 a menos de ~3,5% uma da outra contam como o mesmo nível. */
function agruparNiveis(rodadas: readonly RodadaCurva[]): { cm: number }[] {
  const xs = [...rodadas.map((r) => Math.log2(r.cm))].sort((a, b) => a - b);
  const grupos: number[][] = [];
  for (const x of xs) {
    const g = grupos[grupos.length - 1];
    if (g && x - g[0]! < 0.05) g.push(x);
    else grupos.push([x]);
  }
  return grupos.map((g) => ({ cm: 2 ** (g.reduce((a, b) => a + b, 0) / g.length) }));
}

/**
 * Ajuste em dois níveis, porque o ruído de uma rodada inteira (roteiro, ritmo, cansaço) é bem maior que o de um
 * alvo e pesa em todos os alvos dela:
 * 1. o efeito do tipo de alvo (micro × flick) sai de dentro de cada rodada, sem misturar com a sensi;
 * 2. a média de cada rodada (já sem esse efeito) é ajustada em [1, u, u²], u = x − média, por mínimos quadrados
 *    ponderados: peso = 1 ÷ (variância entre rodadas + variância dentro ÷ alvos da rodada). A variância entre
 *    rodadas é estimada pelo que sobra dos resíduos (método dos momentos).
 * Retorna os coeficientes em x (para `quad`), os coeficientes e a covariância em u (para sortear curvas) e os
 * graus de liberdade (rodadas − 3).
 */
function ajustarPorRodada(
  pts: readonly Ponto[],
  nRodadas: number,
): { coef: number[]; cu: number[]; cov: number[][]; xm: number; gl: number; tau2: number; s2w: number } {
  const grupos = Array.from({ length: nRodadas }, (_, k) => pts.filter((p) => p.rodada === k)).filter((g) => g.length);
  // 1. efeito micro dentro das rodadas
  let sxy = 0;
  let sxx = 0;
  for (const g of grupos) {
    const my = g.reduce((s, p) => s + p.y, 0) / g.length;
    const mm = g.reduce((s, p) => s + p.micro, 0) / g.length;
    for (const p of g) {
      sxy += (p.micro - mm) * (p.y - my);
      sxx += (p.micro - mm) ** 2;
    }
  }
  const b3 = sxx > 0 ? sxy / sxx : 0;
  // médias por rodada e variância dentro das rodadas
  const rod = grupos.map((g) => {
    const ys = g.map((p) => p.y - b3 * p.micro);
    const m = ys.reduce((a, b) => a + b, 0) / ys.length;
    return { x: g[0]!.x, n: g.length, m, ss: ys.reduce((a, y) => a + (y - m) ** 2, 0) };
  });
  const totalN = rod.reduce((a, r) => a + r.n, 0);
  const s2w = rod.reduce((a, r) => a + r.ss, 0) / Math.max(1, totalN - rod.length);
  const xm = rod.reduce((a, r) => a + r.x, 0) / rod.length;
  const X = rod.map((r) => [1, r.x - xm, (r.x - xm) ** 2]);
  const gl = Math.max(1, rod.length - 3);

  const wls = (w: number[]): { c: number[]; inv: number[][]; e: number[] } => {
    const A = [0, 1, 2].map((i) => [0, 1, 2].map((k) => X.reduce((s, r, j) => s + w[j]! * r[i]! * r[k]!, 0)));
    for (let i = 0; i < 3; i++) A[i]![i]! += 1e-9;
    const inv = inversa3(A);
    const bv = [0, 1, 2].map((i) => X.reduce((s, r, j) => s + w[j]! * r[i]! * rod[j]!.m, 0));
    const c = [0, 1, 2].map((i) => inv[i]![0]! * bv[0]! + inv[i]![1]! * bv[1]! + inv[i]![2]! * bv[2]!);
    const e = rod.map((r, j) => r.m - (c[0]! + c[1]! * X[j]![1]! + c[2]! * X[j]![2]!));
    return { c, inv, e };
  };
  let tau2 = 0;
  let fit = wls(rod.map((r) => 1 / (s2w / r.n)));
  for (let it = 0; it < 3; it++) {
    // variância entre rodadas: o que os resíduos têm além do ruído dos alvos
    const exc = rod.reduce((a, r, j) => a + fit.e[j]! ** 2 - s2w / r.n, 0);
    tau2 = Math.max(0, exc / gl);
    fit = wls(rod.map((r) => 1 / (tau2 + s2w / r.n)));
  }
  const w = rod.map((r) => 1 / (tau2 + s2w / r.n));
  const q = rod.reduce((a, _, j) => a + w[j]! * fit.e[j]! ** 2, 0);
  const escala = Math.max(1, q / gl);
  const cov = fit.inv.map((l) => l.map((v) => v * escala));
  return { coef: deU(fit.c, xm, b3), cu: fit.c, cov, xm, gl, tau2, s2w };
}

/** Coeficientes em u = x − xm para x: [b0, b1, b2, b3]. */
function deU(c: readonly number[], xm: number, b3: number): number[] {
  return [c[0]! - c[1]! * xm + c[2]! * xm * xm, c[1]! - 2 * c[2]! * xm, c[2]!, b3];
}

function inversa3(m: number[][]): number[][] {
  const [a, b, c] = m[0]!;
  const [d, e, f] = m[1]!;
  const [g, h, i] = m[2]!;
  const A = e! * i! - f! * h!;
  const B = -(d! * i! - f! * g!);
  const C = d! * h! - e! * g!;
  const det = a! * A + b! * B + c! * C;
  const k = 1 / det;
  return [
    [A * k, -(b! * i! - c! * h!) * k, (b! * f! - c! * e!) * k],
    [B * k, (a! * i! - c! * g!) * k, -(a! * f! - c! * d!) * k],
    [C * k, -(a! * h! - b! * g!) * k, (a! * e! - b! * d!) * k],
  ];
}

function cholesky3(m: number[][]): number[][] {
  const L = [0, 1, 2].map(() => [0, 0, 0]);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j <= i; j++) {
      let s = m[i]![j]!;
      for (let k = 0; k < j; k++) s -= L[i]![k]! * L[j]![k]!;
      L[i]![j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / L[j]![j]!;
    }
  }
  return L;
}
