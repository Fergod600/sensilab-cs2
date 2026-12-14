/**
 * Gráfico divergente por alvo: para cima = passou do alvo (overshoot), para baixo = parou antes (undershoot).
 * Cores validadas com o validador da skill dataviz (superfície escura #161b22).
 */
import type { MetricasAlvo } from '../analysis/metrics';
import { esc, num, pct } from './fmt';

const W = 720;
const H = 240;
const M = { top: 16, right: 12, bottom: 30, left: 44 };

export function graficoAlvos(raiz: HTMLElement, alvos: readonly MetricasAlvo[]): void {
  if (!alvos.length) {
    raiz.innerHTML = '<p class="vazio">Nenhum alvo registrado nesta rodada.</p>';
    return;
  }
  const maxV = Math.max(0.1, ...alvos.map((a) => Math.max(a.overshootPct, a.undershootPct)));
  const escala = Math.min(1, Math.ceil(maxV * 10) / 10);
  const iw = W - M.left - M.right;
  const ih = H - M.top - M.bottom;
  const y0 = M.top + ih / 2;
  const y = (v: number): number => y0 - (Math.min(v, escala) / escala) * (ih / 2);
  const passo = iw / alvos.length;
  const bw = Math.max(4, Math.min(22, passo - 6));

  const grade = [escala, escala / 2, 0, -escala / 2, -escala]
    .map(
      (v) =>
        `<line x1="${M.left}" x2="${W - M.right}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-width="${v === 0 ? 1.5 : 1}"/>
         <text x="${M.left - 8}" y="${y(v) + 4}" text-anchor="end">${v === 0 ? '0' : (v > 0 ? '+' : '−') + pct(Math.abs(v))}</text>`,
    )
    .join('');

  let barras = '';
  let rotulos = '';
  alvos.forEach((a, i) => {
    const cx = M.left + passo * i + passo / 2;
    const x = cx - bw / 2;
    if (a.overshootPct > 0) {
      const h = y0 - y(a.overshootPct) - 1;
      if (h > 0) barras += barraTopo(x, y0 - 1 - h, bw, h, 'var(--over)');
    }
    if (a.undershootPct > 0) {
      const h = y(-a.undershootPct) - y0 - 1;
      if (h > 0) barras += barraBase(x, y0 + 1, bw, h, 'var(--under)');
    }
    if (!a.acertou) {
      barras += `<text x="${cx}" y="${y0 + 4}" text-anchor="middle" fill="var(--muted)">×</text>`;
    }
    const rot = a.tipo === 'flick' ? 'F' : 'M';
    rotulos += `<text x="${cx}" y="${H - 10}" text-anchor="middle">${rot}${i + 1}</text>`;
    // área de hover maior que a marca
    barras += `<rect class="hit" data-i="${i}" x="${cx - passo / 2}" y="${M.top}" width="${passo}" height="${ih}" fill="transparent"/>`;
  });

  raiz.innerHTML = `
    <div class="legenda" aria-hidden="true">
      <span><i class="chip" style="background:var(--over)"></i>Passou do alvo (% da distância)</span>
      <span><i class="chip" style="background:var(--under)"></i>Parou antes do alvo</span>
      <span>F = flick, M = micro-ajuste, × = não acertado</span>
    </div>
    <div class="viz">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Overshoot e undershoot por alvo">${grade}${barras}${rotulos}</svg>
      <div class="tt" hidden></div>
    </div>
    <details class="tabela">
      <summary>Ver dados em tabela</summary>
      <div class="tabela-rolagem">${tabela(alvos)}</div>
    </details>`;

  const viz = raiz.querySelector<HTMLElement>('.viz')!;
  const tt = raiz.querySelector<HTMLElement>('.tt')!;
  const svg = viz.querySelector('svg')!;
  svg.addEventListener('pointermove', (e) => {
    const alvoEl = (e.target as Element).closest('.hit');
    if (!alvoEl) {
      tt.hidden = true;
      return;
    }
    const i = Number(alvoEl.getAttribute('data-i'));
    const a = alvos[i]!;
    const caixa = svg.getBoundingClientRect();
    const cx = ((M.left + passo * i + passo / 2) / W) * caixa.width;
    tt.style.left = `${Math.min(Math.max(cx, 95), caixa.width - 95)}px`;
    tt.style.top = `${e.clientY - caixa.top + 16}px`;
    tt.innerHTML = `<strong>${a.tipo === 'flick' ? 'Flick' : 'Micro-ajuste'} ${i + 1}</strong>${a.acertou ? '' : ' (não acertado)'}
      <dl>
        <dt>Distância</dt><dd>${num(a.distancia, 1)}°</dd>
        <dt>Tempo</dt><dd>${Math.round(a.tempoMs)} ms</dd>
        <dt>Passou do alvo</dt><dd>${num(a.overshoot, 1)}° (${pct(a.overshootPct)})</dd>
        <dt>Parou antes</dt><dd>${num(a.undershoot, 1)}° (${pct(a.undershootPct)})</dd>
        <dt>Correções</dt><dd>${a.correcoes}</dd>
        <dt>Eficiência</dt><dd>${num(a.eficiencia, 2)}×</dd>
      </dl>`;
    tt.hidden = false;
  });
  svg.addEventListener('pointerleave', () => {
    tt.hidden = true;
  });
}

/** Barra com cantos arredondados só na ponta (de dado), ancorada na base. */
function barraTopo(x: number, y: number, w: number, h: number, cor: string): string {
  const r = Math.min(4, h, w / 2);
  return `<path d="M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z" fill="${cor}"/>`;
}
function barraBase(x: number, y: number, w: number, h: number, cor: string): string {
  const r = Math.min(4, h, w / 2);
  return `<path d="M${x},${y} V${y + h - r} Q${x},${y + h} ${x + r},${y + h} H${x + w - r} Q${x + w},${y + h} ${x + w},${y + h - r} V${y} Z" fill="${cor}"/>`;
}

function tabela(alvos: readonly MetricasAlvo[]): string {
  const linhas = alvos
    .map(
      (a, i) => `<tr>
        <td>${esc(a.tipo === 'flick' ? 'Flick' : 'Micro')} ${i + 1}</td>
        <td>${a.acertou ? 'sim' : 'não'}</td>
        <td class="num">${num(a.distancia, 1)}°</td>
        <td class="num">${Math.round(a.tempoMs)}</td>
        <td class="num">${num(a.overshoot, 1)}°</td>
        <td class="num">${num(a.undershoot, 1)}°</td>
        <td class="num">${a.correcoes}</td>
        <td class="num">${num(a.eficiencia, 2)}</td>
        <td class="num">${a.cliquesErrados}</td>
      </tr>`,
    )
    .join('');
  return `<table>
    <thead><tr><th>Alvo</th><th>Acertou</th><th class="num">Distância</th><th class="num">Tempo (ms)</th>
    <th class="num">Passou</th><th class="num">Parou antes</th><th class="num">Correções</th><th class="num">Eficiência</th><th class="num">Cliques fora</th></tr></thead>
    <tbody>${linhas}</tbody></table>`;
}
