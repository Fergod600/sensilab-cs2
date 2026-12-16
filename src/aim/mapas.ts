/**
 * Fundos do quadro do teste: imagens de mapas do CS2 (16:9). O teste rápido sorteia um; o preciso sorteia um no
 * começo e troca por outro, diferente, depois da rodada 4 (os pares de rodadas comparados, 1–2 e 3–4, ficam no mesmo
 * mapa).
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

/** Rodadas do teste preciso jogadas no primeiro mapa; a partir da seguinte, o segundo. */
export const RODADAS_NO_PRIMEIRO_MAPA = 4;

/** Sorteia um mapa, diferente de `excluir` quando houver outro. */
export function sortearMapa(excluir?: string, aleatorio: () => number = Math.random): Mapa {
  const opcoes = MAPAS.filter((m) => m.id !== excluir);
  const lista = opcoes.length > 0 ? opcoes : MAPAS;
  return lista[Math.min(lista.length - 1, Math.floor(aleatorio() * lista.length))]!;
}

/** Os dois mapas do teste preciso: o segundo nunca repete o primeiro. */
export function sortearMapasPreciso(aleatorio: () => number = Math.random): [Mapa, Mapa] {
  const primeiro = sortearMapa(undefined, aleatorio);
  return [primeiro, sortearMapa(primeiro.id, aleatorio)];
}

/** Mapa da rodada `n` (contada de 1) do teste preciso. */
export function mapaDaRodada(mapas: readonly [Mapa, Mapa], n: number): Mapa {
  return n <= RODADAS_NO_PRIMEIRO_MAPA ? mapas[0] : mapas[1];
}

/** Começa a baixar as imagens, para a troca de mapa não piscar. */
export function precarregarMapas(mapas: readonly Mapa[]): void {
  for (const m of mapas) new Image().src = m.url;
}
