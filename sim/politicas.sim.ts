/**
 * Ajusta e compara regras de sugestão. Os pesos são ajustados na população A (larga, seed 42) e avaliados em
 * populações que não entraram no ajuste. Os jogadores têm "pressa" no clique (cliques fora como nas gravações reais).
 *
 * npx vitest run -c vitest.sim.config.ts sim/politicas.sim.ts
 */
import { it } from 'vitest';
import { CS2 } from '../src/core/games';
import { calcCm360 } from '../src/core/sensitivity';
import { sinaisRodada, sugerir, type SinaisRodada } from '../src/analysis/suggest';
import { DPI_SIM, curvaVerdadeira, quantil, relativo, rodada, type Curva } from '../src/sim/avaliar';
import { populacao } from '../src/sim/populacao';
import type { MetricasAlvo } from '../src/analysis/metrics';
import type { PerfilJogador } from '../src/sim/jogador';

const out = (s: string): void => console.log(s);
type Politica = (alvos: MetricasAlvo[], cm: number, sens: number) => number;
const C = 40;

/** Conjuntos de atributos testados (o 1º é sempre o termo constante, o 2º a distância até 40 cm). */
const ATRIBUTOS: Record<string, (s: SinaisRodada, cm: number) => number[]> = {
  'centro+over+erro+incl': (s, cm) => [1, Math.log2(cm / C), s.overshoot, s.erroClique, s.inclinacaoPico],
  'centro+over+erro': (s, cm) => [1, Math.log2(cm / C), s.overshoot, s.erroClique],
  'centro+over': (s, cm) => [1, Math.log2(cm / C), s.overshoot],
  'centro+over+corr': (s, cm) => [1, Math.log2(cm / C), s.overshoot, s.correcoesLog],
  'centro+over+erro+corr': (s, cm) => [1, Math.log2(cm / C), s.overshoot, s.erroClique, s.correcoesLog],
};

const app: Politica = (alvos, _cm, sens) =>
  calcCm360(sugerir({ jogo: CS2, sens, dpi: DPI_SIM, rawInput: true, alvos, tracking: null }).sensRecomendada, DPI_SIM, CS2.yaw);

function estimador(attr: (s: SinaisRodada, cm: number) => number[], b: number[], g: number, cap: number, zona = 0.2): Politica {
  return (alvos, cm) => {
    const s = sinaisRodada(alvos);
    if (!s) return cm;
    const x = attr(s, cm).reduce((acc, v, i) => acc + v * b[i]!, 0);
    const passo = Math.max(-cap, Math.min(cap, -g * x));
    if (Math.abs(passo) < zona) return cm;
    // mesma trava do app: não passa de 20–80 cm/360 (de fora, só anda em direção à faixa)
    const novo = cm * 2 ** passo;
    return passo < 0 ? Math.max(novo, Math.min(cm, 20)) : Math.min(novo, Math.max(cm, 80));
  };
}

function ajustar(attr: (s: SinaisRodada, cm: number) => number[], jogs: PerfilJogador[], curvas: Curva[]): { b: number[]; mae: number } {
  const X: number[][] = [];
  const y: number[] = [];
  jogs.forEach((j, ji) => {
    for (const cm0 of [6, 8, 11, 15, 20, 27, 36, 48, 65, 88, 120, 160, 200]) {
      for (let r = 0; r < 2; r++) {
        const { alvos } = rodada(j, cm0, 777_000 + ji * 100 + cm0 * 3 + r);
        const s = sinaisRodada(alvos);
        if (!s) continue;
        X.push(attr(s, cm0));
        y.push(Math.log2(cm0 / curvas[ji]!.otimoCm));
      }
    }
  });
  const p = X[0]!.length;
  const A = Array.from({ length: p }, (_, i) =>
    Array.from({ length: p + 1 }, (_, k) =>
      k < p ? X.reduce((s, r) => s + r[i]! * r[k]!, 0) : X.reduce((s, r, n) => s + r[i]! * y[n]!, 0),
    ),
  );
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
  const b = A.map((r, i) => r[p]! / r[i]!);
  const mae = X.reduce((s, r, n) => s + Math.abs(r.reduce((a, v, i) => a + v * b[i]!, 0) - y[n]!), 0) / X.length;
  return { b, mae };
}

const INICIOS = [8, 12, 20, 30, 45, 70, 100, 150];
function avaliar(nome: string, pol: Politica, jogs: PerfilJogador[], curvas: Curva[], rodadas: number): void {
  const perdas: number[] = [];
  let plato = 0;
  let saiu = 0;
  let passoMedio = 0;
  let nPassos = 0;
  jogs.forEach((j, ji) => {
    const c = curvas[ji]!;
    const dentro = (x: number): boolean => x >= c.plato[0] && x <= c.plato[1];
    INICIOS.forEach((cm0, k) => {
      let cm = cm0;
      for (let r = 0; r < rodadas; r++) {
        const { alvos, sens } = rodada(j, cm, 55_000 + ji * 1000 + k * 10 + r, undefined, (k + r) % 5);
        const novo = pol(alvos, cm, sens);
        if (dentro(cm)) {
          passoMedio += Math.abs(Math.log2(novo / cm));
          nPassos++;
        }
        cm = novo;
      }
      perdas.push(1 - relativo(c, cm));
      if (dentro(cm)) plato++;
      if (dentro(cm0) && !dentro(cm)) saiu++;
    });
  });
  const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;
  out(
    `${nome.padEnd(38)} | perda média ${pct(perdas.reduce((a, b) => a + b, 0) / perdas.length).padStart(5)} | p90 ${pct(quantil(perdas, 0.9)).padStart(5)} | ` +
      `no platô ${pct(plato / perdas.length).padStart(6)} | saiu ${saiu} | |passo| no platô ${(2 ** (passoMedio / Math.max(1, nPassos)) * 100 - 100).toFixed(0)}%`,
  );
}

it('políticas', () => {
  const jA = populacao(24, 42, true);
  const cA = jA.map((j) => curvaVerdadeira(j, 12));
  const fits = Object.fromEntries(
    Object.entries(ATRIBUTOS).map(([nome, attr]) => {
      const r = ajustar(attr, jA, cA);
      out(`${nome.padEnd(24)} erro médio ${r.mae.toFixed(3)} log2 | coef ${r.b.map((x) => x.toFixed(3)).join(', ')}`);
      return [nome, r.b];
    }),
  );
  for (const [rotulo, seed, larga] of [['larga', 7, true], ['estreita', 8, false]] as const) {
    const jB = populacao(16, seed, larga);
    const cB = jB.map((j) => curvaVerdadeira(j, 12));
    const ot = cB.map((c) => c.otimoCm);
    out(`\n=== validação ${rotulo} (ótimos p10–p90 ${quantil(ot, 0.1).toFixed(0)}–${quantil(ot, 0.9).toFixed(0)} cm) ===`);
    for (const n of [1, 3]) {
      out(`-- ${n} rodada(s) --`);
      avaliar('app atual', app, jB, cB, n);
      for (const nome of Object.keys(ATRIBUTOS)) {
        avaliar(`${nome} 0.8/±1`, estimador(ATRIBUTOS[nome]!, fits[nome]!, 0.8, 1), jB, cB, n);
      }
      for (const [g, cap] of [[0.8, 0.5], [0.6, 0.5], [0.6, 0.75]] as const) {
        avaliar(`centro+over+erro ${g}/±${cap}`, estimador(ATRIBUTOS['centro+over+erro']!, fits['centro+over+erro']!, g, cap), jB, cB, n);
      }
    }
  }
});
