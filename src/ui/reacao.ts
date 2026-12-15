/**
 * Aba "Tempo de reação": círculos vermelhos em posições aleatórias. Cada alvo some ao ser clicado e o próximo
 * aparece depois de uma espera aleatória. Mede a reação (início do movimento) e o tempo até o clique,
 * e compara com as referências publicadas (REFERENCIAS).
 */
import {
  CONFIG_REACAO,
  REFERENCIAS,
  criarRng,
  detectarReacao,
  resumir,
  sortearAtraso,
  sortearPosicao,
  type Movimento,
  type Ponto,
  type ResumoReacao,
  type Tentativa,
} from '../reaction/reacao';
import {
  adicionarHistoricoReacao,
  lerHistoricoReacao,
  limparHistoricoReacao,
  type ItemReacao,
} from '../storage/history';
import { tocarAcerto } from '../aim/som';
import { ligarAtalhos } from './atalhos';
import { esc } from './fmt';

const MOTIVOS: Record<string, string> = {
  antecipou: 'você se mexeu antes de ver a bola',
  'sem-movimento': 'não deu para medir',
};

export function telaReacao(el: HTMLElement, sinal: AbortSignal, bloqueio: string | null, aviso?: string): void {
  el.innerHTML = `
    <section class="intro coluna">
      <h1>Tempo de reação</h1>
      <p>Clique nas bolas vermelhas o mais rápido que puder. São ${CONFIG_REACAO.totalAlvos} bolas, cerca de 30 segundos.</p>
    </section>
    ${aviso ? `<p class="aviso coluna" role="status">${esc(aviso)}</p>` : ''}
    ${
      bloqueio
        ? `<p class="aviso ruim coluna">${esc(bloqueio)}</p>`
        : `<div class="arena" tabindex="-1">
            <div class="arena-inicio">
              <button type="button" class="btn btn-prim b-comecar">Começar</button>
              <p>Pode mexer o mouse à vontade enquanto espera.</p>
            </div>
          </div>`
    }
    <p class="nota-media">Mede quando o seu mouse começa a ir até a bola.</p>
    <div class="coluna hist-reacao">${tabelaHistorico(lerHistoricoReacao())}</div>`;
  ligarHistorico(el);
  if (bloqueio) return;
  el.querySelector('.b-comecar')!.addEventListener(
    'click',
    () => rodar(el, el.querySelector<HTMLElement>('.arena')!, sinal, bloqueio),
    { signal: sinal },
  );
}

