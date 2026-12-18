/** Tela de configuração: sensi, DPI, formato da tela e calibração opcional. */
import { fatorCalibracao } from '../core/sensitivity';
import type { GameProfile, ModoTela } from '../core/games/types';
import { jogoPorId } from '../core/games';
import type { ConfigUsuario } from '../storage/history';
import { ouvirMovimento, soltarPonteiro, travarPonteiro } from '../aim/input';
import { DURACAO_PRECISO, MINUTOS_PRECISO, confirmarPreciso, confirmarRapido } from './preciso';
import { esc, lerNumero, qs } from './fmt';
import { erroDpi, erroSens, zoomParaAvisar } from './config-regras';

interface OpcaoProporcao {
  id: string;
  nome: string;
  modo: ModoTela;
  /** da maior para a menor (é a ordem da lista na tela) */
  resolucoes: [number, number][];
  /** a mais usada no formato: escolhida quando a do monitor não cabe nele */
  padrao: [number, number];
}

const R_4_3: [number, number][] = [[1600, 1200], [1440, 1080], [1280, 960], [1152, 864], [1024, 768]];

const PROPORCOES: OpcaoProporcao[] = [
  { id: '16:9', nome: '16:9 (padrão)', modo: 'nativo', padrao: [1920, 1080], resolucoes: [[3840, 2160], [2560, 1440], [1920, 1080], [1600, 900], [1366, 768], [1280, 720]] },
  { id: '16:10', nome: '16:10', modo: 'nativo', padrao: [1920, 1200], resolucoes: [[2560, 1600], [1920, 1200], [1680, 1050], [1440, 900], [1280, 800]] },
  { id: '4:3e', nome: '4:3 esticado', modo: 'esticado', padrao: [1280, 960], resolucoes: R_4_3 },
  { id: '4:3b', nome: '4:3 com barras pretas', modo: 'bordas', padrao: [1280, 960], resolucoes: R_4_3 },
  { id: '5:4e', nome: '5:4 esticado', modo: 'esticado', padrao: [1280, 1024], resolucoes: [[1280, 1024]] },
  { id: '5:4b', nome: '5:4 com barras pretas', modo: 'bordas', padrao: [1280, 1024], resolucoes: [[1280, 1024]] },
];

/** Resoluções da maior para a menor (largura, depois altura). */
export function ordemDecrescente(lista: readonly [number, number][]): [number, number][] {
  return [...lista].sort((a, b) => b[0] - a[0] || b[1] - a[1]);
}

/** Resolução real do monitor (pixels físicos: considera o zoom do Windows). */
export function resolucaoMonitor(): [number, number] {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round((window.screen?.width || window.innerWidth) * dpr);
  const h = Math.round((window.screen?.height || window.innerHeight) * dpr);
  return [w, h];
}

const mesmaProporcao = (a: [number, number], b: [number, number]): boolean => Math.abs(a[0] / a[1] - b[0] / b[1]) < 0.01;

/** Resolução inicial: a do monitor, se for 16:9 ou 16:10; senão 1920×1080. */
function resolucaoInicial(): [number, number] {
  const m = resolucaoMonitor();
  const ok = PROPORCOES.slice(0, 2).some((p) => p.resolucoes.some((r) => mesmaProporcao(r, m)));
  return ok ? m : [1920, 1080];
}

const [larguraInicial, alturaInicial] = resolucaoInicial();

export const CONFIG_PADRAO: ConfigUsuario = {
  jogoId: 'cs2',
  sens: 1.25,
  dpi: 800,
  largura: larguraInicial,
  altura: alturaInicial,
  modo: 'nativo',
  zoomRatio: null,
  fatorCalibracao: 1,
};

function proporcaoDe(c: ConfigUsuario): OpcaoProporcao {
  const r = c.largura / c.altura;
  const achada = PROPORCOES.find(
    (p) => p.modo === c.modo && p.resolucoes.some(([w, h]) => Math.abs(w / h - r) < 0.01),
  );
  return achada ?? PROPORCOES[0]!;
}

