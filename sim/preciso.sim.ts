/**
 * Variações do teste preciso (passo inicial e |t| mínimo) depois de 2 testes rápidos, com jogadores que clicam com
 * pressa. npx vitest run -c vitest.sim.config.ts sim/preciso.sim.ts
 */
import { it } from 'vitest';
import { curvaVerdadeira, preciso, quantil, rapidoRepetido, relativo } from '../src/sim/avaliar';
import { populacao } from '../src/sim/populacao';

const INICIOS = [8, 12, 20, 30, 45, 70, 100, 150];
it('teste preciso', () => {
  for (const [nome, seed, larga, escala] of [['estreita', 111, false, 1], ['larga', 222, true, 1], ['deslocada', 333, true, 2.2]] as const) {
    const jogs = populacao(16, seed, larga, escala);
    const curvas = jogs.map((j) => curvaVerdadeira(j, 12));
    const base = jogs.map((j, ji) => INICIOS.map((cm0, k) => rapidoRepetido(j, cm0, 2, 80_000 + ji * 100 + k).trajeto[2]!));
    const linha = (rot: string, finais: number[][]): void => {
      const perdas = finais.flatMap((l, ji) => l.map((cm) => 1 - relativo(curvas[ji]!, cm)));
      const plato = finais.flatMap((l, ji) => l.map((cm) => cm >= curvas[ji]!.plato[0] && cm <= curvas[ji]!.plato[1])).filter(Boolean).length;
      const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;
      console.log(`${nome.padEnd(9)} ${rot.padEnd(26)} | perda média ${pct(perdas.reduce((a, b) => a + b, 0) / perdas.length)} | p90 ${pct(quantil(perdas, 0.9))} | no platô ${pct(plato / perdas.length)}`);
    };
    linha('2 rápidos, sem preciso', base);
    const S15 = { flicks: 10, micros: 5, trackingMs: 0, preparoMs: 0 };
    const S20 = { flicks: 13, micros: 7, trackingMs: 0, preparoMs: 0 };
    const var_: [string, Parameters<typeof preciso>[3]][] = [
      ['atual: 3×10, Welch 1,5', {}],
      ['3×10 pareado 1,5', { pareado: true }],
      ['2×15 pareado 1,5 (mesmo tempo)', { pareado: true, seq: S15, etapas: 2 }],
      ['3×15 pareado 1,5', { pareado: true, seq: S15 }],
      ['3×15 pareado 2', { pareado: true, seq: S15, tMin: 2 }],
      ['3×20 pareado 2', { pareado: true, seq: S20, tMin: 2 }],
      ['3×20 pareado 2 + expandir', { pareado: true, seq: S20, tMin: 2, expandir: true }],
    ];
    for (const [rot, op] of var_) linha(rot, jogs.map((j, ji) => base[ji]!.map((cm, k) => preciso(j, cm, 9100 + ji * 50 + k, op).trajeto.at(-1)!)));
  }
});
