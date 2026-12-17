/**
 * Algoritmo de sugestão de sensibilidade — funções puras.
 *
 * A sugestão estima quanto o cm/360 atual está acima ou abaixo do ótimo do jogador (em log2) e anda nessa direção.
 * Cada termo vem de um ponto em que os estudos concordam (docs/pesquisa.md, seção 10):
 *
 *   estimativa = B0 + B_CENTRO·log2(cm/360 ÷ 40)      faixa larga e plana de 20–80 cm (NVIDIA, Casiez, Lin, Jellinek & Card)
 *              + B_OVERSHOOT·overshoot ponderado     sensi alta → mais overshoot, pior nos alvos difíceis
 *                                                    (Casiez, NVIDIA, Bohan, Pang)
 *
 * Regra fixa (sem peso ajustado): com a mão perto da velocidade máxima do braço (Casiez: ~1,5 m/s), a sugestão nunca
 * é reduzir a sensi, porque isso pediria uma mão ainda mais rápida (NVIDIA: sensi baixa = giro limitado pela mão).
 *
 * > 0 = cm/360 alto demais (sensi baixa) → aumentar a sensi; < 0 = reduzir. Passo = GANHO × estimativa, limitado a
 * ±1 em log2 (no máximo dobrar ou cortar pela metade) e com zona de "manter" de ±0,2 (≈ ±15%).
 *
 * Embasamento (docs/pesquisa.md, seções 8 a 10):
 * - Boudaoud et al. (NVIDIA, IEEE ToG 2023): desempenho ótimo e quase plano entre 20 e 80 cm/360 para todos os
 *   participantes (centro geométrico = 40 cm). Por isso a distância até 40 cm entra na estimativa e a sugestão
 *   nunca sai de 20–80 cm/360. Sensi alta → mais correções e menos acerto; sensi baixa → giro limitado pela mão.
 * - Casiez et al. 2008: ganho alto aumenta o overshoot; ganho baixo esbarra na velocidade máxima do braço.
 * - Elliott et al. 2004: parar antes do alvo é estratégia, não sinal de sensi; o undershoot ficou de fora.
 * - Coeficientes ajustados com jogadores simulados (numa bateria de testes à parte, fora deste repositório) numa população e validados em
 *   outras (docs/decisoes.md, itens 58–64).
 * - Gravações reais (decisão 63): cliques fora, inclinação pico × distância e atraso no tracking se mostraram
 *   hábitos do jogador, iguais em qualquer sensi, e saíram da estimativa. Continuam no resumo e na explicação.
 */
import { arredondarSens, calcCm360, calcEDPI, sensFromCm360 } from '../core/sensitivity';
import type { GameProfile } from '../core/games/types';
import type { MetricasAlvo, MetricasTracking } from './metrics';
import { comSugestao, noPlatoDaCurva, semRelacao, type CurvaPessoal } from './curva';

/**
 * Alvos do começo da rodada que ficam fora da análise (adaptação à sensi). O estudo da NVIDIA descartou metade das
 * tentativas de cada sensi; aqui, com 14–20 alvos, só dá para tirar os primeiros. Só vale com ≥ 6 alvos sobrando.
 */
export const AQUECIMENTO = 2;
/** Faixa de cm/360 com desempenho ótimo no estudo da NVIDIA (0,45–1,8 °/mm). */
export const FAIXA_OTIMA_CM: readonly [number, number] = [20, 80];
/** Centro geométrico da faixa ótima (√(20·80)). */
export const CENTRO_CM = 40;

/**
 * Coeficientes da estimativa (ajuste na bateria de testes, população larga seed 42, jogadores com pressa no
 * clique). Somar cliques fora, inclinação ou correções não melhorou a validação. Tirar o termo do centro (puxar só
 * quem está fora de 20–80) piorou a perda média de ~2% para ~3,3% depois de 2 testes. A velocidade da mão como
 * termo ganhou peso com o sinal trocado (no simulador, mão rápida = braço rápido, não braço no limite), então ela
 * virou só a trava abaixo.
 */
export const COEF = {
  base: 0.37,
  centro: 0.908,
  overshoot: -1.195,
} as const;
/**
 * Velocidade de pico da mão (cm/s, percentil 90 dos flicks) em que o giro passa a ser limitado pelo braço.
 * Casiez et al. 2008 mediram ~150 cm/s como máximo (percentil 97); o sinal começa em 100 e satura em 150.
 */
