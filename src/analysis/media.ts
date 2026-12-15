/**
 * Sensi média do histórico: média ponderada das sensis recomendadas, em que os melhores resultados pesam mais.
 *
 * peso = tipo × confiança × desempenho
 * - tipo: teste preciso 2, rápido 1 (o preciso compara sensis com o mesmo roteiro, é mais confiável);
 * - confiança da própria sugestão: alta 1, média 0,7, baixa 0,4;
 * - desempenho: (pontuação ÷ melhor pontuação do grupo)², em que pontuação = `pontuacaoRodada` (velocidade e precisão
 *   nas bolas vermelhas × tempo na bola amarela). O quadrado deixa os melhores bem mais pesados. Testes sem
 *   pontuação, ou com pontuação de outro cálculo (`pontuacaoVersao` ≠ PONTUACAO_VERSAO), entram com 0,5.
 *
 * A média é feita em cm/360 (não depende do DPI de cada teste) e volta para a sensi no DPI do teste mais recente.
 */
import { sensFromCm360 } from '../core/sensitivity';
import { PONTUACAO_VERSAO, type ItemHistorico } from '../storage/history';

/** Quantos testes recentes entram na média. */
export const MEDIA_MAX_TESTES = 10;
export const PESO_TIPO = { refino: 2, rodada: 1 } as const;
export const PESO_CONFIANCA = { alta: 1, media: 0.7, baixa: 0.4 } as const;
/** desempenho de quem não tem pontuação gravada (testes antigos) */
export const DESEMPENHO_SEM_DADO = 0.5;

export interface SensiMedia {
  sens: number;
  cm360: number;
  dpi: number;
  /** testes usados */
  n: number;
  /** peso de cada teste usado, pelo id */
  pesos: Map<string, number>;
}

/** `historico` mais recente primeiro (como sai de `lerHistorico`). Null com menos de 2 testes do jogo. */
export function sensiMedia(historico: readonly ItemHistorico[], jogoId: string, yaw: number): SensiMedia | null {
  const itens = historico
    .filter((i) => i.jogoId === jogoId && i.cm360Recomendado > 0 && i.dpi > 0)
    .slice(0, MEDIA_MAX_TESTES);
  if (itens.length < 2) return null;

  // só pontuações do cálculo atual se comparam; as de outra escala contam como sem dado
  const pontuacaoAtual = (i: ItemHistorico): number | null =>
    typeof i.pontuacao === 'number' && i.pontuacao > 0 && (i.pontuacaoVersao ?? 1) === PONTUACAO_VERSAO
      ? i.pontuacao
      : null;
  const pontos = itens.map(pontuacaoAtual).filter((p): p is number => p !== null);
  const melhor = pontos.length ? Math.max(...pontos) : 0;

  const pesos = new Map<string, number>();
  let soma = 0;
  let somaPesos = 0;
  for (const i of itens) {
    const p0 = pontuacaoAtual(i);
    const desempenho = p0 !== null && melhor > 0 ? (p0 / melhor) ** 2 : DESEMPENHO_SEM_DADO;
    const p = PESO_TIPO[i.tipo] * PESO_CONFIANCA[i.confianca] * desempenho;
    pesos.set(i.id, p);
    soma += p * i.cm360Recomendado;
    somaPesos += p;
  }
  if (somaPesos <= 0) return null;
  const cm360 = soma / somaPesos;
  const dpi = itens[0]!.dpi;
  return { sens: sensFromCm360(cm360, dpi, yaw), cm360, dpi, n: itens.length, pesos };
}
