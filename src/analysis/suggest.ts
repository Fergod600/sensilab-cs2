/**
 * Algoritmo de sugestão de sensibilidade — funções puras.
 *
 * Ideia: overshoot (passar do alvo) e tremor perto do alvo indicam sensi alta;
 * undershoot (parar antes) seguido de várias correções indica sensi baixa.
 * Os pesos são heurísticos (ver docs/decisoes.md) e o ajuste por rodada é limitado a ±15%.
 *
 * Embasamento (docs/pesquisa.md, seção 8):
 * - Casiez et al. 2008: ganho alto aumenta o overshoot; ganho baixo deixa o movimento lento.
 * - Elliott et al. 2004 (modelo de minimização): parar um pouco antes e corrigir no mesmo sentido é uma estratégia
 *   normal e barata; passar do alvo exige inverter o movimento e custa mais. Por isso o undershoot pesa menos.
 * - Boudaoud et al. (NVIDIA, IEEE ToG 2023): desempenho ótimo e quase plano entre 20 e 80 cm/360; fora disso ele
 *   cai de forma significativa. A sugestão nunca empurra a sensi para fora dessa faixa.
 */
import { arredondarSens, calcCm360, calcEDPI, sensFromCm360 } from '../core/sensitivity';
import type { GameProfile } from '../core/games/types';
import type { MetricasAlvo, MetricasTracking } from './metrics';

export const PESOS = { overUnder: 0.45, oscilacao: 0.2, jitter: 0.15, tracking: 0.2 } as const;
export const ZONA_MORTA = 0.08;
export const AJUSTE_MAX = 0.15;
export const GANHO = 0.5;
/**
 * Peso do undershoot em relação ao overshoot. Parar antes e corrigir no mesmo sentido é mais barato que passar e
 * voltar (Elliott et al. 2004), e é comum mesmo com a sensi certa; então um undershoot vale 60% de um overshoot
 * do mesmo tamanho.
 */
export const PESO_UNDERSHOOT = 0.6;
/** Faixa de cm/360 com desempenho ótimo no estudo da NVIDIA (0,45–1,8 °/mm). */
export const FAIXA_OTIMA_CM: readonly [number, number] = [20, 80];

export type Direcao = 'reduzir' | 'aumentar' | 'manter';
export type Confianca = 'baixa' | 'media' | 'alta';

export interface Componentes {
  /** −1 (só undershoot) .. +1 (só overshoot) */
  overUnder: number;
  /** −1 .. +1: correções, com o sinal do erro dominante */
  oscilacao: number;
  /** 0 .. +1: tremor perto do alvo */
  jitter: number;
  /** −1 (atrasado) .. +1 (adiantado); 0 se não houver tracking */
  tracking: number;
}

export interface Resumo {
  alvos: number;
  acertos: number;
  comOvershoot: number;
  comUndershoot: number;
  overshootMedioPct: number;
  undershootMedioPct: number;
  correcoesMedias: number;
  eficienciaMedia: number;
  tempoMedioMs: number;
  inversoesPorSeg: number;
  trackingNoAlvo: number | null;
  trackingVies: number | null;
  /** cliques fora das bolas vermelhas */
  cliquesErrados: number;
  /** acertos / (acertos + cliques errados), 0–1 */
  precisao: number;
}

export interface Sugestao {
  jogoId: string;
  sensAtual: number;
  sensRecomendada: number;
  faixa: [number, number];
  fator: number;
  vies: number;
  direcao: Direcao;
  confianca: Confianca;
  dpi: number;
  cm360Atual: number;
  cm360Recomendado: number;
  edpiRecomendado: number;
  componentes: Componentes;
  resumo: Resumo;
  explicacao: string[];
  avisos: string[];
}

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const media = (v: readonly number[]): number => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0);
const pct = (v: number): string => `${Math.round(v * 100)}%`;
const fmt = (v: number, casas = 2): string => v.toFixed(casas).replace('.', ',');

export function calcComponentes(alvos: readonly MetricasAlvo[], trk: MetricasTracking | null): Componentes {
  const validos = alvos.filter((a) => a.acertou);
  const over = media(validos.map((a) => Math.min(a.overshootPct, 0.5)));
  const under = media(validos.map((a) => Math.min(a.undershootPct, 0.5)));
  const taxaOver = media(validos.map((a) => (a.overshoot > 0 ? 1 : 0)));
  const taxaUnder = media(validos.map((a) => (a.undershoot > 0 ? 1 : 0)));
  const correcoes = media(validos.map((a) => a.correcoes));
  const inversoes = media(validos.map((a) => a.inversoesPorSeg));
  return {
    overUnder: clamp((over - PESO_UNDERSHOOT * under) * 4, -1, 1),
    oscilacao: clamp(correcoes / 3, 0, 1) * Math.sign(taxaOver - taxaUnder),
    jitter: clamp((inversoes - 2) / 8, 0, 1),
    tracking: trk ? clamp(trk.vies / 2, -1, 1) : 0,
  };
}

