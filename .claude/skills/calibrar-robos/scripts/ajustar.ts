/**
 * Ajusta um robô para cada pessoa: procura o PerfilJogador que, jogando as MESMAS rodadas, reproduz os traços dela.
 * Grava em src/sim/perfis-humanos.json (substitui a entrada da mesma pessoa). Os traços que nem o melhor robô
 * consegue reproduzir são lacunas do MODELO (src/sim/jogador.ts), não da pessoa: aparecem com ⚠ no fim.
 * Uso: npx vite-node .claude/skills/calibrar-robos/scripts/ajustar.ts [--sem-id <nome>] <arquivos ou pastas...>
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { PERFIL_BASE, type PerfilJogador } from '../../../../src/sim/jogador';
import { populacao } from '../../../../src/sim/populacao';
import { TRACOS, fmt, lerArquivos, medirHumano, medirTracos, porPessoa, roboNasRodadas, type RodadaArquivo, type Traco, type Tracos } from './tracos';

const args = process.argv.slice(2);
const iSem = args.indexOf('--sem-id');
const semId = iSem >= 0 ? args.splice(iSem, 2)[1]! : 'sem-id';
const PERFIS = 'src/sim/perfis-humanos.json';

/** Parâmetros ajustados, com limites plausíveis; `log` = busca em escala logarítmica. */
const PARAMS: { chave: keyof PerfilJogador; min: number; max: number; log: boolean }[] = [
  { chave: 'k', min: 0.002, max: 0.06, log: true },
  { chave: 'sigma0Cm', min: 0.002, max: 0.15, log: true },
  { chave: 'vMaxCmS', min: 10, max: 300, log: true },
  { chave: 'vies', min: 0.75, max: 1.05, log: false },
  { chave: 'reacaoMs', min: 120, max: 380, log: false },
  { chave: 'reacaoDp', min: 8, max: 90, log: false },
  { chave: 'pressa', min: 0, max: 1, log: false },
];
/** Traços que o ajuste tenta igualar (simetria fica de fora: o mínimo-jerk do modelo é sempre simétrico). */
const ALVOS: Traco[] = [
  'reacao', 'tempoLonge', 'tempoPerto', 'fitts', 'picoMao', 'durPrincipal', 'ondePara',
  'espalhamento', 'lateral', 'espalhamentoPerto', 'correcoes', 'errosClique', 'erroCliqueRaios',
];
const SEMENTES = [1, 2];

const paraPerfil = (u: number[]): PerfilJogador => {
  const p: PerfilJogador = { ...PERFIL_BASE };
  PARAMS.forEach((d, i) => {
    const x = Math.min(1, Math.max(0, u[i]!));
    (p[d.chave] as number) = d.log ? d.min * (d.max / d.min) ** x : d.min + (d.max - d.min) * x;
  });
  return p;
};
const paraU = (p: PerfilJogador): number[] =>
  PARAMS.map((d) => {
    const v = p[d.chave] as number;
    return d.log ? Math.log(v / d.min) / Math.log(d.max / d.min) : (v - d.min) / (d.max - d.min);
  });

/** Nelder-Mead simples no cubo [0,1]^n (os parâmetros são cortados nos limites). */
function nelderMead(f: (u: number[]) => number, x0: number[], iter: number): number[] {
  const n = x0.length;
  let s = [x0, ...x0.map((_, i) => x0.map((v, j) => (j === i ? Math.min(1, v + 0.15) : v)))].map((x) => ({ x, f: f(x) }));
  for (let it = 0; it < iter; it++) {
    s.sort((a, b) => a.f - b.f);
    const c = Array.from({ length: n }, (_, j) => s.slice(0, n).reduce((a, p) => a + p.x[j]!, 0) / n);
    const em = (t: number): number[] => c.map((v, j) => v + t * (s[n]!.x[j]! - v));
    const r = { x: em(-1), f: 0 };
    r.f = f(r.x);
    if (r.f < s[0]!.f) {
      const e = { x: em(-2), f: 0 };
      e.f = f(e.x);
      s[n] = e.f < r.f ? e : r;
    } else if (r.f < s[n - 1]!.f) {
      s[n] = r;
    } else {
      const k = { x: em(0.5), f: 0 };
      k.f = f(k.x);
      if (k.f < s[n]!.f) s[n] = k;
      else s = s.map((p, i) => (i === 0 ? p : { x: p.x.map((v, j) => s[0]!.x[j]! + 0.5 * (v - s[0]!.x[j]!)), f: 0 })).map((p, i) => (i === 0 ? p : { ...p, f: f(p.x) }));
    }
  }
  s.sort((a, b) => a.f - b.f);
  return s[0]!.x;
}

