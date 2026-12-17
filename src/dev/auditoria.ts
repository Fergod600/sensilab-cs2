/**
 * Só em desenvolvimento: `__auditar()` no console mostra os problemas de acessibilidade mais comuns da tela aberta.
 * - contraste de texto abaixo do AA (4,5:1; 3:1 para texto grande), aproximado: sobre foto conta o fundo escuro;
 * - botões, links e campos sem nome acessível;
 * - rolagem horizontal (algo saindo da tela).
 */
type Rgba = [number, number, number, number];

const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;

function rgba(cor: string): Rgba {
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = '#000';
  ctx.fillStyle = cor;
  ctx.fillRect(0, 0, 1, 1);
  const d = ctx.getImageData(0, 0, 1, 1).data;
  return [d[0]!, d[1]!, d[2]!, d[3]! / 255];
}

function luminancia([r, g, b]: number[]): number {
  const f = (c: number): number => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
}

/** Fundo efetivo: as cores dos ancestrais empilhadas sobre o preto da página. */
function fundo(el: Element): number[] {
  const pilha: Rgba[] = [];
  for (let e: Element | null = el; e; e = e.parentElement) {
    const c = rgba(getComputedStyle(e).backgroundColor);
    if (c[3] > 0) pilha.push(c);
    if (c[3] >= 0.99) break;
  }
  let cor = [10, 12, 20];
  for (const c of pilha.reverse()) cor = cor.map((v, i) => v * (1 - c[3]) + c[i]! * c[3]);
  return cor;
}

export interface Auditoria {
  contrasteBaixo: string[];
  semNome: string[];
  rolagemHorizontal: boolean;
}

export function auditar(raiz: ParentNode = document.body): Auditoria {
  const contrasteBaixo: string[] = [];
  const vistos = new Set<string>();
  for (const el of raiz.querySelectorAll('*')) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())) continue;
    const caixa = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (!caixa.width || cs.visibility === 'hidden' || el.closest('[hidden]')) continue;
    const t = rgba(cs.color);
    const b = fundo(el);
    let op = 1;
    for (let e: Element | null = el; e; e = e.parentElement) op *= parseFloat(getComputedStyle(e).opacity);
    const texto = b.map((v, i) => (t[i]! * t[3] + v * (1 - t[3])) * op + v * (1 - op));
    const l1 = luminancia(texto);
    const l2 = luminancia(b);
    const cr = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    const px = parseFloat(cs.fontSize);
    const grande = px >= 24 || (px >= 18.66 && Number(cs.fontWeight) >= 700);
    if (cr >= (grande ? 3 : 4.5)) continue;
    const k = (el.textContent ?? '').trim().slice(0, 50);
    if (vistos.has(k)) continue;
    vistos.add(k);
    contrasteBaixo.push(`${cr.toFixed(2)} (${px}px) "${k}"`);
  }
  const semNome = [...raiz.querySelectorAll<HTMLElement>('button, a, input, select, textarea, [role=button]')]
    .filter((e) => e.offsetParent !== null)
    .filter(
      (e) =>
        !(
          e.getAttribute('aria-label') ||
          e.getAttribute('aria-labelledby') ||
          e.getAttribute('title') ||
          e.textContent?.trim() ||
          (e as HTMLInputElement).labels?.length
        ),
    )
    .map((e) => e.outerHTML.slice(0, 90));
  return { contrasteBaixo, semNome, rolagemHorizontal: document.documentElement.scrollWidth > innerWidth };
}

(globalThis as { __auditar?: typeof auditar }).__auditar = auditar;
