/** Tipos compartilhados entre o teste de mira e a análise. Ângulos em graus, tempo em ms. */

export interface Amostra {
  t: number;
  yaw: number;
  pitch: number;
}

export type TipoAlvo = 'flick' | 'micro';

export interface AlvoRegistro {
  id: number;
  tipo: TipoAlvo;
  /** Posição do alvo. */
  yaw: number;
  pitch: number;
  /** Raio angular do alvo. */
  raio: number;
  /** Momento em que o alvo apareceu. */
  tInicio: number;
  /** Momento do acerto (undefined se o bloco acabou antes). */
  tAcerto?: number;
  /** Trajetória da mira do surgimento até o acerto (a primeira amostra é a posição inicial). */
  amostras: Amostra[];
  cliquesErrados: number;
  /** Onde a mira estava em cada clique fora do alvo (para calibrar os robôs do simulador com dados humanos). */
  errosClique?: Amostra[];
}

export interface RegistroRodada {
  sens: number;
  rawInput: boolean;
  duracaoMs: number;
  alvos: AlvoRegistro[];
}
