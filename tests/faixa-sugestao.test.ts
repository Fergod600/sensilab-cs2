import { describe, expect, it } from 'vitest';
import { CURVA_FAIXA_TETO, faixaComSugestao, noPlatoDaCurva, type CurvaPessoal } from '../src/analysis/curva';
import { CS2 } from '../src/core/games';
import { calcCm360 } from '../src/core/sensitivity';

const cm = (sens: number): number => calcCm360(sens, 800, CS2.yaw);

/** O caso real de 16/12: pico em 1.07, platô de 97% de 0.81 a 1.40, faixa cortada em 0.93–1.23. */
function curvaDoCaso(): CurvaPessoal {
  const pico = cm(1.07);
  return {
    picoCm: pico,
    plato: [cm(1.4), cm(0.81)],
    faixa: [Math.max(cm(1.4), pico / (1 + CURVA_FAIXA_TETO)), Math.min(cm(0.81), pico * (1 + CURVA_FAIXA_TETO))],
  } as CurvaPessoal;
}
const contem = (f: [number, number], c: number): boolean => c >= f[0] * 0.9999 && c <= f[1] * 1.0001;

describe('a sugestão fica dentro da faixa (decisão 72)', () => {
  it('a sensi mantida (1.25, no platô) entra na faixa, que continua com ±15%', () => {
    const c = curvaDoCaso();
    expect(contem(c.faixa, cm(1.25))).toBe(false); // o problema: a faixa cortada deixava 1.25 de fora
    const f = faixaComSugestao(c, cm(1.25));
    expect(contem(f, cm(1.25))).toBe(true);
    expect(contem(f, c.picoCm)).toBe(true);
    expect(f[1] / f[0]).toBeCloseTo((1 + CURVA_FAIXA_TETO) ** 2, 6);
  });

  it('sugestão perto do pico: a faixa não muda', () => {
    const c = curvaDoCaso();
    const f = faixaComSugestao(c, cm(1.1));
    expect(f[0]).toBeCloseTo(c.faixa[0], 8);
    expect(f[1]).toBeCloseTo(c.faixa[1], 8);
  });

  it('a faixa não sai do platô', () => {
    const c = curvaDoCaso();
    const f = faixaComSugestao(c, cm(1.38));
    expect(f[0]).toBeGreaterThanOrEqual(c.plato[0] * 0.9999);
    expect(contem(f, cm(1.38))).toBe(true);
  });

  it('uma sugestão fora do platô anda até a ponta mais perto', () => {
    const c = curvaDoCaso();
    expect(noPlatoDaCurva(c, cm(2))).toBeCloseTo(c.plato[0], 10);
    expect(noPlatoDaCurva(c, cm(0.6))).toBeCloseTo(c.plato[1], 10);
    expect(noPlatoDaCurva(c, cm(1.2))).toBe(cm(1.2));
  });
});
