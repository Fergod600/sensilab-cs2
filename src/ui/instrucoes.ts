/** Pop-up com as instruções das bolas, mostrado quando o jogador escolhe um teste. */
import { INSTRUCOES_ALVOS } from '../aim/instrucoes';

/** Resolve true em "Entendi" e false em "Voltar" (ou Esc). */
export function confirmarInstrucoes(titulo: string, duracao: string): Promise<boolean> {
  const dlg = document.createElement('dialog');
  dlg.className = 'popup';
  dlg.setAttribute('aria-labelledby', 'popup-titulo');
  dlg.innerHTML = `
    <h2 id="popup-titulo">${titulo}</h2>
    <p class="popup-dur">${duracao}</p>
    <div class="legenda-alvos">${INSTRUCOES_ALVOS}</div>
    <p class="popup-nota">Esc sai do teste a qualquer momento.</p>
    <div class="popup-acoes">
      <button type="button" class="btn b-voltar">Voltar</button>
      <button type="button" class="btn btn-prim b-entendi" autofocus>Entendi</button>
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