/** Combina os componentes num viés: > 0 = sensi provavelmente alta. */
export function calcVies(c: Componentes, temTracking: boolean): number {
  const w = { ...PESOS, tracking: temTracking ? PESOS.tracking : 0 };
  const soma = w.overUnder + w.oscilacao + w.jitter + w.tracking;
  return (
    (w.overUnder * c.overUnder + w.oscilacao * c.oscilacao + w.jitter * c.jitter + w.tracking * c.tracking) /
    soma
  );
}

/** Fator multiplicativo da sensi a partir do viés, limitado a ±AJUSTE_MAX. */
export function fatorDoVies(vies: number): number {
  if (Math.abs(vies) < ZONA_MORTA) return 1;
  return clamp(1 - GANHO * vies, 1 - AJUSTE_MAX, 1 + AJUSTE_MAX);
}

export function calcConfianca(alvos: readonly MetricasAlvo[], vies: number, rawInput: boolean): Confianca {
  const validos = alvos.filter((a) => a.acertou);
  const sinais = validos
    .map((a) => Math.sign(a.overshootPct - a.undershootPct))
    .filter((s) => s !== 0);
  const s = Math.sign(vies);
  const concordancia = sinais.length && s !== 0 ? sinais.filter((x) => x === s).length / sinais.length : 0.5;
  if (!rawInput || validos.length < 6) return 'baixa';
  if (validos.length >= 10 && (s === 0 || concordancia >= 0.65)) return 'alta';
  return 'media';
}

const MEIA_FAIXA: Record<Confianca, number> = { alta: 0.03, media: 0.05, baixa: 0.08 };

export function resumir(alvos: readonly MetricasAlvo[], trk: MetricasTracking | null): Resumo {
  const v = alvos.filter((a) => a.acertou);
  const erros = alvos.reduce((s, a) => s + a.cliquesErrados, 0);
  return {
    alvos: alvos.length,
    acertos: v.length,
    comOvershoot: v.filter((a) => a.overshoot > 0).length,
    comUndershoot: v.filter((a) => a.undershoot > 0).length,
    overshootMedioPct: media(v.map((a) => a.overshootPct)),
    undershootMedioPct: media(v.map((a) => a.undershootPct)),
    correcoesMedias: media(v.map((a) => a.correcoes)),
    eficienciaMedia: media(v.map((a) => a.eficiencia)),
    tempoMedioMs: media(v.map((a) => a.tempoMs)),
    inversoesPorSeg: media(v.map((a) => a.inversoesPorSeg)),
    trackingNoAlvo: trk ? trk.noAlvo : null,
    trackingVies: trk ? trk.vies : null,
    cliquesErrados: erros,
    precisao: v.length + erros > 0 ? v.length / (v.length + erros) : 0,
  };
}

export interface EntradaSugestao {
  jogo: GameProfile;
  sens: number;
  dpi: number;
  rawInput: boolean;
  alvos: readonly MetricasAlvo[];
  tracking: MetricasTracking | null;
}

export function sugerir(e: EntradaSugestao): Sugestao {
  const { jogo, sens, dpi } = e;
  const comp = calcComponentes(e.alvos, e.tracking);
  const vies = calcVies(comp, e.tracking !== null);
  const fator = fatorDoVies(vies);
  const confianca = calcConfianca(e.alvos, vies, e.rawInput);
  const casas = jogo.sensi.casas;
  const limitado = limitarFaixaOtima(sens, fator, dpi, jogo.yaw);
  const rec = clamp(arredondarSens(limitado.sens, casas), jogo.sensi.min, jogo.sensi.max);
  const meia = MEIA_FAIXA[confianca];
  const faixa: [number, number] = [
    clamp(arredondarSens(rec * (1 - meia), casas), jogo.sensi.min, jogo.sensi.max),
    clamp(arredondarSens(rec * (1 + meia), casas), jogo.sensi.min, jogo.sensi.max),
  ];
  const direcao: Direcao = rec < sens ? 'reduzir' : rec > sens ? 'aumentar' : 'manter';
  const resumo = resumir(e.alvos, e.tracking);
  const cm360Atual = calcCm360(sens, dpi, jogo.yaw);
  const cm360Recomendado = calcCm360(rec, dpi, jogo.yaw);

  const s: Sugestao = {
    jogoId: jogo.id,
    sensAtual: sens,
    sensRecomendada: rec,
    faixa,
    fator,
    vies,
    direcao,
    confianca,
    dpi,
    cm360Atual,
    cm360Recomendado,
    edpiRecomendado: calcEDPI(dpi, rec),
    componentes: comp,
    resumo,
    explicacao: [],
    avisos: [],
  };
  s.explicacao = explicar(s, jogo);
  s.avisos = avisos(s, e.rawInput);
  if (limitado.limitou) {
    s.avisos.push(
      `O teste pedia uma sensi ${fator > 1 ? 'maior' : 'menor'}, mas isso deixaria o giro ${fator > 1 ? 'abaixo de 20' : 'acima de 80'} cm/360, ` +
        'fora da faixa em que os jogadores têm o melhor desempenho no estudo da NVIDIA. A sugestão parou no limite da faixa.',
    );
  }
  return s;
}

