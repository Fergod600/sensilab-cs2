/**
 * Textos dos testes de mira fora da tela de resultado: os pop-ups de instruções (com o ritmo de jogo e, no preciso,
 * o aviso de que a sensi muda a cada rodada) e o rodapé do convite "Clique para começar".
 */
import { SEQ_COMPLETA, SEQ_CURTA } from '../aim/timeline';
import { confirmarInstrucoes } from './instrucoes';

/**
 * Duração média de uma rodada do teste preciso: 14 alvos × ~0,72 s (gravações reais) + contagem e clique para
 * começar ≈ 13 s; 6 rodadas ≈ 1min20.
 */
export const SEGUNDOS_POR_RODADA = 13;

/** Duração do teste preciso inteiro, arredondada a 10 s, para os botões ("~1min20"). */
export const DURACAO_PRECISO = `~${duracao(Math.round((6 * SEGUNDOS_POR_RODADA) / 10) * 10)}`;

/**
 * Ritmo: a sugestão do teste rápido lê quanto a mira passa do alvo; quem joga devagar demais quase não passa e o
 * número sai enviesado. Por isso o pedido é jogar como numa partida.
 */
export const RITMO = '<strong>Jogue como numa partida:</strong> rápido, mas sem chutar.';

/** Rodapé do convite do teste rápido. */
export const RODAPE_RAPIDO = 'Jogue como numa partida · Esc cancela';

/** Pop-up do teste rápido. Resolve true em "Entendi". */
export function confirmarRapido(): Promise<boolean> {
  return confirmarInstrucoes(
    'Teste rápido',
    `${SEQ_COMPLETA.flicks + SEQ_COMPLETA.micros} bolas vermelhas, cerca de 20 segundos`,
    null,
    { aviso: `${RITMO} Ir devagar demais, ou com pressa demais, muda a sugestão.` },
  );
}

/** Pop-up do teste preciso. Resolve true em "Entendi". */
export function confirmarPreciso(): Promise<boolean> {
  return confirmarInstrucoes(
    'Teste preciso',
    `6 rodadas de ${SEQ_CURTA.flicks + SEQ_CURTA.micros} bolas vermelhas, cerca de 1 minuto e 20`,
    null,
    {
      aviso:
        '<strong>A sensi muda a cada rodada, de propósito, e fica escondida.</strong> O teste compara pares de sensis ' +
        'nos mesmos alvos. É normal o mouse parecer rápido ou lento demais: não tente compensar. ' +
        RITMO,
      nota: 'Esc pausa o teste. As comparações já terminadas ficam guardadas e você continua de onde parou.',
    },
  );
}

/** "1min15" ou "45 s". */
function duracao(s: number): string {
  return s >= 60 ? `${Math.floor(s / 60)}min${String(s % 60).padStart(2, '0')}` : `${s} s`;
}

/** Rodapé do convite antes de cada rodada: o que já foi feito, quanto falta e que Esc pausa. */
export function rodapeRodada(feitas: number, total: number): string {
  if (feitas <= 0) return 'A sensi muda a cada rodada · jogue como numa partida · Esc pausa';
  const metade = feitas * 2 === total ? ' (metade!)' : '';
  return `✓ ${feitas} de ${total} feitas${metade} · faltam ≈ ${duracao((total - feitas) * SEGUNDOS_POR_RODADA)} · Esc pausa`;
}
