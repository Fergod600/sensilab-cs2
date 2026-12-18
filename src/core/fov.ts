/**
 * FOV e proporção (funções puras).
 * Modelo Hor+ (CS2): FOV horizontal fixo numa proporção base (90° em 4:3); o vertical é constante
 * e o horizontal cresce em telas mais largas.
 */
import type { GameProfile, ModoTela, Resolucao } from './games/types';

const RAD = Math.PI / 180;

/** Converte FOV horizontal em vertical para uma proporção. */
export function hfovParaVfov(hfovDeg: number, proporcao: number): number {
  return (2 * Math.atan(Math.tan((hfovDeg * RAD) / 2) / proporcao)) / RAD;
}

/** Converte FOV vertical em horizontal para uma proporção. */
export function vfovParaHfov(vfovDeg: number, proporcao: number): number {
  return (2 * Math.atan(Math.tan((vfovDeg * RAD) / 2) * proporcao)) / RAD;
}

export function proporcao(res: Resolucao): number {
  if (res.largura <= 0 || res.altura <= 0) throw new RangeError('Resolução inválida');
  return res.largura / res.altura;
}

/** FOV vertical do jogo (constante no modelo Hor+). */
export function vfovDoJogo(jogo: GameProfile): number {
  return hfovParaVfov(jogo.fov.horizontalBase, jogo.fov.proporcaoBase);
}

export interface Projecao {
  /** FOV vertical da câmera (graus). */
  vfov: number;
  /** FOV horizontal renderizado (graus). */
  hfov: number;
  /** Proporção da imagem renderizada. */
  proporcaoRender: number;
  /** Proporção em que a imagem aparece no monitor. */
  proporcaoExibida: number;
  /** Quanto o movimento horizontal parece mais rápido por causa do esticamento (1 = sem distorção). */
  fatorPercepcaoHorizontal: number;
}

/**
 * Calcula a projeção usada no teste.
 * - nativo / bordas: imagem na proporção da resolução, sem distorção (bordas pretas se não couber).
 * - esticado: imagem na proporção da resolução, esticada até a proporção do monitor. Em jogo que mantém a imagem
 *   ao esticar (`fov.esticado = 'mantem-imagem'`, Valorant), o esticado fica igual ao nativo na proporção do monitor.
 */
export function calcProjecao(
  jogo: GameProfile,
  res: Resolucao,
  modo: ModoTela,
  proporcaoMonitor: number,
): Projecao {
  const mantem = modo === 'esticado' && jogo.fov.esticado === 'mantem-imagem';
  const pr = mantem ? proporcaoMonitor : proporcao(res);
  const vfov = vfovDoJogo(jogo);
  const hfov = vfovParaHfov(vfov, pr);
  const exibida = modo === 'esticado' ? proporcaoMonitor : pr;
  return {
    vfov,
    hfov,
    proporcaoRender: pr,
    proporcaoExibida: exibida,
    fatorPercepcaoHorizontal: exibida / pr,
  };
}

/** Ângulo (graus) entre duas direções dadas por yaw/pitch (graus). */
export function anguloEntre(yaw1: number, pitch1: number, yaw2: number, pitch2: number): number {
  const p1 = pitch1 * RAD;
  const p2 = pitch2 * RAD;
  const dy = (yaw2 - yaw1) * RAD;
  // fórmula do haversine: estável para ângulos pequenos
  const h =
    Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dy / 2) ** 2;
  return (2 * Math.asin(Math.min(1, Math.sqrt(h)))) / RAD;
}

/** Normaliza um ângulo para (-180, 180]. */
export function wrap180(deg: number): number {
  let a = deg % 360;
  if (a <= -180) a += 360;
  if (a > 180) a -= 360;
  return a;
}
