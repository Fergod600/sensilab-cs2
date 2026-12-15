import { it } from 'vitest';
import { PERFIL_BASE } from '../src/sim/jogador';
import { desempenhoVerdadeiro, rodada } from '../src/sim/avaliar';

const out = (s: string): void => console.log(s);

it('curva do perfil base (compara com a Fig. 10/13/14 do estudo)', () => {
  out('cm360 | desemp | acerto | correções | tempo mov (ms) | pico mão cm/s');
  for (const cm of [5, 10, 20, 30, 40, 60, 80, 120, 160]) {
    let d = 0, hits = 0, n = 0, corr = 0, mov = 0, cliques = 0, mao = 0, nf = 0;
    for (let r = 0; r < 20; r++) {
      const { alvos, reacoes } = rodada(PERFIL_BASE, cm, 500 + r);
      d += desempenhoVerdadeiro(alvos, reacoes);
      for (const a of alvos) {
        n++;
        cliques += a.cliquesErrados + (a.acertou ? 1 : 0);
        if (!a.acertou) continue;
        hits++;
        corr += a.correcoes;
        mov += a.tempoMs - reacoes[a.id]!;
        if (a.tipo === 'flick') { mao += (a.picoVel / 360) * cm; nf++; }
      }
    }
    out(`${cm} | ${(d / 20).toFixed(2)} | ${((hits / cliques) * 100).toFixed(0)}% | ${(corr / hits).toFixed(2)} | ${(mov / hits).toFixed(0)} | ${(mao / nf).toFixed(0)}`);
  }
});
