/**
 * Validação final do app (sugerir + teste preciso como estão no código) em populações que não foram usadas no ajuste
 * dos coeficientes (o ajuste usou a população larga, seed 42). Inclui uma população com ótimo bem mais lento
 * (escala 2,2) para ver o que acontece se a premissa "ótimo perto de 40 cm" estiver errada.
 *
 * npx vitest run -c vitest.sim.config.ts sim/validacao.sim.ts
 */
import { it } from 'vitest';
import { curvaVerdadeira, preciso, quantil, rapidoRepetido, relativo, type Curva } from '../src/sim/avaliar';
import { populacao } from '../src/sim/populacao';

const out = (s: string): void => console.log(s);
const INICIOS = [8, 12, 20, 30, 45, 70, 100, 150];

function linha(nome: string, finais: number[][], curvas: Curva[]): void {
  const perdas = finais.flatMap((l, ji) => l.map((cm) => 1 - relativo(curvas[ji]!, cm)));
  const plato = finais.flatMap((l, ji) => l.map((cm) => cm >= curvas[ji]!.plato[0] && cm <= curvas[ji]!.plato[1])).filter(Boolean).length;
  const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;
  out(
    `${nome.padEnd(34)} | perda média ${pct(perdas.reduce((a, b) => a + b, 0) / perdas.length).padStart(5)} | ` +
      `mediana ${pct(quantil(perdas, 0.5)).padStart(5)} | p90 ${pct(quantil(perdas, 0.9)).padStart(5)} | no platô ${pct(plato / perdas.length)}`,
  );
}

it('validação do app', () => {
  const pops: [string, number, boolean, number][] = [
    ['estreita', 101, false, 1],
    ['larga', 202, true, 1],
    ['DESLOCADA (ótimo lento)', 303, true, 2.2],
  ];
  for (const [nome, seed, larga, escala] of pops) {
    const jogs = populacao(20, seed, larga, escala);
    const curvas = jogs.map((j) => curvaVerdadeira(j, 12));
    const ot = curvas.map((c) => c.otimoCm);
    out(`\n=== população ${nome}: ótimos p10–p50–p90 ${quantil(ot, 0.1).toFixed(0)}–${quantil(ot, 0.5).toFixed(0)}–${quantil(ot, 0.9).toFixed(0)} cm ===`);
    linha('sem mudar', jogs.map(() => INICIOS), curvas);
    const rap = jogs.map((j, ji) => INICIOS.map((cm0, k) => rapidoRepetido(j, cm0, 3, 70_000 + ji * 100 + k).trajeto));
    for (const n of [1, 2, 3]) linha(`teste rápido × ${n}`, rap.map((l) => l.map((t) => t[n]!)), curvas);
    linha('rápido × 1 + preciso', jogs.map((j, ji) => rap[ji]!.map((t, k) => preciso(j, t[1]!, 5000 + ji * 50 + k).trajeto.at(-1)!)), curvas);
    linha('rápido × 1 + preciso ±15% (antigo)', jogs.map((j, ji) => rap[ji]!.map((t, k) => preciso(j, t[1]!, 5000 + ji * 50 + k, { deltaInicial: 0.15 }).trajeto.at(-1)!)), curvas);
    linha('rápido × 2 + preciso', jogs.map((j, ji) => rap[ji]!.map((t, k) => preciso(j, t[2]!, 6000 + ji * 50 + k).trajeto.at(-1)!)), curvas);
  }
});
