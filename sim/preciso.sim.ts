/**
 * Variações do teste preciso (passo inicial e |t| mínimo) depois de 2 testes rápidos, com jogadores que clicam com
 * pressa. npx vitest run -c vitest.sim.config.ts sim/preciso.sim.ts
 */
import { it } from 'vitest';
import { curvaVerdadeira, preciso, quantil, rapidoRepetido, relativo } from '../src/sim/avaliar';
import { populacao } from '../src/sim/populacao';

const INICIOS = [8, 12, 20, 30, 45, 70, 100, 150];
it('teste preciso', () => {
  for (const [nome, seed, larga] of [['estreita', 111, false], ['larga', 222, true]] as const) {
    const jogs = populacao(16, seed, larga);
    const curvas = jogs.map((j) => curvaVerdadeira(j, 12));
    const base = jogs.map((j, ji) => INICIOS.map((cm0, k) => rapidoRepetido(j, cm0, 2, 80_000 + ji * 100 + k).trajeto[2]!));
    const linha = (rot: string, finais: number[][]): void => {
      const perdas = finais.flatMap((l, ji) => l.map((cm) => 1 - relativo(curvas[ji]!, cm)));
      const plato = finais.flatMap((l, ji) => l.map((cm) => cm >= curvas[ji]!.plato[0] && cm <= curvas[ji]!.plato[1])).filter(Boolean).length;
      const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;
      console.log(`${nome.padEnd(9)} ${rot.padEnd(26)} | perda média ${pct(perdas.reduce((a, b) => a + b, 0) / perdas.length)} | p90 ${pct(quantil(perdas, 0.9))} | no platô ${pct(plato / perdas.length)}`);
    };
    linha('2 rápidos, sem preciso', base);
    for (const d of [0.3, 0.5]) {
      for (const t of [1, 1.5, 2]) {
        linha(`preciso ±${d} |t|≥${t}`, jogs.map((j, ji) => base[ji]!.map((cm, k) => preciso(j, cm, 9100 + ji * 50 + k, { deltaInicial: d, tMin: t }).trajeto.at(-1)!)));
      }
    }
  }
});
