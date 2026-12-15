/**
 * Simulador de jogador para medir a precisão da sugestão sem pessoas (não entra no bundle do app).
 *
 * Modelo motor (cada parte vem da literatura de movimentos de mira):
 * - Submovimentos de perfil mínimo-jerk (Flash & Hogan 1985), com pausas entre eles.
 * - Ruído proporcional à velocidade (Schmidt et al. 1979; Harris & Wolpert 1998): o desvio do ponto final no espaço da
 *   MÃO é k·h/T (h = distância da mão, T = duração), somado a um piso fixo σ0 (precisão fina / tremor).
 * - Duração escolhida pelo próprio jogador para minimizar o tempo esperado (modelo de submovimentos otimizados,
 *   Meyer et al. 1988): movimento rápido erra mais e exige correção.
 * - Velocidade máxima da mão (Casiez et al. 2008): o pico do mínimo-jerk (1,875·h/T) não passa de vMax.
 * - O primeiro movimento tende a parar um pouco antes (Elliott et al. 2004): fator `vies` < 1.
 * - Tremor fisiológico (~10 Hz) e quantização em counts do mouse (DPI).
 * - Pressa no clique: com probabilidade `pressa`, o jogador clica assim que o submovimento termina, sem parar para
 *   conferir, se a mira parou a até 2,5 raios do centro. Se ficou fora do alvo, é um clique fora. Jogadores reais fazem muito isso (nas gravações de teste,
 *   0,3–0,6 cliques fora por alvo, em qualquer sensi, mais nos alvos pequenos).
 *
 * Como o ruído e o alvo crescem juntos com o cm/360, a dificuldade de Fitts não muda com a sensi (Boudaoud et al.,
 * Fig. 2). A sensi só pesa pelos limites: piso de precisão (sensi alta → correções, erros) e velocidade da mão
 * (sensi baixa → lento). É o mesmo mecanismo que o estudo da NVIDIA mediu.
 */
import { anguloEntre } from '../core/fov';
import { calcCm360 } from '../core/sensitivity';
import { BLOCOS, Roteiro, SEQ_COMPLETA, TIMEOUT_ALVO_MS, criarRng, proximoTipo } from '../aim/timeline';
import type { PresetTreino, Sequencia } from '../aim/timeline';
import type { AlvoRegistro, Amostra, RegistroRodada } from '../aim/types';

export interface PerfilJogador {
  nome: string;
  /** k do ruído proporcional (s): desvio = k·h/T no espaço da mão. */
  k: number;
  /** piso de precisão da mão (cm). */
  sigma0Cm: number;
  /** velocidade máxima da mão (cm/s). */
  vMaxCmS: number;
  /** amplitude do 1º movimento em relação ao alvo (1 = centro; < 1 = para antes). */
  vies: number;
  /** amplitude do tremor (cm). */
  tremorCm: number;
  /** reação média e desvio (ms). */
  reacaoMs: number;
  reacaoDp: number;
  /** probabilidade de clicar logo ao fim de cada submovimento, sem conferir (0–1). */
  pressa: number;
}

/** Perfil médio, calibrado para ter o ótimo e o platô parecidos com os do estudo da NVIDIA (ver sim/). */
export const PERFIL_BASE: PerfilJogador = {
  nome: 'base',
  k: 0.012,
  sigma0Cm: 0.012,
  vMaxCmS: 90,
  vies: 0.97,
  tremorCm: 0.004,
  reacaoMs: 240,
  reacaoDp: 30,
  pressa: 0.6,
};

export interface Rng {
  (): number;
}

