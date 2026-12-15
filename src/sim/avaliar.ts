/**
 * Avaliação da sugestão com jogadores simulados (não entra no bundle).
 *
 * Verdade: para cada perfil, o desempenho real em cada cm/360 é medido com muitas rodadas e a reação VERDADEIRA
 * (que o app não conhece). O ótimo é o cm/360 de maior desempenho. Como o desempenho é quase plano perto do ótimo,
 * a medida principal de erro é a PERDA de desempenho na sensi sugerida (1 − desempenho/máximo), não a distância
 * em cm/360.
 */
import { calcProjecao } from '../core/fov';
import { CS2 } from '../core/games';
import { calcCm360, sensFromCm360 } from '../core/sensitivity';
import { metricasAlvo, type MetricasAlvo } from '../analysis/metrics';
import {
  iniciarRefino,
  pontosComparacao,
  pontosComparacaoIds,
  refinoConcluido,
  registrarEtapa,
  sensDaEtapa,
  sugerir,
  type Sugestao,
} from '../analysis/suggest';
import { PRESETS, SEQ_COMPLETA, SEQ_CURTA, criarRng, sortearPreset, type Sequencia } from '../aim/timeline';
import { simularRodada, type PerfilJogador } from './jogador';
import { rodadaParaCurva } from '../analysis/curva';
import type { RodadaCurva } from '../storage/history';

export const DPI_SIM = 800;
const PROJ = calcProjecao(CS2, { largura: 1920, altura: 1080 }, 'nativo', 16 / 9);
export const MEIO_H = PROJ.hfov / 2;
export const MEIO_V = PROJ.vfov / 2;

export const SEQ_RAPIDO: Sequencia = { ...SEQ_COMPLETA, trackingMs: 0 };
export const SEQ_PRECISO: Sequencia = { ...SEQ_CURTA, trackingMs: 0 };

export function rodada(
  p: PerfilJogador,
  cm360: number,
  seed: number,
  seq: Sequencia = SEQ_RAPIDO,
  presetIdx = seed % PRESETS.length,
): { alvos: MetricasAlvo[]; reacoes: number[]; sens: number } {
  const sens = sensFromCm360(cm360, DPI_SIM, CS2.yaw);
  const { reg, reacoes } = simularRodada(p, {
    sens,
    dpi: DPI_SIM,
    yawJogo: CS2.yaw,
    meioH: MEIO_H,
    meioV: MEIO_V,
    seq,
    preset: PRESETS[presetIdx]!,
    seedJogador: seed * 7919 + 13,
  });
  const alvos = reg.alvos.map(metricasAlvo).filter((m): m is MetricasAlvo => m !== null);
  return { alvos, reacoes, sens };
}

/** Desempenho verdadeiro de um conjunto de alvos: throughput com a reação verdadeira × penalidade de erros. */
export function desempenhoVerdadeiro(alvos: readonly MetricasAlvo[], reacoes: readonly number[]): number {
  const v = alvos.filter((a) => a.acertou);
  if (!v.length) return 0;
  const tp = v.reduce((s, a) => s + a.dificuldade / Math.max(0.05, (a.tempoMs - reacoes[a.id]!) / 1000), 0) / v.length;
  const erros = alvos.reduce((s, a) => s + a.cliquesErrados, 0) + (alvos.length - v.length);
  return tp * (1 - 0.5 * (erros / (erros + v.length)));
}

export interface Curva {
  cm: number[];
  desempenho: number[];
  /** cm/360 de maior desempenho (curva suavizada) */
  otimoCm: number;
  max: number;
  /** faixa com desempenho ≥ 97% do máximo */
  plato: [number, number];
}

/** Grade log de cm/360. */
export function gradeCm(min = 6, max = 200, n = 31): number[] {
  return Array.from({ length: n }, (_, i) => min * (max / min) ** (i / (n - 1)));
}

/** Curva verdadeira de desempenho × cm/360 de um perfil. */
export function curvaVerdadeira(p: PerfilJogador, rodadas = 24, cms = gradeCm()): Curva {
  const bruto = cms.map((cm) => {
    let soma = 0;
    for (let r = 0; r < rodadas; r++) {
      const { alvos, reacoes } = rodada(p, cm, 100_000 + r);
      soma += desempenhoVerdadeiro(alvos, reacoes);
    }
    return soma / rodadas;
  });
  // suaviza (janela 3) para o ruído da simulação não escolher o ótimo
  const desempenho = bruto.map((_, i) => {
    const j = [i - 1, i, i + 1].filter((k) => k >= 0 && k < bruto.length);
    return j.reduce((s, k) => s + bruto[k]!, 0) / j.length;
  });
  let iMax = 0;
  desempenho.forEach((d, i) => {
    if (d > desempenho[iMax]!) iMax = i;
  });
  const max = desempenho[iMax]!;
  const dentro = cms.filter((_, i) => desempenho[i]! >= 0.97 * max);
  return { cm: cms, desempenho, otimoCm: cms[iMax]!, max, plato: [Math.min(...dentro), Math.max(...dentro)] };
}

