/**
 * Perfil de um jogo suportado. Para adicionar um jogo novo (Valorant, Apex...),
 * crie um arquivo com um GameProfile e registre em `games/index.ts`.
 * Todas as constantes precisam ter fonte em docs/pesquisa.md.
 */
export interface GameProfile {
  id: string;
  nome: string;
  /** Graus de rotação horizontal por count do mouse com sensibilidade 1 (ex.: m_yaw). */
  yaw: number;
  /** Graus de rotação vertical por count do mouse com sensibilidade 1 (ex.: m_pitch). */
  pitch: number;
  fov: {
    /** Como o FOV é definido: 'hor+' = horizontal fixo numa proporção base, vertical constante. */
    modelo: 'hor+';
    /** FOV horizontal (graus) na proporção base. */
    horizontalBase: number;
    /** Proporção (largura/altura) em que `horizontalBase` é medido. */
    proporcaoBase: number;
  };
  sensi: { min: number; max: number; passo: number; casas: number; padrao: number };
  /** Nome do comando de zoom, se existir (apenas informativo). */
  zoomRatio?: { nome: string; padrao: number };
  /** Faixa de referência de cm/360 de profissionais (informativa). */
  faixaPros?: { minCm: number; maxCm: number; medianaCm: number; fonte: string };
}

/** Como a imagem renderizada ocupa o monitor. */
export type ModoTela = 'nativo' | 'esticado' | 'bordas';

export interface Resolucao {
  largura: number;
  altura: number;
}
