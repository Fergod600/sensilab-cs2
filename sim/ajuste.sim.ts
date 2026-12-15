/**
 * Ajusta (população A) e valida (população B) um estimador de log2(cm/360 atual ÷ ótimo) a partir dos sinais de uma
 * rodada. Imprime os coeficientes para copiar em suggest.ts.
 */
import { it } from 'vitest';
import { curvaVerdadeira, rodada } from '../src/sim/avaliar';
import { populacao } from '../src/sim/populacao';
import { sinaisRodada, type SinaisRodada } from '../src/analysis/suggest';

const out = (s: string): void => console.log(s);

const NOMES: (keyof SinaisRodada)[] = ['correcoesLog', 'overshoot', 'erroClique', 'inclinacaoPico'];

function dados(seedPop: number, nJog: number): { X: number[][]; y: number[] } {
  const jogs = populacao(nJog, seedPop);
  const curvas = jogs.map((j) => curvaVerdadeira(j, 12));
  const X: number[][] = [];
  const y: number[] = [];
  jogs.forEach((j, ji) => {
    for (const cm0 of [6, 8, 11, 15, 20, 27, 36, 48, 65, 88, 120, 160, 200]) {
      for (let r = 0; r < 2; r++) {
        const { alvos } = rodada(j, cm0, seedPop * 100_000 + ji * 100 + cm0 * 3 + r);
        const s = sinaisRodada(alvos);
        if (!s) continue;
        X.push([1, Math.log2(cm0 / 40), ...NOMES.map((k) => s[k])]);
        y.push(Math.log2(cm0 / curvas[ji]!.otimoCm));
      }
    }
  });
  return { X, y };
}

function ols(X: number[][], y: number[]): number[] {
  const p = X[0]!.length;
  const A = Array.from({ length: p }, (_, i) => Array.from({ length: p + 1 }, (_, j) => (j < p ? X.reduce((s, r) => s + r[i]! * r[j]!, 0) : X.reduce((s, r, k) => s + r[i]! * y[k]!, 0))));
  for (let i = 0; i < p; i++) A[i]![i]! += 1e-6;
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

const r2 = (X: number[][], y: number[], b: number[]): { r2: number; mae: number } => {
  const pred = X.map((r) => r.reduce((s, x, i) => s + x * b[i]!, 0));
  const my = y.reduce((a, c) => a + c, 0) / y.length;
  const ssr = y.reduce((s, v, i) => s + (v - pred[i]!) ** 2, 0);
  const sst = y.reduce((s, v) => s + (v - my) ** 2, 0);
  return { r2: 1 - ssr / sst, mae: y.reduce((s, v, i) => s + Math.abs(v - pred[i]!), 0) / y.length };
};

it('ajuste e validação', () => {
  const A = dados(42, 20);
  const B = dados(7, 20);
  // modelo só com o prior (log2(cm0/40)), para ver quanto os sinais acrescentam
  const soPrior = (X: number[][]): number[][] => X.map((r) => r.slice(0, 2));
  const bp = ols(soPrior(A.X), A.y);
  const b = ols(A.X, A.y);
  const semPrior = (X: number[][]): number[][] => X.map((r) => [r[0]!, ...r.slice(2)]);
  const bs = ols(semPrior(A.X), A.y);
  out(`n A=${A.y.length} B=${B.y.length}`);
  out(`só prior     | coef ${bp.map((x) => x.toFixed(3)).join(', ')} | A ${JSON.stringify(r2(soPrior(A.X), A.y, bp))} | B ${JSON.stringify(r2(soPrior(B.X), B.y, bp))}`);
  out(`só sinais    | coef ${bs.map((x) => x.toFixed(3)).join(', ')} | A ${JSON.stringify(r2(semPrior(A.X), A.y, bs))} | B ${JSON.stringify(r2(semPrior(B.X), B.y, bs))}`);
  out(`prior+sinais | coef ${b.map((x) => x.toFixed(3)).join(', ')} | A ${JSON.stringify(r2(A.X, A.y, b))} | B ${JSON.stringify(r2(B.X, B.y, b))}`);
  out(`ordem: 1, log2(cm/40), ${NOMES.join(', ')}`);
});
