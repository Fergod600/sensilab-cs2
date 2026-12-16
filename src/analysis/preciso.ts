/**
 * Teste preciso adaptativo (decisão 69). Continua com 3 etapas de 2 rodadas (cada par no mesmo roteiro), mas:
 * - a 1ª etapa joga em volta do melhor provável dos testes anteriores (ou da sensi atual, sem histórico);
 * - depois de cada etapa a curva pessoal é refeita (com a prévia de forma e o histórico) e a próxima etapa joga em
 *   volta do pico dela, a ÷r e ×r: pontos dos dois lados do pico medem onde ele está;
 * - no fim, a sugestão anda da sensi anterior na direção do pico, num passo do tamanho da certeza
 *   (`passoParcial`): pouco quando a curva ainda não sabe, o passo todo quando ela tem certeza.
 * O teste t de cada etapa continua guardado (feedback e tela), mas não decide mais.
 */
import type { GameProfile } from '../core/games/types';
import { arredondarSens, calcCm360, sensFromCm360 } from '../core/sensitivity';
import type { RodadaCurva } from '../storage/history';
import { curvaPessoal, type CurvaPessoal } from './curva';
import {
  REFINO_ETAPAS,
  fecharRefino,
  probForaDoPlato,
  registrarEtapa,
  type EstadoRefino,
  type FimRefino,
  type PontoAlvo,
} from './suggest';

/** Distância das duas sensis de cada etapa ao centro (÷r e ×r), por etapa. Mutável só para a bateria de testes. */
export const PRECISO_RAZOES = [1.6, 1.6, 1.6];
/** Mudança menor que isso (fração de sensi) vira "mantenha": não vale mexer por tão pouco. */
export const PRECISO_MUDANCA_MIN = 0.03;
/**
 * Como o fim do teste escolhe a sugestão (mutável só para a bateria de testes):
 * - 'certeza': passo parcial até o pico, w = (probabilidade de a sensi anterior estar fora do platô)^expoente;
 * - 'esperado': a sensi de maior desempenho esperado (média das curvas compatíveis com os dados), se ela render pelo
 *   menos `ganhoMin` a mais que a anterior; senão, mantém.
 */
export const PRECISO_PASSO = { modo: 'certeza' as 'certeza' | 'esperado', expoente: 1, ganhoMin: 0.01 };

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

/** Centro da 1ª etapa: o pico da curva dos testes anteriores, se houver; senão, a sensi atual. */
export function iniciarPreciso(sensAtual: number, historico: readonly (readonly RodadaCurva[])[], dpi: number, jogo: GameProfile): EstadoRefino {
  const casas = jogo.sensi.casas;
  const c = curvaPessoal(historico);
  const centro = c ? clamp(arredondarSens(sensFromCm360(c.picoCm, dpi, jogo.yaw), casas), jogo.sensi.min, jogo.sensi.max) : sensAtual;
  return { inicial: sensAtual, centro, delta: PRECISO_RAZOES[0]! - 1, etapa: 0, maxEtapas: REFINO_ETAPAS, historico: [] };
}

/**
 * Registra a etapa (teste t guardado como antes) e escolhe o centro da próxima pelo pico da curva com as rodadas já
 * jogadas neste teste e os testes anteriores. Sem curva, fica o resultado do teste t.
 */
export function registrarEtapaPreciso(
  e: EstadoRefino,
  baixaPts: readonly PontoAlvo[],
  altaPts: readonly PontoAlvo[],
  rodadasDoTeste: readonly RodadaCurva[],
  historico: readonly (readonly RodadaCurva[])[],
  dpi: number,
  jogo: GameProfile,
): EstadoRefino {
  const casas = jogo.sensi.casas;
  const r = registrarEtapa(e, casas, baixaPts, altaPts);
  const c = curvaPessoal([rodadasDoTeste, ...historico], { minimos: false });
  const centro = c ? clamp(arredondarSens(sensFromCm360(c.picoCm, dpi, jogo.yaw), casas), jogo.sensi.min, jogo.sensi.max) : r.centro;
  const razao = PRECISO_RAZOES[Math.min(r.etapa, PRECISO_RAZOES.length - 1)]!;
  return { ...r, centro, delta: razao - 1 };
}

/** Desempenho esperado (relativo ao melhor) num cm/360, pelo ponto mais próximo da grade. */
export function relEsperado(c: CurvaPessoal, cm: number): number {
  let melhor = c.esperado[0]!;
  for (const g of c.esperado) if (Math.abs(Math.log2(g.cm / cm)) < Math.abs(Math.log2(melhor.cm / cm))) melhor = g;
  return melhor.rel;
}

/**
 * Sugestão por passo parcial: de `inicial` na direção de `alvo`, a fração `w` do caminho (em escala log).
 * Mudança menor que PRECISO_MUDANCA_MIN vira "manter".
 */
export function passoParcial(inicial: number, alvo: number, w: number, casas: number): number {
  const s = inicial * (alvo / inicial) ** clamp(w, 0, 1);
  if (Math.abs(Math.log(s / inicial)) < Math.log(1 + PRECISO_MUDANCA_MIN)) return inicial;
  return arredondarSens(s, casas);
}

/**
 * Fecha o teste adaptativo: sugestão = passo parcial da sensi anterior até o pico da curva (este teste + os
 * anteriores), com w = probabilidade de a sensi anterior estar fora do platô. Sem curva (sem raw input), vale o
 * fechamento de antes.
 */
export function fecharPreciso(e: EstadoRefino, curva: CurvaPessoal | null, dpi: number, jogo: GameProfile): FimRefino {
  const inicial = e.inicial ?? e.centro;
  if (!curva) return fecharRefino(e, null, dpi, jogo);
  const casas = jogo.sensi.casas;
  const naFaixa = (v: number): number => clamp(arredondarSens(v, casas), jogo.sensi.min, jogo.sensi.max);
  const pico = naFaixa(sensFromCm360(curva.picoCm, dpi, jogo.yaw));
  const cm = calcCm360(inicial, dpi, jogo.yaw);
  // fora do trecho testado a curva não sabe o desempenho: trata como fora do platô
  const dentroDoTestado = cm >= curva.testado[0] * 0.97 && cm <= curva.testado[1] * 1.03;
  const p = dentroDoTestado ? probForaDoPlato(curva, cm) : 1;
  const w = p ** PRECISO_PASSO.expoente;
  let sens = naFaixa(passoParcial(inicial, pico, w, casas));
  if (PRECISO_PASSO.modo === 'esperado') {
    const melhor = curva.esperado.reduce((a, b) => (b.rel > a.rel ? b : a));
    const atual = dentroDoTestado ? relEsperado(curva, cm) : 0;
    sens = melhor.rel - atual >= PRECISO_PASSO.ganhoMin ? naFaixa(passoParcial(inicial, sensFromCm360(melhor.cm, dpi, jogo.yaw), 1, casas)) : naFaixa(inicial);
  }
  const desfecho = sens === naFaixa(inicial) ? 'empate' : w >= 0.95 ? 'curva' : 'passo';
  return { sens, desfecho, tendencia: null, pico, certeza: p };
}