export const MAO_CM_S: readonly [number, number] = [100, 150];
/** Quanto do erro estimado é corrigido por rodada. */
export const GANHO = 0.8;
/** Maior passo por rodada, em log2 (1 = dobrar ou cortar pela metade). */
export const PASSO_MAX = 1;
/** Abaixo disso (em log2; 0,2 ≈ 15%) a sugestão é manter: dentro do platô a diferença não compensa. */
export const ZONA_MANTER = 0.2;
/** Cliques fora acima disso (fração) ganham um aviso na explicação: é pressa no clique, não sensi. */
export const ERRO_CLIQUE_ALTO = 0.2;

export type Direcao = 'reduzir' | 'aumentar' | 'manter';
export type Confianca = 'baixa' | 'media' | 'alta';

/**
 * Sinais de uma rodada que acompanham a distância até a sensi ótima (escolhidos com o simulador da bateria de testes):
 * - correcoesLog: log2(correções por alvo + 0,25); sobe com sensi alta (informativo, fora da estimativa).
 * - overshoot: fração dos alvos em que a mira passou da borda; sobe com sensi alta (Casiez et al. 2008).
 * - overshootPond: o mesmo, com cada alvo pesando pela dificuldade de Fitts (bits). Os estudos concordam que a sensi
 *   alta custa mais nos alvos difíceis (Casiez: interação ganho × dificuldade; NVIDIA; Bohan et al. 2003).
 * - maoLimite: 0–1, quanto o percentil 90 da velocidade de pico da mão nos flicks passou de 100 cm/s (satura em 150).
 *   Precisa do cm/360; sem ele fica 0.
 * - erroClique: cliques fora ÷ (acertos + cliques fora). Nas gravações reais fica em 20–35% em qualquer sensi
 *   (pressa no clique), então é informativo, fora da estimativa.
 * - inclinacaoPico: inclinação de log(pico de velocidade) × log(distância) nos flicks. Sem limite de velocidade, flicks
 *   longos são bem mais rápidos (≈ 1,2–1,6); quando a mão chega no limite (sensi baixa) a inclinação cai para perto de 0.
 *   Nas gravações reais ficou 0,4–0,8 com a mão longe do limite: informativo, fora da estimativa.
 * Null com menos de 6 alvos acertados.
 */
export interface SinaisRodada {
  correcoesLog: number;
  overshoot: number;
  overshootPond: number;
  maoLimite: number;
  erroClique: number;
  inclinacaoPico: number;
}

/** Inclinação neutra (sem flicks suficientes para medir). */
export const INCLINACAO_NEUTRA = 1.3;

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
  /** sensRecomendada ÷ sensAtual */
  fator: number;
  /** log2(cm/360 atual ÷ ótimo estimado): > 0 = sensi baixa demais. 0 sem dados. */
  estimativa: number;
  direcao: Direcao;
  confianca: Confianca;
  dpi: number;
  cm360Atual: number;
  cm360Recomendado: number;
  edpiRecomendado: number;
  sinais: SinaisRodada | null;
  resumo: Resumo;
  explicacao: string[];
  avisos: string[];
  /** de onde veio a sensi: deste teste ou da curva pessoal (quando ela tem certeza) */
  origem: OrigemSugestao;
  /** curva pessoal usada (ou só mostrada, com confiança baixa); null sem dados suficientes */
  curva: CurvaPessoal | null;
}

export type OrigemSugestao = 'teste' | 'curva';

/** Certeza mínima (fração das curvas sorteadas) para a curva tirar o jogador da sensi atual, ou para confirmar o platô. */
export const CURVA_P_MUDAR = 0.95;
export const CURVA_P_MANTER = 0.05;

/** Fração das curvas sorteadas em que `cm` fica fora do platô (o ponto mais perto da grade). */
export function probForaDoPlato(c: CurvaPessoal, cm: number): number {
  let melhor = c.foraDoPlato[0]!;
  for (const g of c.foraDoPlato) if (Math.abs(Math.log2(g.cm / cm)) < Math.abs(Math.log2(melhor.cm / cm))) melhor = g;
  return melhor.p;
}

/**
 * O que a curva pessoal recomenda para quem está em `cmAtual`. Ela só decide quando tem certeza:
 * - fora do platô em ≥ CURVA_P_MUDAR das curvas sorteadas → ir para o pico;
 * - dentro do platô em ≥ 1 − CURVA_P_MANTER → manter;
 * - no meio → null: a curva ainda não sabe, e vale o resultado do teste.
 * Fora do trecho testado ela também não decide.
 */