function rodar(el: HTMLElement, arena: HTMLElement, sinal: AbortSignal, bloqueio: string | null): void {
  const cfg = CONFIG_REACAO;
  const rng = criarRng(Math.floor(Math.random() * 2 ** 32));
  arena.innerHTML = `
    <div class="arena-hud"><span class="hud-n">1 de ${cfg.totalAlvos}</span><span class="hud-msg" role="status"></span><span class="hud-esc">Esc para sair</span></div>
    <div class="hud-barra" aria-hidden="true"><span style="width:0%"></span></div>
    <div class="alvo-reacao" hidden></div>`;
  arena.classList.add('rodando');
  // a arena inteira na tela antes da 1ª bola (a espera mínima é 0,4 s)
  arena.scrollIntoView({ block: 'center', behavior: 'instant' });
  arena.focus({ preventScroll: true });
  const alvoEl = arena.querySelector<HTMLElement>('.alvo-reacao')!;
  const hudN = arena.querySelector<HTMLElement>('.hud-n')!;
  const hudMsg = arena.querySelector<HTMLElement>('.hud-msg')!;
  const hudBarra = arena.querySelector<HTMLElement>('.hud-barra span')!;
  let erroTimer = 0;
  alvoEl.style.width = alvoEl.style.height = `${cfg.raioPx * 2}px`;

  // AbortController próprio da rodada (também cai se a aba for trocada)
  const ctrl = new AbortController();
  const fim = (): void => ctrl.abort();
  sinal.addEventListener('abort', fim, { once: true });
  const sig = ctrl.signal;

  const tentativas: Tentativa[] = [];
  let antecipacoes = 0;
  let estado: 'espera' | 'alvo' = 'espera';
  let timer = 0;
  let atrasoAtual = 0;
  let alvo: Ponto | null = null;
  let anterior: Ponto | null = null;
  let tAparece = 0;
  let movimentos: Movimento[] = [];
  let cliquesFora = 0;
  let msgTimer = 0;

  sig.addEventListener('abort', () => {
    clearTimeout(timer);
    clearTimeout(msgTimer);
    clearTimeout(erroTimer);
  });

  const mensagem = (txt: string): void => {
    hudMsg.textContent = txt;
    clearTimeout(msgTimer);
    msgTimer = window.setTimeout(() => (hudMsg.textContent = ''), 1200);
  };

  const agendar = (): void => {
    estado = 'espera';
    atrasoAtual = sortearAtraso(rng);
    clearTimeout(timer);
    timer = window.setTimeout(mostrar, atrasoAtual);
  };

  const mostrar = (): void => {
    const r = arena.getBoundingClientRect();
    alvo = sortearPosicao(rng, r.width, r.height, anterior);
    alvoEl.style.left = `${alvo.x}px`;
    alvoEl.style.top = `${alvo.y}px`;
    alvoEl.hidden = false;
    estado = 'alvo';
    // guarda só o rastro recente (inclui a posição de antes do alvo aparecer, usada como referência)
    const agora = performance.now();
    movimentos = movimentos.filter((m, i) => m.t >= agora - 200 || i === movimentos.length - 1);
    cliquesFora = 0;
    tAparece = performance.now();
    // o alvo fica visível no próximo quadro: usa o horário desse quadro
    requestAnimationFrame((ts) => {
      if (estado === 'alvo') tAparece = ts;
    });
  };

  window.addEventListener(
    'pointermove',
    (e) => {
      const lista = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
      const eventos = lista.length ? lista : [e];
      const caixa = arena.getBoundingClientRect();
      for (const ev of eventos) {
        movimentos.push({ t: ev.timeStamp, x: ev.clientX - caixa.left, y: ev.clientY - caixa.top });
      }
    },
    { signal: sig },
  );

  arena.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      if (estado === 'espera') {
        antecipacoes++;
        mensagem('Cedo demais: espere a bola aparecer');
        agendar();
        return;
      }
      if (!alvo) return;
      const caixa = arena.getBoundingClientRect();
      const d = Math.hypot(e.clientX - caixa.left - alvo.x, e.clientY - caixa.top - alvo.y);
      if (d > cfg.raioPx) {
        cliquesFora++;
        mensagem('Fora da bola');
        arena.classList.add('errou');
        clearTimeout(erroTimer);
        erroTimer = window.setTimeout(() => arena.classList.remove('errou'), 180);
        return;
      }
      const r = detectarReacao(movimentos, tAparece, alvo, e.timeStamp, cfg.velMinPx);
      tentativas.push({
        indice: tentativas.length,
        x: alvo.x,
        y: alvo.y,
        atrasoMs: atrasoAtual,
        reacaoMs: r.reacaoMs,
        motivoSemReacao: r.motivo,
        cliqueMs: e.timeStamp - tAparece,
        cliquesFora,
      });
      alvoEl.hidden = true;
      tocarAcerto();
      anterior = alvo;
      alvo = null;
      if (tentativas.length >= cfg.totalAlvos) {
        ctrl.abort();
        concluir(el, sinal, bloqueio, tentativas, antecipacoes);
        return;
      }
      hudN.textContent = `${tentativas.length + 1} de ${cfg.totalAlvos}`;
      hudBarra.style.width = `${(tentativas.length / cfg.totalAlvos) * 100}%`;
      agendar();
    },
    { signal: sig },
  );

  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape') return;
      ctrl.abort();
      telaReacao(el, sinal, bloqueio, 'Teste cancelado. Nenhum dado foi salvo.');
    },
    { signal: sig },
  );

  agendar();
}

