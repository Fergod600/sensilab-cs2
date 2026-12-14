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
  const c = jogo.sensi.casas;
  raiz.innerHTML = `
    <div class="res-topo">
      ${blocoNoJogo(jogo, s.sensRecomendada, s.sensAtual, s.dpi, CONF[s.confianca])}
      <section class="painel">
        <h2>${mudou ? 'Confirme jogando' : 'Pode continuar com ela'}</h2>
        <p class="nota" style="margin-top:8px">${
          mudou
            ? `Faça mais um teste com ${sensJogo(s.sensRecomendada, c)} para confirmar, ou use o refino para comparar valores vizinhos.`
            : 'O teste não mostrou tendência clara para mais ou para menos. Se quiser ter certeza, use o refino.'
        }</p>
        ${s.avisos.map((a) => `<p class="aviso">${esc(a)}</p>`).join('')}
        <div class="acoes">
          ${mudou ? `<button type="button" class="btn btn-prim a-sug">Testar ${sensJogo(s.sensRecomendada, c)}</button>` : ''}
          <button type="button" class="btn ${mudou ? '' : 'btn-prim'} a-ref">Refinar (1 min)</button>
          <button type="button" class="btn a-rep">Repetir com ${sensJogo(s.sensAtual, c)}</button>
          <button type="button" class="btn a-cfg">Alterar configuração</button>
        </div>
      </section>
    </div>

    <details class="detalhes">
      <summary>Detalhes do teste</summary>
      <p class="sub">Faixa sugerida ${sensJogo(s.faixa[0], c)} a ${sensJogo(s.faixa[1], c)} ·
        ${num(s.cm360Recomendado, 1)} cm/360 · eDPI ${num(s.edpiRecomendado, 0)} (antes ${num(s.cm360Atual, 1)} cm/360)</p>
      <div class="regua" style="margin-top:16px">${reguaSvg(jogo, marcas(s.cm360Atual, s.cm360Recomendado, mudou))}</div>
      ${reguaLegenda(jogo)}
      <h3 style="margin-top:20px">Por que essa sugestão</h3>
      <ul class="explicacao" style="margin-top:8px">${s.explicacao.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
      <section class="bloco">
        <h2>Como foi cada alvo</h2>
        <p class="desc">Barras para cima mostram quanto você passou do alvo; para baixo, quanto faltou quando o movimento principal parou.
        Muitas barras para cima sugerem sensi alta; muitas para baixo, sensi baixa.</p>
        <dl class="metricas">
          <div><dt>Alvos acertados</dt><dd>${r.acertos} de ${r.alvos}</dd></div>
          <div><dt>Tempo médio</dt><dd>${Math.round(r.tempoMedioMs)} ms</dd></div>
          <div><dt>Correções por alvo</dt><dd>${num(r.correcoesMedias, 1)}</dd></div>
          <div><dt>Na bola amarela</dt><dd>${r.trackingNoAlvo === null ? '—' : pct(r.trackingNoAlvo)}</dd></div>
        </dl>
        <div class="graf"></div>
      </section>
    </details>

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
  raiz.innerHTML = `
    <div class="res-topo">
      ${blocoNoJogo(jogo, e.centro, sensInicial, dpi, `Resultado de ${e.historico.length} comparações`)}
      <section class="painel">
        <h2>Como o refino decidiu</h2>
        <p class="nota" style="margin-top:8px">Em cada etapa você jogou o mesmo teste curto com uma sensi menor e outra maior.
        A que teve melhor desempenho (velocidade e precisão nas bolas vermelhas, com bônus pela bola amarela) virou o novo
        centro, e a distância entre as duas caiu pela metade. O DPI ficou fixo em ${dpi} o tempo todo.</p>
        ${rawInput ? '' : '<p class="aviso">Seu navegador não ativou raw input. Use Chrome ou Edge para um resultado mais confiável.</p>'}
        <div class="acoes">
          ${mudou ? `<button type="button" class="btn btn-prim a-sug">Teste de 15 s com ${sensJogo(e.centro, c)}</button>` : ''}
          <button type="button" class="btn a-ref">Refinar de novo</button>
          <button type="button" class="btn a-cfg">Alterar configuração</button>
        </div>
      </section>
    </div>
    <details class="detalhes">
      <summary>Detalhes do refino</summary>
      <p class="sub">Faixa final ${sensJogo(faixa[0], c)} a ${sensJogo(faixa[1], c)} · ${num(cm, 1)} cm/360 ·
        eDPI ${num(calcEDPI(dpi, e.centro), 0)} (antes ${num(cmAntes, 1)} cm/360)</p>
      <div class="regua" style="margin-top:16px">${reguaSvg(jogo, marcas(cmAntes, cm, mudou))}</div>
      ${reguaLegenda(jogo)}
      <section class="bloco">
        <h2>Etapas</h2>
        <div class="tabela-rolagem"><table>
          <thead><tr><th>Etapa</th><th class="num">Sensi menor</th><th class="num">Pontos</th><th class="num">Sensi maior</th><th class="num">Pontos</th><th class="num">Escolhida</th></tr></thead>
          <tbody>${e.historico
            .map(
              (h, i) => `<tr><td>${i + 1}</td><td class="num">${sensJogo(h.baixa, c)}</td><td class="num">${num(h.pontosBaixa, 2)}</td>
              <td class="num">${sensJogo(h.alta, c)}</td><td class="num">${num(h.pontosAlta, 2)}</td><td class="num">${sensJogo(h.escolhida, c)}</td></tr>`,
            )
            .join('')}</tbody>
        </table></div>
      </section>
    </details>
    ${blocoHistorico(jogo, historico)}`;
  ligarAcoes(raiz, acoes);
}

/** Sensi no formato que o jogo aceita (ponto decimal). */
export function sensJogo(v: number, casas: number): string {
  return v.toFixed(casas);
}

/** Bloco principal: o número para colocar no jogo, com o comando pronto para copiar. O DPI nunca muda. */
function blocoNoJogo(jogo: GameProfile, sens: number, sensAntes: number, dpi: number, selo: string): string {
  const c = jogo.sensi.casas;
  const v = sensJogo(sens, c);
  const igual = sensJogo(sensAntes, c) === v;
  return `<section class="veredito no-jogo" aria-live="polite">
    <p class="rotulo">Coloque no ${esc(jogo.nome)}</p>
    <p class="valor">${v}</p>
    <p class="sub">${igual ? 'É a mesma sensi que você já usa.' : `Antes: ${sensJogo(sensAntes, c)}.`}
      Mantenha o mouse em <strong>${dpi} DPI</strong>.</p>
    <div class="comando">
      <code>sensitivity ${v}</code>
      <button type="button" class="btn a-copiar" data-cmd="sensitivity ${v}">Copiar comando</button>
    </div>
    <p class="nota" style="margin-top:8px">Cole no console do jogo ou digite ${v} em Configurações › Teclado/Mouse › Sensibilidade do mouse.</p>
    <span class="selo">${esc(selo)}</span>
  </section>`;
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
        <td class="num">${sensJogo(i.sensAtual, c)}</td>
        <td class="num">${sensJogo(i.sensRecomendada, c)}</td>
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
  const copiar = raiz.querySelector<HTMLButtonElement>('.a-copiar');
  copiar?.addEventListener('click', () => {
    navigator.clipboard?.writeText(copiar.dataset.cmd ?? '').then(
      () => (copiar.textContent = 'Copiado'),
      () => (copiar.textContent = 'Não deu para copiar'),
    );
  });
}
