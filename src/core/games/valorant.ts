import type { GameProfile } from './types';

/**
 * Valorant.
 * Fontes (ver docs/pesquisa.md):
 * - yaw 0,07°/count, fixo no jogo: conversores da CSDB e outros (CS2 → Valorant = ÷ 3,18 com o mesmo cm/360)
 * - FOV 103° horizontal em 16:9, travado; resolução esticada não muda o FOV (a imagem 16:9 é comprimida e esticada
 *   de volta); 4:3 com barras pretas corta as laterais: setup.gg, Dot Esports, Sportskeeda
 * - sensi de 0,01 a 10, até 3 casas, em Configurações → Geral → Mouse → "Sensibilidade: mira": Dot Esports,
 *   Sportskeeda, Corsair
 * - faixa dos pros: ProSettings.net via SteamDB, 100 pros: metade entre eDPI 179 e 280, mediana 218
 */
export const VALORANT: GameProfile = {
  id: 'valorant',
  nome: 'Valorant',
  nomeCurto: 'Valorant',
  ondeAjustar: 'Configurações → Geral → Mouse → Sensibilidade: mira',
  yaw: 0.07,
  pitch: 0.07,
  fov: { modelo: 'hor+', horizontalBase: 103, proporcaoBase: 16 / 9, esticado: 'mantem-imagem' },
  sensi: { min: 0.01, max: 10, passo: 0.001, casas: 3, padrao: 0.35 },
  faixaPros: {
    // cm/360 = 13 062,9 / eDPI (yaw 0,07): 280 → 46,7; 218 → 59,9; 179 → 73,0
    minCm: 46.7,
    maxCm: 73.0,
    medianaCm: 59.9,
    fonte: 'ProSettings.net via SteamDB, 100 pros',
  },
};
