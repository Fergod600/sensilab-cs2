/**
 * Atalhos de teclado das telas de resultado. Ignorados quando o foco está num campo, botão ou pop-up
 * (o próprio navegador já trata Espaço/Enter nesses casos).
 */
export type MapaAtalhos = Partial<Record<'espaco' | 'r', () => void>>;

export function ligarAtalhos(sinal: AbortSignal, mapa: MapaAtalhos): void {
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const alvo = e.target as HTMLElement | null;
      if (alvo?.closest('input, select, textarea, button, summary, dialog, [contenteditable]')) return;
      if (document.querySelector('dialog[open]') || document.pointerLockElement) return;
      const acao = e.code === 'Space' ? mapa.espaco : e.key.toLowerCase() === 'r' ? mapa.r : undefined;
      if (!acao) return;
      e.preventDefault();
      acao();
    },
    { signal: sinal },
  );
}
