/**
 * Aba "Testar sensi": o resumo de uma rodada de treino (precisão, reação, tempo por bola), a sensi que já vem
 * preenchida e a frase que compara com os testes anteriores. Funções puras, sem DOM.
 */
import type { AlvoRegistro } from '../aim/types';
import type { GameProfile } from '../core/games/types';
import { sensFromCm360 } from '../core/sensitivity';
import { estatisticas, reacoesDosFlicks } from '../reaction/reacao';
import type { ItemHistorico, ItemTestar } from '../storage/history';

export interface ResumoTestar {
  /** bolas que apareceram (acertadas + perdidas no tempo) */
  total: number;
  acertos: number;
  cliquesErrados: number;
  /** acertos / (acertos + cliques errados), 0–1; 0 sem nenhum clique */
  precisao: number;
  /** mediana da reação nos flicks (ms) */
  reacaoMs: number | null;
  /** mediana do aparecer até o acerto (ms) */
  tempoBolaMs: number | null;
}

export function resumoTestar(alvos: readonly AlvoRegistro[]): ResumoTestar {
  const acertados = alvos.filter((a) => a.tAcerto !== undefined);
  const acertos = acertados.length;
  const cliquesErrados = alvos.reduce((s, a) => s + a.cliquesErrados, 0);
  const cliques = acertos + cliquesErrados;
  return {
    total: alvos.length,
    acertos,
    cliquesErrados,
    precisao: cliques > 0 ? acertos / cliques : 0,
    reacaoMs: estatisticas(reacoesDosFlicks(alvos))?.mediana ?? null,
    tempoBolaMs: estatisticas(acertados.map((a) => a.tAcerto! - a.tInicio))?.mediana ?? null,
  };
}

export interface SensParaTestar {
  sens: number;
  /** 'teste' = sugerida pelo teste de sensibilidade mais recente; 'config' = a sensi da configuração */
  origem: 'teste' | 'config';
  /** data e tipo do teste de onde veio a sugestão */
  data?: string;
  tipo?: ItemHistorico['tipo'];
}

/**
 * Sensi que já vem no campo: a recomendada pelo teste de sensibilidade mais recente deste jogo (o histórico guarda o
 * mais novo primeiro). Se o DPI mudou desde aquele teste, converte pelo cm/360 para a velocidade continuar a mesma.
 * Sem teste, a sensi da configuração.
 */
export function sensParaTestar(
  historico: readonly ItemHistorico[],
  cfg: { sens: number; dpi: number },
  jogo: GameProfile,
): SensParaTestar {
  const item = historico.find((i) => i.jogoId === jogo.id);
  if (!item) return { sens: cfg.sens, origem: 'config' };
  const bruta = item.dpi === cfg.dpi ? item.sensRecomendada : sensFromCm360(item.cm360Recomendado, cfg.dpi, jogo.yaw);
  const f = 10 ** jogo.sensi.casas;
  const sens = Math.min(jogo.sensi.max, Math.max(jogo.sensi.min, Math.round(bruta * f) / f));
  return { sens, origem: 'teste', data: item.data, tipo: item.tipo };
}

/** Mesma sensi como aparece na tela (arredondada às casas do jogo). */
export function mesmaSens(a: number, b: number, casas: number): boolean {
  return a.toFixed(casas) === b.toFixed(casas);
}

function pctTxt(v: number): string {
  return `${Math.round(v * 100)}%`;
}

function msTxt(v: number | null): string {
  return v === null ? '—' : `${Math.round(v)} ms`;
}

/**
 * Linhas que comparam este teste com os anteriores da aba (só deste jogo, mais novo primeiro, sem o atual): o último
 * com a mesma sensi e o último com outra sensi. Só números lado a lado, sem dizer qual sensi é "melhor": com 30 bolas,
 * uma rodada varia bastante, então a última linha pede mais de um teste de cada.
 */
export function fraseTestar(
  atual: { sens: number; precisao: number; reacaoMs: number | null },
  anteriores: readonly ItemTestar[],
  casas: number,
): string[] {
  if (!anteriores.length) return ['Seu primeiro teste aqui. Jogue outra sensi para comparar as duas.'];
  const v = (s: number): string => s.toFixed(casas);
  const linhas: string[] = [];
  const mesma = anteriores.find((i) => mesmaSens(i.sens, atual.sens, casas));
  const outra = anteriores.find((i) => !mesmaSens(i.sens, atual.sens, casas));
  if (mesma) {
    const d = Math.round(atual.precisao * 100) - Math.round(mesma.precisao * 100);
    const comp = d === 0 ? 'a mesma precisão' : `${Math.abs(d)} ${Math.abs(d) === 1 ? 'ponto' : 'pontos'} de precisão ${d > 0 ? 'a mais' : 'a menos'}`;
    linhas.push(
      `Com ${v(atual.sens)}: ${comp} que no seu último teste com ela (${pctTxt(mesma.precisao)}, reação ${msTxt(mesma.reacaoMs)}).`,
    );
  }
  if (outra) {
    linhas.push(`Seu último teste com ${v(outra.sens)}: precisão ${pctTxt(outra.precisao)}, reação ${msTxt(outra.reacaoMs)}.`);
  }
  linhas.push('Uma rodada varia bastante: jogue cada sensi algumas vezes antes de decidir.');
  return linhas;
}
