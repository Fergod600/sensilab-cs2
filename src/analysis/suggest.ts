/**
 * Algoritmo de sugestão de sensibilidade — funções puras.
 *
 * Ideia: overshoot (passar do alvo), correções demais e tremor perto do alvo indicam sensi alta;
 * undershoot (parar antes) e mão perto da velocidade máxima indicam sensi baixa.
 * Os pesos são heurísticos (ver docs/decisoes.md) e o ajuste por rodada é limitado a ±15%.
 *
 * Embasamento (docs/pesquisa.md, seção 8):
 * - Casiez et al. 2008: ganho alto aumenta o overshoot; ganho baixo deixa o movimento lento.
 * - Elliott et al. 2004 (modelo de minimização): parar um pouco antes e corrigir no mesmo sentido é uma estratégia
 *   normal e barata; passar do alvo exige inverter o movimento e custa mais. Por isso o undershoot pesa menos.
 * - Boudaoud et al. (NVIDIA, IEEE ToG 2023): desempenho ótimo e quase plano entre 20 e 80 cm/360; fora disso ele
 *   cai de forma significativa. A sugestão nunca empurra a sensi para fora dessa faixa.
 *   No mesmo estudo: o número de correções cresce sempre com a sensi; sensi baixa aparece como movimento lento
 *   (a mão não acompanha); alvos difíceis (pequenos/longe) pesam mais na escolha; e há forte adaptação no começo
 *   de cada sensi (eles descartaram a 1ª metade das tentativas).
 */
import { arredondarSens, calcCm360, calcEDPI, sensFromCm360 } from '../core/sensitivity';
import type { GameProfile } from '../core/games/types';
import type { MetricasAlvo, MetricasTracking } from './metrics';

export const PESOS = { overUnder: 0.45, correcoes: 0.2, jitter: 0.15, tracking: 0.2 } as const;
/**
 * Alvos do começo da rodada que ficam fora da análise (adaptação à sensi). O estudo da NVIDIA descartou metade das
 * tentativas de cada sensi; aqui, com 10–20 alvos, só dá para tirar os primeiros. Só vale com ≥ 6 alvos sobrando.
 */
export const AQUECIMENTO = 2;
/**
 * Correções por alvo consideradas normais. Acima disso, cada correção extra é sinal de sensi alta (no estudo da
 * NVIDIA o número de submovimentos cresce sempre com a sensi). Satura em CORRECOES_REF + 2.
 */
export const CORRECOES_REF = 1;
/**
 * Velocidade de pico da mão (cm/s) a partir da qual o movimento principal fica limitado pelo braço: sinal de sensi
 * baixa. Casiez et al. 2008 mediram ~150 cm/s como velocidade máxima (percentil 97). Começa a contar em 100 cm/s e
 * satura em 150. Só aparece com sensi bem baixa (≈ 120+ cm/360) ou flicks longos.
 */
export const MAO_CM_S: readonly [number, number] = [100, 150];
/** Quanto a mão no limite empurra o viés para "aumentar" (0..1). */
export const PESO_MAO = 0.5;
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
  /** 0 .. +1: correções acima do normal (sinal de sensi alta) */
  correcoes: number;
  /** 0 .. +1: mão perto da velocidade máxima no movimento principal (sinal de sensi baixa) */
  velocidadeMao: number;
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

/** Média ponderada; sem pesos positivos, 0. */
const mediaPond = (v: readonly number[], w: readonly number[]): number => {
  const sw = w.reduce((s, x) => s + x, 0);
  return sw > 0 ? v.reduce((s, x, i) => s + x * w[i]!, 0) / sw : 0;
};

function mediana(v: readonly number[]): number {
  if (!v.length) return 0;
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2;
}

/** Tira os primeiros alvos da rodada (adaptação), se sobrarem pelo menos 6. */
export function semAquecimento<T extends { id: number }>(alvos: readonly T[]): T[] {
  const ord = [...alvos].sort((a, b) => a.id - b.id);
  return ord.length - AQUECIMENTO >= 6 ? ord.slice(AQUECIMENTO) : ord;
}

/** Velocidade da mão (cm/s) correspondente a uma velocidade de giro (°/s) com um dado cm/360. */
export function velocidadeMaoCmS(grausPorSeg: number, cm360: number): number {
  return (grausPorSeg / 360) * cm360;
}