/** Desempenho relativo (0..1) num cm/360 qualquer, interpolando a curva em log. */
export function relativo(c: Curva, cm: number): number {
  const x = Math.log(cm);
  const xs = c.cm.map(Math.log);
  if (x <= xs[0]!) return c.desempenho[0]! / c.max;
  if (x >= xs[xs.length - 1]!) return c.desempenho[c.desempenho.length - 1]! / c.max;
  let i = 0;
  while (xs[i + 1]! < x) i++;
  const f = (x - xs[i]!) / (xs[i + 1]! - xs[i]!);
  return (c.desempenho[i]! * (1 - f) + c.desempenho[i + 1]! * f) / c.max;
}

/* ---------------- procedimentos do app ---------------- */

export interface Resultado {
  /** cm/360 depois de cada passo (o primeiro é o inicial) */
  trajeto: number[];
  /** rodadas jogadas */
  rodadas: number;
  /** cada rodada no formato da curva pessoal */
  curva: RodadaCurva[];
}

/** Teste rápido repetido: o jogador sempre aceita a sensi sugerida e testa de novo (Espaço). */
export function rapidoRepetido(
  p: PerfilJogador,
  cm0: number,
  n: number,
  seed: number,
  sugerirFn: (alvos: MetricasAlvo[], sens: number) => Sugestao = (alvos, sens) =>
    sugerir({ jogo: CS2, sens, dpi: DPI_SIM, rawInput: true, alvos, tracking: null }),
): Resultado {
  const trajeto = [cm0];
  const curva: RodadaCurva[] = [];
  let cm = cm0;
  const rngP = criarRng(seed);
  let preset: number | null = null;
  for (let i = 0; i < n; i++) {
    const pr = sortearPreset(preset, rngP);
    preset = pr.id;
    const { alvos, sens } = rodada(p, cm, seed * 31 + i, SEQ_RAPIDO, pr.id - 1);
    const s = sugerirFn(alvos, sens);
    curva.push(rodadaParaCurva(alvos, cm));
    cm = calcCm360(s.sensRecomendada, DPI_SIM, CS2.yaw);
    trajeto.push(cm);
  }
  return { trajeto, rodadas: n, curva };
}

/** Teste preciso (PSA), igual ao fluxo `refinar` do app. */
export function preciso(
  p: PerfilJogador,
  cm0: number,
  seed: number,
  opcoes: { seq?: Sequencia; deltaInicial?: number; etapas?: number; tMin?: number; expandir?: boolean; pareado?: boolean } = {},
): Resultado {
  const casas = CS2.sensi.casas;
  let e = iniciarRefino(sensFromCm360(cm0, DPI_SIM, CS2.yaw));
  if (opcoes.deltaInicial !== undefined) e = { ...e, delta: opcoes.deltaInicial };
  if (opcoes.etapas !== undefined) e = { ...e, maxEtapas: opcoes.etapas };
  const trajeto = [cm0];
  const curva: RodadaCurva[] = [];
  const rngP = criarRng(seed);
  let preset: number | null = null;
  let rodadas = 0;
  while (!refinoConcluido(e)) {
    const { baixa, alta } = sensDaEtapa(e, casas);
    const pr = sortearPreset(preset, rngP);
    preset = pr.id;
    const pts = [baixa, alta].map((sens, i) => {
      const cm = calcCm360(sens, DPI_SIM, CS2.yaw);
      // as duas sensis da etapa jogam o mesmo roteiro, com ruído do jogador diferente
      const r = rodada(p, cm, seed * 101 + e.etapa * 2 + i, opcoes.seq ?? SEQ_PRECISO, pr.id - 1);
      rodadas++;
      curva.push(rodadaParaCurva(r.alvos, cm));
      // como no app: pontos com o id do alvo, para o teste t pareado (pareado: false = Welch, o anterior)
      return opcoes.pareado === false ? pontosComparacao(r.alvos) : pontosComparacaoIds(r.alvos);
    });
    const antes = e;
    e = registrarEtapa(e, casas, pts[0]!, pts[1]!, opcoes.tMin);
    // variante: quem venceu numa ponta mantém o passo (só encolhe no empate)
    if (opcoes.expandir && e.centro !== antes.centro) e = { ...e, delta: antes.delta };
    trajeto.push(calcCm360(e.centro, DPI_SIM, CS2.yaw));
  }
  return { trajeto, rodadas, curva };
}

/* ---------------- estatística ---------------- */

export function quantil(v: readonly number[], q: number): number {
  const o = [...v].sort((a, b) => a - b);
  const i = (o.length - 1) * q;
  const a = Math.floor(i);
  const b = Math.ceil(i);
  return o[a]! + (o[b]! - o[a]!) * (i - a);
}

export function media(v: readonly number[]): number {
  return v.reduce((s, x) => s + x, 0) / v.length;
}
