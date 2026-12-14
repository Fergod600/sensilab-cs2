/** Formatação pt-BR e utilidades de DOM. */

export function num(v: number, casas = 2): string {
  return v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
}

export function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Lê número aceitando vírgula ou ponto decimal. */
export function lerNumero(s: string): number {
  const v = Number.parseFloat(s.trim().replace(',', '.'));
  return Number.isFinite(v) ? v : Number.NaN;
}

export function qs<T extends Element = HTMLElement>(raiz: ParentNode, sel: string): T {
  const el = raiz.querySelector<T>(sel);
  if (!el) throw new Error(`Elemento não encontrado: ${sel}`);
  return el;
}
