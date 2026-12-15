/**
 * Métricas do teste de mira — funções puras.
 * Ângulos em graus, tempo em ms, velocidades em °/s.
 */
import { anguloEntre, wrap180 } from '../core/fov';
import type { AlvoRegistro, Amostra, FrameTracking } from '../aim/types';
import { CONFIG_REACAO, detectarReacao } from '../reaction/reacao';

const RAD = Math.PI / 180;

/** Passo de reamostragem da trajetória (ms). */
export const DT_MS = 4;

export interface MetricasAlvo {
  id: number;
  tipo: AlvoRegistro['tipo'];
  acertou: boolean;
  /** Tempo do surgimento ao acerto (ms). */
  tempoMs: number;
  /** Distância angular inicial (°). */
  distancia: number;
  raio: number;
  /** Quanto passou da borda mais distante do alvo (°). */
  overshoot: number;
  overshootPct: number;
  /** Quanto faltou para a borda próxima quando o movimento principal parou (°). */
  undershoot: number;
  undershootPct: number;
  /** Submovimentos depois do movimento principal. */
  correcoes: number;
  /** Distância percorrida ÷ distância ideal (≥ ~1). */
  eficiencia: number;
  /** Inversões de direção por segundo perto do alvo. */
  inversoesPorSeg: number;
  cliquesErrados: number;
  /** Do alvo aparecer até a mira começar a ir para ele (ms); null se não deu para medir. */
  reacaoMs: number | null;
  /** Velocidade de pico do movimento principal (°/s). */
  picoVel: number;
  /** Índice de dificuldade de Fitts (Shannon): log2(D / largura + 1), em bits. */
  dificuldade: number;
  /** Do alvo aparecer até o fim do movimento principal (ms). */
  fimPrincipalMs: number;
  /** Onde o movimento principal parou em relação ao centro do alvo, no eixo do movimento (°): + passou, − faltou. */
  erroFimPrincipal: number;
  /** Desvio lateral do fim do movimento principal em relação ao eixo até o alvo (°). */
  erroLateral: number;
}

/** Índice de dificuldade de Fitts (formulação de Shannon, MacKenzie 1992), em bits. */
export function indiceDificuldade(distancia: number, raio: number): number {
  return Math.log2(distancia / (2 * raio) + 1);
}

interface Ponto {
  t: number;
  x: number;
  y: number;
}

/**
 * Converte as amostras para um plano tangente centrado na posição inicial,
 * reamostrado em passos fixos (posição mantida entre eventos de input).
 */
export function reamostrar(amostras: readonly Amostra[], pitchRef: number, dt = DT_MS): Ponto[] {
  const first = amostras[0];
  if (!first) return [];
  const cosP = Math.cos(pitchRef * RAD);
  const conv = (a: Amostra): Ponto => ({
    t: a.t,
    x: wrap180(a.yaw - first.yaw) * cosP,
    y: a.pitch - first.pitch,
  });
  const brutos = amostras.map(conv);
  const ultimo = brutos[brutos.length - 1]!;
  const out: Ponto[] = [];
  let j = 0;
  for (let t = first.t; t <= ultimo.t + 1e-9; t += dt) {
    while (j + 1 < brutos.length && brutos[j + 1]!.t <= t) j++;
    const p = brutos[j]!;
    out.push({ t, x: p.x, y: p.y });
  }
  if (out.length === 0 || out[out.length - 1]!.t < ultimo.t) out.push({ ...ultimo });
  return out;
}

/** Velocidade escalar suavizada (°/s) — média móvel de `janela` pontos. */
export function velocidades(pts: readonly Ponto[], janela = 5): number[] {
  const n = pts.length;
  const bruta: number[] = new Array<number>(n).fill(0);
  for (let i = 1; i < n; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const dt = (b.t - a.t) / 1000;
    bruta[i] = dt > 0 ? Math.hypot(b.x - a.x, b.y - a.y) / dt : 0;
  }
  return mediaMovel(bruta, janela);
}

export function mediaMovel(v: readonly number[], janela: number): number[] {
  const meio = Math.floor(janela / 2);
  return v.map((_, i) => {
    let s = 0;
    let c = 0;
    for (let k = i - meio; k <= i + meio; k++) {
      if (k >= 0 && k < v.length) {
        s += v[k]!;
        c++;
      }
    }
    return s / c;
  });
}

/** Conta submovimentos (arranques) com histerese, a partir do índice `desde`. */
export function contarArranques(vel: readonly number[], desde: number, alto: number): number {
  const baixo = alto / 2;
  let emMovimento = (vel[desde] ?? 0) > baixo;
  let n = 0;
  for (let i = desde + 1; i < vel.length; i++) {
    const v = vel[i]!;
    if (!emMovimento && v > alto) {
      emMovimento = true;
      n++;
    } else if (emMovimento && v < baixo) {
      emMovimento = false;
    }
  }
  return n;
}

