/**
 * Aba "Testar sensi": a pessoa escolhe uma sensi (já vem a recomendada pelo teste de sensibilidade, se houver), joga
 * 30 bolas no mesmo quadro dos outros testes e vê a precisão e o tempo de reação. É treino: não entra na curva
 * pessoal nem muda a sensi salva.
 */
import { SEQ_TESTAR } from '../aim/timeline';
import type { ResumoTestar, SensParaTestar } from '../analysis/testar';
import type { GameProfile } from '../core/games/types';
import type { ConfigUsuario, ItemTestar } from '../storage/history';
import { ligarAtalhos } from './atalhos';
import { erroSens } from './config-regras';
import { esc, lerNumero, qs } from './fmt';
import { confirmarInstrucoes } from './instrucoes';

export const BOLAS_TESTAR = SEQ_TESTAR.flicks + SEQ_TESTAR.micros;

const MODOS: Record<ConfigUsuario['modo'], string> = {
  nativo: '',
  esticado: ' esticado',
  bordas: ' com bordas',
};

function ms(v: number | null | undefined): string {
  return v === null || v === undefined ? '—' : `${Math.round(v)} ms`;
}

function dataCurta(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

/**
 * Pop-up para quem ainda não fez o teste de sensibilidade: treinar com uma sensi qualquer vale menos do que
 * descobrir a sua primeiro. Esc ou clique fora = ignorar (a pessoa continua na aba).
 */
export function avisoCalibrar(): Promise<'ignorar' | 'calibrar'> {
  const dlg = document.createElement('dialog');
  dlg.className = 'popup';
  dlg.setAttribute('aria-labelledby', 'popup-titulo');
  dlg.innerHTML = `
    <h2 id="popup-titulo">Calibre a sua sensi antes</h2>
    <p class="popup-aviso">É recomendável fazer o teste de sensibilidade primeiro: ele mostra qual sensi usar, e ela já
      vem preenchida aqui para você treinar com ela.</p>
    <div class="popup-acoes">
      <button type="button" class="btn b-ignorar">Ignorar</button>
      <button type="button" class="btn btn-prim b-calibrar" autofocus>Ir para o teste de sensibilidade</button>
    </div>`;
  document.body.append(dlg);
  return new Promise((resolve) => {
    let escolha: 'ignorar' | 'calibrar' = 'ignorar';
    dlg.querySelector('.b-ignorar')!.addEventListener('click', () => dlg.close());
    dlg.querySelector('.b-calibrar')!.addEventListener('click', () => {
      escolha = 'calibrar';
      dlg.close();
    });
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close();
    });
    dlg.addEventListener('close', () => {
      dlg.remove();
      resolve(escolha);
    });
    dlg.showModal();
  });
}

export interface DadosTestar {
  jogo: GameProfile;
  cfg: ConfigUsuario;
  sugestao: SensParaTestar;
  /** sensi para pôr no campo no lugar da sugestão (ex.: voltando do resultado) */
  sensCampo?: number;
  historico: readonly ItemTestar[];
  bloqueio: string | null;
}

export interface CallbacksTestar {
  comecar: (sens: number) => void;
  calibrar: () => void;
  limpar: () => void;
}

