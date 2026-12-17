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
 * Os estudos mostram um U invertido (cai dos dois lados do pico). Se o ajuste sai em U (b2 ≥ 0), é ruído: a curva é
 * refeita como reta em log (o melhor fica na ponta que rendeu mais) e a confiança fica 'baixa', porque a forma não
 * diz onde está o pico.
 *
 * A curva só vale dentro do que foi testado: o pico nunca é extrapolado. Se o melhor está na ponta testada,
 * `noLimite` avisa que o ótimo pode estar além, e o teste preciso a partir dali mede o próximo trecho.
 */
import { CURVA_VERSAO, type ItemHistorico, type RodadaCurva } from '../storage/history';
import type { MetricasAlvo } from './metrics';
import { pontosComparacaoIds } from './suggest';

/** Testes recentes que entram na curva (os mais antigos podem ser de outra fase do jogador). */
export const CURVA_MAX_TESTES = 12;
/** Mínimos para ajustar a curva: alvos, níveis de cm/360 diferentes e distância entre o menor e o maior (log2). */
export const CURVA_MIN_ALVOS = 40;
export const CURVA_MIN_NIVEIS = 3;
export const CURVA_MIN_AMPLITUDE = 0.5;
/** Platô pessoal: cm/360 com desempenho ≥ 97% do pico (o mesmo critério do simulador). */
export const CURVA_PLATO = 0.97;
/**
 * Meia-largura máxima da faixa de sensi mostrada (fração de sensi em volta do pico). Nos robôs (bateria de testes,
 * sim/faixa.sim.ts) o platô de 97% sem teto tinha 50–100% de largura e não continha o ótimo de verdade com mais
 * frequência que o cortado: o que limita é o erro do pico, não a largura. Com ±15% a faixa cai para 20–30% e a pior
 * perda dentro dela fica igual ou menor.
 */
export const CURVA_FAIXA_TETO = 0.15;
/** Largura máxima (log2) do intervalo p10–p90 do pico para confiança alta e média. */
export const CURVA_IC_ALTA = 0.6;
export const CURVA_IC_MEDIA = 1.2;
const REAMOSTRAS = 400;
/**
 * O que já se sabe antes de medir (decisão 69), como pseudo-observações no ajuste (equivale a um ajuste bayesiano):
 * - b2: curvatura de ln(pontos) × log2(cm/360). Nas curvas verdadeiras dos robôs (bateria, scripts/curvatura.ts),
 *   ±1 log2 do ótimo: −0,04 a −0,19 (população feita de uma pessoa real: −0,17); nas curvas reais do autor, −0,13 a
 *   −0,38. Com a forma conhecida, 6 rodadas só precisam achar ONDE está o pico, e a curva não sai mais em U.
 * - pico: 40 cm/360 com desvio de 1 log2 (a faixa de 20–80 cm em que os estudos acham o ótimo). Só pesa quando os
 *   dados não dizem nada.
 * Desvio Infinity = sem essa informação. Mutável só para os experimentos da bateria de testes.
 */
export const CURVA_PREVIA = { b2: -0.15, b2Dp: 0.08, picoCm: 40, picoDp: 1 };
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
  /** cm/360 com desempenho ≥ 97% do pico: trecho contínuo em volta dele, dentro do que foi testado */
  plato: [number, number];
  /**
   * faixa de sensi (cm/360): o platô cortado em ±CURVA_FAIXA_TETO de sensi em volta do pico. Na tela, use
   * `faixaComSugestao`, que desliza essa janela para conter a sensi sugerida (decisão 72).
   */
  faixa: [number, number];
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
  /**
   * Em cada cm/360 do trecho testado, o desempenho esperado relativo ao melhor (0–1), na média das curvas sorteadas:
   * já desconta a incerteza de onde está o pico. O máximo dele é a sensi que mais rende "em média" com o que se sabe.
   */
  esperado: { cm: number; rel: number }[];
  /** desvio-padrão (em log) do ruído entre rodadas e do ruído de um alvo, estimados no ajuste */
  ruido: { entreRodadas: number; porAlvo: number };
  /**
   * Teste de permutação (decisão 73): fração das vezes em que, trocando ao acaso qual rodada foi jogada em qual sensi,
   * a curva explica o desempenho tão bem quanto com as sensis de verdade. Perto de 0 = a sensi muda o desempenho;
   * alto = o desempenho variou sem relação com a sensi (ruído), e a curva não deve mudar a sugestão.
   */
  pSemRelacao: number;
}

