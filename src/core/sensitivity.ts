import type { GameProfile } from './games/types';
/**
 * Conversões de sensibilidade — funções puras.
 * Fórmulas (ver docs/pesquisa.md):
 *   graus por count = sensi × yaw
 *   cm/360 = 360 × 2,54 / (DPI × sensi × yaw)
 *   eDPI = DPI × sensi
 */

export const CM_POR_POLEGADA = 2.54;

function assertPositivo(nome: string, v: number): void {
  if (!Number.isFinite(v) || v <= 0) {
    throw new RangeError(`${nome} deve ser um número positivo (recebido: ${v})`);
  }
}

/** Graus de rotação por count do mouse. */
export function degPerCount(sens: number, yaw: number): number {
  assertPositivo('sensi', sens);
  assertPositivo('yaw', yaw);
  return sens * yaw;
}

/** eDPI = DPI × sensi. */
export function calcEDPI(dpi: number, sens: number): number {
  assertPositivo('DPI', dpi);
  assertPositivo('sensi', sens);
  return dpi * sens;
}

/** Centímetros de mouse para girar 360°. */
export function calcCm360(sens: number, dpi: number, yaw: number): number {
  assertPositivo('DPI', dpi);
  const countsPor360 = 360 / degPerCount(sens, yaw);
  return (countsPor360 / dpi) * CM_POR_POLEGADA;
}

/** Sensibilidade que produz um cm/360 desejado. Inversa exata de calcCm360. */
export function sensFromCm360(cm360: number, dpi: number, yaw: number): number {
  assertPositivo('cm/360', cm360);
  assertPositivo('DPI', dpi);
  assertPositivo('yaw', yaw);
  return (360 * CM_POR_POLEGADA) / (cm360 * dpi * yaw);
}

/** Converte a sensi de um jogo para outro mantendo o mesmo cm/360 (mesmo DPI). */
export function converterSensEntreJogos(sens: number, yawOrigem: number, yawDestino: number): number {
  return degPerCount(sens, yawOrigem) / yawDestino;
}

/**
 * Converte deslocamento do mouse (counts) em rotação (graus).
 * `fatorCalibracao` corrige navegadores que escalam movementX (ex.: devicePixelRatio).
 */
export function countsParaGraus(counts: number, sens: number, yaw: number, fatorCalibracao = 1): number {
  return counts * fatorCalibracao * degPerCount(sens, yaw);
}

/**
 * Fator de calibração a partir de um movimento físico conhecido.
 * Esperado: cm / 2,54 × DPI counts. Recebido: soma de |movementX|.
 * fator = esperado / recebido.
 */
export function fatorCalibracao(cmMovidos: number, dpi: number, countsRecebidos: number): number {
  assertPositivo('cm movidos', cmMovidos);
  assertPositivo('DPI', dpi);
  assertPositivo('counts recebidos', countsRecebidos);
  return ((cmMovidos / CM_POR_POLEGADA) * dpi) / countsRecebidos;
}

/**
 * Sensi efetiva com escopo (modelo Source: proporcional ao FOV × ratio).
 * Apenas informativa — os FOVs de escopo não têm documentação oficial.
 */
export function sensComZoom(sens: number, zoomRatio: number, fovZoom: number, fovNormal: number): number {
  assertPositivo('zoom ratio', zoomRatio);
  return sens * zoomRatio * (fovZoom / fovNormal);
}

/** Sensi arredondada às casas do jogo e dentro dos limites que ele aceita. */
export function sensNoJogo(sens: number, jogo: Pick<GameProfile, 'sensi'>): number {
  const { casas, min, max } = jogo.sensi;
  return Math.min(max, Math.max(min, arredondarSens(sens, casas)));
}

/** Arredonda a sensi para as casas decimais do jogo. */
export function arredondarSens(sens: number, casas: number): number {
  const f = 10 ** casas;
  return Math.round(sens * f) / f;
}
