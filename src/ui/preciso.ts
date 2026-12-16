/**
 * Textos dos testes de mira fora da tela de resultado: os pop-ups de instruções (com o ritmo de jogo e, no preciso,
 * o aviso de que a sensi muda a cada rodada) e o rodapé do convite "Clique para começar".
 */
import { SEQ_COMPLETA, SEQ_CURTA } from '../aim/timeline';
import { PRECISO_ETAPAS } from '../analysis/preciso';
import { confirmarInstrucoes } from './instrucoes';

/**
 * Duração média de uma rodada do teste preciso: 14 alvos × ~0,72 s (gravações reais) + contagem e clique para
 * começar ≈ 13 s; 14 rodadas ≈ 3 min.
 */
export const SEGUNDOS_POR_RODADA = 13;

/** Rodadas do teste preciso (7 etapas de 2, decisão 70). */
export const RODADAS_PRECISO = PRECISO_ETAPAS * 2;

/** Duração do teste preciso inteiro, arredondada a 10 s, para os botões ("~3 min"). */
export const DURACAO_PRECISO = `~${duracao(Math.round((RODADAS_PRECISO * SEGUNDOS_POR_RODADA) / 10) * 10)}`;

/** Minutos do teste preciso, para os textos ("cerca de 3 minutos"). */
export const MINUTOS_PRECISO = Math.round((RODADAS_PRECISO * SEGUNDOS_POR_RODADA) / 60);


/**
 * Ritmo: a sugestão do teste rápido lê quanto a mira passa do alvo; quem joga devagar demais quase não passa e o
 * número sai enviesado. Por isso o pedido é jogar como numa partida.
 */
export const RITMO = '<strong>Jogue como numa partida:</strong> rápido, mas sem chutar.';

/** Rodapé do convite do teste rápido. */
export const RODAPE_RAPIDO = 'Jogue como numa partida · Esc cancela';

/** Pop-up do teste rápido. Resolve true em "Começar". */
export function confirmarRapido(): Promise<boolean> {
  return confirmarInstrucoes(
    'Teste rápido',
    `${SEQ_COMPLETA.flicks + SEQ_COMPLETA.micros} bolas vermelhas, cerca de 20 segundos`,
    null,
    { aviso: `${RITMO} Ir devagar demais, ou com pressa demais, muda a sugestão.` },
  );
}

/** Pop-up do teste preciso. Resolve true em "Começar". */
export function confirmarPreciso(): Promise<boolean> {
  return confirmarInstrucoes(
    'Teste preciso',
    `${RODADAS_PRECISO} rodadas de ${SEQ_CURTA.flicks + SEQ_CURTA.micros} bolas vermelhas, cerca de ${MINUTOS_PRECISO} minutos`,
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

/** "1min15", "3 min" ou "45 s". */
function duracao(s: number): string {
  if (s < 60) return `${s} s`;
  return s % 60 === 0 ? `${s / 60} min` : `${Math.floor(s / 60)}min${String(s % 60).padStart(2, '0')}`;
}

/**
 * A sugestão ficou decidida antes do fim (quase nunca: certeza total e as últimas etapas concordando). Continuar é o
 * principal, porque as rodadas que faltam ainda afinam a faixa; terminar ali é a opção. Esc ou clique fora = continuar.
 */
export function telaDecidida(sens: string, restantes: number): Promise<'continuar' | 'terminar'> {
  const dlg = document.createElement('dialog');
  dlg.className = 'popup';
  dlg.setAttribute('aria-labelledby', 'popup-titulo');
  dlg.innerHTML = `
    <h2 id="popup-titulo">Sua sugestão já está decidida: ${sens}</h2>
    <p class="popup-aviso">Com as rodadas que você jogou, a sugestão não deve mudar. Se continuar, as
      ${restantes} rodadas que faltam deixam a sua faixa de sensi mais precisa.</p>
    <div class="popup-acoes">
      <button type="button" class="btn b-terminar">Terminar agora</button>
      <button type="button" class="btn btn-prim b-continuar" autofocus>Continuar o teste (${restantes} rodadas)</button>
    </div>`;
  document.body.append(dlg);
  return new Promise((resolve) => {
    let escolha: 'continuar' | 'terminar' = 'continuar';
    dlg.querySelector('.b-terminar')!.addEventListener('click', () => {
      escolha = 'terminar';
      dlg.close();
    });
    dlg.querySelector('.b-continuar')!.addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close();
    });
    dlg.addEventListener('close', () => {
      dlg.remove();
      resolve(escolha);
    });
    dlg.showModal();
  });
}

/** Rodapé do convite antes de cada rodada: o que já foi feito, quanto falta e que Esc pausa. */
export function rodapeRodada(feitas: number, total: number): string {
  if (feitas <= 0) return 'A sensi muda a cada rodada · jogue como numa partida · Esc pausa';
  const metade = feitas * 2 === total ? ' (metade!)' : '';
  return `✓ ${feitas} de ${total} feitas${metade} · faltam ≈ ${duracao((total - feitas) * SEGUNDOS_POR_RODADA)} · Esc pausa`;
}
