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
    <h2 id="popup-titulo">Descubra a sua sensi primeiro</h2>
    <p class="popup-aviso">É recomendável fazer o teste de sensibilidade antes: ele mostra qual sensi usar, e ela já
      vem preenchida aqui para você treinar com ela.</p>
    <div class="popup-acoes">
      <button type="button" class="btn b-ignorar">Ignorar</button>
      <button type="button" class="btn btn-prim b-calibrar" autofocus>Fazer o teste de sensibilidade</button>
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
  /** abre em "Escolher outra", com o campo vazio e em foco ("Testar outra sensi" no resultado) */
  escolherOutra?: boolean;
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
  /*
   * Com teste feito: [Sugerida 1.10] [Escolher outra]. O campo só aparece em "Escolher outra" (como o "Outro" do DPI),
   * vazio para a pessoa digitar. Sem teste: só o campo, com a sensi da configuração.
   */
  const comSugestao = sugestao.origem === 'teste';
  let outra = comSugestao && (!!d.escolherOutra || (d.sensCampo !== undefined && v(d.sensCampo) !== v(sugestao.sens)));
  const valorInicial = d.escolherOutra
    ? ''
    : !comSugestao
      ? v(d.sensCampo ?? sugestao.sens)
      : outra
        ? v(d.sensCampo!)
        : v(sugestao.sens);
  const dicaSugerida = comSugestao
    ? `Sugerida no seu teste ${sugestao.tipo === 'refino' ? 'preciso' : 'rápido'} de ${dataCurta(sugestao.data!)}.`
    : 'A sensi da sua configuração. Faça o teste de sensibilidade para saber qual usar.';
  const dicaOutra = 'Digite a sensi que você quer testar.';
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
            comSugestao
              ? `<div class="dpi-opcoes testar-opcoes" role="group" aria-label="Escolher a sensi">
                  <button type="button" class="b-sugerida" aria-pressed="${!outra}">Sugerida <strong>${v(sugestao.sens)}</strong></button>
                  <button type="button" class="b-outra" aria-pressed="${outra}">Escolher outra</button>
                </div>`
              : ''
          }
          <input id="t-sens" inputmode="decimal" autocomplete="off" value="${valorInicial}" placeholder="ex.: ${v(cfg.sens)}"
            aria-describedby="e-tsens d-tsens" ${comSugestao && !outra ? 'hidden' : ''} />
          <span class="erro" id="e-tsens" role="alert"></span>
          <span class="dica" id="d-tsens">${esc(outra ? dicaOutra : dicaSugerida)}</span>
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
  const dicaEl = qs<HTMLElement>(el, '#d-tsens');
  const bSugerida = el.querySelector<HTMLButtonElement>('.b-sugerida');
  const bOutra = el.querySelector<HTMLButtonElement>('.b-outra');
  /**
   * O aviso de sensi faltando ou inválida só aparece depois de um clique em "Começar" (antes ele piscava ao sair do
   * campo vazio, por exemplo voltando para "Sugerida"). Depois do clique, some assim que o valor fica bom.
   */
  let tentou = false;
  const ler = (): number | null => {
    const sens = lerNumero(fSens.value);
    const erro = fSens.value.trim()
      ? erroSens(fSens.value, sens, jogo.sensi.min, jogo.sensi.max, jogo.nome)
      : 'Digite uma sensi para testar.';
    fSens.setAttribute('aria-invalid', String(tentou && !!erro));
    erroEl.textContent = tentou ? erro : '';
    return erro ? null : sens;
  };
  fSens.addEventListener('input', ler);
  const escolher = (escolheuOutra: boolean): void => {
    outra = escolheuOutra;
    bSugerida?.setAttribute('aria-pressed', String(!outra));
    bOutra?.setAttribute('aria-pressed', String(outra));
    fSens.hidden = !outra;
    fSens.value = outra ? '' : v(sugestao.sens);
    dicaEl.textContent = outra ? dicaOutra : dicaSugerida;
    tentou = false;
    ler();
    if (outra) fSens.focus();
  };
  bSugerida?.addEventListener('click', () => escolher(false));
  bOutra?.addEventListener('click', () => escolher(true));
  el.querySelector('form')!.addEventListener('submit', (e) => e.preventDefault());
  el.querySelector('.b-cfg')!.addEventListener('click', cb.calibrar);
  bComecar.addEventListener('click', () => {
    tentou = true;
    const sens = ler();
    if (sens === null) {
      fSens.focus();
      return;
    }
    void confirmarInstrucoes('Testar sensi', `${BOLAS_TESTAR} bolas vermelhas com a sensi ${v(sens)}, cerca de 30 segundos`, null, {
      aviso: '<strong>Jogue como numa partida:</strong> rápido, mas sem chutar. No fim aparecem a sua precisão e o seu tempo de reação.',
    }).then((ok) => {
      if (ok) cb.comecar(sens);
    });
  });
  ligarLimpar(el, cb.limpar);
  ler();
  if (d.escolherOutra) fSens.focus();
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
    <div class="hist-rodape" data-total="${h.length}">
      <button type="button" class="btn-perigo b-limpar-testar">Apagar histórico</button>
    </div>
  </section>`;
}

/** Apagar pede confirmação, como o histórico da aba Sensibilidade (antes apagava no primeiro clique). */
function ligarLimpar(el: HTMLElement, limpar: () => void): void {
  const rodape = el.querySelector<HTMLElement>('.hist-testar .hist-rodape');
  if (!rodape) return;
  const total = Number(rodape.dataset.total);
  const antes = rodape.innerHTML;
  const pedir = (): void => {
    rodape.innerHTML = `<p class="hist-aviso" role="alert">Apagar ${total === 1 ? 'o seu teste' : `os ${total} testes`} desta aba?
        Não dá para desfazer. Os testes de sensibilidade ficam.</p>
      <div class="hist-aviso-acoes">
        <button type="button" class="btn-link b-limpar-nao">Cancelar</button>
        <button type="button" class="btn-perigo forte b-limpar-sim">Apagar tudo</button>
      </div>`;
    rodape.querySelector<HTMLButtonElement>('.b-limpar-nao')!.focus();
    rodape.querySelector('.b-limpar-nao')!.addEventListener('click', () => {
      rodape.innerHTML = antes;
      rodape.querySelector('.b-limpar-testar')?.addEventListener('click', pedir);
      rodape.querySelector<HTMLButtonElement>('.b-limpar-testar')?.focus();
    });
    rodape.querySelector('.b-limpar-sim')!.addEventListener('click', () => {
      limpar();
      el.querySelectorAll('.hist-testar').forEach((b) => (b.innerHTML = ''));
      // o botão sumiu com a lista: o foco volta para o botão principal da tela, em vez de cair no fim da página
      el.querySelector<HTMLButtonElement>('.btn-prim')?.focus();
    });
  };
  rodape.querySelector('.b-limpar-testar')!.addEventListener('click', pedir);
}
