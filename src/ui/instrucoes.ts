/**
 * Pop-up com as instruções das bolas, mostrado quando o jogador escolhe um teste.
 * As prévias são mini quadros animados só com CSS (sem GIF/vídeo): leves e nítidos em qualquer tela. Elas animam
 * mesmo com "reduzir movimento" ligado, porque a animação é a própria explicação.
 */
import fundoUrl from '../assets/fundo-quadro.jpg';
import { abrirPopup } from './popup';

const PREVIA_VERMELHA = `
  <div class="previa" style="background-image:url('${fundoUrl}')" aria-hidden="true">
    <span class="pv-bola pv-verm"></span>
    <span class="pv-clique"></span>
    <span class="pv-mira pv-mira-verm"></span>
  </div>`;

/**
 * Resolve true em "Começar" e false em "Voltar" (ou Esc / clique fora).
 * A prévia da bola aparece sempre, aberta (sem recolher depois da primeira vez).
 */
export function confirmarInstrucoes(titulo: string, duracao: string, extra: { aviso?: string; nota?: string } = {}): Promise<boolean> {
  return abrirPopup(
    `
    <h2 id="popup-titulo">${titulo}</h2>
    <p class="popup-dur">${duracao}</p>
    ${extra.aviso ? `<p class="popup-aviso">${extra.aviso}</p>` : ''}
    <div class="previas">
      <figure>
        ${PREVIA_VERMELHA}
        <figcaption><strong>Bola vermelha</strong>Leve a mira até ela e clique. Ela some e outra aparece. Depois de alguns
        acertos as bolas ficam menores. Clique errado conta contra a sua precisão.</figcaption>
      </figure>
    </div>
    <p class="popup-nota">${extra.nota ?? 'Esc sai do teste a qualquer momento.'}</p>
    <div class="popup-acoes">
      <button type="button" class="btn b-voltar">Voltar</button>
      <button type="button" class="btn btn-prim b-entendi" autofocus>Começar</button>
    </div>`,
    false,
    { '.b-entendi': true, '.b-voltar': false },
  );
}
