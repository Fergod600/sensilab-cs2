/**
 * O cálculo da sugestão nos robôs ajustados a pessoas reais (src/sim/perfis-humanos.json, skill calibrar-robos).
 * 1) Para cada pessoa: o ótimo e o platô verdadeiros do robô dela (dá para conferir com a faixa de sensi que o app
 *    mostrou para a pessoa real).
 * 2) Validação como em validacao.sim.ts, numa população feita das pessoas reais (cada uma com variações).
 *
 * npx vitest run -c vitest.sim.config.ts sim/humanos.sim.ts
 */
import { it } from 'vitest';
import { curvaVerdadeira, preciso, quantil, rapidoRepetido, relativo, type Curva } from '../src/sim/avaliar';
import { PERFIS_HUMANOS, populacaoHumana } from '../src/sim/populacao';

const out = (s: string): void => console.log(s);
const INICIOS = [8, 12, 20, 30, 45, 70, 100, 150];
const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;

function linha(nome: string, finais: number[][], curvas: Curva[]): void {
  const perdas = finais.flatMap((l, ji) => l.map((cm) => 1 - relativo(curvas[ji]!, cm)));
  const plato = finais.flatMap((l, ji) => l.map((cm) => cm >= curvas[ji]!.plato[0] && cm <= curvas[ji]!.plato[1])).filter(Boolean).length;
  out(
    `${nome.padEnd(24)} | perda média ${pct(perdas.reduce((a, b) => a + b, 0) / perdas.length).padStart(5)} | ` +
      `p90 ${pct(quantil(perdas, 0.9)).padStart(5)} | no platô ${pct(plato / perdas.length)}`,
  );
}

it('robôs ajustados a pessoas reais', () => {
  if (!PERFIS_HUMANOS.length) return out('Nenhum perfil humano ajustado ainda (skill calibrar-robos).');
  out('\n=== cada pessoa: curva verdadeira do robô dela ===');
  for (const h of PERFIS_HUMANOS) {
    const c = curvaVerdadeira(h.perfil, 12);
    out(`${h.id.padEnd(12)} ótimo ${c.otimoCm.toFixed(0)} cm · platô ${c.plato[0].toFixed(0)}–${c.plato[1].toFixed(0)} cm · ${h.rodadas} rodadas`);
  }
  const jogs = populacaoHumana(20, 404);
  const curvas = jogs.map((j) => curvaVerdadeira(j, 12));
  const ot = curvas.map((c) => c.otimoCm);
  out(`\n=== população humana (${PERFIS_HUMANOS.length} pessoa(s) × variações): ótimos p10–p50–p90 ${quantil(ot, 0.1).toFixed(0)}–${quantil(ot, 0.5).toFixed(0)}–${quantil(ot, 0.9).toFixed(0)} cm ===`);
  linha('sem mudar', jogs.map(() => INICIOS), curvas);
  const rap = jogs.map((j, ji) => INICIOS.map((cm0, k) => rapidoRepetido(j, cm0, 2, 90_000 + ji * 100 + k).trajeto));
  for (const n of [1, 2]) linha(`teste rápido × ${n}`, rap.map((l) => l.map((t) => t[n]!)), curvas);
  linha('rápido × 1 + preciso', jogs.map((j, ji) => rap[ji]!.map((t, k) => preciso(j, t[1]!, 7000 + ji * 50 + k).trajeto.at(-1)!)), curvas);
});
