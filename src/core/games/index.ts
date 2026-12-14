import { CS2 } from './cs2';
import type { GameProfile } from './types';

export type { GameProfile, ModoTela, Resolucao } from './types';

/** Registro de jogos suportados. Adicione novos perfis aqui. */
export const JOGOS: readonly GameProfile[] = [CS2];

export function getJogo(id: string): GameProfile {
  const jogo = JOGOS.find((j) => j.id === id);
  if (!jogo) throw new Error(`Jogo não suportado: ${id}`);
  return jogo;
}

export { CS2 };
