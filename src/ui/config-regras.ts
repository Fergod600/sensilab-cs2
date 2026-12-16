/** Regras da tela de configuração que não dependem do navegador (testáveis sem DOM). */

/** Número com vírgula decimal, como se escreve em português ("0,05"). */
export function numBr(x: number): string {
  return String(x).replace('.', ',');
}

/** Mensagem de erro da sensi ('' = valor bom). `valor` é o texto do campo, `lido` o número lido dele. */
export function erroSens(valor: string, lido: number, min: number, max: number, jogo: string): string {
  if (!valor.trim()) return `Digite a sua sensi atual do ${jogo}.`;
  if (!(lido >= min && lido <= max)) return `A sensi vai de ${numBr(min)} a ${numBr(max)}.`;
  return '';
}

export const DPI_MIN = 100;
export const DPI_MAX = 32000;

/** Mensagem de erro do DPI ('' = valor bom). */
export function erroDpi(valor: string, lido: number): string {
  if (!valor.trim()) return 'Digite o DPI do seu mouse.';
  if (!(Number.isFinite(lido) && lido >= DPI_MIN && lido <= DPI_MAX)) return `O DPI vai de ${DPI_MIN} a ${DPI_MAX}.`;
  return '';
}

/**
 * Aviso de calibração antes do teste: com zoom do Windows (125%, 150%…) o navegador pode mudar a velocidade do mouse.
 * Só no Windows (no Mac a tela retina sempre tem zoom 2 e isso não muda o mouse) e só se ainda não calibrou.
 * Devolve o zoom em % ou null quando não precisa avisar.
 */
export function zoomParaAvisar(dpr: number, windows: boolean, fatorCalibracao: number): number | null {
  if (!windows || fatorCalibracao !== 1) return null;
  const pct = Math.round(dpr * 100);
  return Math.abs(pct - 100) >= 5 ? pct : null;
}
