/** Tela de configuração: sensi, DPI, formato da tela e calibração opcional. */
import { fatorCalibracao } from '../core/sensitivity';
import type { GameProfile, ModoTela } from '../core/games/types';
import { JOGOS } from '../core/games';
import type { ConfigUsuario } from '../storage/history';
import { ouvirMovimento, soltarPonteiro, travarPonteiro } from '../aim/input';
import { confirmarInstrucoes } from './instrucoes';
import { esc, lerNumero, qs } from './fmt';

interface OpcaoProporcao {
  id: string;
  nome: string;
  modo: ModoTela;
  resolucoes: [number, number][];
}

const PROPORCOES: OpcaoProporcao[] = [
  { id: '16:9', nome: '16:9 (padrão)', modo: 'nativo', resolucoes: [[1920, 1080], [2560, 1440], [1600, 900], [1280, 720], [3840, 2160]] },
  { id: '16:10', nome: '16:10', modo: 'nativo', resolucoes: [[1680, 1050], [1920, 1200], [1440, 900], [1280, 800]] },
  { id: '4:3e', nome: '4:3 esticado', modo: 'esticado', resolucoes: [[1280, 960], [1440, 1080], [1024, 768], [1152, 864], [1600, 1200]] },
  { id: '4:3b', nome: '4:3 com barras pretas', modo: 'bordas', resolucoes: [[1280, 960], [1440, 1080], [1024, 768], [1152, 864], [1600, 1200]] },
  { id: '5:4e', nome: '5:4 esticado', modo: 'esticado', resolucoes: [[1280, 1024]] },
  { id: '5:4b', nome: '5:4 com barras pretas', modo: 'bordas', resolucoes: [[1280, 1024]] },
];

export const CONFIG_PADRAO: ConfigUsuario = {
  jogoId: 'cs2',
  sens: 1.25,
  dpi: 800,
  largura: 1920,
  altura: 1080,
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

export function telaConfig(
  raiz: HTMLElement,
  inicial: ConfigUsuario,
  cb: CallbacksConfig,
  bloqueio: string | null,
): void {
  let cfg: ConfigUsuario = { ...inicial };
  const jogo = JOGOS.find((j) => j.id === cfg.jogoId) ?? JOGOS[0]!;
  let prop = proporcaoDe(cfg);

  raiz.innerHTML = `
    <div class="coluna">
      <section class="intro">
        <h1>Ache sua sensi ideal</h1>
        <p>Faça um teste de mira rápido e descubra qual sensibilidade colocar no ${esc(jogo.nome)}.</p>
      </section>
      <form class="painel" novalidate>
        <div class="campo">
          <label for="f-sens">Sua sensi atual</label>
          <input id="f-sens" inputmode="decimal" autocomplete="off" value="${cfg.sens.toFixed(jogo.sensi.casas)}" />
        </div>
        <div class="campo">
          <label id="l-dpi" for="f-dpi">DPI do mouse</label>
          <div class="dpi-opcoes" role="group" aria-labelledby="l-dpi">
            ${DPI_COMUNS.map((d) => `<button type="button" data-dpi="${d}" aria-pressed="${d === cfg.dpi}">${d}</button>`).join('')}
            <button type="button" data-dpi="outro" aria-pressed="${!DPI_COMUNS.includes(cfg.dpi)}">Outro</button>
          </div>
          <input id="f-dpi" inputmode="numeric" autocomplete="off" value="${cfg.dpi}" aria-label="Outro valor de DPI" ${DPI_COMUNS.includes(cfg.dpi) ? 'hidden' : ''} />
          <span class="dica">Não muda durante o teste. Só a sensi é ajustada.</span>
        </div>
        <div class="campo">
          <label for="f-prop">Tela no jogo</label>
          <select id="f-prop">
            ${PROPORCOES.map((p) => `<option value="${p.id}" ${p.id === prop.id ? 'selected' : ''}>${p.nome}</option>`).join('')}
          </select>
        </div>
        <p class="erro" role="alert"></p>
        ${bloqueio ? `<p class="aviso ruim">${esc(bloqueio)}</p>` : ''}
        <div class="acoes acoes-col">
          <button type="button" class="btn btn-prim b-iniciar" ${bloqueio ? 'disabled' : ''}>Teste rápido <span>15 s</span></button>
          <button type="button" class="btn b-refinar" ${bloqueio ? 'disabled' : ''}>Teste preciso <span>1 min</span></button>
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
  const erro = qs<HTMLElement>(raiz, '.erro');
  const bIniciar = qs<HTMLButtonElement>(raiz, '.b-iniciar');
  const bRefinar = qs<HTMLButtonElement>(raiz, '.b-refinar');

  function ler(): { ok: boolean; msg: string } {
    const sens = lerNumero(fSens.value);
    const dpi = lerNumero(fDpi.value);
    let msg = '';
    const sensOk = sens >= jogo.sensi.min && sens <= jogo.sensi.max;
    const dpiOk = Number.isFinite(dpi) && dpi >= 100 && dpi <= 32000;
    fSens.setAttribute('aria-invalid', String(!sensOk));
    fDpi.setAttribute('aria-invalid', String(!dpiOk));
    if (!sensOk) msg = `Digite uma sensi entre ${jogo.sensi.min} e ${jogo.sensi.max}.`;
    else if (!dpiOk) msg = 'Digite um DPI entre 100 e 32000.';
    if (!msg) cfg = { ...cfg, sens, dpi };
    return { ok: !msg, msg };
  }

  function atualizar(): void {
    const { ok, msg } = ler();
    erro.textContent = msg;
    bIniciar.disabled = !ok || !!bloqueio;
    bRefinar.disabled = !ok || !!bloqueio;
    if (ok) cb.mudou(cfg);
  }

  fProp.addEventListener('change', () => {
    prop = PROPORCOES.find((p) => p.id === fProp.value) ?? PROPORCOES[0]!;
    // a resolução só define o formato da imagem no teste; usa a mais comum do formato
    const [w, h] = prop.resolucoes[0]!;
    cfg = { ...cfg, largura: w, altura: h, modo: prop.modo };
    atualizar();
  });
  for (const el of [fSens, fDpi]) el.addEventListener('input', atualizar);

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
    if (!ler().ok) return;
    void confirmarInstrucoes('Teste rápido', '15 segundos').then((ok) => {
      if (ok) cb.iniciar(cfg, jogo);
    });
  });
  bRefinar.addEventListener('click', () => {
    if (!ler().ok) return;
    void confirmarInstrucoes('Teste preciso', '6 rodadas curtas, cerca de 1 minuto').then((ok) => {
      if (ok) cb.refinar(cfg, jogo);
    });
  });

  configurarCalibracao(raiz, () => cfg, (f) => {
    cfg = { ...cfg, fatorCalibracao: f };
    cb.mudou(cfg);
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
