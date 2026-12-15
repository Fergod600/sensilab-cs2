/** População de jogadores simulados com perfis variados (não entra no bundle). */
import { criarRng } from '../aim/timeline';
import { PERFIL_BASE, type PerfilJogador } from './jogador';
import perfisHumanos from './perfis-humanos.json';

/**
 * Perfis sorteados em faixas plausíveis em torno do perfil base (semente fixa → sempre os mesmos).
 * `larga` = faixas bem maiores (ótimos individuais mais espalhados), para não ajustar a regra a uma população estreita.
 * `escala` multiplica o piso de precisão e a velocidade máxima: desloca o ótimo da população (> 1 = ótimo mais lento).
 */
export function populacao(n: number, seed = 42, larga = false, escala = 1): PerfilJogador[] {
  const rng = criarRng(seed);
  const entre = (a: number, b: number): number => a + (b - a) * rng();
  const logEntre = (a: number, b: number): number => a * (b / a) ** rng();
  return Array.from({ length: n }, (_, i) => ({
    ...PERFIL_BASE,
    nome: `j${i + 1}`,
    k: larga ? logEntre(0.006, 0.025) : logEntre(0.008, 0.018),
    sigma0Cm: (larga ? logEntre(0.003, 0.05) : logEntre(0.005, 0.025)) * escala,
    vMaxCmS: (larga ? logEntre(35, 220) : logEntre(55, 150)) * escala,
    vies: entre(0.92, 1.0),
    tremorCm: logEntre(0.002, 0.007),
    reacaoMs: entre(200, 300),
    reacaoDp: entre(20, 45),
    pressa: larga ? entre(0, 1) : entre(0.3, 0.9),
  }));
}

/** Robô ajustado a uma pessoa real (skill calibrar-robos: dados do "Envie o feedback do seu teste"). */
export interface PerfilHumano {
  id: string;
  ajustadoEm: string;
  rodadas: number;
  sensis: number[];
  perfil: PerfilJogador;
  /** o que nem o melhor robô reproduz (em desvios da população): lacunas do modelo */
  residuos: Record<string, number>;
}

export const PERFIS_HUMANOS = perfisHumanos as PerfilHumano[];

/**
 * População feita das pessoas reais: cada robô parte do perfil ajustado de uma pessoa (em rodízio) e varia um pouco
 * em volta dele (±15%), como a mesma pessoa em dias diferentes. Com poucas pessoas, mostra só o jeito delas: use junto
 * com `populacao()`, não no lugar, até haver umas 8 pessoas ou mais.
 */
export function populacaoHumana(n: number, seed = 42, perfis: readonly PerfilHumano[] = PERFIS_HUMANOS): PerfilJogador[] {
  if (!perfis.length) return [];
  const rng = criarRng(seed);
  const varia = (v: number): number => v * 0.85 ** (2 * rng() - 1);
  return Array.from({ length: n }, (_, i) => {
    const p = perfis[i % perfis.length]!.perfil;
    return {
      ...p,
      nome: `${perfis[i % perfis.length]!.id}-${Math.floor(i / perfis.length) + 1}`,
      k: varia(p.k),
      sigma0Cm: varia(p.sigma0Cm),
      vMaxCmS: varia(p.vMaxCmS),
      vies: Math.min(1.05, p.vies * (1 + 0.02 * (2 * rng() - 1))),
      reacaoMs: varia(p.reacaoMs),
      pressa: Math.min(1, Math.max(0, p.pressa + 0.1 * (2 * rng() - 1))),
    };
  });
}
