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

const CHAVE_VISTOS = 'sensilab:instrucoes-vistas:v1';

/** Pop-ups que a pessoa já confirmou com "Entendi" (por título). */
function vistos(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(CHAVE_VISTOS) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function marcarVisto(titulo: string): void {
  try {
    const v = vistos();
    if (!v.includes(titulo)) localStorage.setItem(CHAVE_VISTOS, JSON.stringify([...v, titulo]));
  } catch {
    /* armazenamento indisponível: mostra completo de novo na próxima vez */
  }
}

/**
 * Resolve true em "Entendi" e false em "Voltar" (ou Esc / clique fora).
 * Na primeira vez as prévias das bolas aparecem abertas; depois ficam recolhidas em "Rever como funcionam as bolas"
 * (o aviso, que muda o jeito de jogar, continua sempre à vista).
 * @param quandoAmarela frase com o momento exato da bola amarela (`quandoAmarela` em timeline.ts); null = sem bola amarela
 */
export function confirmarInstrucoes(
  titulo: string,
  duracao: string,
  quandoAmarela: string | null,
  extra: { aviso?: string; nota?: string } = {},
): Promise<boolean> {
  const comAmarela = quandoAmarela !== null;
  const jaViu = vistos().includes(titulo);
  const dlg = document.createElement('dialog');
  dlg.className = 'popup';
  dlg.setAttribute('aria-labelledby', 'popup-titulo');
  dlg.innerHTML = `
    <h2 id="popup-titulo">${titulo}</h2>
    <p class="popup-dur">${duracao}</p>
    ${extra.aviso ? `<p class="popup-aviso">${extra.aviso}</p>` : ''}
    ${jaViu ? '<details class="popup-rever"><summary>Rever como funcionam as bolas</summary>' : ''}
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
    ${jaViu ? '</details>' : ''}
    <p class="popup-nota">${extra.nota ?? 'Esc sai do teste a qualquer momento.'}</p>
    <div class="popup-acoes">
      <button type="button" class="btn b-voltar">Voltar</button>
      <button type="button" class="btn btn-prim b-entendi" autofocus>Entendi</button>
    </div>`;
  document.body.append(dlg);
  return new Promise((resolve) => {
    let ok = false;
    dlg.querySelector('.b-entendi')!.addEventListener('click', () => {
      ok = true;
      marcarVisto(titulo);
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
