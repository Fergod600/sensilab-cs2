import { describe, expect, it } from 'vitest';
import { curvaPessoal } from '../src/analysis/curva';
import {
  PRECISO_DECISAO,
  PRECISO_ETAPAS,
  PRECISO_MUDANCA_MIN,
  sugestaoDecidida,
  PRECISO_RAZOES,
  fecharPreciso,
  iniciarPreciso,
  passoParcial,
  registrarEtapaPreciso,
} from '../src/analysis/preciso';
import type { PontoAlvo } from '../src/analysis/suggest';
import { CS2 } from '../src/core/games';
import { calcCm360, sensFromCm360 } from '../src/core/sensitivity';
import type { RodadaCurva } from '../src/storage/history';
import { motivoRefino } from '../src/ui/resultado';
import { DURACAO_PRECISO, RODADAS_PRECISO } from '../src/ui/preciso';

const RUIDO = [1.05, 0.95, 1.02, 0.97, 1.06, 0.94, 1.01, 0.99];
const sens = (cm: number): number => Math.round(sensFromCm360(cm, 800, CS2.yaw) * 100) / 100;

/** rodada sintética: desempenho = 6 × exp(−k·log2(cm ÷ pico)²), 8 alvos, 2 micros */
function rodadaSint(cm: number, pico: number, k = 0.25, r = 0): RodadaCurva {
  return {
    cm,
    alvos: RUIDO.map((f, i): [number, 0 | 1] => {
      const micro = i % 4 === 3 ? 1 : 0;
      return [6 * Math.exp(-k * Math.log2(cm / pico) ** 2) * (micro ? 0.8 : 1) * f * RUIDO[(i + r) % 8]!, micro];
    }),
  };
}
const historico40 = (): RodadaCurva[][] => [0, 1].map((r) => [20, 28, 40, 56, 80].map((cm) => rodadaSint(cm, 40, 0.25, r)));
const pontos = (v: number): PontoAlvo[] => RUIDO.map((f, id) => ({ id, pontos: v * f }));

describe('passo parcial', () => {
  it('w = 0 mantém, w = 1 vai ao alvo, w = 0,5 vai até a metade (em escala log)', () => {
    expect(passoParcial(1, 2, 0, 2)).toBe(1);
    expect(passoParcial(1, 2, 1, 2)).toBe(2);
    expect(passoParcial(1, 2, 0.5, 2)).toBe(1.41);
  });
  it('mudança pequena demais vira "manter"', () => {
    expect(passoParcial(1, 1 + PRECISO_MUDANCA_MIN * 0.9, 1, 2)).toBe(1);
    expect(passoParcial(1, 1.5, 0.05, 2)).toBe(1);
  });
});

describe('teste preciso adaptativo', () => {
  it('sem histórico, a 1ª etapa joga em volta da sensi atual; com histórico, em volta do melhor provável', () => {
    const sem = iniciarPreciso(1.5, [], 800, CS2);
    expect(sem).toMatchObject({ inicial: 1.5, centro: 1.5, etapa: 0 });
    expect(sem.delta).toBeCloseTo(PRECISO_RAZOES[0]! - 1, 10);
    const com = iniciarPreciso(0.8, historico40(), 800, CS2);
    expect(com.inicial).toBe(0.8);
    expect(Math.abs(Math.log2(com.centro / sens(40)))).toBeLessThan(0.15);
  });

  it('depois de cada etapa, a próxima vai para o pico da curva', () => {
    // pessoa com melhor em 40 cm; a etapa jogou em 28 e 56 cm (o 28 rendeu mais que o 56? não: simétrico)
    const e0 = iniciarPreciso(sens(56), [], 800, CS2);
    const rodadas = [rodadaSint(calcCm360(e0.centro / (1 + e0.delta), 800, CS2.yaw), 40), rodadaSint(calcCm360(e0.centro * (1 + e0.delta), 800, CS2.yaw), 40)];
    const e1 = registrarEtapaPreciso(e0, pontos(5), pontos(5.2), rodadas, [], 800, CS2);
    expect(e1.etapa).toBe(1);
    expect(e1.historico).toHaveLength(1);
    expect(e1.inicial).toBe(e0.inicial);
    // o centro se aproxima de 40 cm (sensi maior que a de 56 cm)
    expect(Math.abs(Math.log2(e1.centro / sens(40)))).toBeLessThan(Math.abs(Math.log2(e0.centro / sens(40))));
  });

  it('no fim: longe do melhor, a sugestão anda na direção dele; perto, mantém', () => {
    const c = curvaPessoal(historico40())!;
    const longe = fecharPreciso({ ...iniciarPreciso(sens(90), [], 800, CS2), etapa: 3 }, c, 800, CS2);
    expect(['curva', 'passo']).toContain(longe.desfecho);
    expect(longe.sens).toBeGreaterThan(sens(90));
    expect(longe.sens).toBeLessThanOrEqual(longe.pico!);
    const perto = fecharPreciso({ ...iniciarPreciso(sens(40), [], 800, CS2), etapa: 3 }, c, 800, CS2);
    expect(perto.desfecho).toBe('empate');
    expect(perto.sens).toBe(sens(40));
  });

  it('a curva do meio do teste sai com 2 rodadas em 2 sensis (a prévia completa a forma)', () => {
    expect(curvaPessoal([[rodadaSint(28, 40), rodadaSint(56, 40)]])).toBeNull();
    const c = curvaPessoal([[rodadaSint(28, 40), rodadaSint(56, 40)]], { minimos: false })!;
    expect(c.picoCm).toBeGreaterThan(28);
    expect(c.picoCm).toBeLessThan(56);
  });

  it('o texto do passo parcial mostra o melhor provável e a sugestão', () => {
    const t = motivoRefino({ sens: 1.2, desfecho: 'passo', tendencia: null, pico: 1.35, certeza: 0.6 }, 3, '1.20');
    expect(t).toContain('melhor provável está perto de');
    expect(t).toContain('<strong>1.35</strong>');
    expect(t).toContain('<strong>1.20</strong>');
  });
});

describe('teste preciso longo (decisão 70)', () => {
  it('tem 14 rodadas e o botão diz ~3 min', () => {
    expect(PRECISO_ETAPAS).toBe(7);
    expect(RODADAS_PRECISO).toBe(14);
    expect(iniciarPreciso(1.5, [], 800, CS2).maxEtapas).toBe(7);
    expect(DURACAO_PRECISO).toBe('~3 min');
  });

  it('só declara a sugestão decidida com rodadas suficientes, certeza e as últimas etapas concordando', () => {
    const c = curvaPessoal(historico40())!;
    const fim = fecharPreciso({ ...iniciarPreciso(sens(40), [], 800, CS2), etapa: 5 }, c, 800, CS2);
    const iguais = Array.from({ length: PRECISO_DECISAO.concordam }, () => fim.sens);
    // poucas rodadas
    expect(sugestaoDecidida(c, fim, PRECISO_DECISAO.minRodadas - 2, 800, CS2, iguais)).toBe(false);
    // etapas anteriores discordando
    expect(sugestaoDecidida(c, fim, 10, 800, CS2, iguais.map((v) => v * 1.2))).toBe(false);
    // sem as etapas anteriores
    expect(sugestaoDecidida(c, fim, 10, 800, CS2, [])).toBe(false);
    // sem curva
    expect(sugestaoDecidida(null, fim, 10, 800, CS2, iguais)).toBe(false);
    // curva nítida, sensi no pico, etapas concordando: decidida
    expect(sugestaoDecidida(c, fim, 10, 800, CS2, iguais)).toBe(true);
  });

});