function concluir(
  el: HTMLElement,
  sinal: AbortSignal,
  bloqueio: string | null,
  tentativas: Tentativa[],
  antecipacoes: number,
): void {
  const r = resumir(tentativas, antecipacoes);
  const anteriores = lerHistoricoReacao();
  adicionarHistoricoReacao({
    alvos: tentativas.length,
    medianaReacao: r.reacao?.mediana ?? null,
    mediaReacao: r.reacao?.media ?? null,
    melhorReacao: r.reacao?.melhor ?? null,
    medianaClique: r.clique?.mediana ?? null,
    cliquesFora: r.cliquesFora,
  });
  el.innerHTML = resultadoHtml(r, anteriores);
  graficoReacao(el.querySelector<HTMLElement>('.graf-reacao')!, tentativas);
  ligarHistorico(el);
  ligarSensi(el);
  // "jogar de novo" já começa o teste (sem passar pela tela inicial)
  const deNovo = (): void => {
    telaReacao(el, sinal, bloqueio);
    el.querySelector<HTMLButtonElement>('.b-comecar')?.click();
  };
  el.querySelector('.b-de-novo')!.addEventListener('click', deNovo, { signal: sinal });
  const ctrl = new AbortController();
  sinal.addEventListener('abort', () => ctrl.abort(), { once: true });
  ligarAtalhos(ctrl.signal, {
    espaco: () => {
      ctrl.abort();
      deNovo();
    },
    r: () => {
      ctrl.abort();
      deNovo();
    },
  });
  el.querySelector('.b-de-novo')!.addEventListener('click', () => ctrl.abort(), { signal: sinal });
  window.scrollTo({ top: 0 });
}

function ms(v: number | null | undefined): string {
  return v === null || v === undefined ? '—' : `${Math.round(v)} ms`;
}

/**
 * Frase do resultado: compara com os seus testes anteriores, não com "a média das pessoas". A referência pública
 * (Human Benchmark) mede até o clique numa tela que muda de cor; aqui se mede o início do movimento até a bola,
 * então a comparação direta faria quase todo mundo parecer mais rápido que a média.
 */
export function fraseReacao(mediana: number | null, anteriores: readonly ItemReacao[]): string {
  if (mediana === null) return 'Não deu para medir desta vez. Tente de novo.';
  const antes = anteriores
    .slice(0, 8)
    .map((i) => i.medianaReacao)
    .filter((v): v is number => v !== null);
  if (!antes.length) return 'Seu primeiro teste. Faça mais alguns para acompanhar a sua evolução.';
  const recorde = Math.min(...antes);
  if (Math.round(mediana) < Math.round(recorde)) return `Novo recorde! O anterior era ${Math.round(recorde)} ms.`;
  const media = antes.reduce((a, b) => a + b, 0) / antes.length;
  const d = Math.round(mediana - media);
  const ref = `sua média dos últimos ${antes.length} ${antes.length === 1 ? 'teste' : 'testes'} (${Math.round(media)} ms)`;
  if (Math.abs(d) < 5) return `Igual à ${ref}.`;
  return d < 0 ? `${-d} ms mais rápido que a ${ref}.` : `${d} ms mais lento que a ${ref}.`;
}