export function proporcaoMonitor(): number {
  const w = window.screen?.width || window.innerWidth;
  const h = window.screen?.height || window.innerHeight;
  return w / h;
}

/** Valores de DPI mais usados, mostrados como botões. */
export const DPI_COMUNS: readonly number[] = [400, 800, 1200, 1600];

export interface CallbacksConfig {
  iniciar: (c: ConfigUsuario, jogo: GameProfile) => void;
  refinar: (c: ConfigUsuario, jogo: GameProfile) => void;
  mudou: (c: ConfigUsuario) => void;
}

/** A sensi salva de outro jogo (`sensDe`, no jogo `de`) e a equivalente no jogo aberto, com o mesmo cm/360. */
export interface ConversaoSensi {
  de: GameProfile;
  sensDe: number;
  sens: number;
}

export function telaConfig(
  raiz: HTMLElement,
  inicial: ConfigUsuario,
  cb: CallbacksConfig,
  bloqueio: string | null,
  /** false na primeira visita: o campo da sensi começa vazio, para ninguém testar com o valor de exemplo */
  sensConhecida = true,
  /** na 1ª visita a este jogo, a sensi já salva de outro jogo convertida para este (dica com botão "Usar") */
  conversao: ConversaoSensi | null = null,
): void {
  let cfg: ConfigUsuario = { ...inicial };
  const jogo = jogoPorId(cfg.jogoId);
  let prop = proporcaoDe(cfg);

  raiz.innerHTML = `
    <div class="coluna">
      <section class="intro">
        <h1>Ache sua sensi ideal</h1>
        <p>Faça um teste de mira de ${MINUTOS_PRECISO} minutos e descubra qual sensibilidade colocar no ${esc(jogo.nome)}.</p>
      </section>
      <form class="painel" novalidate>
        ${bloqueio ? `<p class="aviso ruim aviso-topo">${esc(bloqueio)}</p>` : ''}
        <div class="campo">
          <label for="f-sens">Sua sensi atual</label>
          <input id="f-sens" inputmode="decimal" autocomplete="off" value="${sensConhecida ? cfg.sens.toFixed(jogo.sensi.casas) : ''}" placeholder="ex.: ${jogo.sensi.padrao.toFixed(jogo.sensi.casas)}" aria-describedby="e-sens d-sens" />
          <span class="erro" id="e-sens" role="alert"></span>
          ${
            conversao
              ? `<p class="dica conversao">Sua sensi do ${esc(conversao.de.nomeCurto)} (${conversao.sensDe.toFixed(conversao.de.sensi.casas)}) equivale a <strong>${conversao.sens.toFixed(jogo.sensi.casas)}</strong> no ${esc(jogo.nomeCurto)}. <button type="button" class="btn-link b-usar-conv">Usar ${conversao.sens.toFixed(jogo.sensi.casas)}</button></p>`
              : ''
          }
          <span class="dica" id="d-sens">No ${esc(jogo.nomeCurto)}: ${esc(jogo.ondeAjustar)}${jogo.comando ? `, ou digite <code>${esc(jogo.comando)}</code> no console` : ''}.</span>
        </div>
        <div class="campo">
          <label id="l-dpi" for="f-dpi">DPI do mouse</label>
          <div class="dpi-opcoes" role="group" aria-labelledby="l-dpi">
            ${DPI_COMUNS.map((d) => `<button type="button" data-dpi="${d}" aria-pressed="${d === cfg.dpi}">${d}</button>`).join('')}
            <button type="button" data-dpi="outro" aria-pressed="${!DPI_COMUNS.includes(cfg.dpi)}">Outro</button>
          </div>
          <input id="f-dpi" inputmode="numeric" autocomplete="off" value="${cfg.dpi}" aria-label="Outro valor de DPI" aria-describedby="e-dpi d-dpi" ${DPI_COMUNS.includes(cfg.dpi) ? 'hidden' : ''} />
          <span class="erro" id="e-dpi" role="alert"></span>
          <span class="dica" id="d-dpi">Veja no programa do mouse (G HUB, Synapse…). Na dúvida, 800 é o mais comum.</span>
        </div>
        <div class="campo">
          <span class="rotulo-campo" id="l-tela">Tela no jogo</span>
          <div class="linha-2" role="group" aria-labelledby="l-tela">
            <select id="f-prop" aria-label="Formato">
              ${PROPORCOES.map((p) => `<option value="${p.id}" ${p.id === prop.id ? 'selected' : ''}>${p.nome}</option>`).join('')}
            </select>
            <select id="f-res" aria-label="Resolução" aria-describedby="d-tela"></select>
          </div>
          <span class="dica" id="d-tela">A resolução configurada no ${esc(jogo.nome)}, não a do Windows.</span>
        </div>
        <div class="aviso aviso-zoom" hidden>
          <p class="aviso-zoom-txt"></p>
          <button type="button" class="btn-link b-calibrar-ja">Calibrar agora</button>
        </div>
        <div class="acoes acoes-col">
          <button type="button" class="btn btn-prim b-refinar" ${bloqueio ? 'disabled' : ''}>Teste preciso <span><em class="selo">Recomendado</em> ${DURACAO_PRECISO}</span></button>
          <button type="button" class="btn b-iniciar" ${bloqueio ? 'disabled' : ''}>Teste rápido <span>~20 s</span></button>
          <p class="dica escolha-teste"><strong>Preciso:</strong> compara sensis nos mesmos alvos, em 14 rodadas, e crava a sua. <strong>Rápido:</strong> 20 alvos e uma primeira estimativa.</p>
        </div>
      </form>
      <details class="calib">
        <summary>O mouse ficou rápido ou lento demais no teste?</summary>
        <p class="nota">Em algumas telas com zoom do Windows (125%, 150%) o navegador muda a velocidade do mouse. Calibre uma vez:</p>
        <ol>
          <li>Coloque uma régua ao lado do mouse.</li>
          <li>Clique na caixa abaixo e arraste o mouse <strong>10 cm</strong> para a direita.</li>
          <li>Clique de novo para terminar.</li>
        </ol>
        <div class="calib-alvo" tabindex="0" role="button">Clique aqui para calibrar</div>
        <p class="nota calib-res"></p>
      </details>
    </div>`;

  const fSens = qs<HTMLInputElement>(raiz, '#f-sens');
  const fDpi = qs<HTMLInputElement>(raiz, '#f-dpi');
  const fProp = qs<HTMLSelectElement>(raiz, '#f-prop');
  const fRes = qs<HTMLSelectElement>(raiz, '#f-res');
  const monitor = resolucaoMonitor();

  /**
   * Lista de resoluções do formato, da maior para a menor; inclui a do monitor (sem destacar) quando tem a mesma
   * proporção. Se a preferida não estiver na lista, fica a mais usada do formato (não a primeira da lista).
   */
  function preencherResolucoes(preferida: [number, number]): void {
    let lista = [...prop.resolucoes];
    if (mesmaProporcao(monitor, lista[0]!) && !lista.some((r) => r[0] === monitor[0] && r[1] === monitor[1])) {
      lista.push(monitor);
    }
    lista = ordemDecrescente(lista);
    const escolhida = lista.find((r) => r[0] === preferida[0] && r[1] === preferida[1]) ?? prop.padrao;
    fRes.innerHTML = lista
      .map(([w, h]) => {
        const sel = w === escolhida[0] && h === escolhida[1];
        return `<option value="${w}x${h}" ${sel ? 'selected' : ''}>${w} × ${h}</option>`;
      })
      .join('');
    cfg = { ...cfg, largura: escolhida[0], altura: escolhida[1], modo: prop.modo };
  }
  const erroSensEl = qs<HTMLElement>(raiz, '#e-sens');
  const erroDpiEl = qs<HTMLElement>(raiz, '#e-dpi');
  /**
   * Os erros só aparecem depois de um clique num botão de teste (antes piscavam ao sair de um campo vazio, por
   * exemplo indo escolher o DPI). Depois do clique, somem assim que o valor fica bom. Os botões ficam sempre
   * clicáveis: apagados, não diziam o que faltava.
   */
  let tentou = false;
  const bIniciar = qs<HTMLButtonElement>(raiz, '.b-iniciar');
  const bRefinar = qs<HTMLButtonElement>(raiz, '.b-refinar');

  function ler(): { ok: boolean } {
    const sens = lerNumero(fSens.value);
    const dpi = lerNumero(fDpi.value);
    const eSens = erroSens(fSens.value, sens, jogo.sensi.min, jogo.sensi.max, jogo.nome);
    const eDpi = erroDpi(fDpi.value, dpi);
    const mostrar = (campo: HTMLInputElement, el: HTMLElement, msg: string, visivel: boolean): void => {
      campo.setAttribute('aria-invalid', String(visivel && !!msg));
      el.textContent = visivel ? msg : '';
    };
    mostrar(fSens, erroSensEl, eSens, tentou);
    mostrar(fDpi, erroDpiEl, eDpi, tentou);
    const ok = !eSens && !eDpi;
    if (ok) cfg = { ...cfg, sens, dpi };
    return { ok };
  }

  function atualizar(): void {
    const { ok } = ler();
    if (ok) cb.mudou(cfg);
  }

  fProp.addEventListener('change', () => {
    prop = PROPORCOES.find((p) => p.id === fProp.value) ?? PROPORCOES[0]!;
    // ao trocar de formato, prefere a resolução do monitor (se couber no formato)
    preencherResolucoes(monitor);
    atualizar();
  });
  fRes.addEventListener('change', () => {
    const [w, h] = fRes.value.split('x').map(Number);
    cfg = { ...cfg, largura: w!, altura: h! };
    atualizar();
  });
  preencherResolucoes([cfg.largura, cfg.altura]);
  for (const el of [fSens, fDpi]) el.addEventListener('input', atualizar);
  if (conversao) qs<HTMLButtonElement>(raiz, '.b-usar-conv').addEventListener('click', () => {
    fSens.value = conversao.sens.toFixed(jogo.sensi.casas);
    atualizar();
    raiz.querySelector('.conversao')?.remove();
    fSens.focus();
  });
  /** clique num botão de teste: mostra o que falta e leva o foco ao primeiro campo com problema */
  const conferir = (): boolean => {
    tentou = true;
    if (ler().ok) return true;
    (fSens.getAttribute('aria-invalid') === 'true' ? fSens : fDpi).focus();
    return false;
  };

  const botoesDpi = Array.from(raiz.querySelectorAll<HTMLButtonElement>('.dpi-opcoes button'));
  for (const b of botoesDpi) {
    b.addEventListener('click', () => {
      const outro = b.dataset.dpi === 'outro';
      fDpi.hidden = !outro;
      if (outro) {
        fDpi.focus();
        fDpi.select();
      } else {
        fDpi.value = b.dataset.dpi!;
        atualizar();
      }
      for (const x of botoesDpi) x.setAttribute('aria-pressed', String(x === b));
    });
  }
  raiz.querySelector('form')!.addEventListener('submit', (e) => e.preventDefault());

  bIniciar.addEventListener('click', () => {
    if (!conferir()) return;
    void confirmarRapido().then((ok) => {
      if (ok) cb.iniciar(cfg, jogo);
    });
  });
  bRefinar.addEventListener('click', () => {
    if (!conferir()) return;
    void confirmarPreciso().then((ok) => {
      if (ok) cb.refinar(cfg, jogo);
    });
  });

  const avisoZoom = qs<HTMLElement>(raiz, '.aviso-zoom');
  const detalhesCalib = qs<HTMLDetailsElement>(raiz, 'details.calib');
  function mostrarAvisoZoom(): void {
    const pct = zoomParaAvisar(window.devicePixelRatio || 1, /Windows/.test(navigator.userAgent), cfg.fatorCalibracao);
    avisoZoom.hidden = pct === null;
    if (pct !== null) {
      qs<HTMLElement>(avisoZoom, '.aviso-zoom-txt').textContent =
        `Sua tela está com zoom de ${pct}%. Com zoom, o navegador pode mudar a velocidade do mouse no teste. ` +
        'Calibre uma vez antes de começar (leva uns 10 segundos).';
    }
  }
  qs<HTMLButtonElement>(avisoZoom, '.b-calibrar-ja').addEventListener('click', () => {
    detalhesCalib.open = true;
    detalhesCalib.scrollIntoView({ behavior: 'smooth', block: 'start' });
    qs<HTMLElement>(detalhesCalib, '.calib-alvo').focus({ preventScroll: true });
  });
  mostrarAvisoZoom();

  configurarCalibracao(raiz, () => cfg, (f) => {
    cfg = { ...cfg, fatorCalibracao: f };
    // com a sensi ainda vazia (1ª visita) não salva: senão a próxima visita mostraria o valor de exemplo como se
    // fosse o dela. O fator fica em `cfg` e é salvo junto quando a sensi for digitada.
    if (ler().ok) cb.mudou(cfg);
    mostrarAvisoZoom();
  });

  atualizar();
}

