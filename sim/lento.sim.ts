/**
 * De onde vem a perda de quem tem o ótimo lento? Separa o custo da trava 20–80 (o melhor possível dentro dela)
 * do custo da regra, por faixa de ótimo.
 * npx vitest run -c vitest.sim.config.ts sim/lento.sim.ts
 */
import { it } from 'vitest';
import { curvaVerdadeira, rapidoRepetido, relativo } from '../src/sim/avaliar';
import { populacao } from '../src/sim/populacao';

const out = (s: string): void => console.log(s);
const INICIOS = [8, 12, 20, 30, 45, 70, 100, 150];
const media = (v: number[]): number => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN);
const pct = (x: number): string => `${(x * 100).toFixed(1)}%`.padStart(6);

it('ótimo lento', () => {
  for (const [nome, seed, larga, escala] of [
    ['larga', 202, true, 1],
    ['DESLOCADA', 303, true, 2.2],
  ] as const) {
    const jogs = populacao(20, seed, larga, escala);
    const curvas = jogs.map((j) => curvaVerdadeira(j, 12));
    const faixas: Record<string, { oraculo: number[]; regra: number[]; n: number }> = {};
    jogs.forEach((j, ji) => {
      const c = curvas[ji]!;
      const ot = c.otimoCm;
      const f = ot < 40 ? '< 40' : ot <= 80 ? '40–80' : '> 80';
      const grade = Array.from({ length: 41 }, (_, i) => 20 * 4 ** (i / 40));
      const oraculo = 1 - Math.max(...grade.map((cm) => relativo(c, cm)));
      const finais = INICIOS.map((cm0, k) => rapidoRepetido(j, cm0, 2, 70_000 + ji * 100 + k).trajeto[2]!);
      const g = (faixas[f] ??= { oraculo: [], regra: [], n: 0 });
      g.n++;
      g.oraculo.push(oraculo);
      for (const cm of finais) g.regra.push(1 - relativo(c, cm));
      out(`${nome} j${ji + 1} ótimo ${ot.toFixed(0).padStart(3)} platô ${c.plato.map((x) => x.toFixed(0)).join('–').padEnd(7)} | oráculo 20–80 ${pct(oraculo)} | regra ${pct(media(finais.map((cm) => 1 - relativo(c, cm))))} | finais ${finais.map((x) => x.toFixed(0)).join(' ')}`);
    });
    out(`=== ${nome}`);
    for (const [f, g] of Object.entries(faixas)) out(`  ótimo ${f.padEnd(6)} n=${g.n} | oráculo 20–80 ${pct(media(g.oraculo))} | regra ${pct(media(g.regra))}`);
  }
});