/**
 * Impede que a sugestão leve a sensi para fora de 20–80 cm/360 (Boudaoud et al.).
 * Se a sensi atual já está fora, ela só pode andar em direção à faixa.
 */
export function limitarFaixaOtima(
  sens: number,
  fator: number,
  dpi: number,
  yaw: number,
): { sens: number; limitou: boolean } {
  const alvo = sens * fator;
  const [minCm, maxCm] = FAIXA_OTIMA_CM;
  if (fator > 1) {
    // sensi maior = menos cm/360; não passar de 20 cm
    const teto = Math.max(sens, sensFromCm360(minCm, dpi, yaw));
    return alvo > teto ? { sens: teto, limitou: true } : { sens: alvo, limitou: false };
  }
  if (fator < 1) {
    // sensi menor = mais cm/360; não passar de 80 cm
    const piso = Math.min(sens, sensFromCm360(maxCm, dpi, yaw));
    return alvo < piso ? { sens: piso, limitou: true } : { sens: alvo, limitou: false };
  }
  return { sens, limitou: false };
}

function explicar(s: Sugestao, jogo: GameProfile): string[] {
  const r = s.resumo;
  const linhas: string[] = [];
  if (r.acertos > 0) {
    linhas.push(
      `Você passou do alvo em ${r.comOvershoot} de ${r.acertos} alvos acertados` +
        (r.comOvershoot ? ` (em média ${pct(r.overshootMedioPct)} da distância).` : '.'),
    );
    linhas.push(
      `Parou antes do alvo em ${r.comUndershoot} de ${r.acertos}` +
        (r.comUndershoot ? ` (faltando em média ${pct(r.undershootMedioPct)} do caminho).` : '.'),
    );
    linhas.push(
      `Fez em média ${fmt(r.correcoesMedias, 1)} correções por alvo, com trajeto ${fmt(r.eficienciaMedia, 2)}× ` +
        `maior que o ideal.`,
    );
    if (s.componentes.jitter > 0.2) {
      linhas.push('A mira tremeu bastante perto do alvo (muitas inversões de direção) — sinal de sensi alta.');
    }
  } else {
    linhas.push('Nenhum alvo foi acertado, então a análise de flicks ficou sem dados.');
  }
  if (r.trackingNoAlvo !== null && r.trackingVies !== null) {
    const lado = r.trackingVies > 0.3 ? 'adiantado' : r.trackingVies < -0.3 ? 'atrasado' : 'bem centralizado';
    linhas.push(
      `No tracking você ficou ${pct(r.trackingNoAlvo)} do tempo no alvo e tendeu a ficar ${lado}` +
        (lado === 'bem centralizado' ? '.' : ` (~${fmt(Math.abs(r.trackingVies), 1)}°).`),
    );
  }
  const mud = Math.round(Math.abs(s.sensRecomendada / s.sensAtual - 1) * 100);
  if (s.direcao === 'reduzir') {
    linhas.push(
      `Conclusão: o padrão indica sensi um pouco alta. Sugerimos reduzir ~${mud}% ` +
        `(de ${fmt(s.sensAtual)} para ${fmt(s.sensRecomendada)}).`,
    );
  } else if (s.direcao === 'aumentar') {
    linhas.push(
      `Conclusão: o padrão indica sensi um pouco baixa. Sugerimos aumentar ~${mud}% ` +
        `(de ${fmt(s.sensAtual)} para ${fmt(s.sensRecomendada)}).`,
    );
  } else {
    linhas.push('Conclusão: overshoot e undershoot estão equilibrados. Sua sensi atual parece adequada.');
  }
  const fp = jogo.faixaPros;
  if (fp) {
    const cm = s.cm360Recomendado;
    const pos =
      cm < fp.minCm
        ? 'mais rápido que a faixa central'
        : cm > fp.maxCm
          ? 'mais lento que a faixa central'
          : 'dentro da faixa central';
    linhas.push(
      `Referência: ${fmt(cm, 1)} cm/360 está ${pos} dos profissionais (${fmt(fp.minCm, 1)}–${fmt(fp.maxCm, 1)} cm). ` +
        'Isso é só referência, não regra.',
    );
  }
  const [a, b] = FAIXA_OTIMA_CM;
  if (s.cm360Recomendado < a || s.cm360Recomendado > b) {
    linhas.push(
      `Fora de ${a}–${b} cm/360 o desempenho cai de forma clara em estudo de laboratório (NVIDIA); ` +
        'vale ir aos poucos em direção a essa faixa.',
    );
  }
  return linhas;
}

