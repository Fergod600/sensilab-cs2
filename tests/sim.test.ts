/**
 * Checagens rápidas com o simulador (src/sim/). Os experimentos completos ficam em sim/ (vitest.sim.config.ts).
 */
import { describe, expect, it } from 'vitest';
import { sugerir } from '../src/analysis/suggest';
import { CS2 } from '../src/core/games';
import { DPI_SIM, desempenhoVerdadeiro, rodada } from '../src/sim/avaliar';
import { PERFIL_BASE } from '../src/sim/jogador';

const SEEDS = [1, 2, 3, 4];
const desempenho = (cm: number): number =>
  SEEDS.reduce((s, seed) => {
    const r = rodada(PERFIL_BASE, cm, seed);
    return s + desempenhoVerdadeiro(r.alvos, r.reacoes);
  }, 0) / SEEDS.length;
const sugestao = (cm: number, seed: number) => {
  const r = rodada(PERFIL_BASE, cm, seed);
  return sugerir({ jogo: CS2, sens: r.sens, dpi: DPI_SIM, rawInput: true, alvos: r.alvos, tracking: null });
};

describe('simulador', () => {
  it('reproduz a forma do estudo da NVIDIA: platô no meio, queda nas pontas', () => {
    const [d5, d40, d160] = [5, 40, 160].map(desempenho);
    expect(d40!).toBeGreaterThan(d5! * 1.15);
    expect(d40!).toBeGreaterThan(d160! * 1.05);
  });

  it('sugestão aumenta a sensi a partir de 150 cm/360 e reduz a partir de 10 cm/360', () => {
    for (const seed of SEEDS) {
      expect(sugestao(150, seed).cm360Recomendado).toBeLessThan(150 * 0.75);
      expect(sugestao(10, seed).cm360Recomendado).toBeGreaterThan(10 * 1.3);
    }
  });

  it('perto do ótimo a sugestão quase não mexe', () => {
    for (const seed of SEEDS) {
      const s = sugestao(40, seed);
      expect(Math.abs(Math.log2(s.cm360Recomendado / 40))).toBeLessThan(0.35);
    }
  });
});