/**
 * A sugestão sempre fica dentro da faixa mostrada (decisão 72). Mutável só para a bateria de testes:
 * - ativo: a faixa (o platô cortado em ±CURVA_FAIXA_TETO) desliza para conter a sensi sugerida, e uma sugestão fora
 *   do platô anda até a ponta dele.
 */
export const SUGESTAO_NA_FAIXA = { ativo: true };

/**
 * Faixa mostrada que contém a sensi sugerida (cm/360). A faixa de `curvaPessoal` é o platô (≥ 97% do pico) cortado em
 * ±15% de sensi em volta do pico. Uma sugestão dentro do platô, mas fora desse corte (ex.: a sensi atual mantida
 * porque rende 99% do pico), ficava fora da faixa e a tela dizia "ficou fora". Aqui a janela de ±15% desliza o
 * mínimo para conter a sugestão, sem sair do platô. Se a sugestão estiver fora do platô (só se ela ficou a menos de
 * 3% da sensi anterior, ver `noPlatoDaCurva`), a faixa se estende até ela.
 */
export function faixaComSugestao(c: CurvaPessoal, cmSug: number): [number, number] {
  if (!SUGESTAO_NA_FAIXA.ativo) return c.faixa;
  const r = Math.log2(1 + CURVA_FAIXA_TETO);
  const p = Math.log2(c.picoCm);
  const s = Math.log2(cmSug);
  let lo = p - r;
  let hi = p + r;
  if (s > hi) [lo, hi] = [s - 2 * r, s];
  else if (s < lo) [lo, hi] = [s, s + 2 * r];
  lo = Math.max(lo, Math.log2(c.plato[0]));
  hi = Math.min(hi, Math.log2(c.plato[1]));
  return [2 ** Math.min(lo, s), 2 ** Math.max(hi, s)];
}

/** A curva com a faixa ajustada à sugestão (para mostrar no resultado e no histórico). */
export function comSugestao(c: CurvaPessoal, cmSug: number): CurvaPessoal {
  return { ...c, faixa: faixaComSugestao(c, cmSug) };
}

