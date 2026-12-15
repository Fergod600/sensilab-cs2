/**
 * Compara políticas de sugestão (perda de desempenho na sensi final) em populações de validação.
 * As políticas novas são ajustadas na população A (larga, seed 42) e avaliadas nas populações B (seed 7).
 */
import { it } from 'vitest';
import { CS2 } from '../src/core/games';
import { calcCm360 } from '../src/core/sensitivity';
import { sinaisRodada, sugerir } from '../src/analysis/suggest';
import { DPI_SIM, curvaVerdadeira, quantil, relativo, rodada, type Curva } from '../src/sim/avaliar';
import { populacao } from '../src/sim/populacao';
import type { MetricasAlvo } from '../src/analysis/metrics';
import type { PerfilJogador } from '../src/sim/jogador';

const out = (s: string): void => console.log(s);
type Politica = (alvos: MetricasAlvo[], cm: number, sens: number) => number;

const atual: Politica = (alvos, _cm, sens) =>
  calcCm360(sugerir({ jogo: CS2, sens, dpi: DPI_SIM, rawInput: true, alvos, tracking: null }).sensRecomendada, DPI_SIM, CS2.yaw);

/** x̂ = b·[1, log2(cm/C), sinais]; passo = −g·x̂ limitado a ±cap (log2). */
function estimador(b: number[], C: number, g: number, cap: number, zona = 0): Politica {
  return (alvos, cm) => {
    const s = sinaisRodada(alvos);
    if (!s) return cm;
    const f = [1, Math.log2(cm / C), s.correcoesLog, s.overshoot, s.erroClique, s.inclinacaoPico];
    const x = f.reduce((acc, v, i) => acc + v * (b[i] ?? 0), 0);
    if (Math.abs(x) < zona) return cm;
    const passo = Math.max(-cap, Math.min(cap, -g * x));
    return cm * 2 ** passo;
  };
}

function ajustar(jogs: PerfilJogador[], curvas: Curva[], comPrior: boolean, C: number, mascara = [1, 1, 1, 1, 1, 1]): number[] {
  const X: number[][] = [];
  const y: number[] = [];
  jogs.forEach((j, ji) => {
    for (const cm0 of [6, 8, 11, 15, 20, 27, 36, 48, 65, 88, 120, 160, 200]) {
      for (let r = 0; r < 2; r++) {
        const { alvos } = rodada(j, cm0, 777_000 + ji * 100 + cm0 * 3 + r);
        const s = sinaisRodada(alvos);
        if (!s) continue;
        X.push([1, comPrior ? Math.log2(cm0 / C) : 0, s.correcoesLog, s.overshoot, s.erroClique, s.inclinacaoPico].map((v, i) => v * mascara[i]!));
        y.push(Math.log2(cm0 / curvas[ji]!.otimoCm));
      }
    }
  });
  const p = X[0]!.length;
  const A = Array.from({ length: p }, (_, i) => Array.from({ length: p + 1 }, (_, k) => (k < p ? X.reduce((s, r) => s + r[i]! * r[k]!, 0) : X.reduce((s, r, n) => s + r[i]! * y[n]!, 0))));
  for (let i = 0; i < p; i++) A[i]![i]! += 1e-3;
  for (let c = 0; c < p; c++) {
    let piv = c;
    for (let r = c + 1; r < p; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[piv]![c]!)) piv = r;
    [A[c], A[piv]] = [A[piv]!, A[c]!];
    for (let r = 0; r < p; r++) {
      if (r === c) continue;
      const fct = A[r]![c]! / A[c]![c]!;
      for (let k = c; k <= p; k++) A[r]![k]! -= fct * A[c]![k]!;
    }
  }
  return A.map((r, i) => r[p]! / r[i]!);
}

function avaliar(nome: string, pol: Politica, jogs: PerfilJogador[], curvas: Curva[], rodadas: number): void {
  const perdas: number[] = [];
  let plato = 0;
  let saiuDoPlato = 0;
  let comecouNoPlato = 0;
  jogs.forEach((j, ji) => {
    const c = curvas[ji]!;
    [8, 12, 20, 30, 45, 70, 100, 150].forEach((cm0, k) => {
      let cm = cm0;
      for (let r = 0; r < rodadas; r++) {
        const { alvos, sens } = rodada(j, cm, 55_000 + ji * 1000 + k * 10 + r, undefined, (k + r) % 5);
        cm = pol(alvos, cm, sens);
      }
      perdas.push(1 - relativo(c, cm));
      const dentro = (x: number): boolean => x >= c.plato[0] && x <= c.plato[1];
      if (dentro(cm)) plato++;
      if (dentro(cm0)) {
        comecouNoPlato++;
        if (!dentro(cm)) saiuDoPlato++;
      }
    });
  });
  const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;
  out(
    `${nome.padEnd(34)} | perda média ${pct(perdas.reduce((a, b) => a + b, 0) / perdas.length)} | mediana ${pct(quantil(perdas, 0.5))} | p90 ${pct(quantil(perdas, 0.9))} | no platô ${pct(plato / perdas.length)} | saiu do platô ${saiuDoPlato}/${comecouNoPlato}`,
  );
}

it('políticas', () => {
  const C = 40;
  const jA = populacao(20, 42, true);
  const cA = jA.map((j) => curvaVerdadeira(j, 12));
  const bPrior = ajustar(jA, cA, true, C);
  const bSinais = ajustar(jA, cA, false, C);
  const bSemCorr = ajustar(jA, cA, true, C, [1, 1, 0, 1, 1, 1]);
  out(`coef sem correções: ${bSemCorr.map((x) => x.toFixed(3)).join(', ')}`);
  out(`coef com prior: ${bPrior.map((x) => x.toFixed(3)).join(', ')}`);
  out(`coef só sinais: ${bSinais.map((x) => x.toFixed(3)).join(', ')}`);
  for (const larga of [false, true]) {
    const jB = populacao(20, 7, larga);
    const cB = jB.map((j) => curvaVerdadeira(j, 12));
    const otimos = cB.map((c) => c.otimoCm);
    out(`\n=== validação: população ${larga ? 'LARGA' : 'estreita'} (ótimos ${quantil(otimos, 0.1).toFixed(0)}–${quantil(otimos, 0.9).toFixed(0)} cm, p10–p90) ===`);
    avaliar('sem mudar', (_a, cm) => cm, jB, cB, 1);
    avaliar('todo mundo em 40 cm', () => 40, jB, cB, 1);
    for (const n of [1, 3]) {
      out(`-- ${n} rodada(s) --`);
      avaliar('app (sugerir)', atual, jB, cB, n);
      avaliar('prior+sinais g=0.8 cap=±1', estimador(bPrior, C, 0.8, 1), jB, cB, n);
      avaliar('sem correções g=0.8 cap=±1', estimador(bSemCorr, C, 0.8, 1), jB, cB, n);
      for (const z of [0.1, 0.2, 0.3]) avaliar(`sem correções, zona ±${z}`, estimador(bSemCorr, C, 0.8, 1, z / 0.8), jB, cB, n);
    }
  }
});
