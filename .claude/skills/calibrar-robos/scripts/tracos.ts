/**
 * Traços de mira medidos numa lista de rodadas (humanas ou de robô), sempre do mesmo jeito, para comparar os dois.
 * Também lê os arquivos de feedback / gravação e simula um robô nas MESMAS rodadas de um humano.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { metricasAlvo, type MetricasAlvo } from '../../../../src/analysis/metrics';
import { CS2 } from '../../../../src/core/games';
import { calcCm360 } from '../../../../src/core/sensitivity';
import { PRESETS, SEQ_COMPLETA, SEQ_CURTA } from '../../../../src/aim/timeline';
import { simularRodada, type PerfilJogador } from '../../../../src/sim/jogador';
import type { AlvoRegistro, RegistroRodada } from '../../../../src/aim/types';

export interface RodadaArquivo {
  quando: string;
  preset: { id: number; seed: number };
  config: { dpi: number; fatorCalibracao?: number; projecao: { hfov: number; vfov: number } };
  registro: RegistroRodada;
}

export interface ArquivoLido {
  caminho: string;
  jogadorId: string | null;
  rodadas: RodadaArquivo[];
}

/** Lê arquivos .json (ou pastas com eles). Rodadas repetidas (mesmo `quando`) entram uma vez só. */
export function lerArquivos(caminhos: string[]): ArquivoLido[] {
  const lista: string[] = [];
  const juntar = (c: string): void => {
    if (statSync(c).isDirectory()) for (const f of readdirSync(c)) juntar(join(c, f));
    else if (c.endsWith('.json')) lista.push(c);
  };
  caminhos.forEach(juntar);
  const vistos = new Set<string>();
  return lista.map((caminho) => {
    const d = JSON.parse(readFileSync(caminho, 'utf8')) as {
      jogadorId?: string;
      rodadas: RodadaArquivo[];
    };
    const rodadas = d.rodadas.filter((r) => r.registro.rawInput && !vistos.has(r.quando) && vistos.add(r.quando));
    return { caminho, jogadorId: d.jogadorId ?? null, rodadas };
  });
}

export const cmPorGrau = (r: RodadaArquivo): number =>
  calcCm360(r.registro.sens, r.config.dpi, CS2.yaw) / 360 / (r.config.fatorCalibracao || 1);

const med = (v: number[]): number => {
  const s = v.filter(Number.isFinite).sort((a, b) => a - b);
  return s.length ? (s[(s.length - 1) >> 1]! + s[s.length >> 1]!) / 2 : NaN;
};
const mad = (v: number[]): number => {
  const m = med(v);
  return 1.4826 * med(v.map((x) => Math.abs(x - m)));
};
const media = (v: number[]): number => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN);
export { med, mad, media };

/** Momento do pico de velocidade do 1º movimento ÷ duração dele (0,5 = sino simétrico, como o mínimo-jerk). */
function simetria(a: AlvoRegistro, m: MetricasAlvo): number | null {
  const ini = a.tInicio + (m.reacaoMs ?? NaN);
  const fim = a.tInicio + m.fimPrincipalMs;
  if (!Number.isFinite(ini) || fim - ini < 60) return null;
  const s = a.amostras.filter((x) => x.t >= ini - 5 && x.t <= fim + 5);
  let melhor = 0;
  let tPico = ini;
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j < s.length - 1 && s[j]!.t - s[i]!.t < 8) j++;
    const dt = s[j]!.t - s[i]!.t;
    if (dt < 4) continue;
    const v = Math.hypot(s[j]!.yaw - s[i]!.yaw, s[j]!.pitch - s[i]!.pitch) / dt;
    if (v > melhor) {
      melhor = v;
      tPico = (s[i]!.t + s[j]!.t) / 2;
    }
  }
  return (tPico - ini) / (fim - ini);
}

/** Nome curto de cada traço → descrição (a ordem é a da tabela). */
export const TRACOS = {
  reacao: 'reação (ms)',
  tempoLonge: 'tempo até acertar, alvo longe (ms)',
  tempoPerto: 'tempo até acertar, alvo perto (ms)',
  fitts: 'Fitts: ms a mais por bit de dificuldade',
  picoMao: 'velocidade máxima da mão, alvo longe (cm/s)',
  durPrincipal: 'duração do 1º movimento, alvo longe (ms)',
  ondePara: 'onde o 1º movimento para (1 = centro)',
  espalhamento: 'espalhamento do 1º movimento (% da distância)',
  lateral: 'desvio lateral do 1º movimento (% da distância)',
  espalhamentoPerto: 'espalhamento no alvo perto (mm de mão)',
  simetria: 'pico de velocidade no meio do movimento (0,5 = sino)',
  correcoes: 'correções por alvo',
  errosClique: 'cliques errados por alvo',
  erroCliqueRaios: 'clique errado: distância ao centro (raios do alvo)',
} as const;
export type Traco = keyof typeof TRACOS;
export type Tracos = Record<Traco, number>;

export interface RodadaMedida {
  reg: RegistroRodada;
  cmPorGrau: number;
}