export function telaTestar(el: HTMLElement, d: DadosTestar, cb: CallbacksTestar): void {
  const { jogo, cfg, sugestao } = d;
  const c = jogo.sensi.casas;
  const v = (s: number): string => s.toFixed(c);
  const inicial = d.sensCampo ?? sugestao.sens;
  // atalhos para trocar entre a sugerida e a da configuração (só quando são diferentes)
  const opcoes =
    sugestao.origem === 'teste' && v(sugestao.sens) !== v(cfg.sens)
      ? [
          { sens: sugestao.sens, nome: 'Sugerida' },
          { sens: cfg.sens, nome: 'Configuração' },
        ]
      : [];
  const origem =
    sugestao.origem === 'teste'
      ? `Sugerida no seu teste ${sugestao.tipo === 'refino' ? 'preciso' : 'rápido'} de ${dataCurta(sugestao.data!)}.`
      : 'A sensi da sua configuração. Faça o teste de sensibilidade para saber qual usar.';
  el.innerHTML = `
    <div class="coluna">
      <section class="intro">
        <h1>Testar sensi</h1>
        <p>Jogue ${BOLAS_TESTAR} bolas com uma sensi e veja a sua precisão e o seu tempo de reação. Bom para treinar
          com a sensi nova antes de levar para o jogo.</p>
      </section>
      <form class="painel testar-form" novalidate>
        ${d.bloqueio ? `<p class="aviso ruim aviso-topo">${esc(d.bloqueio)}</p>` : ''}
        <div class="campo">
          <label for="t-sens">Sensi para testar</label>
          ${
            opcoes.length
              ? `<div class="dpi-opcoes testar-opcoes" role="group" aria-label="Escolher a sensi">
                  ${opcoes.map((o) => `<button type="button" data-sens="${v(o.sens)}" aria-pressed="${v(o.sens) === v(inicial)}">${o.nome} <strong>${v(o.sens)}</strong></button>`).join('')}
                </div>`
              : ''
          }
          <input id="t-sens" inputmode="decimal" autocomplete="off" value="${v(inicial)}" aria-describedby="e-tsens d-tsens" />
          <span class="erro" id="e-tsens" role="alert"></span>
          <span class="dica" id="d-tsens">${esc(origem)}</span>
        </div>
        <p class="dica testar-cfg">DPI ${cfg.dpi} · ${cfg.largura}×${cfg.altura}${MODOS[cfg.modo]} ·
          <button type="button" class="btn-link b-cfg">mudar na aba Sensibilidade</button></p>
        <div class="acoes acoes-col">
          <button type="button" class="btn btn-prim b-comecar" ${d.bloqueio ? 'disabled' : ''}>Começar <span>${BOLAS_TESTAR} bolas, ~30 s</span></button>
        </div>
      </form>
      <div class="hist-testar">${tabelaTestar(d.historico, c)}</div>
    </div>`;

  const fSens = qs<HTMLInputElement>(el, '#t-sens');
  const erroEl = qs<HTMLElement>(el, '#e-tsens');
  const bComecar = qs<HTMLButtonElement>(el, '.b-comecar');
  const botoes = Array.from(el.querySelectorAll<HTMLButtonElement>('.testar-opcoes button'));
  let tocado = false;
  const ler = (): number | null => {
    const sens = lerNumero(fSens.value);
    const erro = erroSens(fSens.value, sens, jogo.sensi.min, jogo.sensi.max, jogo.nome).replace('a sua sensi atual', 'a sensi');
    fSens.setAttribute('aria-invalid', String(tocado && !!erro));
    erroEl.textContent = tocado ? erro : '';
    bComecar.disabled = !!erro || !!d.bloqueio;
    for (const b of botoes) b.setAttribute('aria-pressed', String(!erro && b.dataset.sens === v(sens)));
    return erro ? null : sens;
  };
  fSens.addEventListener('input', ler);
  fSens.addEventListener('blur', () => {
    tocado = true;
    ler();
  });
  for (const b of botoes) {
    b.addEventListener('click', () => {
      fSens.value = b.dataset.sens!;
      ler();
    });
  }
  el.querySelector('form')!.addEventListener('submit', (e) => e.preventDefault());
  el.querySelector('.b-cfg')!.addEventListener('click', cb.calibrar);
  bComecar.addEventListener('click', () => {
    tocado = true;
    const sens = ler();
    if (sens === null) return;
    void confirmarInstrucoes('Testar sensi', `${BOLAS_TESTAR} bolas vermelhas com a sensi ${v(sens)}, cerca de 30 segundos`, null, {
      aviso: '<strong>Jogue como numa partida:</strong> rápido, mas sem chutar. No fim aparecem a sua precisão e o seu tempo de reação.',
    }).then((ok) => {
      if (ok) cb.comecar(sens);
    });
  });
  ligarLimpar(el, cb.limpar);
  ler();
}

export interface AcoesResultadoTestar {
  deNovo: () => void;
  outra: () => void;
  /** só para quem ainda não fez o teste de sensibilidade */
  calibrar?: () => void;
  limpar: () => void;
}

