/**
 * Textos do teste preciso que aparecem fora da tela de resultado: o pop-up de instruções (com o aviso de que a sensi
 * muda a cada rodada) e o rodapé do convite "Clique para começar" entre as rodadas.
 */
import { SEQ_CURTA, quandoAmarela } from '../aim/timeline';
import { confirmarInstrucoes } from './instrucoes';

/** Duração média de uma rodada do teste preciso (6 rodadas ≈ 1,5 min). */
export const SEGUNDOS_POR_RODADA = 15;

/** Pop-up do teste preciso. Resolve true em "Entendi". */
export function confirmarPreciso(): Promise<boolean> {
  return confirmarInstrucoes(
    'Teste preciso',
    '6 rodadas de 10 bolas vermelhas e a bola amarela, cerca de 1 minuto e meio',
    quandoAmarela(SEQ_CURTA, true),
    {
      aviso:
        '<strong>A sensi muda a cada rodada, de propósito, e fica escondida.</strong> O teste compara pares de sensis ' +
        'nos mesmos alvos. É normal o mouse parecer rápido ou lento demais: jogue do seu jeito, sem tentar compensar.',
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
  if (feitas <= 0) return 'A sensi muda a cada rodada · Esc pausa';
  const metade = feitas * 2 === total ? ' (metade!)' : '';
  return `✓ ${feitas} de ${total} feitas${metade} · faltam ≈ ${duracao((total - feitas) * SEGUNDOS_POR_RODADA)} · Esc pausa`;
}
