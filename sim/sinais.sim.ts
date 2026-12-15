/** Quais sinais de uma rodada acompanham a distância até o ótimo? (correlação com log2(cm0/ótimo)) */
import { it } from 'vitest';
import { curvaVerdadeira, rodada } from '../src/sim/avaliar';
import { populacao } from '../src/sim/populacao';
import type { MetricasAlvo } from '../src/analysis/metrics';

const out = (s: string): void => console.log(s);
const media = (v: number[]): number => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);

function sinais(alvos: MetricasAlvo[]): Record<string, number> {
  const v = alvos.slice(2).filter((a) => a.acertou);
  const fl = v.filter((a) => a.tipo === 'flick');
  const lx = fl.map((a) => Math.log(a.distancia));
  const ly = fl.map((a) => Math.log(Math.max(1, a.picoVel)));
  const mx = media(lx), my = media(ly);
  const cov = lx.reduce((s, x, i) => s + (x - mx) * (ly[i]! - my), 0);
  const vx = lx.reduce((s, x) => s + (x - mx) ** 2, 0);
  const erros = alvos.reduce((s, a) => s + a.cliquesErrados, 0);
  const reac = v.map((a) => a.reacaoMs).filter((x): x is number => x !== null).sort((a, b) => a - b);
  const r0 = reac[Math.floor(reac.length / 2)] ?? 250;
  return {
    correcoes: media(v.map((a) => a.correcoes)),
    erroClique: erros / (erros + v.length),
    inclinacaoPico: vx > 0 ? cov / vx : 0,
    fracCorrecao: media(v.map((a) => (a.tempoMs - a.fimPrincipalMs) / Math.max(50, a.tempoMs - (a.reacaoMs ?? r0)))),
    principalPorBit: media(v.map((a) => (a.fimPrincipalMs - (a.reacaoMs ?? r0)) / a.dificuldade)),
    overshoot: media(v.map((a) => (a.overshoot > 0 ? 1 : 0))),
    undershoot: media(v.map((a) => (a.undershoot > 0 ? 1 : 0))),
    jitter: media(v.map((a) => a.inversoesPorSeg)),
  };
}

it('sinais × distância ao ótimo', () => {
  const jogs = populacao(16);
  const curvas = jogs.map((j) => curvaVerdadeira(j, 12));
  const xs: number[] = [];
  const ys: Record<string, number[]> = {};
  const porFaixa: Record<string, Record<string, number[]>> = {};
  jogs.forEach((j, ji) => {
    for (const cm0 of [6, 9, 13, 18, 25, 35, 50, 70, 100, 140, 190]) {
      const { alvos } = rodada(j, cm0, 4000 + ji * 20 + cm0);
      const x = Math.log2(cm0 / curvas[ji]!.otimoCm);
      xs.push(x);
      const s = sinais(alvos);
      const faixa = x < -1.5 ? 'a: <-1.5' : x < -0.75 ? 'b: -1.5..-0.75' : x <= 0.75 ? 'c: perto' : x <= 1.5 ? 'd: 0.75..1.5' : 'e: >1.5';
      porFaixa[faixa] ??= {};
      for (const [k, v] of Object.entries(s)) {
        (ys[k] ??= []).push(v);
        (porFaixa[faixa]![k] ??= []).push(v);
      }
    }
  });
  const corr = (a: number[], b: number[]): number => {
    const ma = media(a), mb = media(b);
    const c = a.reduce((s, x, i) => s + (x - ma) * (b[i]! - mb), 0);
    return c / Math.sqrt(a.reduce((s, x) => s + (x - ma) ** 2, 0) * b.reduce((s, x) => s + (x - mb) ** 2, 0));
  };
  out('sinal | correlação com log2(cm0/ótimo) | médias por faixa (log2 cm0/ótimo; negativo = sensi alta demais)');
  const faixas = Object.keys(porFaixa).sort();
  out('faixas: ' + faixas.map((f) => `${f} (n=${porFaixa[f]!.correcoes!.length})`).join(' , '));
  for (const k of Object.keys(ys)) {
    out(`${k} | ${corr(xs, ys[k]!).toFixed(2)} | ${faixas.map((f) => media(porFaixa[f]![k]!).toFixed(3)).join(' / ')}`);
  }
});
