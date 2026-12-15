/**
 * Sinais que os artigos concordam (ver docs/pesquisa.md, seção 10) contra a regra atual (centro + overshoot).
 * Cada conjunto é ajustado na população A (larga, seed 42) e validado em B (outras sementes) e no ótimo deslocado.
 * npx vitest run -c vitest.sim.config.ts sim/consenso.sim.ts
 */
import { it } from 'vitest';
import { semAquecimento } from '../src/analysis/suggest';
import type { MetricasAlvo } from '../src/analysis/metrics';
import { curvaVerdadeira, quantil, relativo, rodada, type Curva } from '../src/sim/avaliar';
import { populacao } from '../src/sim/populacao';
import type { PerfilJogador } from '../src/sim/jogador';

const out = (s: string): void => console.log(s);
const media = (v: number[]): number => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);
const mediana = (v: number[]): number => {
  const o = [...v].sort((a, b) => a - b);
  return o.length ? (o[(o.length - 1) >> 1]! + o[o.length >> 1]!) / 2 : 0;
};
const pond = (v: number[], w: number[]): number => {
  const sw = w.reduce((a, b) => a + b, 0);
  return sw ? v.reduce((a, x, i) => a + x * w[i]!, 0) / sw : 0;
};

interface Bruto {
  centro: number;
  /** quanto (log2) o cm/360 está fora de 20–80; 0 dentro */
  fora: number;
  over: number;
  overPond: number;
  overMicro: number;
  overFlick: number;
  corrPond: number;
  corrMicro: number;
  maoP90: number;
  /** log2(p90 da velocidade de pico da mão nos flicks ÷ 50 cm/s) */
  maoLog: number;
  /** log2(espalhamento lateral do fim do movimento principal, em cm de mão ÷ 0,05) */
  latLog: number;
}
function brutos(alvos: MetricasAlvo[], cm: number): Bruto | null {
  const v = semAquecimento(alvos).filter((a) => a.acertou);
  if (v.length < 6) return null;
  const mi = v.filter((a) => a.tipo === 'micro');
  const fl = v.filter((a) => a.tipo === 'flick');
  const ov = (a: MetricasAlvo): number => (a.overshoot > 0 ? 1 : 0);
  const mao = fl.map((a) => (a.picoVel / 360) * cm).sort((a, b) => a - b);
  return {
    centro: Math.log2(cm / 40),
    fora: cm > 80 ? Math.log2(cm / 80) : cm < 20 ? Math.log2(cm / 20) : 0,
    over: media(v.map(ov)),
    overPond: pond(v.map(ov), v.map((a) => a.dificuldade)),
    overMicro: media(mi.map(ov)),
    overFlick: media(fl.map(ov)),
    corrPond: Math.log2(pond(v.map((a) => a.correcoes), v.map((a) => a.dificuldade)) + 0.25),
    corrMicro: Math.log2(media(mi.map((a) => a.correcoes)) + 0.25),
    // Casiez et al. 2008: limite do braço ~150 cm/s; o sinal começa em 100 cm/s
    maoLog: Math.log2(Math.max(mao[Math.floor(0.9 * (mao.length - 1))] ?? 10, 10) / 50),
    latLog: Math.log2(Math.max((mediana(v.map((a) => Math.abs(a.erroLateral))) * 1.4826 * cm) / 360, 1e-3) / 0.05),
    maoP90: Math.max(0, Math.min(1, ((mao[Math.floor(0.9 * (mao.length - 1))] ?? 0) - 100) / 50)),
  };
}

const CONJUNTOS: Record<string, (b: Bruto) => number[]> = {
  'atual: centro+over ponderado': (b) => [1, b.centro, b.overPond],
  'centro+overPond+maoLog': (b) => [1, b.centro, b.overPond, b.maoLog],
  'centro+overPond+maoLog+latLog': (b) => [1, b.centro, b.overPond, b.maoLog, b.latLog],
  'centro+overPond+maoLog·centro': (b) => [1, b.centro, b.overPond, b.maoLog, b.maoLog * b.centro],
};

function resolver(X: number[][], y: number[]): number[] {
  const p = X[0]!.length;
  const A = Array.from({ length: p }, (_, i) =>
    Array.from({ length: p + 1 }, (_, k) => (k < p ? X.reduce((s, r) => s + r[i]! * r[k]!, 0) : X.reduce((s, r, n) => s + r[i]! * y[n]!, 0))),
  );
  for (let i = 0; i < p; i++) A[i]![i]! += 1e-3;
  for (let c = 0; c < p; c++) {
    let piv = c;
    for (let r = c + 1; r < p; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[piv]![c]!)) piv = r;
    [A[c], A[piv]] = [A[piv]!, A[c]!];
    for (let r = 0; r < p; r++) {
      if (r === c) continue;
      const f = A[r]![c]! / A[c]![c]!;
      for (let k = c; k <= p; k++) A[r]![k]! -= f * A[c]![k]!;
    }
  }
  return A.map((r, i) => r[p]! / r[i]!);
}