/** cm/360 da sugestão levado para dentro do platô (a ponta mais perto), se estiver fora dele. */
export function noPlatoDaCurva(c: CurvaPessoal, cmSug: number): number {
  if (!SUGESTAO_NA_FAIXA.ativo) return cmSug;
  return Math.min(c.plato[1], Math.max(c.plato[0], cmSug));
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

/**
 * Curva pessoal de uma lista de testes (cada um com suas rodadas). Null sem dados suficientes.
 * `minimos: false` = só para o teste preciso escolher onde jogar a próxima etapa: basta ter 2 rodadas em 2 sensis
 * (a prévia completa o resto). Não é mostrada nem decide a sugestão.
 */
export function curvaPessoal(
  testes: readonly (readonly RodadaCurva[])[],
  opcoes: { minimos?: boolean } = {},
): CurvaPessoal | null {
  const rodadas = testes.slice(0, CURVA_MAX_TESTES).flat().filter((r) => r.cm > 0 && r.alvos.length);
  const pts: Ponto[] = [];
  rodadas.forEach((r, k) => {
    for (const [p, m] of r.alvos) if (p > 0) pts.push({ x: Math.log2(r.cm), y: Math.log(p), micro: m, rodada: k });
  });
  const xs = rodadas.map((r) => Math.log2(r.cm));
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);
  const niveis = agruparNiveis(rodadas);
  if (opcoes.minimos === false) {
    if (rodadas.length < 2 || niveis.length < 2 || pts.length < 10) return null;
  } else {
    if (pts.length < CURVA_MIN_ALVOS || niveis.length < CURVA_MIN_NIVEIS || hi - lo < CURVA_MIN_AMPLITUDE) return null;
    if (rodadas.length < CURVA_MIN_RODADAS) return null;
  }
  let ajuste = ajustarPorRodada(pts, rodadas.length, false, CURVA_PREVIA);
  // em U ou plana: sem forma de pico, ajusta uma reta (b2 = 0)
  const semForma = ajuste.cu[2]! >= 0;
  if (semForma) ajuste = ajustarPorRodada(pts, rodadas.length, true);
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
  const somaRel = gradeFora.map(() => 0);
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
      somaRel[i]! += Math.exp(quad(cb, x) - topoB);
    });
  }
  picos.sort((a, b) => a - b);
  const q = (f: number): number => picos[Math.floor(f * (picos.length - 1))] ?? pico;
  const largura = q(0.9) - q(0.1);
  const confianca = semForma ? 'baixa' : largura <= CURVA_IC_ALTA ? 'alta' : largura <= CURVA_IC_MEDIA ? 'media' : 'baixa';

  const plato = trechoEmVolta(lo, hi, pico, (x) => quad(coef, x) - quad(coef, pico) >= lnPlato);

  // desempenho medido em cada nível, tirando o efeito do tipo de alvo, relativo ao pico ajustado
  const niveisRel = niveis.map((n) => {
    const doNivel = pts.filter((p) => Math.abs(p.x - Math.log2(n.cm)) < 0.05);
    const medio = doNivel.reduce((s, p) => s + p.y - coef[3]! * p.micro, 0) / doNivel.length;
    return { cm: n.cm, alvos: doNivel.length, rel: Math.exp(medio - (coef[0]! + coef[1]! * pico + coef[2]! * pico * pico)) };
  });

  return {
    picoCm: 2 ** pico,
    plato: [2 ** plato[0], 2 ** plato[1]],
    faixa: [Math.max(2 ** plato[0], 2 ** pico / (1 + CURVA_FAIXA_TETO)), Math.min(2 ** plato[1], 2 ** pico * (1 + CURVA_FAIXA_TETO))],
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
    pSemRelacao: pSemRelacao(pts, rodadas.length, coef[3]!),
    foraDoPlato: gradeFora.map((x, i) => ({ cm: 2 ** x, p: picos.length ? contaFora[i]! / picos.length : 0 })),
    esperado: gradeFora.map((x, i) => ({ cm: 2 ** x, rel: picos.length ? somaRel[i]! / picos.length : 1 })),
  };
}

/**
 * Sem relação entre sensi e desempenho, a curva não decide a sugestão, nem no teste preciso nem no rápido (decisão 73,
 * e 74 para o rápido). Com as rodadas reais do autor embaralhadas (desempenho sem relação com a sensi), a sugestão ia
 * de 1.25 para 0.37 ou 2.31: o passo seguia o pico de uma curva feita de ruído. "Confiança baixa" não serve de
 * critério: nos robôs, 9–21% das curvas finais têm confiança baixa e seguir o pico ainda acerta; e curvas de puro
 * ruído saem com confiança média ou alta em ~16% das vezes. O critério é o teste de permutação (`pSemRelacao`).
 * Mutável só para a bateria de testes (alfa = 1 desliga).
 */
export const PRECISO_SEM_RELACAO = { alfa: 0.2 };

/** O desempenho não mostrou relação com a sensi (teste de permutação acima de `alfa`). */
export function semRelacao(curva: CurvaPessoal): boolean {
  return curva.pSemRelacao > PRECISO_SEM_RELACAO.alfa;
}

const PERMUTACOES = 199;

/**
 * Teste de permutação da relação entre sensi e desempenho: a média de cada rodada (sem o efeito do tipo de alvo)
 * contra log2(cm/360), com reta + parábola (R²). Compara o R² real com o de 199 sorteios em que as sensis trocam de
 * rodada. Não supõe nenhuma forma de ruído: só pergunta se o desempenho depende da sensi mais do que o acaso.
 */