function resultadoHtml(r: ResumoReacao, anteriores: readonly ItemReacao[]): string {
  const frase = fraseReacao(r.reacao?.mediana ?? null, anteriores);
  const ref = REFERENCIAS.reacaoMedianaMs;
  return `
    <div class="coluna">
      <section class="no-jogo">
        <p class="rotulo">Seu tempo de reação</p>
        <p class="valor">${r.reacao ? Math.round(r.reacao.mediana) : '—'}<small> ms</small></p>
        <p class="sub">${esc(frase)}</p>
      </section>
      <div class="acoes acoes-col">
        <button type="button" class="btn btn-prim b-de-novo">Jogar de novo</button>
        <button type="button" class="btn b-sensi">Achar minha sensi <span>teste preciso</span></button>
      </div>
      <p class="atalhos-dica"><kbd>Espaço</kbd> ou <kbd>R</kbd> jogar de novo</p>
      <dl class="stats">
        <div><dt>Melhor bola</dt><dd>${ms(r.reacao?.melhor)}</dd></div>
        <div><dt>Até o clique</dt><dd>${ms(r.clique?.mediana)}</dd></div>
        <div><dt>Cliques fora</dt><dd>${r.cliquesFora}</dd></div>
      </dl>
      <p class="nota-reacao"><strong>Reação</strong> é quando o mouse começa a ir até a bola: muda pouco com treino.
      <strong>Até o clique</strong> soma mexer, mirar e clicar: é essa parte que a sensi certa melhora.
      Sites como o Human Benchmark medem outra coisa (clicar quando a tela muda de cor, média de ${ref} ms), então os
      números não se comparam direto.</p>
      <details class="detalhes">
        <summary>Ver cada bola</summary>
        <div class="graf-reacao"></div>
      </details>
      <div class="hist-reacao">${tabelaHistorico(lerHistoricoReacao())}</div>
    </div>`;
}

/* ---------- gráfico ---------- */

const W = 720;
const H = 240;
const M = { top: 16, right: 64, bottom: 30, left: 52 };

export function graficoReacao(raiz: HTMLElement, tentativas: readonly Tentativa[]): void {
  const valores = tentativas.map((t) => t.reacaoMs ?? 0);
  const medidas = tentativas.map((t) => t.reacaoMs).filter((v): v is number => v !== null).sort((a, b) => a - b);
  const ref = medidas.length ? medidas[Math.floor((medidas.length - 1) / 2)]! : 0;
  const melhor = medidas[0];
  const topo = Math.ceil(Math.max(ref * 1.4, ...valores) / 100) * 100;
  const iw = W - M.left - M.right;
  const ih = H - M.top - M.bottom;
  const base = M.top + ih;
  const y = (v: number): number => base - (Math.min(v, topo) / topo) * ih;
  const passo = iw / Math.max(1, tentativas.length);
  const bw = Math.max(4, Math.min(22, passo - 6));

  let grade = '';
  for (let v = 0; v <= topo; v += topo / 4) {
    grade += `<line x1="${M.left}" x2="${W - M.right}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-width="${v === 0 ? 1.5 : 1}"/>
      <text x="${M.left - 8}" y="${y(v) + 4}" text-anchor="end">${Math.round(v)}</text>`;
  }
  let barras = '';
  let rotulos = '';
  tentativas.forEach((t, i) => {
    const cx = M.left + passo * i + passo / 2;
    if (t.reacaoMs !== null) {
      const h = base - y(t.reacaoMs) - 1;
      const x = cx - bw / 2;
      const r = Math.min(4, h, bw / 2);
      const yt = base - 1 - h;
      barras += `<path d="M${x},${base - 1} V${yt + r} Q${x},${yt} ${x + r},${yt} H${x + bw - r} Q${x + bw},${yt} ${x + bw},${yt + r} V${base - 1} Z" fill="${t.reacaoMs === melhor ? 'var(--mira)' : 'var(--accent)'}"/>`;
    } else {
      barras += `<text x="${cx}" y="${base - 6}" text-anchor="middle" class="sem-medida">sem</text>`;
    }
    if (tentativas.length <= 20 || i % 2 === 0) rotulos += `<text x="${cx}" y="${H - 10}" text-anchor="middle">${i + 1}</text>`;
    barras += `<rect class="hit" data-i="${i}" x="${cx - passo / 2}" y="${M.top}" width="${passo}" height="${ih}" fill="transparent"/>`;
  });
  const yr = y(ref);
  const linhaRef = `<line x1="${M.left}" x2="${W - M.right}" y1="${yr}" y2="${yr}" stroke="var(--text-2)" stroke-width="1.5" stroke-dasharray="5 4"/>
    <text x="${W - M.right + 6}" y="${yr + 4}" style="fill:var(--text-2)">você</text>`;

  raiz.innerHTML = `
    <div class="viz">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Tempo de reação por alvo, em milissegundos">${grade}${linhaRef}${barras}${rotulos}</svg>
      <div class="tt" hidden></div>
    </div>
`;

  const viz = raiz.querySelector<HTMLElement>('.viz')!;
  const tt = raiz.querySelector<HTMLElement>('.tt')!;
  const svg = viz.querySelector('svg')!;
  svg.addEventListener('pointermove', (e) => {
    const hit = (e.target as Element).closest('.hit');
    if (!hit) {
      tt.hidden = true;
      return;
    }
    const i = Number(hit.getAttribute('data-i'));
    const t = tentativas[i]!;
    const caixa = svg.getBoundingClientRect();
    const cx = ((M.left + passo * i + passo / 2) / W) * caixa.width;
    tt.style.left = `${Math.min(Math.max(cx, 110), caixa.width - 110)}px`;
    tt.style.top = `${e.clientY - caixa.top + 16}px`;
    tt.innerHTML = `<strong>Bola ${i + 1}</strong>
      <dl>
        <dt>Reação</dt><dd>${t.reacaoMs === null ? 'não medida' : ms(t.reacaoMs)}</dd>
        <dt>Até o clique</dt><dd>${ms(t.cliqueMs)}</dd>
        <dt>Cliques errados</dt><dd>${t.cliquesFora}</dd>
      </dl>${t.motivoSemReacao ? `<div class="tt-nota">${esc(MOTIVOS[t.motivoSemReacao] ?? '')}</div>` : ''}`;
    tt.hidden = false;
  });
  svg.addEventListener('pointerleave', () => {
    tt.hidden = true;
  });
}

