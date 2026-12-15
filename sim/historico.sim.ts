/**
 * Dois testes rápidos em sensis diferentes: o 2º usa também o que o 1º mediu? (passo 3 do plano do ótimo lento)
 * Cada jogador faz o teste 1 em cm0, segue a regra do app até cm1 e faz o teste 2 em cm1. A sugestão do teste 2 usa
 * só o teste 2 (como hoje) ou os dois juntos. Ajuste na população larga (seed 42), validação nas outras.
 * npx vitest run -c vitest.sim.config.ts sim/historico.sim.ts
 */
import { it } from 'vitest';
import { estimarLog2, fatorDaEstimativa, sinaisRodada, semAquecimento, velocidadeMaoCmS } from '../src/analysis/suggest';
import type { MetricasAlvo } from '../src/analysis/metrics';
import { curvaVerdadeira, quantil, relativo, rodada, type Curva } from '../src/sim/avaliar';
import { populacao } from '../src/sim/populacao';
import type { PerfilJogador } from '../src/sim/jogador';

const out = (s: string): void => console.log(s);
const media = (v: number[]): number => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);

interface Medida {
  cm: number;
  centro: number;
  over: number;
  maoLog: number;
}
function medir(alvos: MetricasAlvo[], cm: number): Medida | null {
  const s = sinaisRodada(alvos, cm);
  if (!s) return null;
  const fl = semAquecimento(alvos).filter((a) => a.acertou && a.tipo === 'flick');
  const mao = fl.map((a) => velocidadeMaoCmS(a.picoVel, cm)).sort((a, b) => a - b);
  return { cm, centro: Math.log2(cm / 40), over: s.overshootPond, maoLog: Math.log2(Math.max(mao[Math.floor(0.9 * (mao.length - 1))] ?? 10, 10) / 50) };
}
/** passo da regra atual do app (sem a trava da mão, que quase nunca dispara aqui) */
function passoApp(m: Medida, alvos: MetricasAlvo[]): number {
  const s = sinaisRodada(alvos, m.cm)!;
  return limitar(m.cm, Math.log2(fatorDaEstimativa(estimarLog2(s, m.cm))));
}
function limitar(cm: number, passoLog: number): number {
  // passo em log2 da SENSI: + = sensi maior = cm menor
  const novo = cm / 2 ** passoLog;
  return passoLog > 0 ? Math.max(novo, Math.min(cm, 20)) : Math.min(novo, Math.max(cm, 80));
}

type Par = { m1: Medida; m2: Medida; y: number };
const CONJ: Record<string, (p: Par) => number[]> = {
  'só o teste 2 (hoje)': ({ m2 }) => [1, m2.centro, m2.over],
  '+ overshoot do teste 1': ({ m1, m2 }) => [1, m2.centro, m2.over, m1.over, m1.centro],
  '+ mão nos dois': ({ m1, m2 }) => [1, m2.centro, m2.over, m1.over, m1.centro, m1.maoLog, m2.maoLog],
  'só teste 2 + mão': ({ m2 }) => [1, m2.centro, m2.over, m2.maoLog],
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

const INICIOS = [8, 12, 20, 30, 45, 70, 100, 150];
function pares(jogs: PerfilJogador[], curvas: Curva[], seed: number): (Par & { ji: number })[] {
  const d: (Par & { ji: number })[] = [];
  jogs.forEach((j, ji) => {
    INICIOS.forEach((cm0, k) => {
      for (let r = 0; r < 2; r++) {
        const a1 = rodada(j, cm0, seed + ji * 1000 + k * 10 + r, undefined, (k + r) % 5).alvos;
        const m1 = medir(a1, cm0);
        if (!m1) continue;
        const cm1 = passoApp(m1, a1);
        const a2 = rodada(j, cm1, seed + 500 + ji * 1000 + k * 10 + r, undefined, (k + r + 2) % 5).alvos;
        const m2 = medir(a2, cm1);
        if (!m2) continue;
        d.push({ m1, m2, y: Math.log2(cm1 / curvas[ji]!.otimoCm), ji });
      }
    });
  });
  return d;
}

it('histórico de dois testes', () => {
  const jA = populacao(24, 42, true);
  const cA = jA.map((j) => curvaVerdadeira(j, 12));
  const dA = pares(jA, cA, 900_000);
  const pops = ([['larga', 7, true, 1], ['estreita', 8, false, 1], ['deslocada', 9, true, 2.2]] as const).map(([nome, seed, larga, esc]) => {
    const j = populacao(14, seed, larga, esc);
    const c = j.map((x) => curvaVerdadeira(x, 12));
    return { nome, c, d: pares(j, c, 400_000) };
  });
  for (const [nome, f] of Object.entries(CONJ)) {
    const coef = resolver(dA.map(f), dA.map((x) => x.y));
    const est = (p: Par): number => f(p).reduce((a, v, i) => a + v * coef[i]!, 0);
    const linhas = pops.map((p) => {
      const perdas: number[] = [];
      let plato = 0;
      for (const x of p.d) {
        const c = p.c[x.ji]!;
        const cm = limitar(x.m2.cm, Math.log2(fatorDaEstimativa(est(x))));
        perdas.push(1 - relativo(c, cm));
        if (cm >= c.plato[0] && cm <= c.plato[1]) plato++;
      }
      return `${p.nome} erro ${media(p.d.map((x) => Math.abs(est(x) - x.y))).toFixed(3)} perda ${(media(perdas) * 100).toFixed(1)}% p90 ${(quantil(perdas, 0.9) * 100).toFixed(1)}% platô ${((plato / perdas.length) * 100).toFixed(0)}%`;
    });
    out(`## ${nome.padEnd(24)} | coef ${coef.map((c) => c.toFixed(2)).join(', ')}\n   ${linhas.join(' | ')}`);
  }
});
