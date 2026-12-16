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

  it('o segundo mapa do preciso nunca repete o primeiro', () => {
    for (const a of [0, 0.4, 0.7, 0.99]) {
      for (const b of [0, 0.5, 0.99]) {
        const [m1, m2] = sortearMapasPreciso(seq(a, b));
        expect(m2.id).not.toBe(m1.id);
      }
    }
  });

  it('rodadas 1 a 4 no primeiro mapa, 5 e 6 no segundo', () => {
    const mapas = sortearMapasPreciso(seq(0, 0));
    expect([1, 2, 3, 4, 5, 6].map((n) => mapaDaRodada(mapas, n).id)).toEqual([
      mapas[0].id, mapas[0].id, mapas[0].id, mapas[0].id, mapas[1].id, mapas[1].id,
    ]);
  });
});
