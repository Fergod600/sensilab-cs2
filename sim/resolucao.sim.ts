/**
 * Resolução da mão (Casiez et al. 2008: sensi máxima = menor alvo ÷ resolução da mão) como sinal do ótimo lento.
 * Mede o espalhamento do fim do movimento principal em cm de mão e vê se acompanha o ótimo de cada jogador.
 * npx vitest run -c vitest.sim.config.ts sim/resolucao.sim.ts
 */
import { it } from 'vitest';
import { semAquecimento } from '../src/analysis/suggest';
import type { MetricasAlvo } from '../src/analysis/metrics';
import { curvaVerdadeira, rodada } from '../src/sim/avaliar';
import { populacao } from '../src/sim/populacao';

const out = (s: string): void => console.log(s);
const mediana = (v: number[]): number => {
  const o = [...v].sort((a, b) => a - b);
  return o.length ? (o[(o.length - 1) >> 1]! + o[o.length >> 1]!) / 2 : NaN;
};
const corr = (x: number[], y: number[]): number => {
  const mx = x.reduce((a, b) => a + b, 0) / x.length;
  const my = y.reduce((a, b) => a + b, 0) / y.length;
  const sxy = x.reduce((a, v, i) => a + (v - mx) * (y[i]! - my), 0);
  const sxx = x.reduce((a, v) => a + (v - mx) ** 2, 0);
  const syy = y.reduce((a, v) => a + (v - my) ** 2, 0);
  return sxy / Math.sqrt(sxx * syy);
};

export function candidatos(alvos: MetricasAlvo[], cm: number): Record<string, number> {
  const v = semAquecimento(alvos).filter((a) => a.acertou);
  const mi = v.filter((a) => a.tipo === 'micro');
  const mao = (g: number): number => (g / 360) * cm;
  const mad = (xs: number[]): number => 1.4826 * mediana(xs.map((x) => Math.abs(x - mediana(xs))));
  return {
    'MAD fim micro': mao(mad(mi.map((a) => a.erroFimPrincipal))),
    'MAD fim todos': mao(mad(v.map((a) => a.erroFimPrincipal))),
    'lateral micro': mao(mediana(mi.map((a) => Math.abs(a.erroLateral))) * 1.4826),
    'lateral todos': mao(mediana(v.map((a) => Math.abs(a.erroLateral))) * 1.4826),
    'fim/raio micro': mad(mi.map((a) => a.erroFimPrincipal / a.raio)),
    'mão p90 cm/s': (() => {
      const m = v.filter((a) => a.tipo === 'flick').map((a) => mao(a.picoVel)).sort((a, b) => a - b);
      return m[Math.floor(0.9 * (m.length - 1))] ?? NaN;
    })(),
    'mão máx cm/s': Math.max(...v.map((a) => mao(a.picoVel))),
  };
}

it('resolução da mão × ótimo', () => {
  for (const [nome, seed, larga, escala] of [
    ['larga', 202, true, 1],
    ['DESLOCADA', 303, true, 2.2],
    ['larga A', 42, true, 1],
  ] as const) {
    const jogs = populacao(20, seed, larga, escala);
    const ot = jogs.map((j) => Math.log2(curvaVerdadeira(j, 12).otimoCm));
    for (const cm of [20, 40, 80]) {
      const med: Record<string, number[]> = {};
      jogs.forEach((j, ji) => {
        const c = candidatos(rodada(j, cm, 9_000 + ji * 7 + cm).alvos, cm);
        for (const [k, x] of Object.entries(c)) (med[k] ??= []).push(Math.log2(Math.max(x, 1e-4)));
      });
      out(`${nome.padEnd(9)} ${String(cm).padStart(2)} cm | ` + Object.entries(med).map(([k, x]) => `${k} r=${corr(x, ot).toFixed(2)}`).join(' | '));
    }
    out(`${nome.padEnd(9)} sigma0 verdadeiro r=${corr(jogs.map((j) => Math.log2(j.sigma0Cm)), ot).toFixed(2)} | vMax r=${corr(jogs.map((j) => Math.log2(j.vMaxCmS)), ot).toFixed(2)} | k r=${corr(jogs.map((j) => Math.log2(j.k)), ot).toFixed(2)}`);
  }
});
