/**
 * Fundos do quadro do teste: imagens de mapas do CS2 (16:9). O teste rápido sorteia um; o preciso embaralha os três
 * e troca de mapa a cada 4 rodadas (cada par de rodadas comparadas, 1–2, 3–4…, fica no mesmo mapa).
 */
import mapa1 from '../assets/mapas/mapa-1.webp';
import mapa2 from '../assets/mapas/mapa-2.webp';
import mapa3 from '../assets/mapas/mapa-3.webp';

export interface Mapa {
  id: string;
  url: string;
}

export const MAPAS: readonly Mapa[] = [
  { id: 'mapa-1', url: mapa1 },
  { id: 'mapa-2', url: mapa2 },
  { id: 'mapa-3', url: mapa3 },
];

/** Rodadas seguidas do teste preciso no mesmo mapa (par, para cada comparação ficar num mapa só). */
export const RODADAS_POR_MAPA = 4;

/** Sorteia um mapa, diferente de `excluir` quando houver outro. */
export function sortearMapa(excluir?: string, aleatorio: () => number = Math.random): Mapa {
  const opcoes = MAPAS.filter((m) => m.id !== excluir);
  const lista = opcoes.length > 0 ? opcoes : MAPAS;
  return lista[Math.min(lista.length - 1, Math.floor(aleatorio() * lista.length))]!;
}

/** Ordem dos mapas no teste preciso: os três embaralhados (dois seguidos nunca repetem). */
export function sortearMapasPreciso(aleatorio: () => number = Math.random): Mapa[] {
  const resto = [...MAPAS];
  const ordem: Mapa[] = [];
  while (resto.length) ordem.push(resto.splice(Math.min(resto.length - 1, Math.floor(aleatorio() * resto.length)), 1)[0]!);
  return ordem;
}

/** Mapa da rodada `n` (contada de 1) do teste preciso: troca a cada RODADAS_POR_MAPA, voltando ao primeiro. */
export function mapaDaRodada(mapas: readonly Mapa[], n: number): Mapa {
  return mapas[Math.floor((n - 1) / RODADAS_POR_MAPA) % mapas.length]!;
}

/** Começa a baixar as imagens, para a troca de mapa não piscar. */
export function precarregarMapas(mapas: readonly Mapa[]): void {
  for (const m of mapas) new Image().src = m.url;
}