export function recomendacaoDaCurva(c: CurvaPessoal | null, cmAtual: number): { cm: number; noPlato: boolean } | null {
  if (!c || !c.foraDoPlato.length) return null;
  if (cmAtual < c.testado[0] * 0.97 || cmAtual > c.testado[1] * 1.03) return null;
  const p = probForaDoPlato(c, cmAtual);
  if (p >= CURVA_P_MUDAR) return { cm: c.picoCm, noPlato: false };
  if (p <= CURVA_P_MANTER) return { cm: cmAtual, noPlato: true };
  return null;
}

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const media = (v: readonly number[]): number => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0);
const pct = (v: number): string => `${Math.round(v * 100)}%`;
const fmt = (v: number, casas = 2): string => v.toFixed(casas).replace('.', ',');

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

export function sinaisRodada(alvos: readonly MetricasAlvo[], cm360?: number): SinaisRodada | null {
  const usados = semAquecimento(alvos);
  const v = usados.filter((a) => a.acertou);
  if (v.length < 6) return null;
  const erros = usados.reduce((s, a) => s + a.cliquesErrados, 0);
  const fl = v.filter((a) => a.tipo === 'flick' && a.picoVel > 0);
  let inclinacao = INCLINACAO_NEUTRA;
  if (fl.length >= 5) {
    const lx = fl.map((a) => Math.log(a.distancia));
    const ly = fl.map((a) => Math.log(a.picoVel));
    const mx = media(lx);
    const my = media(ly);
    const vx = lx.reduce((s, x) => s + (x - mx) ** 2, 0);
    // precisa de variação de distância para a inclinação significar algo
    if (vx / fl.length > 0.02) inclinacao = lx.reduce((s, x, i) => s + (x - mx) * (ly[i]! - my), 0) / vx;
  }
  const ov: number[] = v.map((a) => (a.overshoot > 0 ? 1 : 0));
  const pesos = v.map((a) => Math.max(a.dificuldade, 0.5));
  const somaPesos = pesos.reduce((x, y) => x + y, 0);
  let maoLimite = 0;
  if (cm360 && fl.length) {
    const mao = fl.map((a) => velocidadeMaoCmS(a.picoVel, cm360)).sort((x, y) => x - y);
    const p90 = mao[Math.floor(0.9 * (mao.length - 1))]!;
    maoLimite = clamp((p90 - MAO_CM_S[0]) / (MAO_CM_S[1] - MAO_CM_S[0]), 0, 1);
  }
  return {
    correcoesLog: Math.log2(media(v.map((a) => a.correcoes)) + 0.25),
    overshoot: media(ov),
    overshootPond: ov.reduce((x, o, i) => x + o * pesos[i]!, 0) / somaPesos,
    maoLimite,
    erroClique: erros / (erros + v.length),
    inclinacaoPico: inclinacao,
  };
}

/** Velocidade da mão (cm/s) correspondente a uma velocidade de giro (°/s) com um dado cm/360. */
export function velocidadeMaoCmS(grausPorSeg: number, cm360: number): number {
  return (grausPorSeg / 360) * cm360;
}

/** Estimativa de log2(cm/360 atual ÷ cm/360 ótimo). > 0 = cm/360 alto demais (sensi baixa demais). */
export function estimarLog2(s: SinaisRodada, cm360: number): number {
  return (
    COEF.base +
    COEF.centro * Math.log2(cm360 / CENTRO_CM) +
    COEF.overshoot * s.overshootPond
  );
}

/** Fator da sensi para uma estimativa: 2^(ganho·estimativa), limitado a ±PASSO_MAX e com zona de manter. */
export function fatorDaEstimativa(estimativa: number): number {
  const passo = clamp(GANHO * estimativa, -PASSO_MAX, PASSO_MAX);
  return Math.abs(passo) < ZONA_MANTER ? 1 : 2 ** passo;
}

export function calcConfianca(alvos: readonly MetricasAlvo[], rawInput: boolean): Confianca {
  const validos = semAquecimento(alvos).filter((a) => a.acertou);
  if (!rawInput || validos.length < 6) return 'baixa';
  return validos.length >= 12 ? 'alta' : 'media';
}

