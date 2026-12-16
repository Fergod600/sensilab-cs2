/**
 * Pop-up com as instruções das bolas, mostrado quando o jogador escolhe um teste.
 * As prévias são mini quadros animados só com CSS (sem GIF/vídeo): leves e nítidos em qualquer tela. Elas animam
 * mesmo com "reduzir movimento" ligado, porque a animação é a própria explicação.
 */
import fundoUrl from '../assets/fundo-quadro.jpg';

const PREVIA_VERMELHA = `
  <div class="previa" style="background-image:url('${fundoUrl}')" aria-hidden="true">
    <span class="pv-bola pv-verm"></span>
    <span class="pv-clique"></span>
    <span class="pv-mira pv-mira-verm"></span>
  </div>`;

const PREVIA_AMARELA = `
  <div class="previa" style="background-image:url('${fundoUrl}')" aria-hidden="true">
    <span class="pv-bola pv-amar"></span>
    <span class="pv-mira pv-mira-amar"></span>
  </div>`;

/**
 * Resolve true em "Começar" e false em "Voltar" (ou Esc / clique fora).
 * As prévias das bolas aparecem sempre, abertas (sem recolher depois da primeira vez).
 * @param quandoAmarela frase com o momento exato da bola amarela (`quandoAmarela` em timeline.ts); null = sem bola amarela
 */
export function confirmarInstrucoes(
  titulo: string,
  duracao: string,
  quandoAmarela: string | null,
  extra: { aviso?: string; nota?: string } = {},
): Promise<boolean> {
  const comAmarela = quandoAmarela !== null;
  const dlg = document.createElement('dialog');
  dlg.className = 'popup';
  dlg.setAttribute('aria-labelledby', 'popup-titulo');
  dlg.innerHTML = `
    <h2 id="popup-titulo">${titulo}</h2>
    <p class="popup-dur">${duracao}</p>
    ${extra.aviso ? `<p class="popup-aviso">${extra.aviso}</p>` : ''}
    <div class="previas${comAmarela ? '' : ' uma'}">
      <figure>
        ${PREVIA_VERMELHA}
        <figcaption><strong>Bola vermelha</strong>Leve a mira até ela e clique. Ela some e outra aparece. Depois de alguns
        acertos as bolas ficam menores. Clique errado conta contra a sua precisão.</figcaption>
      </figure>
      ${comAmarela ? `<figure>
        ${PREVIA_AMARELA}
        <figcaption><strong>Bola amarela</strong>Não clique: só mantenha a mira em cima dela enquanto ela anda de um
        lado para o outro.<span class="popup-quando">${quandoAmarela}</span></figcaption>
      </figure>` : ''}
    </div>
    <p class="popup-nota">${extra.nota ?? 'Esc sai do teste a qualquer momento.'}</p>
    <div class="popup-acoes">
      <button type="button" class="btn b-voltar">Voltar</button>
      <button type="button" class="btn btn-prim b-entendi" autofocus>Começar</button>
    </div>`;
  document.body.append(dlg);
  return new Promise((resolve) => {
    let ok = false;
    dlg.querySelector('.b-entendi')!.addEventListener('click', () => {
      ok = true;
      dlg.close();
    });
    dlg.querySelector('.b-voltar')!.addEventListener('click', () => dlg.close());
    // clique fora da caixa = voltar
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close();
    });
    dlg.addEventListener('close', () => {
      dlg.remove();
      resolve(ok);
    });
    dlg.showModal();
  });
}
