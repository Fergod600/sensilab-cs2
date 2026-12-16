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
import { curvaPessoal, noPlatoDaCurva, type CurvaPessoal } from './curva';
import {
  fecharRefino,
  probForaDoPlato,
  registrarEtapa,
  type EstadoRefino,
  type FimRefino,
  type PontoAlvo,
} from './suggest';

/** Distância das duas sensis de cada etapa ao centro (÷r e ×r), por etapa. Mutável só para a bateria de testes. */
export const PRECISO_RAZOES = [2.4];
/**
 * Espaço da próxima etapa (mutável só para a bateria de testes): 'fixo' usa PRECISO_RAZOES; 'incerteza' usa
 * r = 2^(a + b·σ), com σ = desvio do pico da curva (log2, do intervalo p10–p90), entre min e max.
 */
export const PRECISO_ESPACO = { modo: 'incerteza' as 'fixo' | 'incerteza', a: 0.5, b: 1.5, min: 1.5, max: 2.6 };

/** Etapas do teste preciso (2 rodadas cada): até 14 rodadas, ~3 min (decisão 70). */
export const PRECISO_ETAPAS = 7;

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
  return { inicial: sensAtual, centro, delta: PRECISO_RAZOES[0]! - 1, etapa: 0, maxEtapas: PRECISO_ETAPAS, historico: [] };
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
  let razao = PRECISO_RAZOES[Math.min(r.etapa, PRECISO_RAZOES.length - 1)]!;
  if (PRECISO_ESPACO.modo === 'incerteza' && c) {
    const sigma = Math.log2(c.intervalo[1] / c.intervalo[0]) / 2.563;
    razao = clamp(2 ** (PRECISO_ESPACO.a + PRECISO_ESPACO.b * sigma), PRECISO_ESPACO.min, PRECISO_ESPACO.max);
  }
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
 * Sem relação entre sensi e desempenho, o teste mantém a sensi anterior (decisão 73). Com as rodadas reais do autor
 * embaralhadas (desempenho sem relação com a sensi), a sugestão ia de 1.25 para 0.37 ou 2.31: o passo seguia o pico
 * de uma curva feita de ruído. "Confiança baixa" não serve de critério: nos robôs, 9–21% das curvas finais têm
 * confiança baixa e seguir o pico ainda acerta. O critério é o teste de permutação da curva (`pSemRelacao`).
 * Mutável só para a bateria de testes (alfa = 1 desliga).
 */
export const PRECISO_SEM_RELACAO = { alfa: 0.2 };

/** O desempenho não mostrou relação com a sensi (teste de permutação acima de `alfa`). */
export function semRelacao(curva: CurvaPessoal): boolean {
  return curva.pSemRelacao > PRECISO_SEM_RELACAO.alfa;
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
  if (semRelacao(curva))
    return { sens: naFaixa(inicial), desfecho: 'empate', tendencia: null, pico, certeza: 0 };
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
  // decisão 72: a sugestão fica no platô da curva (senão ela cairia fora da faixa mostrada). O passo parcial pode
  // parar antes do platô; aí ele vai até a ponta mais perto.
  const cmSug = calcCm360(sens, dpi, jogo.yaw);
  const cmNoPlato = noPlatoDaCurva(curva, cmSug);
  if (cmNoPlato !== cmSug) sens = naFaixa(passoParcial(inicial, sensFromCm360(cmNoPlato, dpi, jogo.yaw), 1, casas));
  const desfecho = sens === naFaixa(inicial) ? 'empate' : w >= 0.95 ? 'curva' : 'passo';
  return { sens, desfecho, tendencia: null, pico, certeza: p };
}

/**
 * Critério rigoroso de "sugestão decidida" antes do fim do teste (decisão 70). Só a partir de `minRodadas`:
 * - a sugestão está no platô em ≥ 1 − pPlato das curvas sorteadas;
 * - a certeza sobre a sensi anterior está num extremo (≤ wExtremo ou ≥ 1 − wExtremo), então o passo parcial já não
 *   muda com mais rodadas;
 * - as sugestões das `concordam` etapas anteriores eram a mesma (diferença < 3%): várias etapas seguidas concordam.
 * De propósito, quase nunca dispara: o teste deve aproveitar todas as rodadas para afinar a sugestão e a faixa. Na
 * bateria de testes, a partir de 10 rodadas, com 1% e 1% e as duas etapas anteriores concordando, disparou em 0% dos
 * testes (e em ~0,5% com aprendizado ou cansaço de ±1% por rodada). Com 2% e 2% a partir de 8 rodadas eram 0–2%; sem
 * a concordância, com 2% ou 5%, a sugestão final mudava em 14–50% das vezes em que disparava.
 * Mutável só para a bateria de testes.
 */
export const PRECISO_DECISAO = { minRodadas: 10, pPlato: 0.01, wExtremo: 0.01, concordam: 2 };

export function sugestaoDecidida(
  curva: CurvaPessoal | null,
  fim: FimRefino,
  rodadas: number,
  dpi: number,
  jogo: GameProfile,
  anteriores: readonly number[] = [],
): boolean {
  if (!curva || semRelacao(curva) || rodadas < PRECISO_DECISAO.minRodadas || fim.certeza === undefined) return false;
  const ultimas = anteriores.slice(-PRECISO_DECISAO.concordam);
  if (ultimas.length < PRECISO_DECISAO.concordam) return false;
  if (ultimas.some((a) => Math.abs(Math.log(fim.sens / a)) >= Math.log(1 + PRECISO_MUDANCA_MIN))) return false;
  const cm = calcCm360(fim.sens, dpi, jogo.yaw);
  if (cm < curva.testado[0] || cm > curva.testado[1]) return false;
  const w = fim.certeza;
  const extremo = w <= PRECISO_DECISAO.wExtremo || w >= 1 - PRECISO_DECISAO.wExtremo;
  return extremo && probForaDoPlato(curva, cm) <= PRECISO_DECISAO.pPlato;
}