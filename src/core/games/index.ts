import { CS2 } from './cs2';
import type { GameProfile } from './types';

export type { GameProfile, ModoTela, Resolucao } from './types';

/** Registro de jogos suportados. Adicione novos perfis aqui. */
export const JOGOS: readonly GameProfile[] = [CS2];

export { CS2 };
