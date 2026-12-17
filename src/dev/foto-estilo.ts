/**
 * Só em desenvolvimento: "foto" do estilo calculado de cada elemento da tela aberta (e dos ::before/::after), para
 * provar que uma limpeza de CSS não mudou nada na tela. Uso no console (ou pelo navegador do app):
 *   const f = await import('/src/dev/foto-estilo.ts');
 *   await f.guardar('antes:config');      // tira a foto e guarda no IndexedDB
 *   await f.comparar('antes:config');     // compara a tela de agora com a foto guardada
 */
const PROPS = [
  'display', 'position', 'top', 'right', 'bottom', 'left', 'z-index', 'width', 'height', 'min-width', 'max-width',
  'min-height', 'max-height', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top',
  'padding-right', 'padding-bottom', 'padding-left', 'box-sizing', 'overflow-x', 'overflow-y', 'visibility', 'opacity',
  'color', 'background-color', 'background-image', 'background-size', 'background-position', 'background-repeat',
  'border-top', 'border-right', 'border-bottom', 'border-left', 'border-radius', 'outline', 'outline-offset',
  'box-shadow', 'text-shadow', 'filter', 'backdrop-filter', 'transform', 'mask-image', 'font-family', 'font-size',
  'font-weight', 'font-style', 'font-stretch', 'font-variation-settings', 'line-height', 'letter-spacing',
  'text-align', 'text-transform', 'text-decoration-line', 'white-space', 'word-break', 'flex-direction', 'flex-wrap',
  'flex-grow', 'flex-shrink', 'flex-basis', 'justify-content', 'align-items', 'align-self', 'gap', 'row-gap',
  'column-gap', 'grid-template-columns', 'grid-template-rows', 'grid-column', 'grid-row', 'order', 'cursor',
  'pointer-events', 'animation-name', 'animation-duration', 'transition-property', 'transition-duration', 'content',
  'list-style-type', 'object-fit', 'aspect-ratio', 'fill', 'stroke', 'stroke-width', 'stroke-dasharray',
] as const;

type Foto = Record<string, string>;

function caminho(el: Element): string {
  const partes: string[] = [];
  for (let e: Element | null = el; e && e !== document.documentElement; e = e.parentElement) {
    const irmaos = e.parentElement ? [...e.parentElement.children].filter((x) => x.tagName === e!.tagName) : [];
    partes.unshift(`${e.tagName.toLowerCase()}${irmaos.length > 1 ? `:${irmaos.indexOf(e)}` : ''}`);
  }
  return partes.join('>');
}

function estilo(el: Element, pseudo?: string): string {
  const cs = getComputedStyle(el, pseudo);
  if (pseudo && (cs.content === 'none' || cs.content === 'normal')) return '';
  return PROPS.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(';');
}

export function fotografar(): Foto {
  const f: Foto = {};
  for (const el of document.querySelectorAll('*')) {
    const c = caminho(el);
    f[c] = estilo(el);
    for (const ps of ['::before', '::after']) {
      const v = estilo(el, ps);
      if (v) f[c + ps] = v;
    }
  }
  return f;
}

function banco(): Promise<IDBDatabase> {
  return new Promise((ok, erro) => {
    const r = indexedDB.open('sensilab-fotos', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('fotos');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error);
  });
}

async function operar<T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await banco();
  return new Promise<T>((ok, erro) => {
    const r = f(db.transaction('fotos', modo).objectStore('fotos'));
    r.onsuccess = () => ok(r.result as T);
    r.onerror = () => erro(r.error);
  });
}

export async function guardar(nome: string): Promise<number> {
  const f = fotografar();
  await operar('readwrite', (s) => s.put(f, nome));
  return Object.keys(f).length;
}

/** Diferenças entre a tela de agora e a foto `nome`: elementos que sumiram, apareceram ou mudaram (com as props). */
export async function comparar(nome: string): Promise<{ elementos: number; diferencas: string[] }> {
  const antes = await operar<Foto | undefined>('readonly', (s) => s.get(nome));
  if (!antes) return { elementos: 0, diferencas: [`sem foto "${nome}"`] };
  const agora = fotografar();
  const dif: string[] = [];
  for (const k of new Set([...Object.keys(antes), ...Object.keys(agora)])) {
    const a = antes[k];
    const b = agora[k];
    if (a === b) continue;
    if (a === undefined || b === undefined) {
      dif.push(`${a === undefined ? '+' : '-'} ${k}`);
      continue;
    }
    const pa = a.split(';');
    const pb = b.split(';');
    dif.push(`~ ${k}: ${pa.map((x, i) => (x !== pb[i] ? `${x} → ${pb[i]!.split(':').slice(1).join(':')}` : '')).filter(Boolean).join(' | ')}`);
  }
  return { elementos: Object.keys(agora).length, diferencas: dif };
}

/**
 * Compara a tela de agora com o CSS de agora e com outro CSS (texto), na mesma página e no mesmo estado: serve para
 * telas difíceis de repetir (teste rodando, pop-up aberto). Troca o <style> do style.css, fotografa e devolve.
 */
export function compararCss(outroCss: string): string[] {
  const el = [...document.querySelectorAll('style')].find((s) => s.textContent?.includes('--bola-') || s.textContent?.includes('--mira:'));
  if (!el) return ['sem <style> do style.css'];
  const atual = el.textContent!;
  const a = fotografar();
  el.textContent = outroCss;
  const b = fotografar();
  el.textContent = atual;
  const dif: string[] = [];
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (a[k] === b[k]) continue;
    if (a[k] === undefined || b[k] === undefined) { dif.push(`${a[k] === undefined ? '-' : '+'} ${k}`); continue; }
    const pa = a[k]!.split(';'), pb = b[k]!.split(';');
    dif.push(`~ ${k}: ${pa.map((x, i) => (x !== pb[i] ? `${x} (antes: ${pb[i]!.split(':').slice(1).join(':')})` : '')).filter(Boolean).join(' | ')}`);
  }
  return dif;
}
