/**
 * Compara como cada pessoa mira com os robôs do simulador, nas MESMAS rodadas que ela jogou.
 * Uso: npx vite-node .claude/skills/calibrar-robos/scripts/comparar.ts [--sem-id <nome>] <arquivos ou pastas...>
 */
import { existsSync, readFileSync } from 'node:fs';
import { PERFIL_BASE, type PerfilJogador } from '../../../../src/sim/jogador';
import { populacao } from '../../../../src/sim/populacao';
import { TRACOS, cmPorGrau, fmt, lerArquivos, medirHumano, medirTracos, porPessoa, roboNasRodadas, type RodadaArquivo, type Traco, type Tracos } from './tracos';

const args = process.argv.slice(2);
const iSem = args.indexOf('--sem-id');
const semId = iSem >= 0 ? args.splice(iSem, 2)[1]! : 'sem-id';
const PERFIS = 'src/sim/perfis-humanos.json';
const ajustados: { id: string; perfil: PerfilJogador }[] = existsSync(PERFIS) ? JSON.parse(readFileSync(PERFIS, 'utf8')) : [];

const pct = (v: number[], p: number): number => {
  const s = v.filter(Number.isFinite).sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]!;
};
const roboMedio = (p: PerfilJogador, rs: RodadaArquivo[]): Tracos => {
  // média de 3 sementes: o robô também varia de rodada para rodada
  const ts = [1, 2, 3].map((s) => medirTracos(roboNasRodadas(p, rs, s)));
  return Object.fromEntries(Object.keys(TRACOS).map((k) => [k, ts.reduce((a, t) => a + t[k as Traco], 0) / ts.length])) as Tracos;
};

for (const [id, { rodadas }] of porPessoa(lerArquivos(args), semId)) {
  const sensis = [...new Set(rodadas.map((r) => r.registro.sens))].sort((a, b) => a - b);
  console.log(`\n## Pessoa ${id}: ${rodadas.length} rodadas, sensis ${sensis.join(', ')}`);
  const h = medirHumano(rodadas);
  const base = roboMedio(PERFIL_BASE, rodadas);
  const pop = [...populacao(30, 42, false), ...populacao(30, 7, true)].map((p, i) => medirTracos(roboNasRodadas(p, rodadas, i + 10)));
  const proprio = ajustados.find((a) => a.id === id);
  const ajust = proprio ? roboMedio(proprio.perfil, rodadas) : null;
  console.log(`\n| traço | humano | robô base | robôs p10–p90 | ${ajust ? 'robô ajustado | ' : ''}humano entre os robôs |`);
  console.log(`|---|---|---|---|${ajust ? '---|' : ''}---|`);
  for (const k of Object.keys(TRACOS) as Traco[]) {
    const v = pop.map((t) => t[k]);
    const abaixo = Math.round((100 * v.filter((x) => x < h[k]).length) / v.length);
    const fora = abaixo <= 5 || abaixo >= 95 ? ' ⚠' : '';
    console.log(
      `| ${TRACOS[k]} | ${fmt(h[k])} | ${fmt(base[k])} | ${fmt(pct(v, 0.1))}–${fmt(pct(v, 0.9))} | ${ajust ? `${fmt(ajust[k])} | ` : ''}${Number.isFinite(h[k]) ? `${abaixo}% abaixo${fora}` : '—'} |`,
    );
  }

  // como os traços MUDAM com a sensi: é isso que o cálculo da sugestão usa
  const cms = rodadas.map((r) => cmPorGrau(r) * 360);
  const corte = [pct(cms, 1 / 3), pct(cms, 2 / 3)];
  const faixas: [string, RodadaArquivo[]][] = [
    [`≤ ${corte[0]!.toFixed(0)} cm`, rodadas.filter((_, i) => cms[i]! <= corte[0]!)],
    [`${corte[0]!.toFixed(0)}–${corte[1]!.toFixed(0)} cm`, rodadas.filter((_, i) => cms[i]! > corte[0]! && cms[i]! <= corte[1]!)],
    [`> ${corte[1]!.toFixed(0)} cm`, rodadas.filter((_, i) => cms[i]! > corte[1]!)],
  ].filter(([, rs]) => (rs as RodadaArquivo[]).length > 0) as [string, RodadaArquivo[]][];
  if (faixas.length < 2) continue;
  const chaves: Traco[] = ['tempoLonge', 'tempoPerto', 'picoMao', 'espalhamento', 'espalhamentoPerto', 'correcoes', 'errosClique'];
  console.log(`\nPor faixa de cm/360 (humano | robô base${ajust ? ' | robô ajustado' : ''}):`);
  console.log(`\n| traço | ${faixas.map(([n, rs]) => `${n} (${rs.length})`).join(' | ')} |`);
  console.log(`|---|${faixas.map(() => '---').join('|')}|`);
  const med = faixas.map(([, rs]) => ({
    h: medirHumano(rs),
    b: roboMedio(PERFIL_BASE, rs),
    a: proprio ? roboMedio(proprio.perfil, rs) : null,
  }));
  for (const k of chaves) {
    console.log(`| ${TRACOS[k]} | ${med.map((m) => [m.h, m.b, m.a].filter(Boolean).map((t) => fmt(t![k])).join(' \\| ')).join(' | ')} |`);
  }
}
