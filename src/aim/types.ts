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

export interface FrameTracking {
  t: number;
  yaw: number;
  pitch: number;
  alvoYaw: number;
  alvoPitch: number;
  /** Velocidade horizontal do alvo (°/s, com sinal). */
  alvoVelYaw: number;
  /** Momento da última mudança de direção do alvo. */
  tUltimaVirada: number;
}

export interface RegistroRodada {
  sens: number;
  rawInput: boolean;
  duracaoMs: number;
  alvos: AlvoRegistro[];
  tracking: FrameTracking[];
  raioTracking: number;
  inicioTracking: number;
}
