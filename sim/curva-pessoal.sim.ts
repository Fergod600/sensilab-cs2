/**
 * Curva pessoal (src/analysis/curva.ts) contra o fluxo atual, com jogadores simulados.
 * Fluxo: 2 testes rápidos → teste preciso → (curva com tudo) → opcionalmente um 2º preciso a partir da curva.
 * npx vitest run -c vitest.sim.config.ts sim/curva-pessoal.sim.ts
 */
import { it } from 'vitest';
import { curvaPessoal, type CurvaPessoal } from '../src/analysis/curva';
import { CURVA_P_MANTER, CURVA_P_MUDAR, probForaDoPlato } from '../src/analysis/suggest';
import { curvaVerdadeira, preciso, quantil, rapidoRepetido, relativo, type Curva } from '../src/sim/avaliar';
import { populacao } from '../src/sim/populacao';
import type { RodadaCurva } from '../src/storage/history';

const out = (s: string): void => console.log(s);
const INICIOS = [8, 12, 20, 30, 45, 70, 100, 150];
const media = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

/** decisão da curva: fora do platô com certeza ≥ pMudar → pico; dentro com certeza (p ≤ pManter) → manter; senão, o outro método */
function decidir(c: CurvaPessoal | null, cmAtual: number, cmOutro: number, pMudar = CURVA_P_MUDAR, pManter = CURVA_P_MANTER): number {
  if (!c || cmAtual < c.testado[0] * 0.97 || cmAtual > c.testado[1] * 1.03) return cmOutro;
  const p = probForaDoPlato(c, cmAtual);
  if (p >= pMudar) return c.picoCm;
  if (p <= pManter) return cmAtual;
  return cmOutro;
}

it('curva pessoal', () => {
  for (const [nome, seed, larga, escala] of [
    ['estreita', 101, false, 1],
    ['larga', 202, true, 1],
    ['DESLOCADA', 303, true, 2.2],
  ] as const) {
    const jogs = populacao(14, seed, larga, escala);
    const curvas = jogs.map((j) => curvaVerdadeira(j, 12));
    const finais: Record<string, number[][]> = {};
    const conf: Record<string, number> = {};
    const acerto: number[] = [];
    const add = (k: string, ji: number, cm: number): void => {
      ((finais[k] ??= jogs.map(() => []))[ji]!).push(cm);
    };
    jogs.forEach((j, ji) => {
      INICIOS.forEach((cm0, k) => {
        const rap = rapidoRepetido(j, cm0, 3, 70_000 + ji * 100 + k);
        const cmR2 = rap.trajeto[2]!;
        add('rápido × 2', ji, cmR2);
        add('rápido × 3', ji, rap.trajeto[3]!);
        const t3: RodadaCurva[][] = rap.curva.map((r) => [r]);
        add('rápido × 3 + curva', ji, decidir(curvaPessoal(t3.slice().reverse()), rap.trajeto[2]!, rap.trajeto[3]!));
        const p1 = preciso(j, cmR2, 6000 + ji * 50 + k);
        const cmP = p1.trajeto.at(-1)!;
        add('rápido × 2 + preciso (hoje)', ji, cmP);
        const testes: RodadaCurva[][] = [p1.curva, [rap.curva[1]!], [rap.curva[0]!]];
        const c1 = curvaPessoal(testes);
        conf[c1?.confianca ?? 'sem curva'] = (conf[c1?.confianca ?? 'sem curva'] ?? 0) + 1;
        if (c1) acerto.push(Math.abs(Math.log2(c1.picoCm / curvas[ji]!.otimoCm)));
        const cmC = decidir(c1, cmP, cmP);
        add('+ curva', ji, cmC);
        add('+ curva 0,9/0,1', ji, decidir(c1, cmP, cmP, 0.9, 0.1));
        add('+ curva 0,95/0,05', ji, decidir(c1, cmP, cmP, 0.95, 0.05));
        add('+ curva 0,9, metade do caminho', ji, Math.sqrt(decidir(c1, cmP, cmP, 0.9, -1) * cmP));
        // 2º preciso a partir do que a curva disse (explora além da ponta quando o melhor ficou no limite)
        const p2 = preciso(j, cmC, 7000 + ji * 50 + k);
        add('+ curva + 2º preciso', ji, p2.trajeto.at(-1)!);
        const c2 = curvaPessoal([p2.curva, ...testes]);
        add('+ curva + 2º preciso + curva', ji, decidir(c2, p2.trajeto.at(-1)!, p2.trajeto.at(-1)!));
      });
    });
    const ot = curvas.map((c) => c.otimoCm);
    out(`\n=== ${nome}: ótimos p10–p50–p90 ${[0.1, 0.5, 0.9].map((q) => quantil(ot, q).toFixed(0)).join('–')} cm | confiança da curva após o preciso: ${Object.entries(conf).map(([k, v]) => `${k} ${v}`).join(', ')} | erro do pico ${media(acerto).toFixed(2)} log2`);
    for (const [rot, f] of Object.entries(finais)) linha(rot, f, curvas);
  }
});

function linha(nome: string, finais: number[][], curvas: Curva[]): void {
  const perdas = finais.flatMap((l, ji) => l.map((cm) => 1 - relativo(curvas[ji]!, cm)));
  const plato = finais.flatMap((l, ji) => l.map((cm) => cm >= curvas[ji]!.plato[0] && cm <= curvas[ji]!.plato[1])).filter(Boolean).length;
  const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;
  out(`${nome.padEnd(32)} | perda média ${pct(media(perdas)).padStart(5)} | p90 ${pct(quantil(perdas, 0.9)).padStart(5)} | no platô ${pct(plato / perdas.length)}`);
}
