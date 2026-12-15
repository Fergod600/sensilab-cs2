/** Tela de resultado: o número para colocar no jogo, um motivo em uma frase e o histórico. */
import type { EstadoRefino, Sugestao } from '../analysis/suggest';
import type { GameProfile } from '../core/games/types';
import type { ItemHistorico } from '../storage/history';
import { sensiMedia } from '../analysis/media';
import { REFERENCIAS, type Estatisticas } from '../reaction/reacao';
import { esc } from './fmt';

export interface AcoesResultado {
  testarSugerida: () => void;
  repetir: () => void;
  refinar: () => void;
  configurar: () => void;
  limparHistorico: () => void;
}

/** Sensi no formato que o jogo aceita (ponto decimal). */
export function sensJogo(v: number, casas: number): string {
  return v.toFixed(casas);
}

/** Uma frase, em linguagem de jogador, explicando a sugestão. */
function motivo(s: Sugestao): string {
  if (s.resumo.acertos === 0) return 'Você não acertou nenhum alvo, então não deu para avaliar. Tente de novo com calma.';
  if (s.direcao === 'reduzir') {
    return 'Sua mira passou do alvo várias vezes. Com a sensi um pouco menor, os flicks devem parar mais em cima do alvo.';
  }
  if (s.direcao === 'aumentar') {
    return 'Sua mira parou antes do alvo e precisou de ajustes. Com a sensi um pouco maior, você chega no alvo mais rápido.';
  }
  return 'Sua mira chegou no alvo na medida certa. Pode continuar com essa sensi.';
}

export function telaResultado(
  raiz: HTMLElement,
  jogo: GameProfile,
  s: Sugestao,
  historico: readonly ItemHistorico[],
  acoes: AcoesResultado,
  reacao: Estatisticas | null = null,
): void {
  const c = jogo.sensi.casas;
  const r = s.resumo;
  const mudou = sensJogo(s.sensRecomendada, c) !== sensJogo(s.sensAtual, c);
  const dicas: string[] = [];
  if (r.acertos > 0 && r.acertos < 6) dicas.push('Poucos acertos nesta rodada. Faça mais um teste antes de mudar no jogo.');
  else if (s.confianca !== 'alta') dicas.push('Para ter certeza, faça mais um teste ou use o teste preciso.');
  if (s.avisos.some((a) => a.includes('raw input'))) dicas.push('Neste navegador o teste fica menos preciso. Use Chrome ou Edge.');

  raiz.innerHTML = `
    <div class="coluna">
      ${blocoNoJogo(jogo, s.sensRecomendada, s.sensAtual, s.dpi)}
      <p class="motivo">${esc(motivo(s))}</p>
      ${blocoReacao(reacao)}
      ${dicas.map((d) => `<p class="aviso">${esc(d)}</p>`).join('')}
      <div class="acoes acoes-col">
        ${mudou ? `<button type="button" class="btn btn-prim a-sug">Testar ${sensJogo(s.sensRecomendada, c)}</button>` : ''}
        <button type="button" class="btn ${mudou ? '' : 'btn-prim'} a-ref">Teste preciso <span>1,5 min</span></button>
        <button type="button" class="btn-link a-cfg">Voltar</button>
      </div>
      <p class="atalhos-dica"><kbd>Espaço</kbd> ${mudou ? `testar ${sensJogo(s.sensRecomendada, c)}` : 'teste preciso'}
        <kbd>R</kbd> repetir com ${sensJogo(s.sensAtual, c)}</p>
      <dl class="stats">
        <div><dt>Acertos</dt><dd>${r.acertos} de ${r.alvos}</dd></div>
        <div><dt>Precisão</dt><dd>${Math.round(r.precisao * 100)}%</dd></div>
        <div><dt>Cliques errados</dt><dd>${r.cliquesErrados}</dd></div>
        <div><dt>Tempo por alvo</dt><dd>${(r.tempoMedioMs / 1000).toFixed(2).replace('.', ',')} s</dd></div>
      </dl>
      ${blocoHistorico(jogo, historico)}
    </div>`;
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
  reacao: Estatisticas | null = null,
): void {
  const c = jogo.sensi.casas;
  const mudou = sensJogo(e.centro, c) !== sensJogo(sensInicial, c);
  raiz.innerHTML = `
    <div class="coluna">
      ${blocoNoJogo(jogo, e.centro, sensInicial, dpi)}
      <p class="motivo">Entre as sensis que você testou, essa foi a que você acertou mais rápido e com mais precisão.</p>
      ${blocoReacao(reacao)}
      ${rawInput ? '' : '<p class="aviso">Neste navegador o teste fica menos preciso. Use Chrome ou Edge.</p>'}
      <div class="acoes acoes-col">
        ${mudou ? `<button type="button" class="btn btn-prim a-sug">Teste rápido com ${sensJogo(e.centro, c)}</button>` : ''}
        <button type="button" class="btn ${mudou ? '' : 'btn-prim'} a-ref">Fazer de novo</button>
        <button type="button" class="btn-link a-cfg">Voltar</button>
      </div>
      <p class="atalhos-dica"><kbd>Espaço</kbd> ${mudou ? `teste rápido com ${sensJogo(e.centro, c)}` : 'fazer de novo'}
        <kbd>R</kbd> fazer de novo</p>
      ${blocoHistorico(jogo, historico)}
    </div>`;
  ligarAcoes(raiz, acoes);
}

