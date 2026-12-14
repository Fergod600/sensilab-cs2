/** Tela de resultado: sugestão, explicação, gráfico por alvo e histórico. */
import type { MetricasAlvo } from '../analysis/metrics';
import type { EstadoRefino, Sugestao } from '../analysis/suggest';
import type { GameProfile } from '../core/games/types';
import { calcCm360, calcEDPI } from '../core/sensitivity';
import type { ItemHistorico } from '../storage/history';
import { esc, num, pct } from './fmt';
import { graficoAlvos } from './grafico';
import { reguaLegenda, reguaSvg } from './regua';

export interface AcoesResultado {
  testarSugerida: () => void;
  repetir: () => void;
  refinar: () => void;
  configurar: () => void;
  limparHistorico: () => void;
}

const CONF: Record<Sugestao['confianca'], string> = {
  alta: 'Confiança alta',
  media: 'Confiança média',
  baixa: 'Confiança baixa',
};

const DIR: Record<Sugestao['direcao'], string> = {
  reduzir: 'Reduza para',
  aumentar: 'Aumente para',
  manter: 'Mantenha',
};

export function telaResultado(
  raiz: HTMLElement,
  jogo: GameProfile,
  s: Sugestao,
  alvos: readonly MetricasAlvo[],
  historico: readonly ItemHistorico[],
  acoes: AcoesResultado,
): void {
  const r = s.resumo;
  const mudou = s.direcao !== 'manter';
  raiz.innerHTML = `
    <div class="res-topo">
      <section class="veredito" aria-live="polite">
        <p class="rotulo">${DIR[s.direcao]}</p>
        <p class="valor">${num(s.sensRecomendada, jogo.sensi.casas)}</p>
        <p class="sub">Faixa sugerida <strong>${num(s.faixa[0], jogo.sensi.casas)} a ${num(s.faixa[1], jogo.sensi.casas)}</strong>,
          ${num(s.cm360Recomendado, 1)} cm/360, eDPI ${num(s.edpiRecomendado, 0)}</p>
        <p class="sub">Antes: ${num(s.sensAtual, jogo.sensi.casas)} (${num(s.cm360Atual, 1)} cm/360) a ${s.dpi} DPI</p>
        <span class="selo">${CONF[s.confianca]}</span>
        <div class="regua" style="margin-top:22px">${reguaSvg(jogo, marcas(s.cm360Atual, s.cm360Recomendado, mudou))}</div>
        ${reguaLegenda(jogo)}
      </section>
      <section class="painel">
        <h2>Por que essa sugestão</h2>
        <ul class="explicacao" style="margin-top:12px">${s.explicacao.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
        ${s.avisos.map((a) => `<p class="aviso">${esc(a)}</p>`).join('')}
      </section>
    </div>
    <div class="acoes">
      ${mudou ? '<button type="button" class="btn btn-prim a-sug">Testar a sensi sugerida</button>' : ''}
      <button type="button" class="btn ${mudou ? '' : 'btn-prim'} a-rep">Repetir com ${num(s.sensAtual, jogo.sensi.casas)}</button>
      <button type="button" class="btn a-ref">Refinar com comparações</button>
      <button type="button" class="btn a-cfg">Alterar configuração</button>
    </div>

    <section class="bloco">
      <h2>Como foi cada alvo</h2>
      <p class="desc">Barras para cima mostram quanto você passou do alvo; para baixo, quanto faltou quando o movimento principal parou.
      Muitas barras para cima sugerem sensi alta; muitas para baixo, sensi baixa.</p>
      <dl class="metricas">
        <div><dt>Alvos acertados</dt><dd>${r.acertos} de ${r.alvos}</dd></div>
        <div><dt>Tempo médio</dt><dd>${Math.round(r.tempoMedioMs)} ms</dd></div>
        <div><dt>Correções por alvo</dt><dd>${num(r.correcoesMedias, 1)}</dd></div>
        <div><dt>Tracking no alvo</dt><dd>${r.trackingNoAlvo === null ? '—' : pct(r.trackingNoAlvo)}</dd></div>
      </dl>
      <div class="graf"></div>
    </section>

    ${blocoHistorico(jogo, historico)}`;

  graficoAlvos(raiz.querySelector<HTMLElement>('.graf')!, alvos);
  ligarAcoes(raiz, acoes);
}