export function medirTracos(rs: RodadaMedida[]): Tracos {
  const reac: number[] = [], pico: number[] = [], para: number[] = [], dur: number[] = [];
  const espFl: number[] = [], espMi: number[] = [], lat: number[] = [], sim: number[] = [];
  const corr: number[] = [], tFl: number[] = [], tMi: number[] = [], fx: number[] = [], fy: number[] = [];
  const distErro: number[] = [];
  let erros = 0;
  let alvosN = 0;
  for (const { reg, cmPorGrau: cpg } of rs) {
    for (const a of reg.alvos) {
      if (a.id === 0) continue; // o 1º alvo de cada rodada parte de uma posição fora do roteiro
      const m = metricasAlvo(a);
      alvosN++;
      erros += a.cliquesErrados;
      for (const e of a.errosClique ?? []) {
        distErro.push(Math.hypot(e.yaw - a.yaw, e.pitch - a.pitch) / a.raio);
      }
      if (!m || !m.acertou) continue;
      if (m.reacaoMs !== null) reac.push(m.reacaoMs);
      corr.push(m.correcoes);
      const r0 = m.reacaoMs ?? 240;
      if (m.tipo === 'flick') {
        tFl.push(m.tempoMs);
        pico.push(m.picoVel * cpg);
        para.push((m.distancia + m.erroFimPrincipal) / m.distancia);
        espFl.push(m.erroFimPrincipal / m.distancia);
        lat.push(m.erroLateral / m.distancia);
        dur.push(m.fimPrincipalMs - r0);
        const s = simetria(a, m);
        if (s !== null) sim.push(s);
      } else {
        tMi.push(m.tempoMs);
        espMi.push(m.erroFimPrincipal * cpg * 10);
      }
      fx.push(m.dificuldade);
      fy.push(m.tempoMs - r0);
    }
  }
  const mx = media(fx);
  const my = media(fy);
  const fitts = fx.reduce((s, x, i) => s + (x - mx) * (fy[i]! - my), 0) / fx.reduce((s, x) => s + (x - mx) ** 2, 0);
  return {
    reacao: med(reac),
    tempoLonge: med(tFl),
    tempoPerto: med(tMi),
    fitts,
    picoMao: med(pico),
    durPrincipal: med(dur),
    ondePara: med(para),
    espalhamento: mad(espFl) * 100,
    lateral: mad(lat) * 100,
    espalhamentoPerto: mad(espMi),
    simetria: med(sim),
    correcoes: media(corr),
    errosClique: erros / Math.max(1, alvosN),
    erroCliqueRaios: med(distErro),
  };
}

export const medirHumano = (rodadas: RodadaArquivo[]): Tracos =>
  medirTracos(rodadas.map((r) => ({ reg: r.registro, cmPorGrau: cmPorGrau(r) })));

/** Um robô joga exatamente as mesmas rodadas do humano: mesma sensi, DPI, roteiro de alvos e quadro. */
export function roboNasRodadas(p: PerfilJogador, rodadas: RodadaArquivo[], semente: number): RodadaMedida[] {
  return rodadas.map((r, i) => {
    // a mesma sequência que a pessoa jogou (arquivos antigos: 10 alvos por rodada do preciso; novos: 14)
    const flicks = r.registro.alvos.filter((a) => a.tipo === 'flick').length;
    const seq = { ...(r.registro.alvos.length > 14 ? SEQ_COMPLETA : SEQ_CURTA), flicks, micros: r.registro.alvos.length - flicks };
    const { reg } = simularRodada(p, {
      sens: r.registro.sens,
      dpi: r.config.dpi,
      yawJogo: CS2.yaw,
      meioH: r.config.projecao.hfov / 2,
      meioV: r.config.projecao.vfov / 2,
      seq: { ...seq, trackingMs: 0 },
      preset: PRESETS.find((x) => x.id === r.preset.id) ?? PRESETS[0]!,
      seedJogador: semente * 1000 + i,
    });
    return { reg, cmPorGrau: cmPorGrau(r) };
  });
}

/**
 * Agrupa as rodadas por pessoa. Dentro de dados/humanos, a PASTA é a pessoa (a mesma pessoa pode ter vários
 * jogadorId: outro navegador ou outro endereço do site). Fora dela, vale o jogadorId; sem id, `semId`.
 */
export function porPessoa(arquivos: ArquivoLido[], semId: string): Map<string, { rodadas: RodadaArquivo[] }> {
  const m = new Map<string, { rodadas: RodadaArquivo[] }>();
  for (const a of arquivos) {
    const pasta = a.caminho.replace(/\\/g, '/').match(/dados\/humanos\/([^/]+)\//)?.[1];
    const id = pasta ?? a.jogadorId ?? semId;
    const g = m.get(id) ?? { rodadas: [] };
    g.rodadas.push(...a.rodadas);
    m.set(id, g);
  }
  return m;
}

export const fmt = (x: number): string => (!Number.isFinite(x) ? '—' : Math.abs(x) >= 100 ? x.toFixed(0) : x.toFixed(2));