function avisos(s: Sugestao, rawInput: boolean): string[] {
  const a: string[] = [];
  if (!rawInput) {
    a.push(
      'Seu navegador não ativou raw input (movimento sem aceleração). O resultado pode estar distorcido — use Chrome ou Edge.',
    );
  }
  if (s.resumo.acertos < 6) a.push('Poucos alvos acertados: faça mais uma rodada para confirmar.');
  if (s.confianca !== 'alta') {
    a.push('Faça 2 ou 3 rodadas (ou use o modo Refinar) antes de mudar a sensi no jogo.');
  }
  return a;
}

/* ---------------- Modo refinar (estilo PSA) ---------------- */

/**
 * Pontuação composta de uma rodada para comparar duas sensis.
 * Throughput de Fitts (bits/s) × penalidade de erros × bônus de tracking.
 */
export function pontuacaoRodada(alvos: readonly MetricasAlvo[], trk: MetricasTracking | null): number {
  const v = alvos.filter((a) => a.acertou && a.tempoMs > 0);
  if (!v.length) return 0;
  const tp = media(v.map((a) => Math.log2(a.distancia / (2 * a.raio) + 1) / (a.tempoMs / 1000)));
  const erros = alvos.reduce((s, a) => s + a.cliquesErrados, 0);
  const taxaErro = erros / (erros + v.length);
  const bonusTrk = 0.7 + 0.3 * (trk ? trk.noAlvo : 0);
  return tp * (1 - 0.5 * taxaErro) * bonusTrk;
}

export interface EtapaRefino {
  baixa: number;
  alta: number;
  pontosBaixa: number;
  pontosAlta: number;
  escolhida: number;
}

export interface EstadoRefino {
  centro: number;
  delta: number;
  etapa: number;
  maxEtapas: number;
  historico: EtapaRefino[];
}

export const REFINO_DELTA_INICIAL = 0.15;
export const REFINO_ETAPAS = 3;
/** Diferença relativa mínima para considerar que uma sensi venceu. */
export const REFINO_EMPATE = 0.03;

export function iniciarRefino(sens: number): EstadoRefino {
  return { centro: sens, delta: REFINO_DELTA_INICIAL, etapa: 0, maxEtapas: REFINO_ETAPAS, historico: [] };
}

export function sensDaEtapa(e: EstadoRefino, casas: number): { baixa: number; alta: number } {
  return {
    baixa: arredondarSens(e.centro * (1 - e.delta), casas),
    alta: arredondarSens(e.centro * (1 + e.delta), casas),
  };
}

export function registrarEtapa(
  e: EstadoRefino,
  casas: number,
  pontosBaixa: number,
  pontosAlta: number,
): EstadoRefino {
  const { baixa, alta } = sensDaEtapa(e, casas);
  const maior = Math.max(pontosBaixa, pontosAlta);
  const empate = maior <= 0 || Math.abs(pontosBaixa - pontosAlta) / maior < REFINO_EMPATE;
  const escolhida = empate ? e.centro : pontosBaixa > pontosAlta ? baixa : alta;
  return {
    centro: arredondarSens(escolhida, casas),
    delta: e.delta / 2,
    etapa: e.etapa + 1,
    maxEtapas: e.maxEtapas,
    historico: [...e.historico, { baixa, alta, pontosBaixa, pontosAlta, escolhida }],
  };
}

export function refinoConcluido(e: EstadoRefino): boolean {
  return e.etapa >= e.maxEtapas;
}
