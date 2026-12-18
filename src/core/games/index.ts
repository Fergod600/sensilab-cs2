import { CS2 } from './cs2';
import { VALORANT } from './valorant';
import type { GameProfile } from './types';

export type { GameProfile, ModoTela, Resolucao } from './types';

/** Registro de jogos suportados. Adicione novos perfis aqui. */
export const JOGOS: readonly GameProfile[] = [CS2, VALORANT];

export { CS2, VALORANT };

/** Perfil do jogo pelo id; um id desconhecido (config antiga ou mexida) cai no primeiro jogo, o CS2. */
export function jogoPorId(id: string): GameProfile {
  return JOGOS.find((j) => j.id === id) ?? JOGOS[0]!;
}
