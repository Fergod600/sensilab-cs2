/** Tela de configuração: dados do usuário, leitura ao vivo e calibração opcional. */
import { calcCm360, calcEDPI, fatorCalibracao } from '../core/sensitivity';
import { calcProjecao } from '../core/fov';
import type { GameProfile, ModoTela } from '../core/games/types';
import { JOGOS } from '../core/games';
import type { ConfigUsuario } from '../storage/history';
import { ouvirMovimento, soltarPonteiro, travarPonteiro } from '../aim/input';
import { INSTRUCOES_ALVOS } from '../aim/instrucoes';
import { esc, lerNumero, num, qs } from './fmt';
import { reguaLegenda, reguaSvg } from './regua';

interface OpcaoProporcao {
  id: string;
  nome: string;
  modo: ModoTela;
  resolucoes: [number, number][];
}

const PROPORCOES: OpcaoProporcao[] = [
  { id: '16:9', nome: '16:9 nativa', modo: 'nativo', resolucoes: [[1920, 1080], [2560, 1440], [1600, 900], [1280, 720], [3840, 2160]] },
  { id: '16:10', nome: '16:10 nativa', modo: 'nativo', resolucoes: [[1680, 1050], [1920, 1200], [1440, 900], [1280, 800]] },
  { id: '4:3e', nome: '4:3 esticado', modo: 'esticado', resolucoes: [[1280, 960], [1440, 1080], [1024, 768], [1152, 864], [1600, 1200]] },
  { id: '4:3b', nome: '4:3 com bordas pretas', modo: 'bordas', resolucoes: [[1280, 960], [1440, 1080], [1024, 768], [1152, 864], [1600, 1200]] },
  { id: '5:4e', nome: '5:4 esticado', modo: 'esticado', resolucoes: [[1280, 1024]] },
  { id: '5:4b', nome: '5:4 com bordas pretas', modo: 'bordas', resolucoes: [[1280, 1024]] },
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
    <section class="intro">
      <h1>Ache a sensi que combina com a sua mão</h1>
      <p>Informe sua configuração atual do ${esc(jogo.nome)}, faça um teste de mira de 15 segundos com essa mesma sensibilidade
      e receba uma sugestão de ajuste com a explicação do porquê.</p>
    </section>
    <div class="grade-config">
      <form class="painel" novalidate>
        <div class="campos">
          <div class="campo">
            <label for="f-sens">Sensibilidade no jogo</label>
            <input id="f-sens" inputmode="decimal" autocomplete="off" value="${cfg.sens.toFixed(jogo.sensi.casas)}" />
            <span class="dica">O valor de “sensitivity” no ${esc(jogo.nome)}</span>
          </div>
          <div class="campo largo">
            <label id="l-dpi" for="f-dpi">DPI do mouse</label>
            <div class="dpi-opcoes" role="group" aria-labelledby="l-dpi">
              ${DPI_COMUNS.map((d) => `<button type="button" data-dpi="${d}" aria-pressed="${d === cfg.dpi}">${d}</button>`).join('')}
              <button type="button" data-dpi="outro" aria-pressed="${!DPI_COMUNS.includes(cfg.dpi)}">Outro</button>
            </div>
            <input id="f-dpi" inputmode="numeric" autocomplete="off" value="${cfg.dpi}" aria-label="Outro valor de DPI" ${DPI_COMUNS.includes(cfg.dpi) ? 'hidden' : ''} />
            <span class="dica">Use o DPI que está no seu mouse. Ele fica fixo em todos os testes: a app só ajusta a sensibilidade do jogo.</span>
          </div>
          <div class="campo">
            <label for="f-prop">Proporção</label>
            <select id="f-prop">
              ${PROPORCOES.map((p) => `<option value="${p.id}" ${p.id === prop.id ? 'selected' : ''}>${p.nome}</option>`).join('')}
            </select>
          </div>
          <div class="campo">
            <label for="f-res">Resolução no jogo</label>
            <select id="f-res"></select>
          </div>
          <div class="campo largo res-outra" hidden>
            <label for="f-w">Resolução personalizada</label>
            <div class="res-custom">
              <input id="f-w" inputmode="numeric" aria-label="Largura" value="${cfg.largura}" />
              <span>×</span>
              <input id="f-h" inputmode="numeric" aria-label="Altura" value="${cfg.altura}" />
            </div>
          </div>
          <div class="campo largo">
            <label for="f-zoom">Zoom sensitivity ratio (opcional)</label>
            <input id="f-zoom" inputmode="decimal" placeholder="padrão ${num(jogo.zoomRatio?.padrao ?? 1, 1)}" value="${cfg.zoomRatio !== null ? num(cfg.zoomRatio, 2) : ''}" />
            <span class="dica">Só fica registrado; o teste não usa escopo</span>
          </div>
        </div>
        <p class="erro" role="alert"></p>
        <details class="calib">
          <summary>Calibrar o movimento do mouse (opcional)</summary>
          <p class="nota">Alguns navegadores e telas com escala (125%, 150%) podem multiplicar o movimento do mouse.
          A calibração mede isso e corrige o teste.</p>
          <ol>
            <li>Coloque uma régua ao lado do mouse.</li>
            <li>Clique na caixa abaixo e arraste o mouse <strong>10 cm</strong> para a direita, em linha reta.</li>
            <li>Clique de novo para terminar. Pressione Esc para cancelar.</li>
          </ol>
          <div class="calib-alvo" tabindex="0" role="button">Clique aqui para começar a calibração</div>
          <p class="nota calib-res">Fator atual: <strong>${num(cfg.fatorCalibracao, 3)}</strong>
            ${cfg.fatorCalibracao !== 1 ? '<button type="button" class="btn-link calib-reset">voltar para 1</button>' : ''}</p>
        </details>
      </form>
      <div>
        <dl class="leitura">
          <div><dt>eDPI</dt><dd class="v-edpi">—</dd></div>
          <div><dt>cm/360</dt><dd class="v-cm">—</dd></div>
          <div><dt>Campo de visão</dt><dd class="v-fov">—</dd></div>
        </dl>
        <div class="regua"></div>
        ${reguaLegenda(jogo)}
        <p class="nota v-nota"></p>
        ${bloqueio ? `<p class="aviso ruim">${esc(bloqueio)}</p>` : ''}
        <div class="acoes">
          <button type="button" class="btn btn-prim b-iniciar" ${bloqueio ? 'disabled' : ''}>Começar teste de 15 s</button>
          <button type="button" class="btn b-refinar" ${bloqueio ? 'disabled' : ''}>Refinar com comparações</button>
        </div>
        <p class="nota">O teste abre em tela cheia e captura o mouse. Pressione Esc a qualquer momento para sair.
        O refino compara duas sensis por etapa (3 etapas de 2 rodadas de 9 s, cerca de 1 minuto).</p>
        <div class="legenda-alvos">${INSTRUCOES_ALVOS}</div>
      </div>
    </div>`;

  const fSens = qs<HTMLInputElement>(raiz, '#f-sens');
  const fDpi = qs<HTMLInputElement>(raiz, '#f-dpi');
  const fProp = qs<HTMLSelectElement>(raiz, '#f-prop');
  const fRes = qs<HTMLSelectElement>(raiz, '#f-res');
  const fW = qs<HTMLInputElement>(raiz, '#f-w');
  const fH = qs<HTMLInputElement>(raiz, '#f-h');
  const fZoom = qs<HTMLInputElement>(raiz, '#f-zoom');
  const outra = qs<HTMLElement>(raiz, '.res-outra');
  const erro = qs<HTMLElement>(raiz, '.erro');
  const bIniciar = qs<HTMLButtonElement>(raiz, '.b-iniciar');
  const bRefinar = qs<HTMLButtonElement>(raiz, '.b-refinar');

  function preencherResolucoes(): void {
    const atual = `${cfg.largura}x${cfg.altura}`;
    const opcoes = prop.resolucoes.map(([w, h]) => `${w}x${h}`);
    const temAtual = opcoes.includes(atual);
    fRes.innerHTML =
      opcoes.map((o) => `<option value="${o}" ${o === atual ? 'selected' : ''}>${o.replace('x', ' × ')}</option>`).join('') +
      `<option value="outra" ${temAtual ? '' : 'selected'}>Outra…</option>`;
    outra.hidden = temAtual;
  }

  function ler(): { ok: boolean; msg: string } {
    const sens = lerNumero(fSens.value);
    const dpi = lerNumero(fDpi.value);
    let msg = '';
    const sensOk = sens >= jogo.sensi.min && sens <= jogo.sensi.max;
    const dpiOk = Number.isFinite(dpi) && dpi >= 100 && dpi <= 32000;
    fSens.setAttribute('aria-invalid', String(!sensOk));
    fDpi.setAttribute('aria-invalid', String(!dpiOk));
    if (!sensOk) msg = `A sensibilidade precisa estar entre ${num(jogo.sensi.min)} e ${num(jogo.sensi.max)}.`;
    else if (!dpiOk) msg = 'O DPI precisa estar entre 100 e 32000.';
    let w = cfg.largura;
    let h = cfg.altura;
    if (fRes.value === 'outra') {
      w = Math.round(lerNumero(fW.value));
      h = Math.round(lerNumero(fH.value));
      if (!(w >= 320 && h >= 240 && w <= 10000 && h <= 10000)) msg ||= 'Informe uma resolução válida (ex.: 1280 × 960).';
    } else {
      const [a, b] = fRes.value.split('x').map(Number);
      w = a!;
      h = b!;
    }
    const z = fZoom.value.trim() === '' ? null : lerNumero(fZoom.value);
    if (z !== null && !(z > 0 && z <= 5)) msg ||= 'O zoom sensitivity ratio precisa estar entre 0 e 5.';
    if (!msg) {
      cfg = { ...cfg, sens, dpi, largura: w, altura: h, modo: prop.modo, zoomRatio: z };
    }
    return { ok: !msg, msg };
  }

  function atualizar(): void {
    const { ok, msg } = ler();
    erro.textContent = msg;
    bIniciar.disabled = !ok || !!bloqueio;
    bRefinar.disabled = !ok || !!bloqueio;
    if (!ok) return;
    cb.mudou(cfg);
    const cm = calcCm360(cfg.sens, cfg.dpi, jogo.yaw);
    const p = calcProjecao(jogo, { largura: cfg.largura, altura: cfg.altura }, cfg.modo, proporcaoMonitor());
    qs(raiz, '.v-edpi').innerHTML = num(calcEDPI(cfg.dpi, cfg.sens), 0);
    qs(raiz, '.v-cm').innerHTML = `${num(cm, 1)}<small>cm</small>`;
    qs(raiz, '.v-fov').innerHTML = `${num(p.hfov, 0)}°<small>horiz.</small>`;
    qs(raiz, '.regua').innerHTML = reguaSvg(jogo, [{ cm, rotulo: 'Você', tipo: 'atual' }]);
    const nota = qs(raiz, '.v-nota');
    if (cfg.modo === 'esticado') {
      nota.innerHTML = `<strong>Esticado:</strong> a rotação real (cm/360) é a mesma de qualquer resolução, mas a imagem é esticada
        para os lados, então o movimento horizontal <em>parece</em> ${num(p.fatorPercepcaoHorizontal, 2)}× mais rápido. O teste reproduz isso.`;
    } else if (cfg.modo === 'bordas') {
      nota.innerHTML = '<strong>Com bordas:</strong> mesma imagem de 90° do 4:3, sem esticar. O teste mostra barras pretas nas laterais.';
    } else {
      nota.innerHTML = 'A resolução não muda a sensibilidade real: o mesmo cm/360 vale para qualquer resolução.';
    }
  }

  fProp.addEventListener('change', () => {
    prop = PROPORCOES.find((p) => p.id === fProp.value) ?? PROPORCOES[0]!;
    const [w, h] = prop.resolucoes[0]!;
    cfg = { ...cfg, largura: w, altura: h, modo: prop.modo };
    fW.value = String(w);
    fH.value = String(h);
    preencherResolucoes();
    atualizar();
  });
  fRes.addEventListener('change', () => {
    outra.hidden = fRes.value !== 'outra';
    atualizar();
  });
  for (const el of [fSens, fDpi, fW, fH, fZoom]) el.addEventListener('input', atualizar);

  const botoesDpi = Array.from(raiz.querySelectorAll<HTMLButtonElement>('.dpi-opcoes button'));
  const marcarDpi = (): void => {
    const v = lerNumero(fDpi.value);
    const outro = fDpi.hidden ? false : true;
    for (const b of botoesDpi) {
      const d = b.dataset.dpi;
      b.setAttribute('aria-pressed', String(d === 'outro' ? outro : !outro && Number(d) === v));
    }
  };
  for (const b of botoesDpi) {
    b.addEventListener('click', () => {
      if (b.dataset.dpi === 'outro') {
        fDpi.hidden = false;
        fDpi.focus();
        fDpi.select();
      } else {
        fDpi.hidden = true;
        fDpi.value = b.dataset.dpi!;
        atualizar();
      }
      marcarDpi();
    });
  }
  raiz.querySelector('form')!.addEventListener('submit', (e) => e.preventDefault());

  bIniciar.addEventListener('click', () => {
    if (ler().ok) cb.iniciar(cfg, jogo);
  });
  bRefinar.addEventListener('click', () => {
    if (ler().ok) cb.refinar(cfg, jogo);
  });

  configurarCalibracao(raiz, () => cfg, (f) => {
    cfg = { ...cfg, fatorCalibracao: f };
    cb.mudou(cfg);
  });

  preencherResolucoes();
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
    res.innerHTML = `Fator atual: <strong>${num(f, 3)}</strong> ${extra}
      ${f !== 1 ? '<button type="button" class="btn-link calib-reset">voltar para 1</button>' : ''}`;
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
      caixa.textContent = `Recebemos ${Math.round(total)} counts. Clique para medir de novo.`;
      const aviso =
        f < 0.8 || f > 1.25
          ? `(diferença grande: confira o DPI informado; a escala de tela é ${num(window.devicePixelRatio, 2)}×)`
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
