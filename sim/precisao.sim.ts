/**
 * Precisão da sugestão atual numa população de jogadores simulados.
 * npx vitest run -c vitest.sim.config.ts sim/precisao.sim.ts
 */
import { it } from 'vitest';
import { curvaVerdadeira, preciso, quantil, rapidoRepetido, relativo, type Curva } from '../src/sim/avaliar';
import { populacao } from '../src/sim/populacao';

const out = (s: string): void => console.log(s);
const INICIOS = [12, 20, 35, 60, 100, 150];
const N_JOG = 24;

function resumo(nome: string, perdas: number[], erros: number[], noPlato: number[]): void {
  const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;
  out(
    `${nome.padEnd(28)} | perda mediana ${pct(quantil(perdas, 0.5))} | p90 ${pct(quantil(perdas, 0.9))} | ` +
      `erro |log2| mediano ${quantil(erros, 0.5).toFixed(2)} | no platô ${pct(noPlato.reduce((a, b) => a + b, 0) / noPlato.length)}`,
  );
}

it('precisão atual', () => {
  const jogs = populacao(N_JOG);
  const curvas: Curva[] = jogs.map((j) => curvaVerdadeira(j));
  out('jogador | ótimo cm/360 | platô 97%');
  curvas.forEach((c, i) => out(`${jogs[i]!.nome} | ${c.otimoCm.toFixed(0)} | ${c.plato[0].toFixed(0)}–${c.plato[1].toFixed(0)}`));

  const coletar = (cmFinal: (j: number, cm0: number, seed: number) => number): [number[], number[], number[]] => {
    const perdas: number[] = [];
    const erros: number[] = [];
    const noPlato: number[] = [];
    jogs.forEach((_, j) => {
      const c = curvas[j]!;
      INICIOS.forEach((cm0, k) => {
        const cm = cmFinal(j, cm0, 1000 * j + k);
        perdas.push(1 - relativo(c, cm));
        erros.push(Math.abs(Math.log2(cm / c.otimoCm)));
        noPlato.push(cm >= c.plato[0] && cm <= c.plato[1] ? 1 : 0);
      });
    });
    return [perdas, erros, noPlato];
  };

  resumo('ponto de partida', ...coletar((_, cm0) => cm0));
  const rap = new Map<string, number[]>();
  jogs.forEach((j, ji) =>
    INICIOS.forEach((cm0, k) => rap.set(`${ji}-${k}`, rapidoRepetido(j, cm0, 6, 1000 * ji + k).trajeto)),
  );
  for (const n of [1, 2, 3, 6]) {
    resumo(`rápido × ${n}`, ...coletar((j, cm0) => rap.get(`${j}-${INICIOS.indexOf(cm0)}`)![n]!));
  }
  resumo('preciso', ...coletar((j, cm0, s) => preciso(jogs[j]!, cm0, s).trajeto.at(-1)!));
  resumo(
    'rápido × 2 + preciso',
    ...coletar((j, cm0, s) => preciso(jogs[j]!, rap.get(`${j}-${INICIOS.indexOf(cm0)}`)![2]!, s).trajeto.at(-1)!),
  );
});
