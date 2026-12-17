/** Pop-ups modais e a confirmação de "Apagar histórico", iguais em todas as telas. */

/**
 * Abre um pop-up (`<dialog class="popup">`, título com id `popup-titulo`) e resolve com a escolha: cada seletor de
 * `botoes` fecha o pop-up com o seu valor; Esc ou clique fora da caixa fecham com `padrao`.
 */
export function abrirPopup<T>(html: string, padrao: T, botoes: Record<string, T>): Promise<T> {
  const dlg = document.createElement('dialog');
  dlg.className = 'popup';
  dlg.setAttribute('aria-labelledby', 'popup-titulo');
  dlg.innerHTML = html;
  document.body.append(dlg);
  return new Promise((resolve) => {
    let escolha = padrao;
    for (const [seletor, valor] of Object.entries(botoes)) {
      dlg.querySelector(seletor)!.addEventListener('click', () => {
        escolha = valor;
        dlg.close();
      });
    }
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

/**
 * "Apagar histórico" pede confirmação no próprio rodapé: o botão `gatilho` troca o rodapé pelo `aviso` com
 * "Cancelar" (volta como estava, com o foco no botão) e "Apagar tudo" (chama `apagar`).
 */
export function confirmarApagar(rodape: HTMLElement, gatilho: string, aviso: string, apagar: () => void): void {
  const antes = rodape.innerHTML;
  const pedir = (): void => {
    rodape.innerHTML = `<p class="hist-aviso" role="alert">${aviso}</p>
      <div class="hist-aviso-acoes">
        <button type="button" class="btn-link b-apagar-nao">Cancelar</button>
        <button type="button" class="btn-perigo forte b-apagar-sim">Apagar tudo</button>
      </div>`;
    const nao = rodape.querySelector<HTMLButtonElement>('.b-apagar-nao')!;
    nao.focus();
    nao.addEventListener('click', () => {
      rodape.innerHTML = antes;
      ligar();
      rodape.querySelector<HTMLButtonElement>(gatilho)?.focus();
    });
    rodape.querySelector('.b-apagar-sim')!.addEventListener('click', apagar);
  };
  const ligar = (): void => rodape.querySelector(gatilho)?.addEventListener('click', pedir);
  ligar();
}