function configurarCalibracao(
  raiz: HTMLElement,
  getCfg: () => ConfigUsuario,
  setFator: (f: number) => void,
): void {
  const caixa = qs<HTMLElement>(raiz, '.calib-alvo');
  const res = qs<HTMLElement>(raiz, '.calib-res');
  let medindo = false;
  let soma = 0;
  let parar: (() => void) | null = null;

  const mostrarFator = (f: number, extra = ''): void => {
    res.innerHTML = f === 1 ? extra : `Calibração salva. ${extra}<button type="button" class="btn-link calib-reset">Desfazer</button>`;
    res.querySelector('.calib-reset')?.addEventListener('click', () => {
      setFator(1);
      mostrarFator(1);
    });
  };
  mostrarFator(getCfg().fatorCalibracao);

  const terminar = (): void => {
    medindo = false;
    parar?.();
    parar = null;
    caixa.classList.remove('ativo');
    document.removeEventListener('pointerlockchange', onLock);
    soltarPonteiro();
  };
  const onLock = (): void => {
    if (!document.pointerLockElement && medindo) {
      terminar();
      caixa.textContent = 'Calibração cancelada. Clique para tentar de novo.';
    }
  };

  const iniciar = async (): Promise<void> => {
    if (medindo) {
      // segundo clique: termina e calcula
      const total = Math.abs(soma);
      terminar();
      if (total < 50) {
        caixa.textContent = 'Movimento muito pequeno. Clique para tentar de novo.';
        return;
      }
      const f = fatorCalibracao(10, getCfg().dpi, total);
      setFator(f);
      caixa.textContent = 'Pronto. Clique para calibrar de novo.';
      const aviso =
        f < 0.8 || f > 1.25
          ? 'A diferença foi grande: confira se o DPI escolhido é o do seu mouse.'
          : '';
      mostrarFator(f, aviso);
      return;
    }
    try {
      await travarPonteiro(caixa);
    } catch {
      caixa.textContent = 'O navegador não permitiu capturar o mouse. Clique de novo.';
      return;
    }
    medindo = true;
    soma = 0;
    caixa.classList.add('ativo');
    caixa.textContent = 'Medindo… arraste 10 cm para a direita e clique.';
    document.addEventListener('pointerlockchange', onLock);
    parar = ouvirMovimento((dx) => {
      soma += dx;
    });
  };
  caixa.addEventListener('click', () => void iniciar());
  caixa.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      void iniciar();
    }
  });
}