/**
 * Componentes do viés. Cada alvo pesa pela sua dificuldade de Fitts (bits): no estudo da NVIDIA, a sensi errada
 * custa mais nos alvos difíceis, e no CS2 a cabeça é um alvo pequeno.
 * @param cm360 giro atual, para converter a velocidade de giro em velocidade da mão (sem ele, esse sinal fica 0)
 */
export function calcComponentes(
  alvos: readonly MetricasAlvo[],
  trk: MetricasTracking | null,
  cm360?: number,
): Componentes {
  const validos = semAquecimento(alvos).filter((a) => a.acertou);
  const w = validos.map((a) => Math.max(a.dificuldade, 0.5));
  const over = mediaPond(validos.map((a) => Math.min(a.overshootPct, 0.5)), w);
  const under = mediaPond(validos.map((a) => Math.min(a.undershootPct, 0.5)), w);
  const correcoes = mediaPond(validos.map((a) => a.correcoes), w);
  const inversoes = mediaPond(validos.map((a) => a.inversoesPorSeg), w);
  const flicks = validos.filter((a) => a.tipo === 'flick');
  const maoPico = cm360 && flicks.length ? mediana(flicks.map((a) => velocidadeMaoCmS(a.picoVel, cm360))) : 0;
  const [m0, m1] = MAO_CM_S;
  return {
    overUnder: clamp((over - PESO_UNDERSHOOT * under) * 4, -1, 1),
    correcoes: clamp((correcoes - CORRECOES_REF) / 2, 0, 1),
    velocidadeMao: clamp((maoPico - m0) / (m1 - m0), 0, 1),
    jitter: clamp((inversoes - 2) / 8, 0, 1),
    tracking: trk ? clamp(trk.vies / 2, -1, 1) : 0,
  };
}

/** Combina os componentes num viés: > 0 = sensi provavelmente alta. */
export function calcVies(c: Componentes, temTracking: boolean): number {
  const w = { ...PESOS, tracking: temTracking ? PESOS.tracking : 0 };
  const soma = w.overUnder + w.correcoes + w.jitter + w.tracking;
  const base =
    (w.overUnder * c.overUnder + w.correcoes * c.correcoes + w.jitter * c.jitter + w.tracking * c.tracking) / soma;
  // mão no limite do braço: o giro está sendo limitado pela sensi baixa, independente do resto
  return clamp(base - PESO_MAO * c.velocidadeMao, -1, 1);
}

/** Fator multiplicativo da sensi a partir do viés, limitado a ±AJUSTE_MAX. */
export function fatorDoVies(vies: number): number {
  if (Math.abs(vies) < ZONA_MORTA) return 1;
  return clamp(1 - GANHO * vies, 1 - AJUSTE_MAX, 1 + AJUSTE_MAX);
}

export function calcConfianca(alvos: readonly MetricasAlvo[], vies: number, rawInput: boolean): Confianca {
  const validos = semAquecimento(alvos).filter((a) => a.acertou);
  const sinais = validos
    .map((a) => Math.sign(a.overshootPct - a.undershootPct))
    .filter((s) => s !== 0);
  const s = Math.sign(vies);
  const concordancia = sinais.length && s !== 0 ? sinais.filter((x) => x === s).length / sinais.length : 0.5;
  if (!rawInput || validos.length < 6) return 'baixa';
  if (validos.length >= 9 && (s === 0 || concordancia >= 0.65)) return 'alta';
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
  const comp = calcComponentes(e.alvos, e.tracking, calcCm360(sens, dpi, jogo.yaw));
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
        `maior que o ideal.` +
        (s.componentes.correcoes > 0.2 ? ' Correções demais são sinal de sensi alta.' : ''),
    );
    if (s.componentes.velocidadeMao > 0) {
      linhas.push('Nos flicks sua mão chegou perto da velocidade máxima do braço: a sensi baixa está limitando o giro.');
    }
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
  return media(pontosPorAlvo(alvos, trk));
}

/** Tempo de movimento mínimo aceito (ms), para um alvo com reação mal medida não explodir o throughput. */
const MOV_MIN_MS = 80;

/**
 * Pontuação de cada alvo acertado: throughput de Fitts (bits/s) × penalidade de erros × bônus de tracking.
 * Como no estudo da NVIDIA, o tempo é só o de movimento: a reação (do alvo aparecer até a mira começar a ir) sai,
 * porque não depende da sensi e só acrescenta ruído. Alvos sem reação medida usam a mediana da rodada.
 * Os primeiros alvos (aquecimento) ficam de fora.
 */
