/**
 * Só em desenvolvimento (#ultimo-preciso): redesenha a tela de resultado do último teste preciso jogado neste
 * navegador, para rever depois (ex.: "Ver detalhes do teste"). As rodadas vêm da gravação de desenvolvimento
 * (IndexedDB, src/dev/gravacao.ts) e o resto do histórico (localStorage). As duplas são recalculadas com as mesmas
 * funções do teste; a trajetória gravada é arredondada, então um número pode sair levemente diferente.
 */
import { metricasAlvo, type MetricasAlvo } from '../analysis/metrics';
import { CURVA_MAX_TESTES, comSugestao, curvaPessoal, rodadaParaCurva, rodadasDoHistorico } from '../analysis/curva';
import { fecharPreciso, iniciarPreciso } from '../analysis/preciso';
import { pontosComparacaoIds, registrarEtapa, type EstadoRefino } from '../analysis/suggest';
import { estatisticas, reacoesDosFlicks } from '../reaction/reacao';
import { JOGOS } from '../core/games';
import { calcCm360 } from '../core/sensitivity';
import { lerHistorico, type RodadaCurva } from '../storage/history';
import type { RodadaBruta } from '../storage/brutos';
import { telaResultadoRefino, type AcoesResultado } from '../ui/resultado';
import { todas } from './gravacao';

const TITULO = /^Teste preciso: rodada (\d+) de (\d+)$/;

/** As rodadas do último teste preciso completo: a última "rodada N de N" e, antes dela, a última de cada número. */
function rodadasDoUltimo(brutas: readonly RodadaBruta[]): RodadaBruta[] | null {
  let i = brutas.length - 1;
  let total = 0;
  for (; i >= 0; i--) {
    const m = TITULO.exec(brutas[i]!.titulo ?? '');
    if (m && m[1] === m[2]) {
      total = Number(m[2]);
      break;
    }
  }
  if (!total) return null;
  const achadas: RodadaBruta[] = [];
  // de trás para a frente: rodadas repetidas depois de uma pausa ficam só na última vez que foram jogadas
  for (let n = total; n >= 1 && i >= 0; i--) {
    const m = TITULO.exec(brutas[i]!.titulo ?? '');
    if (m && Number(m[1]) === n) {
      achadas.unshift(brutas[i]!);
      n--;
    }
  }
  return achadas.length === total ? achadas : null;
}

export async function mostrarUltimoPreciso(el: HTMLElement, acoes: (sensRec: number, sensIni: number) => AcoesResultado): Promise<void> {
  const historico = lerHistorico();
  const item = historico.find((h) => h.tipo === 'refino');
  const rodadas = rodadasDoUltimo(await todas());
  if (!item || !rodadas) {
    el.innerHTML = `<div class="coluna"><p class="aviso">Não achei um teste preciso completo gravado neste navegador.
      A gravação só existe no modo local (npm run dev).</p></div>`;
    return;
  }
  const jogo = JOGOS.find((j) => j.id === item.jogoId) ?? JOGOS[0]!;
  const casas = jogo.sensi.casas;
  const dpi = item.dpi;
  const anteriores = historico.slice(historico.indexOf(item) + 1);
  let estado: EstadoRefino = iniciarPreciso(item.sensAtual, rodadasDoHistorico(anteriores, jogo.id), dpi, jogo);
  const rodadasCurva: RodadaCurva[] = [];
  const reacoes: number[] = [];
  for (let k = 0; k + 1 < rodadas.length; k += 2) {
    const par = [rodadas[k]!.registro, rodadas[k + 1]!.registro];
    const metricas = par.map((r) => r.alvos.map(metricasAlvo).filter((m): m is MetricasAlvo => m !== null));
    par.forEach((r, j) => {
      reacoes.push(...reacoesDosFlicks(r.alvos));
      rodadasCurva.push(rodadaParaCurva(metricas[j]!, calcCm360(r.sens, dpi, jogo.yaw)));
    });
    const [ib, ia] = par[0]!.sens <= par[1]!.sens ? [0, 1] : [1, 0];
    const baixa = par[ib]!.sens;
    const alta = par[ia]!.sens;
    // estado montado para que a etapa tenha exatamente as duas sensis jogadas
    const e = { ...estado, centro: Math.sqrt(baixa * alta), delta: Math.sqrt(alta / baixa) - 1 };
    estado = { ...registrarEtapa(e, casas, pontosComparacaoIds(metricas[ib]!), pontosComparacaoIds(metricas[ia]!)), inicial: item.sensAtual };
  }
  const curvaFim = curvaPessoal([rodadasCurva, ...rodadasDoHistorico(anteriores, jogo.id)].slice(0, CURVA_MAX_TESTES));
  const fim = { ...fecharPreciso(estado, curvaFim, dpi, jogo), sens: item.sensRecomendada };
  const curvaHist = curvaPessoal(rodadasDoHistorico(historico, jogo.id));
  const curva = curvaHist ? comSugestao(curvaHist, calcCm360(fim.sens, dpi, jogo.yaw)) : null;
  telaResultadoRefino(el, jogo, estado, fim, item.sensAtual, dpi, item.rawInput, historico, acoes(fim.sens, item.sensAtual), estatisticas(reacoes), curva);
  el.querySelector<HTMLDetailsElement>('details.detalhes-teste')?.setAttribute('open', '');
}
