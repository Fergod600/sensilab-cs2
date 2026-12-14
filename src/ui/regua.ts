/**
 * Régua de mousepad: mostra o cm/360 como distância física, com a faixa central dos profissionais.
 */
import type { GameProfile } from '../core/games/types';
import { num } from './fmt';

export interface MarcaRegua {
  cm: number;
  rotulo: string;
  tipo: 'atual' | 'sugerida';
}

const MAX_CM = 90;
const W = 640;
const H = 92;
const X0 = 8;
const X1 = W - 8;
const Y_BASE = 58;

const x = (cm: number): number => X0 + (Math.min(Math.max(cm, 0), MAX_CM) / MAX_CM) * (X1 - X0);

export function reguaSvg(jogo: GameProfile, marcas: MarcaRegua[]): string {
  const fp = jogo.faixaPros;
  let ticks = '';
  for (let cm = 0; cm <= MAX_CM; cm += 5) {
    const maior = cm % 10 === 0;
    ticks += `<line x1="${x(cm)}" x2="${x(cm)}" y1="${Y_BASE}" y2="${Y_BASE + (maior ? 10 : 5)}" stroke="var(--line-strong)" stroke-width="1"/>`;
    if (maior) {
      ticks += `<text x="${x(cm)}" y="${Y_BASE + 24}" text-anchor="middle" fill="var(--muted)" font-size="14">${cm}</text>`;
    }
  }
  const faixa = fp
    ? `<rect x="${x(fp.minCm)}" y="${Y_BASE - 22}" width="${x(fp.maxCm) - x(fp.minCm)}" height="22" fill="var(--accent)" opacity="0.14" rx="2"/>
       <line x1="${x(fp.medianaCm)}" x2="${x(fp.medianaCm)}" y1="${Y_BASE - 22}" y2="${Y_BASE}" stroke="var(--accent)" stroke-opacity="0.5" stroke-dasharray="3 3"/>`
    : '';
  // com duas marcas, o rótulo da menor abre para a esquerda e o da maior para a direita (evita sobreposição)
  const ordenadas = [...marcas].sort((a, b) => a.cm - b.cm);
  const ms = marcas
    .map((m) => {
      const cx = x(m.cm);
      const cor = m.tipo === 'atual' ? 'var(--text)' : 'var(--accent)';
      const fora = m.cm > MAX_CM ? ' (fora da escala)' : '';
      let anchor = 'middle';
      let tx = cx;
      if (marcas.length > 1) {
        const menor = ordenadas[0] === m;
        anchor = menor ? 'end' : 'start';
        tx = menor ? cx + 6 : cx - 6;
      }
      return `<g>
        <line x1="${cx}" x2="${cx}" y1="${Y_BASE - 30}" y2="${Y_BASE}" stroke="${cor}" stroke-width="2"/>
        <path d="M${cx - 6},${Y_BASE - 38} L${cx + 6},${Y_BASE - 38} L${cx},${Y_BASE - 30} Z" fill="${cor}"/>
        <text x="${tx}" y="${Y_BASE - 44}" text-anchor="${anchor}" fill="${cor}" font-size="15" font-weight="600">${m.rotulo} ${num(m.cm, 1)} cm${fora}</text>
      </g>`;
    })
    .join('');
  const desc = marcas.map((m) => `${m.rotulo}: ${num(m.cm, 1)} cm por volta`).join('; ');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Régua de mousepad em centímetros. ${desc}">
    <line x1="${X0}" x2="${X1}" y1="${Y_BASE}" y2="${Y_BASE}" stroke="var(--line-strong)" stroke-width="1.5"/>
    ${faixa}${ticks}${ms}
  </svg>`;
}

export function reguaLegenda(jogo: GameProfile): string {
  const fp = jogo.faixaPros;
  if (!fp) return '';
  return `<div class="regua-legenda">
    <span><i class="chip" style="background:var(--accent);opacity:.35"></i>Metade central dos pros: ${num(fp.minCm, 1)}–${num(fp.maxCm, 1)} cm (${fp.fonte})</span>
    <span>Escala em centímetros de mouse para uma volta completa</span>
  </div>`;
}