const MEIA_FAIXA: Record<Confianca, number> = { alta: 0.05, media: 0.08, baixa: 0.12 };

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
  /**
   * Curva pessoal dos testes recentes, já com este teste (`curvaPessoal`). Ela decide a sensi quando tem certeza
   * (`recomendacaoDaCurva`); senão, vale a regra deste teste e a curva só aparece na explicação.
   */
  curva?: CurvaPessoal | null;
}

export function sugerir(e: EntradaSugestao): Sugestao {
  const { jogo, sens, dpi } = e;
  const cm360Atual = calcCm360(sens, dpi, jogo.yaw);
  const sinais = sinaisRodada(e.alvos, cm360Atual);
  const estimativa = sinais ? estimarLog2(sinais, cm360Atual) : 0;
  let fatorBruto = sinais ? fatorDaEstimativa(estimativa) : 1;
  // mão no limite do braço: reduzir a sensi pediria uma mão ainda mais rápida
  if (sinais && sinais.maoLimite > 0 && fatorBruto < 1) fatorBruto = 1;
  let confianca = calcConfianca(e.alvos, e.rawInput);
  const casas = jogo.sensi.casas;
  const naFaixaDoJogo = (v: number): number => clamp(arredondarSens(v, casas), jogo.sensi.min, jogo.sensi.max);
  const limitado = limitarFaixaOtima(sens, fatorBruto, dpi, jogo.yaw);
  let rec = naFaixaDoJogo(limitado.sens);
  const meia = MEIA_FAIXA[confianca];
  let faixa: [number, number] = [naFaixaDoJogo(rec * (1 - meia)), naFaixaDoJogo(rec * (1 + meia))];

  // curva pessoal: o desempenho medido em vários testes pesa mais que os sinais de uma rodada
  let curva = e.curva ?? null;
  // decisão 74: sem relação entre sensi e desempenho (decisão 73), a curva só aparece na tela; quem decide é o teste
  const curvaDecide = curva && !semRelacao(curva) ? curva : null;
  const pelaCurva = recomendacaoDaCurva(curvaDecide, cm360Atual);
  let origem: OrigemSugestao = 'teste';
  let limitou = limitado.limitou;
  if (curva && pelaCurva) {
    rec = pelaCurva.noPlato ? naFaixaDoJogo(sens) : naFaixaDoJogo(sensFromCm360(pelaCurva.cm, dpi, jogo.yaw));
    origem = 'curva';
    limitou = false;
    // cm/360 maior = sensi menor
    faixa = [naFaixaDoJogo(sensFromCm360(curva.faixa[1], dpi, jogo.yaw)), naFaixaDoJogo(sensFromCm360(curva.faixa[0], dpi, jogo.yaw))];
    if (e.rawInput) confianca = 'alta';
  }
  // decisão 72: com a faixa da curva na tela (confiança média ou alta), a sugestão fica dentro dela. Uma sugestão dos
  // sinais da rodada fora do platô anda até a ponta dele, e a faixa mostrada desliza para conter a sugestão.
  if (curva && curva.confianca !== 'baixa') {
    const cmRec = calcCm360(rec, dpi, jogo.yaw);
    const cmNoPlato = curvaDecide ? noPlatoDaCurva(curvaDecide, cmRec) : cmRec;
    if (cmNoPlato !== cmRec) rec = naFaixaDoJogo(sensFromCm360(cmNoPlato, dpi, jogo.yaw));
    curva = comSugestao(curva, calcCm360(rec, dpi, jogo.yaw));
    if (pelaCurva) faixa = [naFaixaDoJogo(sensFromCm360(curva.faixa[1], dpi, jogo.yaw)), naFaixaDoJogo(sensFromCm360(curva.faixa[0], dpi, jogo.yaw))];
  }
  // compara com a sensi atual já arredondada: arredondar não é "mudar"
  const atualArred = arredondarSens(sens, casas);
  const direcao: Direcao = rec < atualArred ? 'reduzir' : rec > atualArred ? 'aumentar' : 'manter';
  const resumo = resumir(e.alvos, e.tracking);
  const cm360Recomendado = calcCm360(rec, dpi, jogo.yaw);

  const s: Sugestao = {
    jogoId: jogo.id,
    sensAtual: sens,
    sensRecomendada: rec,
    faixa,
    fator: rec / sens,
    estimativa,
    direcao,
    confianca,
    dpi,
    cm360Atual,
    cm360Recomendado,
    edpiRecomendado: calcEDPI(dpi, rec),
    sinais,
    resumo,
    explicacao: [],
    avisos: [],
    origem,
    curva,
  };
  s.explicacao = explicar(s, jogo);
  s.avisos = avisos(s, e.rawInput);
  if (curva && pelaCurva && curva.noLimite) {
    s.avisos.push(
      `Seu melhor resultado ficou na ponta do que você já testou (${curva.noLimite === 'cm-baixo' ? 'a sensi mais alta' : 'a sensi mais baixa'}). ` +
        'O ideal pode estar além: faça o teste preciso a partir desta sugestão para medir o próximo trecho.',
    );
  }
  if (limitou) {
    s.avisos.push(
      `O teste pedia uma sensi ${fatorBruto > 1 ? 'maior' : 'menor'}, mas isso deixaria o giro ${fatorBruto > 1 ? 'abaixo de 20' : 'acima de 80'} cm/360, ` +
        'fora da faixa em que os jogadores têm o melhor desempenho no estudo da NVIDIA. A sugestão parou no limite da faixa. ' +
        'O teste preciso compara o seu desempenho direto e não tem esse limite: use-o para conferir.',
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
  const c = s.curva;
  if (c) {
    const sensDe = (cm: number): string => fmt(sensFromCm360(cm, s.dpi, jogo.yaw), jogo.sensi.casas);
    const base =
      `Sua curva pessoal (${c.alvos} alvos de ${c.testes} testes, entre ${Math.round(c.testado[0])} e ${Math.round(c.testado[1])} cm/360): ` +
      `o melhor desempenho foi perto de ${Math.round(c.picoCm)} cm/360 (sensi ${sensDe(c.picoCm)}), e a sua faixa de sensi vai de ` +
      `${sensDe(c.faixa[1])} a ${sensDe(c.faixa[0])} (${Math.round(c.faixa[0])} a ${Math.round(c.faixa[1])} cm/360).`;
    if (s.origem === 'curva') linhas.push(`${base} Ela decide a sugestão, porque mede o seu desempenho direto em várias sensis.`);
    else {
      linhas.push(
        `${base} Ela ainda não tem certeza sobre a sua sensi atual (o melhor pode estar entre ` +
          `${Math.round(c.intervalo[0])} e ${Math.round(c.intervalo[1])} cm/360), então a sugestão vem deste teste.`,
      );
    }
  }
  if (r.acertos > 0) {
    linhas.push(
      `Você passou do alvo em ${r.comOvershoot} de ${r.acertos} alvos acertados` +
        (r.comOvershoot ? ` (em média ${pct(r.overshootMedioPct)} da distância).` : '.'),
    );
    linhas.push(
      `Fez em média ${fmt(r.correcoesMedias, 1)} correções por alvo e ${r.cliquesErrados} cliques fora.`,
    );
    if (s.sinais && s.sinais.maoLimite > 0) {
      linhas.push(
        'Nos flicks sua mão chegou perto da velocidade máxima do braço (mais de 1 m/s): a sensi baixa está limitando o giro.',
      );
    }
    if (s.sinais && s.sinais.erroClique > ERRO_CLIQUE_ALTO) {
      linhas.push(
        `${pct(s.sinais.erroClique)} dos seus cliques foram fora do alvo. Isso costuma ser pressa (clicar antes de a mira ` +
          'parar no alvo) e aparece em qualquer sensi, então não muda a sugestão; vale treinar.',
      );
    }
  } else {
    linhas.push('Nenhum alvo foi acertado, então a análise de flicks ficou sem dados.');
  }
  if (r.trackingNoAlvo !== null && r.trackingVies !== null) {
    const lado = r.trackingVies > 0.3 ? 'adiantado' : r.trackingVies < -0.3 ? 'atrasado' : 'bem centralizado';
    linhas.push(
      `No tracking você ficou ${pct(r.trackingNoAlvo)} do tempo no alvo e tendeu a ficar ${lado}` +
        (lado === 'bem centralizado' ? '.' : ` (~${fmt(Math.abs(r.trackingVies), 1)}°).`) +
        (lado === 'atrasado' ? ' Ficar um pouco atrás nas viradas é comum e não muda a sugestão.' : ''),
    );
  }
  const mud = Math.round(Math.abs(s.sensRecomendada / s.sensAtual - 1) * 100);
  if (s.direcao === 'reduzir') {
    linhas.push(
      `Conclusão: pelo seu overshoot e pela distância até a faixa ideal, a sensi está alta. Sugerimos reduzir ~${mud}% ` +
        `(de ${fmt(s.sensAtual)} para ${fmt(s.sensRecomendada)}).`,
    );
  } else if (s.direcao === 'aumentar') {
    linhas.push(
      `Conclusão: pelo seu overshoot e pela distância até a faixa ideal, a sensi está baixa. Sugerimos aumentar ~${mud}% ` +
        `(de ${fmt(s.sensAtual)} para ${fmt(s.sensRecomendada)}).`,
    );
  } else {
    linhas.push('Conclusão: sua sensi já está na faixa em que o desempenho quase não muda. Pode manter.');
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
 * Throughput de Fitts (bits/s) × penalidade de erros.
 */
export function pontuacaoRodada(alvos: readonly MetricasAlvo[]): number {
  return media(pontosPorAlvo(alvos));
}

/** Tempo de movimento mínimo aceito (ms), para um alvo com reação mal medida não explodir o throughput. */
const MOV_MIN_MS = 80;

/**
 * Pontuação de cada alvo acertado: throughput de Fitts (bits/s) × penalidade de erros.
 * Como no estudo da NVIDIA, o tempo é só o de movimento: a reação (do alvo aparecer até a mira começar a ir) sai,
 * porque não depende da sensi e só acrescenta ruído. Alvos sem reação medida usam a mediana da rodada.
 * Os primeiros alvos (aquecimento) ficam de fora.
 */
export function pontosPorAlvo(alvos: readonly MetricasAlvo[]): number[] {
  const usados = semAquecimento(alvos);
  const v = usados.filter((a) => a.acertou && a.tempoMs > 0);
  if (!v.length) return [];
  const reacoes = v.map((a) => a.reacaoMs).filter((x): x is number => x !== null);
  const reacaoTipica = mediana(reacoes);
  const erros = usados.reduce((s, a) => s + a.cliquesErrados, 0);
  const taxaErro = erros / (erros + v.length);
  const fator = 1 - 0.5 * taxaErro;
  return v.map((a) => {
    const movMs = Math.max(MOV_MIN_MS, a.tempoMs - (a.reacaoMs ?? reacaoTipica));
    return (a.dificuldade / (movMs / 1000)) * fator;
  });
}

/**
 * Pontos por alvo para COMPARAR duas sensis no teste preciso: throughput de cada alvo × a penalidade dos cliques
 * fora daquele próprio alvo (1 − 0,5 · erros ÷ (erros + 1)). Sem o tracking: a nota do tracking é uma só para a
 * rodada inteira, então multiplicar todos os alvos por ela criava uma diferença sem variância, e o teste t a tratava
 * como certeza (nas gravações reais o tempo no alvo variou de 5% a 67% entre rodadas na mesma sensi).
 * A escala é a mesma de `pontosPorAlvo`, mas só serve para comparar rodadas entre si.
 */
export function pontosComparacao(alvos: readonly MetricasAlvo[]): number[] {
  return pontosComparacaoIds(alvos).map((p) => p.pontos);
}

/** Pontos de comparação de um alvo, com o id do alvo no roteiro (para parear as duas sensis da etapa). */
export interface PontoAlvo {
  id: number;
  pontos: number;
}

/**
 * Como os erros pesam nos pontos de comparação (mutável só para a bateria de testes):
 * - 'alvo': cada bola perde pelos próprios cliques errados (1 erro = −25% naquela bola);
 * - 'rodada': todas as bolas da rodada perdem pela taxa de erro da rodada (como `pontosPorAlvo`);
 * - 'rodada+puladas': como 'rodada', com as bolas não acertadas contando como erro (como o throughput com erros da
 *   ISO 9241-9).
 */
export const PONTUACAO_CURVA = {
  modo: 'alvo' as 'alvo' | 'rodada' | 'rodada+puladas',
  /**
   * 'medida' = desconta a reação detectada em cada bola; 'fixa' = desconta sempre `reacaoFixaMs` (decisão 71). A
   * detecção do início do movimento atrasa mais em sensi baixa (nos robôs humanos, +11 ms em 15 cm/360 e +47 ms em
   * 80 cm/360): o tempo de movimento medido encolhia justamente ali e puxava a sugestão para sensis mais baixas. Com
   * uma reação fixa o viés some (a reação não depende da sensi) e só entra um pouco de ruído.
   */
  reacao: 'fixa' as 'medida' | 'fixa',
  reacaoFixaMs: 250,
};

/** O mesmo que `pontosComparacao`, guardando o id de cada alvo. */
export function pontosComparacaoIds(alvos: readonly MetricasAlvo[]): PontoAlvo[] {
  const usados = semAquecimento(alvos);
  const v = usados.filter((a) => a.acertou && a.tempoMs > 0);
  if (!v.length) return [];
  const reacaoTipica = mediana(v.map((a) => a.reacaoMs).filter((x): x is number => x !== null));
  const modo = PONTUACAO_CURVA.modo;
  let fatorRodada = 1;
  if (modo !== 'alvo') {
    const erros =
      usados.reduce((s, a) => s + a.cliquesErrados, 0) + (modo === 'rodada+puladas' ? usados.length - v.length : 0);
    fatorRodada = 1 - (0.5 * erros) / (erros + v.length);
  }
  return v.map((a) => {
    const reacao = PONTUACAO_CURVA.reacao === 'fixa' ? PONTUACAO_CURVA.reacaoFixaMs : (a.reacaoMs ?? reacaoTipica);
    const movMs = Math.max(MOV_MIN_MS, a.tempoMs - reacao);
    const penal = modo === 'alvo' ? 1 - (0.5 * a.cliquesErrados) / (a.cliquesErrados + 1) : fatorRodada;
    return { id: a.id, pontos: (a.dificuldade / (movMs / 1000)) * penal };
  });
}

/**
 * Teste t pareado: as duas sensis da etapa jogam o mesmo roteiro, então cada alvo é comparado com ele mesmo na
 * outra sensi (log da razão dos pontos). Isso tira do ruído a diferença entre alvos (distância, tipo, posição), que
 * no teste de Welch dominava a variância. Só entram alvos acertados nas duas rodadas.
 * Retorna t > 0 quando `b` é melhor que `a`, e o número de pares.
 */
export function testeTPareado(a: readonly PontoAlvo[], b: readonly PontoAlvo[]): { t: number; n: number } {
  const pb = new Map(b.map((p) => [p.id, p.pontos]));
  const d: number[] = [];
  for (const p of a) {
    const x = pb.get(p.id);
    if (x !== undefined && x > 0 && p.pontos > 0) d.push(Math.log(x / p.pontos));
  }
  if (d.length < 3) return { t: 0, n: d.length };
  const m = media(d);
  const v = d.reduce((s, x) => s + (x - m) ** 2, 0) / (d.length - 1);
  return { t: v > 0 ? m / Math.sqrt(v / d.length) : 0, n: d.length };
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
  /** sensi da pessoa antes do teste (teste preciso adaptativo, preciso.ts): de onde parte o passo da sugestão */
  inicial?: number;
  centro: number;
  delta: number;
  etapa: number;
  maxEtapas: number;
  historico: EtapaRefino[];
}

/**
 * Passo inicial do teste preciso: ÷1,5 e ×1,5 na 1ª etapa, depois ±25% e ±12,5%. Com ±15% (antes) as duas sensis
 * caíam quase sempre no mesmo platô e o teste não saía do lugar (no simulador da bateria de testes).
 */
export const REFINO_DELTA_INICIAL = 0.5;
export const REFINO_ETAPAS = 3;
/** Diferença relativa mínima para considerar que uma sensi venceu. */
export const REFINO_EMPATE = 0.03;
/**
 * |t| mínimo para considerar que uma sensi venceu. Dentro da faixa ótima o desempenho é quase plano (NVIDIA) e, com
 * ~8 alvos por rodada e cliques fora variando entre rodadas, diferenças de 1 erro-padrão ainda são ruído. Com 1,5 o
 * simulador mexeu menos à toa (na bateria de testes) e a etapa mantém o centro quando não há diferença clara.
 */
export const REFINO_T_MIN = 1.5;

export function iniciarRefino(sens: number): EstadoRefino {
  return { centro: sens, delta: REFINO_DELTA_INICIAL, etapa: 0, maxEtapas: REFINO_ETAPAS, historico: [] };
}

/**
 * Sensis da etapa: centro ÷ (1 + delta) e centro × (1 + delta), simétricas em escala log (como os níveis do estudo
 * da NVIDIA, que dobravam a cada passo).
 */
export function sensDaEtapa(e: EstadoRefino, casas: number): { baixa: number; alta: number } {
  return {
    baixa: arredondarSens(e.centro / (1 + e.delta), casas),
    alta: arredondarSens(e.centro * (1 + e.delta), casas),
  };
}

/**
 * Registra uma etapa. Aceita a pontuação média de cada sensi, as pontuações por alvo (teste t de Welch) ou, como
 * faz o app, as pontuações com o id do alvo (`pontosComparacaoIds`, teste t pareado). Com pontuações, a etapa só
 * escolhe um lado se a diferença passar no teste t (|t| ≥ REFINO_T_MIN).
 */
export function registrarEtapa(
  e: EstadoRefino,
  casas: number,
  baixaPts: number | readonly number[] | readonly PontoAlvo[],
  altaPts: number | readonly number[] | readonly PontoAlvo[],
  tMin: number = REFINO_T_MIN,
): EstadoRefino {
  const { baixa, alta } = sensDaEtapa(e, casas);
  const valores = (p: number | readonly number[] | readonly PontoAlvo[]): number =>
    typeof p === 'number' ? p : media(p.map((x) => (typeof x === 'number' ? x : x.pontos)));
  const pontosBaixa = valores(baixaPts);
  const pontosAlta = valores(altaPts);
  const comIds = (p: unknown): p is readonly PontoAlvo[] => Array.isArray(p) && typeof p[0] === 'object';
  const t =
    typeof baixaPts === 'number' || typeof altaPts === 'number'
      ? undefined
      : comIds(baixaPts) && comIds(altaPts)
        ? testeTPareado(baixaPts, altaPts).t
        : testeT(baixaPts as readonly number[], altaPts as readonly number[]);
  const maior = Math.max(pontosBaixa, pontosAlta);
  const empate =
    maior <= 0 ||
    Math.abs(pontosBaixa - pontosAlta) / maior < REFINO_EMPATE ||
    (t !== undefined && Math.abs(t) < tMin);
  const escolhida = empate ? e.centro : pontosBaixa > pontosAlta ? baixa : alta;
  return {
    ...e,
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

/** Como terminou o teste preciso, para a tela explicar sem dizer o que não aconteceu. */
export type DesfechoRefino =
  /** alguma comparação teve vencedora */
  | 'venceu'
  /** todas empataram: as sensis renderam parecido, a pessoa já está numa faixa boa */
  | 'empate'
  /** a curva pessoal (este teste + os anteriores) tinha certeza de que o resultado estava fora do platô */
  | 'curva'
  /** teste adaptativo (preciso.ts): passo parcial na direção do melhor provável, do tamanho da certeza */
  | 'passo';

export interface FimRefino {
  sens: number;
  desfecho: DesfechoRefino;
  /** todas as comparações penderam para o mesmo lado, sem nenhuma passar no teste (só no empate) */
  tendencia: 'baixa' | 'alta' | null;
  /** teste adaptativo: sensi do melhor provável (pico da curva) e certeza de que a sensi anterior estava fora do platô */
  pico?: number;
  certeza?: number;
}

/**
 * Fecha o teste preciso. Cada comparação tem só ~12 pares de alvos e enxerga apenas diferenças grandes; juntas, as
 * 6 rodadas entram na curva pessoal. Se a curva tem certeza (≥ CURVA_P_MUDAR) de que o centro ficou fora do platô,
 * ela decide, como no teste rápido. Senão, vale o centro do teste.
 */
export function fecharRefino(
  e: EstadoRefino,
  curva: CurvaPessoal | null,
  dpi: number,
  jogo: GameProfile,
): FimRefino {
  const casas = jogo.sensi.casas;
  const naFaixa = (v: number): number => clamp(arredondarSens(v, casas), jogo.sensi.min, jogo.sensi.max);
  const pelaCurva = recomendacaoDaCurva(curva, calcCm360(e.centro, dpi, jogo.yaw));
  if (pelaCurva && !pelaCurva.noPlato) {
    const sens = naFaixa(sensFromCm360(pelaCurva.cm, dpi, jogo.yaw));
    if (sens !== naFaixa(e.centro)) return { sens, desfecho: 'curva', tendencia: null };
  }
  const empates = e.historico.filter((p) => p.escolhida !== p.baixa && p.escolhida !== p.alta);
  if (!e.historico.length || empates.length < e.historico.length) return { sens: e.centro, desfecho: 'venceu', tendencia: null };
  const baixaMelhor = e.historico.every((p) => p.pontosBaixa > p.pontosAlta);
  const altaMelhor = e.historico.every((p) => p.pontosAlta > p.pontosBaixa);
  const tendencia = e.historico.length >= 2 && (baixaMelhor || altaMelhor) ? (baixaMelhor ? 'baixa' : 'alta') : null;
  return { sens: e.centro, desfecho: 'empate', tendencia };
}