/* ---------- histórico ---------- */

function tabelaHistorico(h: readonly ItemReacao[]): string {
  if (!h.length) return '';
  const linhas = h
    .slice(0, 8)
    .map(
      (i) => `<li>
        <span>${new Date(i.data).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
        <span class="num"><strong>${ms(i.medianaReacao)}</strong></span>
      </li>`,
    )
    .join('');
  const validas = h.map((i) => i.medianaReacao).filter((v): v is number => v !== null);
  const recorde = validas.length ? Math.min(...validas) : null;
  return `<section class="historico">
    <h2>Seus testes${recorde !== null ? ` <small>recorde ${ms(recorde)}</small>` : ''}</h2>
    <ul class="lista-hist">${linhas}</ul>
    <button type="button" class="btn-link b-limpar-reacao">Apagar</button>
  </section>`;
}

function ligarHistorico(el: HTMLElement): void {
  el.querySelector('.b-limpar-reacao')?.addEventListener('click', () => {
    limparHistoricoReacao();
    el.querySelectorAll('.hist-reacao').forEach((b) => (b.innerHTML = ''));
  });
}

/** "Achar minha sensi": vai para a aba de sensibilidade (onde o teste preciso é o recomendado). */
function ligarSensi(el: HTMLElement): void {
  el.querySelector('.b-sensi')?.addEventListener('click', () =>
    document.querySelector<HTMLButtonElement>('.aba[data-aba="sensi"]')?.click(),
  );
}

/** Só para a tela de revisão em desenvolvimento (#reacao-demo). Não salva no histórico. */
export function concluirDemo(el: HTMLElement, tentativas: Tentativa[]): void {
  el.innerHTML = resultadoHtml(resumir(tentativas, 1), lerHistoricoReacao());
  ligarSensi(el);
  graficoReacao(el.querySelector<HTMLElement>('.graf-reacao')!, tentativas);
}