export function pontosPorAlvo(alvos: readonly MetricasAlvo[], trk: MetricasTracking | null): number[] {
  const usados = semAquecimento(alvos);
  const v = usados.filter((a) => a.acertou && a.tempoMs > 0);
  if (!v.length) return [];
  const reacoes = v.map((a) => a.reacaoMs).filter((x): x is number => x !== null);
  const reacaoTipica = mediana(reacoes);
  const erros = usados.reduce((s, a) => s + a.cliquesErrados, 0);
  const taxaErro = erros / (erros + v.length);
  const fator = (1 - 0.5 * taxaErro) * (0.7 + 0.3 * (trk ? trk.noAlvo : 0));
  return v.map((a) => {
    const movMs = Math.max(MOV_MIN_MS, a.tempoMs - (a.reacaoMs ?? reacaoTipica));
    return (a.dificuldade / (movMs / 1000)) * fator;
  });
}

/**
 * Compara as pontuações por alvo de duas rodadas com o teste t de Welch.
 * Retorna t > 0 quando `b` é melhor que `a`.
 */
export function testeT(a: readonly number[], b: readonly number[]): number {
  if (a.length < 2 || b.length < 2) return 0;
  const ma = media(a);
  const mb = media(b);
  const va = a.reduce((s, x) => s + (x - ma) ** 2, 0) / (a.length - 1);
  const vb = b.reduce((s, x) => s + (x - mb) ** 2, 0) / (b.length - 1);
  const ep = Math.sqrt(va / a.length + vb / b.length);
  return ep > 0 ? (mb - ma) / ep : 0;
}

export interface EtapaRefino {
  baixa: number;
  alta: number;
  pontosBaixa: number;
  pontosAlta: number;
  escolhida: number;
  /** estatística t (Welch) da diferença; > 0 = sensi alta melhor. Ausente quando só havia as médias. */
  t?: number;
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
/**
 * |t| mínimo para considerar que uma sensi venceu. Dentro da faixa ótima o desempenho é quase plano (NVIDIA): com
 * ~8 alvos por rodada, uma diferença menor que 1 erro-padrão é ruído e a etapa mantém o centro.
 */
export const REFINO_T_MIN = 1;

export function iniciarRefino(sens: number): EstadoRefino {
  return { centro: sens, delta: REFINO_DELTA_INICIAL, etapa: 0, maxEtapas: REFINO_ETAPAS, historico: [] };
}

export function sensDaEtapa(e: EstadoRefino, casas: number): { baixa: number; alta: number } {
  return {
    baixa: arredondarSens(e.centro * (1 - e.delta), casas),
    alta: arredondarSens(e.centro * (1 + e.delta), casas),
  };
}

/**
 * Registra uma etapa. Aceita a pontuação média de cada sensi ou, de preferência, as pontuações por alvo
 * (`pontosPorAlvo`): aí a etapa só escolhe um lado se a diferença passar no teste t (|t| ≥ REFINO_T_MIN).
 */
export function registrarEtapa(
  e: EstadoRefino,
  casas: number,
  baixaPts: number | readonly number[],
  altaPts: number | readonly number[],
): EstadoRefino {
  const { baixa, alta } = sensDaEtapa(e, casas);
  const pontosBaixa = typeof baixaPts === 'number' ? baixaPts : media(baixaPts);
  const pontosAlta = typeof altaPts === 'number' ? altaPts : media(altaPts);
  const t = typeof baixaPts === 'number' || typeof altaPts === 'number' ? undefined : testeT(baixaPts, altaPts);
  const maior = Math.max(pontosBaixa, pontosAlta);
  const empate =
    maior <= 0 ||
    Math.abs(pontosBaixa - pontosAlta) / maior < REFINO_EMPATE ||
    (t !== undefined && Math.abs(t) < REFINO_T_MIN);
  const escolhida = empate ? e.centro : pontosBaixa > pontosAlta ? baixa : alta;
  return {
    centro: arredondarSens(escolhida, casas),
    delta: e.delta / 2,
    etapa: e.etapa + 1,
    maxEtapas: e.maxEtapas,
    historico: [...e.historico, { baixa, alta, pontosBaixa, pontosAlta, escolhida, ...(t !== undefined ? { t } : {}) }],
  };
}

export function refinoConcluido(e: EstadoRefino): boolean {
  return e.etapa >= e.maxEtapas;
}