export function telaResultadoRefino(
  raiz: HTMLElement,
  jogo: GameProfile,
  e: EstadoRefino,
  sensInicial: number,
  dpi: number,
  rawInput: boolean,
  historico: readonly ItemHistorico[],
  acoes: AcoesResultado,
): void {
  const c = jogo.sensi.casas;
  const cmAntes = calcCm360(sensInicial, dpi, jogo.yaw);
  const cm = calcCm360(e.centro, dpi, jogo.yaw);
  const mudou = Math.abs(e.centro - sensInicial) > 1e-9;
  // faixa = distância usada na última comparação (o refino não distingue valores mais próximos que isso)
  const ultimoDelta = e.delta * 2;
  const faixa: [number, number] = [e.centro * (1 - ultimoDelta), e.centro * (1 + ultimoDelta)];
  const direcao = e.centro < sensInicial ? 'Reduza para' : e.centro > sensInicial ? 'Aumente para' : 'Mantenha';
  raiz.innerHTML = `
    <div class="res-topo">
      <section class="veredito" aria-live="polite">
        <p class="rotulo">${direcao}</p>
        <p class="valor">${num(e.centro, c)}</p>
        <p class="sub">Faixa final <strong>${num(faixa[0], c)} a ${num(faixa[1], c)}</strong>, ${num(cm, 1)} cm/360, eDPI ${num(calcEDPI(dpi, e.centro), 0)}</p>
        <p class="sub">Antes: ${num(sensInicial, c)} (${num(cmAntes, 1)} cm/360) a ${dpi} DPI</p>
        <span class="selo">Resultado de ${e.historico.length} comparações</span>
        <div class="regua" style="margin-top:22px">${reguaSvg(jogo, marcas(cmAntes, cm, mudou))}</div>
        ${reguaLegenda(jogo)}
      </section>
      <section class="painel">
        <h2>Como o refino decidiu</h2>
        <p class="nota" style="margin-top:8px">Em cada etapa você jogou o mesmo teste com uma sensi menor e outra maior.
        A que teve melhor desempenho (velocidade e precisão nos flicks, com bônus pelo tracking) virou o novo centro,
        e a distância entre as duas caiu pela metade. Diferenças menores que 3% contam como empate.</p>
        ${rawInput ? '' : '<p class="aviso">Seu navegador não ativou raw input. Use Chrome ou Edge para um resultado mais confiável.</p>'}
      </section>
    </div>
    <div class="acoes">
      ${mudou ? '<button type="button" class="btn btn-prim a-sug">Testar a sensi final</button>' : ''}
      <button type="button" class="btn ${mudou ? '' : 'btn-prim'} a-rep">Teste rápido com ${num(sensInicial, c)}</button>
      <button type="button" class="btn a-ref">Refinar de novo</button>
      <button type="button" class="btn a-cfg">Alterar configuração</button>
    </div>
    <section class="bloco">
      <h2>Etapas</h2>
      <div class="tabela-rolagem"><table>
        <thead><tr><th>Etapa</th><th class="num">Sensi menor</th><th class="num">Pontos</th><th class="num">Sensi maior</th><th class="num">Pontos</th><th class="num">Escolhida</th></tr></thead>
        <tbody>${e.historico
          .map(
            (h, i) => `<tr><td>${i + 1}</td><td class="num">${num(h.baixa, c)}</td><td class="num">${num(h.pontosBaixa, 2)}</td>
            <td class="num">${num(h.alta, c)}</td><td class="num">${num(h.pontosAlta, 2)}</td><td class="num">${num(h.escolhida, c)}</td></tr>`,
          )
          .join('')}</tbody>
      </table></div>
    </section>
    ${blocoHistorico(jogo, historico)}`;
  ligarAcoes(raiz, acoes);
}

function marcas(cmAntes: number, cmDepois: number, mudou: boolean): Parameters<typeof reguaSvg>[1] {
  if (!mudou) return [{ cm: cmAntes, rotulo: 'Você', tipo: 'atual' }];
  return [
    { cm: cmAntes, rotulo: 'Antes', tipo: 'atual' },
    { cm: cmDepois, rotulo: 'Sugerida', tipo: 'sugerida' },
  ];
}

function blocoHistorico(jogo: GameProfile, h: readonly ItemHistorico[]): string {
  const c = jogo.sensi.casas;
  const linhas = h
    .filter((i) => i.jogoId === jogo.id)
    .slice(0, 15)
    .map((i) => {
      const d = new Date(i.data);
      return `<tr>
        <td>${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</td>
        <td>${i.tipo === 'refino' ? 'Refino' : 'Teste'}</td>
        <td class="num">${num(i.sensAtual, c)}</td>
        <td class="num">${num(i.sensRecomendada, c)}</td>
        <td class="num">${num(i.cm360Recomendado, 1)}</td>
        <td class="num">${i.dpi}</td>
        <td>${i.confianca === 'alta' ? 'alta' : i.confianca === 'media' ? 'média' : 'baixa'}${i.rawInput ? '' : ' (sem raw input)'}</td>
      </tr>`;
    })
    .join('');
  return `<section class="bloco">
    <h2>Histórico</h2>
    <p class="desc">Fica salvo só neste navegador. Resultados parecidos em vários testes são mais confiáveis do que um teste isolado.</p>
    ${
      linhas
        ? `<div class="tabela-rolagem"><table>
        <thead><tr><th>Quando</th><th>Tipo</th><th class="num">Sensi testada</th><th class="num">Sugerida</th><th class="num">cm/360</th><th class="num">DPI</th><th>Confiança</th></tr></thead>
        <tbody>${linhas}</tbody></table></div>
        <p class="nota"><button type="button" class="btn-link a-limpar">Apagar histórico</button></p>`
        : '<p class="vazio">Ainda não há testes salvos.</p>'
    }
  </section>`;
}

function ligarAcoes(raiz: HTMLElement, a: AcoesResultado): void {
  raiz.querySelector('.a-sug')?.addEventListener('click', a.testarSugerida);
  raiz.querySelector('.a-rep')?.addEventListener('click', a.repetir);
  raiz.querySelector('.a-ref')?.addEventListener('click', a.refinar);
  raiz.querySelector('.a-cfg')?.addEventListener('click', a.configurar);
  raiz.querySelector('.a-limpar')?.addEventListener('click', a.limparHistorico);
}
