/**
 * Aba "Tempo de reação": círculos vermelhos em posições aleatórias. Cada alvo some ao ser clicado e o próximo
 * aparece depois de uma espera aleatória. Mede a reação (início do movimento) e o tempo até o clique,
 * e compara com as referências publicadas (REFERENCIAS).
 */
import {
  CONFIG_REACAO,
  REFERENCIAS,
  comparar,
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
import { esc } from './fmt';

const MOTIVOS: Record<string, string> = {
  movendo: 'o mouse já estava em movimento quando o alvo apareceu',
  antecipou: 'movimento antes de 100 ms (antecipação)',
  'sem-movimento': 'sem movimento detectado',
};

export function telaReacao(el: HTMLElement, sinal: AbortSignal, bloqueio: string | null, aviso?: string): void {
  el.innerHTML = `
    <section class="intro">
      <h1>Tempo de reação</h1>
      <p>Um círculo vermelho aparece num ponto aleatório da área abaixo. Clique nele o mais rápido que puder: ele some
      e o próximo aparece depois de uma pausa aleatória, então não dá para adivinhar o ritmo. São
      ${CONFIG_REACAO.totalAlvos} alvos, cerca de 30 segundos.</p>
    </section>
    ${aviso ? `<p class="aviso" role="status">${esc(aviso)}</p>` : ''}
    ${
      bloqueio
        ? `<p class="aviso ruim">${esc(bloqueio)}</p>`
        : `<div class="arena" tabindex="-1">
            <div class="arena-inicio">
              <button type="button" class="btn btn-prim b-comecar">Começar o teste</button>
              <p>Deixe o mouse parado enquanto espera cada alvo. Esc cancela.</p>
            </div>
          </div>`
    }
    <div class="ref-reacao">
      <div><strong>${REFERENCIAS.reacaoMedianaMs} ms</strong><span>mediana de reação no Human Benchmark (média ${REFERENCIAS.reacaoMediaMs} ms)</span></div>
      <div><strong>~${REFERENCIAS.aimTrainerMedianaMs} ms</strong><span>mediana por alvo no Aim Trainer do Human Benchmark</span></div>
      <div><strong>−${Math.round(REFERENCIAS.vantagemExpertsMs)} ms</strong><span>vantagem média de jogadores semi/pro de CS sobre iniciantes (Univ. de Sheffield)</span></div>
    </div>
    <div class="bloco hist-reacao">${tabelaHistorico(lerHistoricoReacao())}</div>`;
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
    <div class="arena-hud"><span class="hud-n">Alvo 1 de ${cfg.totalAlvos}</span><span class="hud-msg" role="status"></span></div>
    <div class="alvo-reacao" hidden></div>`;
  arena.classList.add('rodando');
  arena.focus();
  const alvoEl = arena.querySelector<HTMLElement>('.alvo-reacao')!;
  const hudN = arena.querySelector<HTMLElement>('.hud-n')!;
  const hudMsg = arena.querySelector<HTMLElement>('.hud-msg')!;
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
  let ultimoMovAntes: number | null = null;
  let movimentos: Movimento[] = [];
  let cliquesFora = 0;
  let ultimoMov: number | null = null;
  let msgTimer = 0;

  sig.addEventListener('abort', () => {
    clearTimeout(timer);
    clearTimeout(msgTimer);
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
    ultimoMovAntes = ultimoMov;
    movimentos = [];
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
        ultimoMov = ev.timeStamp;
        if (estado === 'alvo') movimentos.push({ t: ev.timeStamp, x: ev.clientX - caixa.left, y: ev.clientY - caixa.top });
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
        mensagem('Cedo demais: espere o alvo aparecer');
        agendar();
        return;
      }
      if (!alvo) return;
      const caixa = arena.getBoundingClientRect();
      const d = Math.hypot(e.clientX - caixa.left - alvo.x, e.clientY - caixa.top - alvo.y);
      if (d > cfg.raioPx) {
        cliquesFora++;
        return;
      }
      const r = detectarReacao(movimentos, tAparece, ultimoMovAntes);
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
      anterior = alvo;
      alvo = null;
      if (tentativas.length >= cfg.totalAlvos) {
        ctrl.abort();
        concluir(el, sinal, bloqueio, tentativas, antecipacoes);
        return;
      }
      hudN.textContent = `Alvo ${tentativas.length + 1} de ${cfg.totalAlvos}`;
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
  adicionarHistoricoReacao({
    alvos: tentativas.length,
    medianaReacao: r.reacao?.mediana ?? null,
    mediaReacao: r.reacao?.media ?? null,
    melhorReacao: r.reacao?.melhor ?? null,
    medianaClique: r.clique?.mediana ?? null,
    cliquesFora: r.cliquesFora,
  });
  el.innerHTML = resultadoHtml(r, tentativas);
  graficoReacao(el.querySelector<HTMLElement>('.graf-reacao')!, tentativas);
  ligarHistorico(el);
  el.querySelector('.b-de-novo')!.addEventListener('click', () => telaReacao(el, sinal, bloqueio), { signal: sinal });
  window.scrollTo({ top: 0 });
}

function ms(v: number | null | undefined): string {
  return v === null || v === undefined ? '—' : `${Math.round(v)} ms`;
}

function resultadoHtml(r: ResumoReacao, tentativas: readonly Tentativa[]): string {
  const ref = REFERENCIAS.reacaoMedianaMs;
  const cmpR = r.reacao ? comparar(r.reacao.mediana, ref) : null;
  const cmpC = r.clique ? comparar(r.clique.mediana, REFERENCIAS.aimTrainerMedianaMs) : null;

  const explic: string[] = [];
  if (cmpR && r.reacao) {
    explic.push(
      `Sua reação mediana foi <strong>${ms(r.reacao.mediana)}</strong>: ${cmpR.texto} de ${ref} ms ` +
        `(mediana de quem fez o teste de reação do Human Benchmark).`,
    );
    explic.push(
      `Variação entre alvos: ±${Math.round(r.reacao.desvio)} ms (desvio-padrão). Quanto menor, mais consistente.`,
    );
  } else {
    explic.push('Não foi possível medir a reação: o mouse precisa estar parado quando cada alvo aparece.');
  }
  if (cmpC && r.clique) {
    explic.push(
      `Do alvo aparecer até o clique certo você levou <strong>${ms(r.clique.mediana)}</strong> (mediana): ` +
        `${cmpC.texto} de ~${REFERENCIAS.aimTrainerMedianaMs} ms do Aim Trainer do Human Benchmark.`,
    );
  }
  if (r.semReacao) {
    explic.push(
      `${r.semReacao} de ${tentativas.length} alvos ficaram sem medida de reação (mouse já em movimento ou antecipação).` +
        ' Eles contam só no tempo até o clique.',
    );
  }
  if (r.antecipacoes) explic.push(`Você clicou ${r.antecipacoes}× antes de o alvo aparecer.`);
  explic.push(
    `Para comparar com jogadores: num estudo da Univ. de Sheffield, jogadores semi/profissionais de Counter-Strike foram, ` +
      `em média, ${Math.round(REFERENCIAS.vantagemExpertsMs)} ms mais rápidos que iniciantes numa tarefa de decisão. ` +
      `O estudo não publica um valor absoluto para pros.`,
  );
  explic.push(
    'Os tempos incluem a latência do seu mouse, do navegador e do monitor, como no Human Benchmark. ' +
      'Um monitor de 60 Hz soma alguns milissegundos a mais que um de 240 Hz.',
  );

  return `
    <div class="res-topo">
      <div class="veredito">
        <div class="rotulo">Seu tempo de reação (mediana)</div>
        <div class="valor">${r.reacao ? Math.round(r.reacao.mediana) : '—'}<small> ms</small></div>
        <div class="sub">${cmpR ? `${esc(cmpR.texto)} (<strong>${ref} ms</strong>)` : 'sem medida válida'}</div>
      </div>
      <dl class="metricas">
        <div><dt>Média</dt><dd>${ms(r.reacao?.media)}</dd></div>
        <div><dt>Melhor</dt><dd>${ms(r.reacao?.melhor)}</dd></div>
        <div><dt>Variação</dt><dd>${r.reacao ? `±${Math.round(r.reacao.desvio)} ms` : '—'}</dd></div>
        <div><dt>Até o clique</dt><dd>${ms(r.clique?.mediana)}</dd></div>
      </dl>
    </div>
    <ul class="explicacao">${explic.map((t) => `<li>${t}</li>`).join('')}</ul>
    <div class="acoes"><button type="button" class="btn btn-prim b-de-novo">Testar de novo</button></div>
    <div class="bloco">
      <h2>Reação em cada alvo</h2>
      <p class="desc">Tempo até começar a mover o mouse. A linha tracejada é a mediana geral de ${ref} ms.</p>
      <div class="graf-reacao"></div>
    </div>
    <div class="bloco hist-reacao">${tabelaHistorico(lerHistoricoReacao())}</div>`;
}

/* ---------- gráfico ---------- */

const W = 720;
const H = 240;
const M = { top: 16, right: 64, bottom: 30, left: 52 };

export function graficoReacao(raiz: HTMLElement, tentativas: readonly Tentativa[]): void {
  const ref = REFERENCIAS.reacaoMedianaMs;
  const valores = tentativas.map((t) => t.reacaoMs ?? 0);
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
      barras += `<path d="M${x},${base - 1} V${yt + r} Q${x},${yt} ${x + r},${yt} H${x + bw - r} Q${x + bw},${yt} ${x + bw},${yt + r} V${base - 1} Z" fill="var(--accent)"/>`;
    } else {
      barras += `<text x="${cx}" y="${base - 6}" text-anchor="middle">—</text>`;
    }
    if (tentativas.length <= 20 || i % 2 === 0) rotulos += `<text x="${cx}" y="${H - 10}" text-anchor="middle">${i + 1}</text>`;
    barras += `<rect class="hit" data-i="${i}" x="${cx - passo / 2}" y="${M.top}" width="${passo}" height="${ih}" fill="transparent"/>`;
  });
  const yr = y(ref);
  const linhaRef = `<line x1="${M.left}" x2="${W - M.right}" y1="${yr}" y2="${yr}" stroke="var(--text-2)" stroke-width="1.5" stroke-dasharray="5 4"/>
    <text x="${W - M.right + 6}" y="${yr + 4}" style="fill:var(--text-2)">${ref} ms</text>`;

  raiz.innerHTML = `
    <div class="viz">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Tempo de reação por alvo, em milissegundos">${grade}${linhaRef}${barras}${rotulos}</svg>
      <div class="tt" hidden></div>
    </div>
    <details class="tabela">
      <summary>Ver dados em tabela</summary>
      <div class="tabela-rolagem">${tabelaTentativas(tentativas)}</div>
    </details>`;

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
    tt.innerHTML = `<strong>Alvo ${i + 1}</strong>
      <dl>
        <dt>Reação</dt><dd>${t.reacaoMs === null ? 'não medida' : ms(t.reacaoMs)}</dd>
        <dt>Até o clique</dt><dd>${ms(t.cliqueMs)}</dd>
        <dt>Cliques fora</dt><dd>${t.cliquesFora}</dd>
      </dl>${t.motivoSemReacao ? `<div class="tt-nota">${esc(MOTIVOS[t.motivoSemReacao] ?? '')}</div>` : ''}`;
    tt.hidden = false;
  });
  svg.addEventListener('pointerleave', () => {
    tt.hidden = true;
  });
}

function tabelaTentativas(tentativas: readonly Tentativa[]): string {
  const linhas = tentativas
    .map(
      (t, i) => `<tr>
        <td>${i + 1}</td>
        <td class="num">${t.reacaoMs === null ? '—' : Math.round(t.reacaoMs)}</td>
        <td class="num">${Math.round(t.cliqueMs)}</td>
        <td class="num">${t.cliquesFora}</td>
        <td class="num">${Math.round(t.atrasoMs)}</td>
        <td>${t.motivoSemReacao ? esc(MOTIVOS[t.motivoSemReacao] ?? '') : ''}</td>
      </tr>`,
    )
    .join('');
  return `<table>
    <thead><tr><th>Alvo</th><th class="num">Reação (ms)</th><th class="num">Até o clique (ms)</th>
    <th class="num">Cliques fora</th><th class="num">Espera (ms)</th><th>Observação</th></tr></thead>
    <tbody>${linhas}</tbody></table>`;
}

/* ---------- histórico ---------- */

function tabelaHistorico(h: readonly ItemReacao[]): string {
  if (!h.length) return '<h2>Histórico</h2><p class="vazio">Nenhum teste de reação feito ainda.</p>';
  const linhas = h
    .slice(0, 15)
    .map(
      (i) => `<tr>
        <td>${new Date(i.data).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</td>
        <td class="num">${ms(i.medianaReacao)}</td>
        <td class="num">${ms(i.melhorReacao)}</td>
        <td class="num">${ms(i.medianaClique)}</td>
        <td class="num">${i.cliquesFora}</td>
      </tr>`,
    )
    .join('');
  const melhores = h.map((i) => i.medianaReacao).filter((v): v is number => v !== null);
  const recorde = melhores.length ? Math.min(...melhores) : null;
  return `<h2>Histórico</h2>
    <p class="desc">${recorde !== null ? `Sua melhor mediana até agora: <strong>${ms(recorde)}</strong>.` : ''}</p>
    <div class="tabela-rolagem"><table>
      <thead><tr><th>Data</th><th class="num">Reação (mediana)</th><th class="num">Melhor</th><th class="num">Até o clique</th><th class="num">Cliques fora</th></tr></thead>
      <tbody>${linhas}</tbody></table></div>
    <button type="button" class="btn-link b-limpar-reacao">Apagar histórico de reação</button>`;
}

function ligarHistorico(el: HTMLElement): void {
  el.querySelector('.b-limpar-reacao')?.addEventListener('click', () => {
    limparHistoricoReacao();
    el.querySelectorAll('.hist-reacao').forEach((b) => (b.innerHTML = tabelaHistorico([])));
  });
}

/** Só para a tela de revisão em desenvolvimento (#reacao-demo). Não salva no histórico. */
export function concluirDemo(el: HTMLElement, tentativas: Tentativa[]): void {
  el.innerHTML = resultadoHtml(resumir(tentativas, 1), tentativas);
  graficoReacao(el.querySelector<HTMLElement>('.graf-reacao')!, tentativas);
}