const salvos: { id: string }[] = existsSync(PERFIS) ? JSON.parse(readFileSync(PERFIS, 'utf8')) : [];

for (const [id, { rodadas }] of porPessoa(lerArquivos(args), semId)) {
  if (rodadas.length < 4) {
    console.log(`Pessoa ${id}: só ${rodadas.length} rodadas com raw input; precisa de pelo menos 4 para ajustar.`);
    continue;
  }
  const h = medirHumano(rodadas);
  // escala de cada traço = quanto ele varia entre os robôs da população padrão (diferença "grande" ≈ 1)
  const pop = populacao(30, 7, true).map((p, i) => medirTracos(roboNasRodadas(p, rodadas, i + 50)));
  const escala = Object.fromEntries(
    ALVOS.map((k) => {
      const v = pop.map((t) => t[k]).filter(Number.isFinite);
      const m = v.reduce((a, b) => a + b, 0) / v.length;
      return [k, Math.max(1e-6, Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length))];
    }),
  ) as Record<Traco, number>;
  const usados = ALVOS.filter((k) => Number.isFinite(h[k]));
  const tracosRobo = (p: PerfilJogador, rs: RodadaArquivo[]): Tracos => {
    const ts = SEMENTES.map((s) => medirTracos(roboNasRodadas(p, rs, s)));
    return Object.fromEntries(Object.keys(TRACOS).map((k) => [k, ts.reduce((a, t) => a + t[k as Traco], 0) / ts.length])) as Tracos;
  };
  const custo = (u: number[]): number => {
    const t = tracosRobo(paraPerfil(u), rodadas);
    return usados.reduce((a, k) => a + (Number.isFinite(t[k]) ? ((t[k] - h[k]) / escala[k]) ** 2 : 4), 0);
  };
  const t0 = Date.now();
  // dois pontos de partida (perfil base e um mais lento e impreciso) para não cair num mínimo local ruim
  const partidas = [paraU(PERFIL_BASE), paraU({ ...PERFIL_BASE, vMaxCmS: 40, sigma0Cm: 0.03, k: 0.02 })];
  const candidatos = partidas.map((x0) => nelderMead(custo, x0, 120));
  const melhorU = candidatos.reduce((a, b) => (custo(a) <= custo(b) ? a : b));
  const cru = paraPerfil(melhorU);
  const r4 = (v: number): number => Number(v.toPrecision(4));
  const perfil: PerfilJogador = { ...cru, nome: id, k: r4(cru.k), sigma0Cm: r4(cru.sigma0Cm), vMaxCmS: r4(cru.vMaxCmS), vies: r4(cru.vies), reacaoMs: r4(cru.reacaoMs), reacaoDp: r4(cru.reacaoDp), pressa: r4(cru.pressa) };
  const final = tracosRobo(perfil, rodadas);
  const base = tracosRobo(PERFIL_BASE, rodadas);

  console.log(`\n## Pessoa ${id}: ${rodadas.length} rodadas (${((Date.now() - t0) / 1000).toFixed(0)} s de ajuste)`);
  console.log(`\nPerfil do robô: ${PARAMS.map((d) => `${d.chave} ${fmt(perfil[d.chave] as number)}`).join(' · ')}`);
  console.log('\n| traço | humano | robô base | robô ajustado | sobra (em desvios da população) |');
  console.log('|---|---|---|---|---|');
  const residuos: Record<string, number> = {};
  for (const k of Object.keys(TRACOS) as Traco[]) {
    const z = Number.isFinite(h[k]) && escala[k as (typeof ALVOS)[number]] ? (final[k] - h[k]) / escala[k as (typeof ALVOS)[number]] : NaN;
    if (Number.isFinite(z)) residuos[k] = Math.round(z * 100) / 100;
    const marca = Number.isFinite(z) && Math.abs(z) > 1 ? ' ⚠' : '';
    console.log(`| ${TRACOS[k]} | ${fmt(h[k])} | ${fmt(base[k])} | ${fmt(final[k])} | ${Number.isFinite(z) ? fmt(z) + marca : ALVOS.includes(k) ? '—' : 'fora do ajuste'} |`);
  }
  const entrada = {
    id,
    ajustadoEm: new Date().toISOString().slice(0, 10),
    rodadas: rodadas.length,
    sensis: [...new Set(rodadas.map((r) => r.registro.sens))].sort((a, b) => a - b),
    perfil,
    residuos,
  };
  const i = salvos.findIndex((s) => s.id === id);
  if (i >= 0) salvos[i] = entrada;
  else salvos.push(entrada);
}

writeFileSync(PERFIS, JSON.stringify(salvos, null, 2) + '\n');
console.log(`\n${salvos.length} perfil(is) em ${PERFIS}`);
