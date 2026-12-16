import { describe, expect, it } from 'vitest';
import { progressoRolagem } from '../src/ui/rolagem';

describe('quanto a rolagem andou (fundo que acompanha)', () => {
  it('0 no topo, 1 depois de 1,2 tela, nunca passa de 1 nem fica negativo', () => {
    expect(progressoRolagem(0, 1000)).toBe(0);
    expect(progressoRolagem(600, 1000)).toBeCloseTo(0.5);
    expect(progressoRolagem(1200, 1000)).toBe(1);
    expect(progressoRolagem(5000, 1000)).toBe(1);
    expect(progressoRolagem(-40, 1000)).toBe(0);
    expect(progressoRolagem(300, 0)).toBe(0);
  });

  it('em página longa, o 1 chega só no fim dela', () => {
    expect(progressoRolagem(1500, 1000, 3000)).toBeCloseTo(0.5);
    expect(progressoRolagem(3000, 1000, 3000)).toBe(1);
    // página curta: vale a regra de 1,2 tela
    expect(progressoRolagem(600, 1000, 300)).toBeCloseTo(0.5);
  });
});
