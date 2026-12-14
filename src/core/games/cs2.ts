import type { GameProfile } from './types';

/**
 * Counter-Strike 2.
 * Fontes (ver docs/pesquisa.md):
 * - m_yaw / m_pitch = 0.022: Liquipedia Mouse Settings; csdb.gg/command/m-yaw; csdb.gg/command/m-pitch
 * - FOV 90° horizontal em base 4:3 (Hor+): discussões Steam/Blur Busters/mouse-sensitivity.com
 * - zoom_sensitivity_ratio padrão 1.0: csdb.gg/command/zoom-sensitivity-ratio
 * - faixa dos pros: SteamDB (dados ProSettings, dez/2026)
 */
export const CS2: GameProfile = {
  id: 'cs2',
  nome: 'Counter-Strike 2',
  yaw: 0.022,
  pitch: 0.022,
  fov: { modelo: 'hor+', horizontalBase: 90, proporcaoBase: 4 / 3 },
  sensi: { min: 0.05, max: 10, passo: 0.01, casas: 2, padrao: 1.25 },
  zoomRatio: { nome: 'zoom_sensitivity_ratio', padrao: 1.0 },
  faixaPros: {
    minCm: 42.2,
    maxCm: 54.7,
    medianaCm: 51.7,
    fonte: 'SteamDB / ProSettings (dez/2026)',
  },
};