export function pSemRelacao(pts: readonly Ponto[], nRodadas: number, efeitoMicro: number): number {
  const soma = new Array<number>(nRodadas).fill(0);
  const n = new Array<number>(nRodadas).fill(0);
  const xr = new Array<number>(nRodadas).fill(0);
  for (const p of pts) {
    soma[p.rodada]! += p.y - efeitoMicro * p.micro;
    n[p.rodada]!++;
    xr[p.rodada] = p.x;
  }
  const idx = n.map((c, i) => (c ? i : -1)).filter((i) => i >= 0);
  if (idx.length < 5) return 1;
  const y = idx.map((i) => soma[i]! / n[i]!);
  const x = idx.map((i) => xr[i]!);
  const r2 = (xs: readonly number[]): number => {
    // mínimos quadrados de y = a + b·x + c·x² (equações normais 3×3)
    const m = xs.reduce((a, v) => a + v, 0) / xs.length;
    const u = xs.map((v) => v - m);
    const S = [0, 0, 0, 0, 0];
    const T = [0, 0, 0];
    u.forEach((v, i) => {
      for (let k = 0; k < 5; k++) S[k]! += v ** k;
      for (let k = 0; k < 3; k++) T[k]! += v ** k * y[i]!;
    });
    const A = [
      [S[0]!, S[1]!, S[2]!],
      [S[1]!, S[2]!, S[3]!],
      [S[2]!, S[3]!, S[4]!],
    ];
    const c = resolver3(A, T);
    if (!c) return 0;
    const ym = y.reduce((a, v) => a + v, 0) / y.length;
    let sse = 0;
    let sst = 0;
    u.forEach((v, i) => {
      sse += (y[i]! - (c[0]! + c[1]! * v + c[2]! * v * v)) ** 2;
      sst += (y[i]! - ym) ** 2;
    });
    return sst > 0 ? 1 - sse / sst : 0;
  };
  const real = r2(x);
  let semente = 987654321;
  const unif = (): number => (semente = (semente * 16807) % 2147483647) / 2147483647;
  let iguais = 0;
  const xs = [...x];
  for (let k = 0; k < PERMUTACOES; k++) {
    for (let i = xs.length - 1; i > 0; i--) {
      const j = Math.floor(unif() * (i + 1));
      [xs[i], xs[j]] = [xs[j]!, xs[i]!];
    }
    if (r2(xs) >= real - 1e-12) iguais++;
  }
  return (iguais + 1) / (PERMUTACOES + 1);
}

/** Resolve A·c = b (3×3) por eliminação de Gauss com pivô; null se singular. */
function resolver3(A: number[][], b: number[]): number[] | null {
  const M = A.map((l, i) => [...l, b[i]!]);
  for (let col = 0; col < 3; col++) {
    let piv = col;
    for (let r = col + 1; r < 3; r++) if (Math.abs(M[r]![col]!) > Math.abs(M[piv]![col]!)) piv = r;
    if (Math.abs(M[piv]![col]!) < 1e-12) return null;
    [M[col], M[piv]] = [M[piv]!, M[col]!];
    for (let r = 0; r < 3; r++) {
      if (r === col) continue;
      const f = M[r]![col]! / M[col]![col]!;
      for (let k = col; k < 4; k++) M[r]![k]! -= f * M[col]![k]!;
    }
  }
  return [0, 1, 2].map((i) => M[i]![3]! / M[i]![i]!);
}

/**
 * Trecho contínuo de [lo, hi] (grade de 101 pontos, em log2) em volta de `centro` onde `dentro` vale: anda do centro
 * para cada lado e para no primeiro ponto de fora. Nunca junta dois pedaços separados por um trecho de fora.
 */
