import type { GameProfile } from './types';

/**
 * Counter-Strike 2.
 * Fontes (ver docs/pesquisa.md):
 * - m_yaw / m_pitch = 0.022: Liquipedia Mouse Settings; csdb.gg/command/m-yaw; csdb.gg/command/m-pitch
 * - FOV 90° horizontal em base 4:3 (Hor+): discussões Steam/Blur Busters/mouse-sensitivity.com
 * - zoom_sensitivity_ratio padrão 1.0: csdb.gg/command/zoom-sensitivity-ratio
 * - faixa dos pros: CSDB, 818 pros ativos (7 dez/2026), eDPI P25 708 / mediana 800 / P75 960
 */
export const CS2: GameProfile = {
  id: 'cs2',
  nome: 'Counter-Strike 2',
  nomeCurto: 'CS2',
  ondeAjustar: 'Configurações → Teclado/mouse → Sensibilidade',
  comando: 'sensitivity',
  yaw: 0.022,
  pitch: 0.022,
  fov: { modelo: 'hor+', horizontalBase: 90, proporcaoBase: 4 / 3 },
  sensi: { min: 0.05, max: 10, passo: 0.01, casas: 2, padrao: 1.25 },
  zoomRatio: { nome: 'zoom_sensitivity_ratio', padrao: 1.0 },
  faixaPros: {
    // cm/360 = 41 563,6 / eDPI (m_yaw 0,022): 960 → 43,3; 800 → 52,0; 708 → 58,7
    minCm: 43.3,
    maxCm: 58.7,
    medianaCm: 52.0,
    fonte: 'CSDB, 818 pros (dez/2026)',
  },
};
