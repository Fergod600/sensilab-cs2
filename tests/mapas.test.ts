import { describe, expect, it } from 'vitest';
import { MAPAS, mapaDaRodada, sortearMapa, sortearMapasPreciso } from '../src/aim/mapas';

/** Gerador determinístico para os sorteios. */
const seq = (...vs: number[]) => {
  let i = 0;
  return () => vs[i++ % vs.length]!;
};

describe('mapas do teste', () => {
  it('sorteia qualquer um dos três mapas', () => {
    expect(MAPAS).toHaveLength(3);
    expect(sortearMapa(undefined, () => 0).id).toBe('mapa-1');
    expect(sortearMapa(undefined, () => 0.5).id).toBe('mapa-2');
    expect(sortearMapa(undefined, () => 0.9999).id).toBe('mapa-3');
  });

  it('o preciso usa os três mapas, sem repetir', () => {
    for (const a of [0, 0.4, 0.7, 0.99]) {
      for (const b of [0, 0.5, 0.99]) {
        const ids = sortearMapasPreciso(seq(a, b)).map((m) => m.id);
        expect(new Set(ids).size).toBe(3);
      }
    }
  });

  it('troca de mapa a cada 4 rodadas e volta ao primeiro depois do terceiro', () => {
    const m = sortearMapasPreciso(seq(0, 0)).map((x) => x.id);
    const porRodada = Array.from({ length: 14 }, (_, i) => mapaDaRodada(sortearMapasPreciso(seq(0, 0)), i + 1).id);
    expect(porRodada).toEqual([m[0], m[0], m[0], m[0], m[1], m[1], m[1], m[1], m[2], m[2], m[2], m[2], m[0], m[0]]);
  });
});
