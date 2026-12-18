/**
 * Histórico e preferências no localStorage. Toda leitura/escrita é protegida:
 * em janela anônima ou com armazenamento bloqueado a app continua funcionando.
 */
import type { ModoTela } from '../core/games/types';

const CHAVE_HIST = 'sensilab:historico:v1';
const CHAVE_CONFIG = 'sensilab:config:v1';
const MAX_ITENS = 50;

export interface ConfigUsuario {
  jogoId: string;
  sens: number;
  dpi: number;
  largura: number;
  altura: number;
  modo: ModoTela;
  zoomRatio: number | null;
  fatorCalibracao: number;
  /** a sensi de cada jogo (`sens` é a do jogo aberto); configs antigas não têm, e a `sens` delas é do `jogoId` */
  sensPorJogo?: Record<string, number>;
}

export interface ItemHistorico {
  id: string;
  data: string;
  tipo: 'rodada' | 'refino';
  jogoId: string;
  dpi: number;
  sensAtual: number;
  sensRecomendada: number;
  faixa: [number, number];
  cm360Atual: number;
  cm360Recomendado: number;
  direcao: 'reduzir' | 'aumentar' | 'manter';
  confianca: 'baixa' | 'media' | 'alta';
  rawInput: boolean;
  /** mediana do tempo de reação nos flicks (ms) */
  reacaoMs?: number | null;
  /** acertos / (acertos + cliques errados), 0–1 */
  precisao?: number;
  /** desempenho do teste (`pontuacaoRodada`; no preciso, média das rodadas). Vai no histórico, não decide nada. */
  pontuacao?: number;
  /** cálculo que gerou `pontuacao` (ausente = 1). Escalas diferentes não se comparam: ver PONTUACAO_VERSAO. */
  pontuacaoVersao?: number;
  /** pontos por alvo de cada rodada do teste, para a curva pessoal (src/analysis/curva.ts). Só com raw input. */
  rodadas?: RodadaCurva[];
  /** cálculo que gerou os pontos de `rodadas` (ver CURVA_VERSAO). */
  curvaVersao?: number;
}

/**
 * Uma rodada guardada para a curva pessoal: o cm/360 jogado e, por alvo acertado (sem o aquecimento),
 * [pontos de comparação, 1 se micro / 0 se flick].
 */
export interface RodadaCurva {
  cm: number;
  alvos: [number, 0 | 1][];
}

/** Versão do cálculo dos pontos em `rodadas`. Suba quando `pontosComparacao` mudar de escala. */
export const CURVA_VERSAO = 2;

/**
 * Versão atual do cálculo de `pontuacaoRodada`. Suba quando a escala mudar.
 * 1: d296358 (com o tempo de reação); 2: cd4c439 (sem a reação e sem os 2 primeiros alvos, ~60–70% maior);
 * 3: sem a bola amarela (o bônus de tracking saiu; decisão 67).
 */
export const PONTUACAO_VERSAO = 3;

function ler<T>(chave: string): T | null {
  try {
    const s = localStorage.getItem(chave);
    return s ? (JSON.parse(s) as T) : null;
  } catch {
    return null;
  }
}

function gravar(chave: string, v: unknown): void {
  try {
    localStorage.setItem(chave, JSON.stringify(v));
  } catch {
    /* armazenamento indisponível: segue sem salvar */
  }
}

export function lerHistorico(): ItemHistorico[] {
  const h = ler<ItemHistorico[]>(CHAVE_HIST);
  return Array.isArray(h) ? h : [];
}

export function adicionarHistorico(item: Omit<ItemHistorico, 'id' | 'data'>): ItemHistorico {
  const novo: ItemHistorico = {
    ...item,
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    data: new Date().toISOString(),
  };
  gravar(CHAVE_HIST, [novo, ...lerHistorico()].slice(0, MAX_ITENS));
  return novo;
}

/** Apaga tudo o que o SensiLab guardou neste navegador (página de privacidade): toda chave que começa com "sensilab". */
export function apagarDadosLocais(): void {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith('sensilab')) localStorage.removeItem(k);
    }
  } catch {
    /* armazenamento indisponível: nada a apagar */
  }
}

export function limparHistorico(): void {
  gravar(CHAVE_HIST, []);
}

export function lerConfig(): Partial<ConfigUsuario> | null {
  return ler<Partial<ConfigUsuario>>(CHAVE_CONFIG);
}

/**
 * Salva a configuração. A sensi entra em `sensPorJogo` do jogo aberto, a não ser com `sensConhecida` = false (jogo
 * escolhido agora, sem sensi digitada ainda: o campo dele continua vazio na próxima visita).
 */
export function salvarConfig(c: ConfigUsuario, sensConhecida = true): void {
  const antiga = lerConfig();
  const porJogo = { ...(antiga?.sensPorJogo ?? {}), ...(c.sensPorJogo ?? {}) };
  // config antiga (sem sensPorJogo): a sensi salva era do jogo dela
  if (antiga && !antiga.sensPorJogo && antiga.jogoId && antiga.sens !== undefined && !(antiga.jogoId in porJogo))
    porJogo[antiga.jogoId] = antiga.sens;
  if (sensConhecida) porJogo[c.jogoId] = c.sens;
  else delete porJogo[c.jogoId];
  gravar(CHAVE_CONFIG, { ...c, sensPorJogo: porJogo });
}

/** Sensi salva de um jogo, ou undefined se a pessoa ainda não digitou nenhuma nele. */
export function sensSalva(jogoId: string): number | undefined {
  const c = lerConfig();
  if (!c) return undefined;
  if (c.sensPorJogo) return c.sensPorJogo[jogoId];
  return c.jogoId === jogoId ? c.sens : undefined;
}

/* ---------- aba "Testar sensi" ---------- */

/**
 * Testes da aba "Testar sensi": treino com uma sensi escolhida. Ficam à parte do histórico da sensibilidade: não
 * entram na curva pessoal nem mudam a sugestão. (O histórico da antiga aba Reação, `sensilab:reacao:v1`, fica no
 * navegador sem ser lido.)
 */
const CHAVE_TESTAR = 'sensilab:testar:v1';

export interface ItemTestar {
  id: string;
  data: string;
  jogoId: string;
  sens: number;
  dpi: number;
  cm360: number;
  /** acertos / (acertos + cliques errados), 0–1 */
  precisao: number;
  /** mediana da reação nos flicks (ms) */
  reacaoMs: number | null;
  /** mediana do aparecer até o acerto (ms) */
  tempoBolaMs: number | null;
  acertos: number;
  total: number;
  cliquesErrados: number;
}

export function lerHistoricoTestar(): ItemTestar[] {
  const h = ler<ItemTestar[]>(CHAVE_TESTAR);
  return Array.isArray(h) ? h : [];
}

export function adicionarHistoricoTestar(item: Omit<ItemTestar, 'id' | 'data'>): ItemTestar {
  const novo: ItemTestar = {
    ...item,
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    data: new Date().toISOString(),
  };
  gravar(CHAVE_TESTAR, [novo, ...lerHistoricoTestar()].slice(0, MAX_ITENS));
  return novo;
}

export function limparHistoricoTestar(): void {
  gravar(CHAVE_TESTAR, []);
}

/* ---------- último preset de treino (para não repetir em sequência) ---------- */

const CHAVE_PRESET = 'sensilab:preset:v1';

export function lerUltimoPreset(): number | null {
  const v = ler<number>(CHAVE_PRESET);
  return typeof v === 'number' ? v : null;
}

export function salvarUltimoPreset(id: number): void {
  gravar(CHAVE_PRESET, id);
}