/** Tempo de reação medido nos flicks do próprio teste, comparado com a média das pessoas. */
function blocoReacao(reacao: Estatisticas | null): string {
  if (!reacao) return '';
  const ref = REFERENCIAS.reacaoMedianaMs;
  const v = Math.round(reacao.mediana);
  const d = v - ref;
  const frase =
    Math.abs(d) < 5 ? 'igual à média das pessoas' : d < 0 ? `${-d} ms mais rápido que a média` : `${d} ms mais lento que a média`;
  return `<div class="reacao-linha">
    <span class="rl-rotulo">Tempo de reação</span>
    <strong>${v} ms</strong>
    <span class="rl-comp">${frase} (${ref} ms)</span>
  </div>`;
}

/** O número para colocar no jogo, com o comando pronto para copiar. O DPI nunca muda. */
function blocoNoJogo(jogo: GameProfile, sens: number, sensAntes: number, dpi: number): string {
  const c = jogo.sensi.casas;
  const v = sensJogo(sens, c);
  const igual = sensJogo(sensAntes, c) === v;
  return `<section class="no-jogo" aria-live="polite">
    <p class="rotulo">Sua sensi no ${esc(jogo.nome)}</p>
    <p class="valor">${v}</p>
    <p class="sub">${igual ? 'Mesma sensi que você já usa' : `Antes: ${sensJogo(sensAntes, c)}`} · ${dpi} DPI</p>
    <button type="button" class="comando a-copiar" data-cmd="sensitivity ${v}" title="Copiar para colar no console do jogo">
      <code>sensitivity ${v}</code><span>Copiar</span>
    </button>
  </section>`;
}

function blocoHistorico(jogo: GameProfile, h: readonly ItemHistorico[]): string {
  const c = jogo.sensi.casas;
  const itens = h.filter((i) => i.jogoId === jogo.id).slice(0, 8);
  if (!itens.length) return '';
  const media = sensiMedia(h, jogo.id, jogo.yaw);
  const linhas = itens
    .map((i) => {
      const d = new Date(i.data);
      const peso = media?.pesos.get(i.id);
      const dica = peso === undefined ? 'Fora da sensi média' : `Peso na sensi média: ${peso.toFixed(2).replace('.', ',')}`;
      return `<li title="${dica}">
        <span>${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
        <span>${i.tipo === 'refino' ? 'Preciso' : 'Rápido'}</span>
        <span class="num">${sensJogo(i.sensAtual, c)} → <strong>${sensJogo(i.sensRecomendada, c)}</strong></span>
        <span class="num rl-hist">${typeof i.reacaoMs === 'number' ? `${Math.round(i.reacaoMs)} ms` : '—'}</span>
      </li>`;
    })
    .join('');
  return `<section class="historico">
    <h2>Seus testes</h2>
    ${media ? blocoMedia(jogo, media.sens, media.n, media.dpi) : ''}
    <ul class="lista-hist">${linhas}</ul>
    <button type="button" class="btn-link a-limpar">Apagar</button>
  </section>`;
}

function blocoMedia(jogo: GameProfile, sens: number, n: number, dpi: number): string {
  const v = sensJogo(sens, jogo.sensi.casas);
  return `<div class="sensi-media">
    <div>
      <p class="rotulo">Sua sensi média</p>
      <p class="sub">Média dos seus últimos ${n} testes (${dpi} DPI). Os testes precisos e os que você foi melhor pesam
      mais. Passe o mouse em um teste para ver o peso dele.</p>
    </div>
    <button type="button" class="comando a-copiar" data-cmd="sensitivity ${v}" title="Copiar para colar no console do jogo">
      <code>${v}</code><span>Copiar</span>
    </button>
  </div>`;
}

function ligarAcoes(raiz: HTMLElement, a: AcoesResultado): void {
  raiz.querySelector('.a-sug')?.addEventListener('click', a.testarSugerida);
  raiz.querySelector('.a-rep')?.addEventListener('click', a.repetir);
  raiz.querySelector('.a-ref')?.addEventListener('click', a.refinar);
  raiz.querySelector('.a-cfg')?.addEventListener('click', a.configurar);
  raiz.querySelector('.a-limpar')?.addEventListener('click', () => {
    a.limparHistorico();
    raiz.querySelector('.historico')?.remove();
  });
  // dois botões de copiar: a sensi sugerida e a sensi média
  raiz.querySelectorAll<HTMLButtonElement>('.a-copiar').forEach((copiar) =>
    copiar.addEventListener('click', () => {
      const rotulo = copiar.querySelector('span')!;
      navigator.clipboard?.writeText(copiar.dataset.cmd ?? '').then(
        () => (rotulo.textContent = 'Copiado'),
        () => (rotulo.textContent = 'Não deu para copiar'),
      );
    }),
  );
}