function dados(jogs: PerfilJogador[], curvas: Curva[], seed: number): { b: Bruto; y: number }[] {
  const d: { b: Bruto; y: number }[] = [];
  jogs.forEach((j, ji) => {
    for (const cm0 of [6, 8, 11, 15, 20, 27, 36, 48, 65, 88, 120, 160, 200]) {
      for (let r = 0; r < 2; r++) {
        const b = brutos(rodada(j, cm0, seed + ji * 100 + cm0 * 3 + r).alvos, cm0);
        if (b) d.push({ b, y: Math.log2(cm0 / curvas[ji]!.otimoCm) });
      }
    }
  });
  return d;
}

const INICIOS = [8, 12, 20, 30, 45, 70, 100, 150];
function simular(f: (b: Bruto) => number[], coef: number[], jogs: PerfilJogador[], curvas: Curva[], n: number): string {
  const perdas: number[] = [];
  let plato = 0;
  jogs.forEach((j, ji) => {
    const c = curvas[ji]!;
    INICIOS.forEach((cm0, k) => {
      let cm = cm0;
      for (let r = 0; r < n; r++) {
        const b = brutos(rodada(j, cm, 55_000 + ji * 1000 + k * 10 + r, undefined, (k + r) % 5).alvos, cm);
        if (!b) continue;
        const x = f(b).reduce((a, v, i) => a + v * coef[i]!, 0);
        const passo = Math.max(-1, Math.min(1, -0.8 * x));
        if (Math.abs(passo) < 0.2) continue;
        const novo = cm * 2 ** passo;
        cm = passo < 0 ? Math.max(novo, Math.min(cm, 20)) : Math.min(novo, Math.max(cm, 80));
      }
      perdas.push(1 - relativo(c, cm));
      if (cm >= c.plato[0] && cm <= c.plato[1]) plato++;
    });
  });
  const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;
  return `perda ${pct(media(perdas)).padStart(5)} p90 ${pct(quantil(perdas, 0.9)).padStart(5)} platô ${pct(plato / perdas.length).padStart(6)}`;
}

it('consenso', () => {
  const jA = populacao(24, 42, true);
  const cA = jA.map((j) => curvaVerdadeira(j, 12));
  const dA = dados(jA, cA, 777_000);
  const vals: [string, number, boolean, number][] = [['larga', 7, true, 1], ['estreita', 8, false, 1], ['deslocada', 9, true, 2.2]];
  const pops = vals.map(([nome, seed, larga, esc]) => {
    const j = populacao(14, seed, larga, esc);
    const c = j.map((x) => curvaVerdadeira(x, 12));
    return { nome, j, c, d: dados(j, c, 333_000) };
  });
  for (const [nome, f] of Object.entries(CONJUNTOS)) {
    const coef = resolver(dA.map((x) => f(x.b)), dA.map((x) => x.y));
    const mae = (d: { b: Bruto; y: number }[]): string =>
      media(d.map((x) => Math.abs(f(x.b).reduce((a, v, i) => a + v * coef[i]!, 0) - x.y))).toFixed(3);
    const media2 = (d: { b: Bruto; y: number }[]): string => {
      const e: number[] = [];
      for (let i = 0; i + 1 < d.length; i += 2) {
        if (d[i]!.y !== d[i + 1]!.y) continue;
        const est = (x: { b: Bruto }): number => f(x.b).reduce((a, v, k) => a + v * coef[k]!, 0);
        e.push(Math.abs((est(d[i]!) + est(d[i + 1]!)) / 2 - d[i]!.y));
      }
      return media(e).toFixed(3);
    };
    out(`   erro com média de 2 rodadas na mesma sensi: ${pops.map((p) => `${p.nome} ${media2(p.d)}`).join(' | ')}`);
    out(`\n## ${nome} | coef ${coef.map((c) => c.toFixed(3)).join(', ')} | erro A ${mae(dA)} | ${pops.map((p) => `erro ${p.nome} ${mae(p.d)}`).join(' | ')}`);
    for (const p of pops) out(`   ${p.nome.padEnd(9)} 1 teste: ${simular(f, coef, p.j, p.c, 1)} | 2 testes: ${simular(f, coef, p.j, p.c, 2)}`);
  }
});