export function metricasAlvo(alvo: AlvoRegistro): MetricasAlvo | null {
  const ini = alvo.amostras[0];
  if (!ini) return null;
  const cosP = Math.cos(alvo.pitch * RAD);
  const tx = wrap180(alvo.yaw - ini.yaw) * cosP;
  const ty = alvo.pitch - ini.pitch;
  const D = Math.hypot(tx, ty);
  if (D < 1e-6) return null;
  const ux = tx / D;
  const uy = ty / D;
  const r = alvo.raio;

  const pts = reamostrar(alvo.amostras, alvo.pitch);
  const vel = velocidades(pts);
  const proj = pts.map((p) => p.x * ux + p.y * uy);

  // movimento principal: do pico de velocidade até a primeira queda abaixo do limiar
  let iPico = 0;
  for (let i = 1; i < vel.length; i++) if (vel[i]! > vel[iPico]!) iPico = i;
  const pico = vel[iPico] ?? 0;
  const limiarParada = Math.max(0.1 * pico, 5);
  let iFim = vel.length - 1;
  for (let i = iPico + 1; i < vel.length; i++) {
    if (vel[i]! < limiarParada) {
      iFim = i;
      break;
    }
  }

  const maxProj = proj.reduce((m, v) => Math.max(m, v), -Infinity);
  const overshoot = Math.max(0, maxProj - (D + r));
  const projFim = proj[iFim] ?? 0;
  const pFim = pts[iFim];
  const undershoot = Math.max(0, D - r - projFim);

  const limiarArranque = Math.max(0.15 * pico, 8);
  const correcoes = contarArranques(vel, iFim, limiarArranque);

  let caminho = 0;
  for (let i = 1; i < pts.length; i++) {
    caminho += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
  }
  const eficiencia = caminho / D;

  // inversões de direção ao longo do eixo enquanto perto do alvo (tremor / jitter)
  let inversoes = 0;
  let sinalAnt = 0;
  let tPerto = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = tx - pts[i]!.x;
    const dy = ty - pts[i]!.y;
    if (Math.hypot(dx, dy) > 4 * r + 1) continue;
    tPerto += pts[i]!.t - pts[i - 1]!.t;
    const dt = (pts[i]!.t - pts[i - 1]!.t) / 1000;
    const vp = dt > 0 ? (proj[i]! - proj[i - 1]!) / dt : 0;
    if (Math.abs(vp) < 2) continue;
    const s = Math.sign(vp);
    if (sinalAnt !== 0 && s !== sinalAnt) inversoes++;
    sinalAnt = s;
  }
  const inversoesPorSeg = tPerto > 0 ? inversoes / (tPerto / 1000) : 0;

  const ultimo = alvo.amostras[alvo.amostras.length - 1]!;
  const reacao =
    alvo.tAcerto === undefined
      ? null
      : detectarReacao(
          alvo.amostras.map((m) => ({ t: m.t, x: m.yaw, y: m.pitch })),
          alvo.tInicio,
          { x: alvo.yaw, y: alvo.pitch },
          alvo.tAcerto,
          CONFIG_REACAO.velMinGraus,
        ).reacaoMs;
  return {
    id: alvo.id,
    tipo: alvo.tipo,
    acertou: alvo.tAcerto !== undefined,
    tempoMs: (alvo.tAcerto ?? ultimo.t) - alvo.tInicio,
    distancia: D,
    raio: r,
    overshoot,
    overshootPct: overshoot / D,
    undershoot,
    undershootPct: undershoot / D,
    correcoes,
    eficiencia,
    inversoesPorSeg,
    cliquesErrados: alvo.cliquesErrados,
    reacaoMs: reacao,
    picoVel: pico,
    dificuldade: indiceDificuldade(D, r),
    fimPrincipalMs: (pts[iFim]?.t ?? ultimo.t) - alvo.tInicio,
    erroFimPrincipal: projFim - D,
    erroLateral: pFim ? -pFim.x * uy + pFim.y * ux : 0,
  };
}

export interface MetricasTracking {
  /** Fração do tempo com a mira dentro do alvo (0..1). */
  noAlvo: number;
  /** Erro angular médio (°). */
  erroMedio: number;
  /** Erro horizontal médio na direção do movimento do alvo (°): + adiantado, − atrasado. */
  vies: number;
  /** Cruzamentos do erro por segundo (oscilação em torno do alvo). */
  cruzamentosPorSeg: number;
  frames: number;
}

/** Ignora o primeiro 0,5 s e 0,3 s depois de cada virada (tempo de reação). */
export const TRACKING_IGNORAR_INICIO = 500;
export const TRACKING_IGNORAR_VIRADA = 300;

export function metricasTracking(
  frames: readonly FrameTracking[],
  raio: number,
  inicio: number,
): MetricasTracking | null {
  const validos = frames.filter(
    (f) =>
      f.t - inicio >= TRACKING_IGNORAR_INICIO &&
      f.t - inicio - f.tUltimaVirada >= TRACKING_IGNORAR_VIRADA,
  );
  if (validos.length < 10) return null;
  let noAlvo = 0;
  let somaErro = 0;
  let somaVies = 0;
  let cruz = 0;
  let sinalAnt = 0;
  for (const f of validos) {
    const ang = anguloEntre(f.yaw, f.pitch, f.alvoYaw, f.alvoPitch);
    if (ang <= raio) noAlvo++;
    somaErro += ang;
    const ex = wrap180(f.yaw - f.alvoYaw) * Math.cos(f.alvoPitch * RAD);
    somaVies += ex * Math.sign(f.alvoVelYaw);
    const s = Math.sign(ex);
    if (s !== 0) {
      if (sinalAnt !== 0 && s !== sinalAnt) cruz++;
      sinalAnt = s;
    }
  }
  const durS = (validos[validos.length - 1]!.t - validos[0]!.t) / 1000;
  return {
    noAlvo: noAlvo / validos.length,
    erroMedio: somaErro / validos.length,
    vies: somaVies / validos.length,
    cruzamentosPorSeg: durS > 0 ? cruz / durS : 0,
    frames: validos.length,
  };
}
