/** Contas pequenas usadas em vários módulos (análise, reação). */

/** `v` limitado ao intervalo [a, b]. */
export const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

/** Média; 0 para uma lista vazia. */
export const media = (v: readonly number[]): number => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0);

/** Mediana; 0 para uma lista vazia. */
export function mediana(v: readonly number[]): number {
  if (!v.length) return 0;
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2;
}