function trechoEmVolta(lo: number, hi: number, centro: number, dentro: (x: number) => boolean): [number, number] {
  const N = 100;
  const x = (i: number): number => lo + ((hi - lo) * i) / N;
  const ic = Math.max(0, Math.min(N, Math.round(((centro - lo) / Math.max(hi - lo, 1e-9)) * N)));
  let a = ic;
  let b = ic;
  while (a > 0 && dentro(x(a - 1))) a--;
  while (b < N && dentro(x(b + 1))) b++;
  return [Math.min(x(a), centro), Math.max(x(b), centro)];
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
 * `reta` = sem o termo u² (b2 = 0, por uma penalidade enorme nele): usado quando a parábola sai em U.
 * `previa` = o que se sabe antes (CURVA_PREVIA): b2 ~ N(b2, b2Dp²) e pico ~ N(log2 picoCm, picoDp²). O pico vira
 * uma informação sobre c1 (inclinação no centro u = 0): c1 = −2·b2·(pico − xm), com desvio 2·|b2|·picoDp.
 */
function ajustarPorRodada(
  pts: readonly Ponto[],
  nRodadas: number,
  reta = false,
  previa?: typeof CURVA_PREVIA,
): { coef: number[]; cu: number[]; cov: number[][]; xm: number; gl: number; tau2: number; s2w: number } {
  const porRodada = Array.from({ length: nRodadas }, (): Ponto[] => []);
  for (const p of pts) porRodada[p.rodada]!.push(p);
  const grupos = porRodada.filter((g) => g.length);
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
  // médias por rodada e variância dentro das rodadas (com os alvos muito fora da rodada cortados, CURVA_ROBUSTA)
  const rod = grupos.map((g) => {
    const ys = cortar(g.map((p) => p.y - b3 * p.micro), CURVA_ROBUSTA.corte);
    const m = ys.reduce((a, b) => a + b, 0) / ys.length;
    return { x: g[0]!.x, n: g.length, m, ss: ys.reduce((a, y) => a + (y - m) ** 2, 0) };
  });
  const totalN = rod.reduce((a, r) => a + r.n, 0);
  const s2w = rod.reduce((a, r) => a + r.ss, 0) / Math.max(1, totalN - rod.length);
  const xm = rod.reduce((a, r) => a + r.x, 0) / rod.length;
  const X = rod.map((r) => [1, r.x - xm, (r.x - xm) ** 2]);
  // com a prévia, a forma já vem de fora: sobram 2 parâmetros só dos dados
  const gl = previa && Number.isFinite(previa.b2Dp) ? Math.max(2, rod.length - 2) : Math.max(1, rod.length - 3);
  const pseudo: { i: number; media: number; prec: number }[] = [];
  if (previa && !reta) {
    if (Number.isFinite(previa.b2Dp)) pseudo.push({ i: 2, media: previa.b2, prec: 1 / previa.b2Dp ** 2 });
    if (Number.isFinite(previa.picoDp)) {
      const sd = 2 * Math.abs(previa.b2) * previa.picoDp;
      pseudo.push({ i: 1, media: -2 * previa.b2 * (Math.log2(previa.picoCm) - xm), prec: 1 / sd ** 2 });
    }
  }

  const wls = (w: number[]): { c: number[]; inv: number[][]; e: number[] } => {
    const A = [0, 1, 2].map((i) => [0, 1, 2].map((k) => X.reduce((s, r, j) => s + w[j]! * r[i]! * r[k]!, 0)));
    for (let i = 0; i < 3; i++) A[i]![i]! += 1e-9;
    if (reta) A[2]![2]! += 1e12;
    for (const p of pseudo) A[p.i]![p.i]! += p.prec;
    const inv = inversa3(A);
    const bv = [0, 1, 2].map((i) => X.reduce((s, r, j) => s + w[j]! * r[i]! * rod[j]!.m, 0));
    for (const p of pseudo) bv[p.i]! += p.prec * p.media;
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

/**
 * Corte dos alvos muito fora da rodada: cada ln(pontos) fica dentro de mediana ± corte × desvio robusto (MAD) da
 * própria rodada. Infinity = sem corte. Mutável só para os experimentos da bateria de testes.
 */
export const CURVA_ROBUSTA = { corte: 3 };

function cortar(ys: number[], k: number): number[] {
  if (!Number.isFinite(k) || ys.length < 5) return ys;
  const o = [...ys].sort((a, b) => a - b);
  const med = (v: number[]): number => (v[(v.length - 1) >> 1]! + v[v.length >> 1]!) / 2;
  const m = med(o);
  const mad = 1.4826 * med(o.map((y) => Math.abs(y - m)).sort((a, b) => a - b));
  if (mad <= 0) return ys;
  return ys.map((y) => Math.min(m + k * mad, Math.max(m - k * mad, y)));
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
