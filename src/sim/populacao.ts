/** População de jogadores simulados com perfis variados (não entra no bundle). */
import { criarRng } from '../aim/timeline';
import { PERFIL_BASE, type PerfilJogador } from './jogador';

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