export function telaResultadoTestar(
  el: HTMLElement,
  jogo: GameProfile,
  sens: number,
  r: ResumoTestar,
  frase: readonly string[],
  historico: readonly ItemTestar[],
  acoes: AcoesResultadoTestar,
  sinal: AbortSignal,
): void {
  const v = sens.toFixed(jogo.sensi.casas);
  const perdidas = r.total - r.acertos;
  el.innerHTML = `
    <div class="coluna">
      <section class="no-jogo">
        <p class="rotulo">Precisão com a sensi ${v}</p>
        <p class="valor">${Math.round(r.precisao * 100)}<small>%</small></p>
        <p class="sub">${r.acertos} de ${r.total} bolas acertadas${perdidas ? ` (${perdidas} ${perdidas === 1 ? 'passou' : 'passaram'} do tempo)` : ''}
          · ${r.cliquesErrados} ${r.cliquesErrados === 1 ? 'clique fora' : 'cliques fora'}</p>
      </section>
      <div class="reacao-linha">
        <span class="rl-rotulo">Tempo de reação</span>
        <strong>${ms(r.reacaoMs)}</strong>
        <span class="rl-comp">quando a mira começa a ir até a bola</span>
      </div>
      <div class="testar-comparacao">${frase.map((f) => `<p>${esc(f)}</p>`).join('')}</div>
      <div class="acoes acoes-col">
        <button type="button" class="btn btn-prim b-de-novo">Jogar de novo com ${v} <span>~30 s</span></button>
        <button type="button" class="btn b-outra">Testar outra sensi</button>
        ${acoes.calibrar ? '<button type="button" class="btn b-calibrar">Achar minha sensi <span>teste de sensibilidade</span></button>' : ''}
      </div>
      <p class="atalhos-dica"><kbd>Espaço</kbd> ou <kbd>R</kbd> jogar de novo</p>
      <dl class="stats">
        <div><dt>Tempo por bola</dt><dd>${ms(r.tempoBolaMs)}</dd></div>
        <div><dt>Acertos</dt><dd>${r.acertos} de ${r.total}</dd></div>
        <div><dt>Cliques fora</dt><dd>${r.cliquesErrados}</dd></div>
      </dl>
      <p class="nota-reacao"><strong>Precisão</strong> é a parte dos seus cliques que acertou uma bola.
        <strong>Reação</strong> é quanto a mira demora para começar a ir até a bola: muda pouco com a sensi.
        <strong>Tempo por bola</strong> soma reagir, mirar e clicar: é essa parte que a sensi certa melhora.</p>
      <div class="hist-testar">${tabelaTestar(historico, jogo.sensi.casas)}</div>
    </div>`;
  el.querySelector('.b-de-novo')!.addEventListener('click', acoes.deNovo);
  el.querySelector('.b-outra')!.addEventListener('click', acoes.outra);
  if (acoes.calibrar) el.querySelector('.b-calibrar')!.addEventListener('click', acoes.calibrar);
  ligarLimpar(el, acoes.limpar);
  ligarAtalhos(sinal, { espaco: acoes.deNovo, r: acoes.deNovo });
  window.scrollTo({ top: 0 });
}

function tabelaTestar(h: readonly ItemTestar[], casas: number): string {
  if (!h.length) return '';
  const linhas = h
    .slice(0, 8)
    .map(
      (i) => `<li>
        <span>${new Date(i.data).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
        <span class="num">sensi <strong>${i.sens.toFixed(casas)}</strong></span>
        <span class="num"><strong>${Math.round(i.precisao * 100)}%</strong></span>
        <span class="num">${ms(i.reacaoMs)}</span>
      </li>`,
    )
    .join('');
  return `<section class="historico">
    <h2>Seus testes <small>sensi · precisão · reação</small></h2>
    <ul class="lista-hist lista-testar">${linhas}</ul>
    <button type="button" class="btn-link b-limpar-testar">Apagar</button>
  </section>`;
}

function ligarLimpar(el: HTMLElement, limpar: () => void): void {
  el.querySelector('.b-limpar-testar')?.addEventListener('click', () => {
    limpar();
    el.querySelectorAll('.hist-testar').forEach((b) => (b.innerHTML = ''));
  });
}