export function normal(rng: Rng): number {
  let u = 0;
  while (u <= 1e-12) u = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

/** Φ(x) por aproximação de Abramowitz-Stegun (erro < 1e-7). */
export function phi(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}

const PAUSA_MS = 110;
const VERIFICA_MS = 70;
/** custo esperado de uma correção (pausa + novo movimento), usado pelo jogador ao escolher a duração. */
const CUSTO_CORRECAO_MS = 300;
const T_MIN_MS = 90;
/** Até quantos raios do centro o jogador com pressa já clica. */
const PERTO_RAIOS = 2.5;
const T_MAX_MS = 900;

/** Desvio do ponto final (cm) para uma distância de mão h (cm) e duração T (ms). */
export function desvioCm(p: PerfilJogador, hCm: number, tMs: number): number {
  const prop = (p.k * hCm) / (tMs / 1000);
  return Math.sqrt(prop * prop + p.sigma0Cm * p.sigma0Cm);
}

/**
 * Duração escolhida para um submovimento (ms): minimiza T + P(errar)·custo, respeitando a velocidade máxima.
 * `raioCm` é o raio do alvo no espaço da mão.
 */
export function duracaoOtima(p: PerfilJogador, hCm: number, raioCm: number, vies: number): number {
  const tVel = (1.875 * hCm * 1000) / p.vMaxCmS;
  let melhor = T_MAX_MS;
  let custo = Infinity;
  for (let t = Math.max(T_MIN_MS, tVel); t <= T_MAX_MS; t += 10) {
    const s = desvioCm(p, hCm, t);
    const mu = (vies - 1) * hCm;
    const pAlong = phi((raioCm - mu) / s) - phi((-raioCm - mu) / s);
    const sp = s * 0.5;
    const pPerp = 2 * phi(raioCm / sp) - 1;
    const c = t + (1 - pAlong * pPerp) * CUSTO_CORRECAO_MS;
    if (c < custo) {
      custo = c;
      melhor = t;
    }
  }
  return melhor;
}

function minJerk(s: number): number {
  return 10 * s ** 3 - 15 * s ** 4 + 6 * s ** 5;
}

export interface OpcoesSim {
  sens: number;
  dpi: number;
  yawJogo: number;
  /** metade do FOV horizontal renderizado (graus) e metade do vertical, para o limite do quadro */
  meioH: number;
  meioV: number;
  seq?: Sequencia;
  preset: PresetTreino;
  /** semente do jogador (ruído), independente da semente do roteiro */
  seedJogador: number;
}

export interface RodadaSimulada {
  reg: RegistroRodada;
  /** reação verdadeira de cada alvo (ms), pelo id */
  reacoes: number[];
}

/** Simula uma rodada do teste (só as bolas vermelhas; o tracking não é simulado). */
export function simularRodada(p: PerfilJogador, o: OpcoesSim): RodadaSimulada {
  const rng = criarRng(o.seedJogador);
  const seq = o.seq ?? { ...SEQ_COMPLETA, trackingMs: 0 };
  const roteiro = new Roteiro(o.preset.seed, o.meioH, o.preset);
  const cm360 = calcCm360(o.sens, o.dpi, o.yawJogo);
  const cmPorGrau = cm360 / 360;
  const grausPorCount = o.sens * o.yawJogo;
  const countsPorCm = o.dpi / 2.54;
  const total = seq.flicks + seq.micros;

  // estado: mão contínua (cm) e mira (graus) andando por counts inteiros, como no jogo
  let maoX = 0;
  let maoY = 0;
  let countsX = 0;
  let countsY = 0;
  let yaw = 0;
  let pitch = 0;
  let t = 0;
  const fase = rng() * Math.PI * 2;
  const freq = 9 + rng() * 3;
  const alvos: AlvoRegistro[] = [];
  const reacoes: number[] = [];

  /** Avança 1 ms com a mão em (x, y) cm (sem tremor); grava a amostra se houver alvo. */
  const passo = (x: number, y: number, alvo: AlvoRegistro | null): void => {
    t += 1;
    const tr = p.tremorCm * Math.sin(2 * Math.PI * freq * (t / 1000) + fase);
    maoX = x;
    maoY = y;
    const cx = Math.round((x + tr) * countsPorCm);
    const cy = Math.round((y + tr * 0.6) * countsPorCm);
    const dx = cx - countsX;
    const dy = cy - countsY;
    countsX = cx;
    countsY = cy;
    if (dx === 0 && dy === 0) return;
    yaw = Math.max(-o.meioH, Math.min(o.meioH, yaw + dx * grausPorCount));
    pitch = Math.max(-o.meioV, Math.min(o.meioV, pitch + dy * grausPorCount));
    if (alvo) alvo.amostras.push({ t, yaw, pitch } satisfies Amostra);
  };

  const esperar = (ms: number, alvo: AlvoRegistro | null): void => {
    for (let i = 0; i < ms; i++) passo(maoX, maoY, alvo);
  };

  for (let n = 0; proximoTipo(n, seq) !== null && n < total; n++) {
    const tipo = proximoTipo(n, seq)!;
    const pos = tipo === 'flick' ? roteiro.proximoFlick(yaw, pitch) : roteiro.proximoMicro(yaw, pitch);
    const alvo: AlvoRegistro = {
      id: n,
      tipo,
      yaw: pos.yaw,
      pitch: pos.pitch,
      raio: pos.raio,
      tInicio: t,
      amostras: [{ t, yaw, pitch }],
      cliquesErrados: 0,
    };
    alvos.push(alvo);
    const reacao = Math.max(150, p.reacaoMs + p.reacaoDp * normal(rng));
    reacoes.push(reacao);
    esperar(Math.round(reacao), alvo);

    let primeiro = true;
    while (t - alvo.tInicio < TIMEOUT_ALVO_MS) {
      // planeja o submovimento no espaço da mão
      const dYaw = alvo.yaw - yaw;
      const dPitch = alvo.pitch - pitch;
      const dGraus = Math.hypot(dYaw, dPitch);
      const dentro = anguloEntre(yaw, pitch, alvo.yaw, alvo.pitch) <= alvo.raio;
      if (dentro) {
        esperar(VERIFICA_MS, alvo);
        if (anguloEntre(yaw, pitch, alvo.yaw, alvo.pitch) <= alvo.raio) {
          alvo.tAcerto = t;
          alvo.amostras.push({ t, yaw, pitch });
          break;
        }
        alvo.cliquesErrados++;
        (alvo.errosClique ??= []).push({ t, yaw, pitch });
        continue;
      }
      const hCm = dGraus * cmPorGrau;
      const raioCm = alvo.raio * cmPorGrau;
      const vies = primeiro ? p.vies : 1;
      const T = duracaoOtima(p, hCm, raioCm, vies);
      const s = desvioCm(p, hCm, T);
      const ux = dYaw / dGraus;
      const uy = dPitch / dGraus;
      const along = vies * hCm + s * normal(rng);
      const perp = 0.5 * s * normal(rng);
      const fimX = maoX + ux * along - uy * perp;
      const fimY = maoY + uy * along + ux * perp;
      const iniX = maoX;
      const iniY = maoY;
      const passos = Math.round(T);
      for (let i = 1; i <= passos; i++) {
        const f = minJerk(i / passos);
        passo(iniX + (fimX - iniX) * f, iniY + (fimY - iniY) * f, alvo);
      }
      primeiro = false;
      const distFim = anguloEntre(yaw, pitch, alvo.yaw, alvo.pitch);
      // clica sem conferir quando a mira parou perto do alvo (de longe, o jogador vê que não chegou)
      if (distFim <= PERTO_RAIOS * alvo.raio && rng() < p.pressa) {
        if (distFim <= alvo.raio) {
          alvo.tAcerto = t;
          alvo.amostras.push({ t, yaw, pitch });
          break;
        }
        alvo.cliquesErrados++;
        (alvo.errosClique ??= []).push({ t, yaw, pitch });
      }
      esperar(Math.round(PAUSA_MS * (0.8 + 0.4 * rng())), alvo);
    }
  }

  return {
    reg: {
      sens: o.sens,
      rawInput: true,
      duracaoMs: t,
      alvos,
      tracking: [],
      raioTracking: BLOCOS.tracking.raio,
      inicioTracking: t,
    },
    reacoes,
  };
}
