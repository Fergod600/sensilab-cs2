/**
 * Captura do mouse: Pointer Lock com raw input (unadjustedMovement) quando disponível.
 * Fontes: web.dev/articles/disable-mouse-acceleration, MDN Pointer Lock API.
 */

export interface ResultadoTrava {
  /** true se o navegador aceitou unadjustedMovement (sem aceleração do sistema). */
  raw: boolean;
}

type ComOpcoes = (opts?: { unadjustedMovement?: boolean }) => Promise<void> | void;

/** Pede pointer lock tentando primeiro raw input. Deve ser chamado dentro de um clique. */
export async function travarPonteiro(el: HTMLElement): Promise<ResultadoTrava> {
  const req = el.requestPointerLock.bind(el) as ComOpcoes;
  try {
    const r = req({ unadjustedMovement: true });
    if (r && typeof (r as Promise<void>).then === 'function') {
      await r;
      return { raw: true };
    }
    // navegador antigo: não retorna promise e ignora as opções
    await esperarTrava(el);
    return { raw: false };
  } catch (e) {
    const nome = (e as DOMException | undefined)?.name;
    if (nome === 'NotSupportedError') {
      const r = req();
      if (r && typeof (r as Promise<void>).then === 'function') await r;
      else await esperarTrava(el);
      return { raw: false };
    }
    throw e;
  }
}

function esperarTrava(el: HTMLElement): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.pointerLockElement === el) return resolve();
    const ok = (): void => {
      limpar();
      if (document.pointerLockElement === el) resolve();
      else reject(new Error('Pointer lock não ativado'));
    };
    const erro = (): void => {
      limpar();
      reject(new Error('Pointer lock recusado'));
    };
    const limpar = (): void => {
      document.removeEventListener('pointerlockchange', ok);
      document.removeEventListener('pointerlockerror', erro);
    };
    document.addEventListener('pointerlockchange', ok);
    document.addEventListener('pointerlockerror', erro);
  });
}

export function soltarPonteiro(): void {
  if (document.pointerLockElement) document.exitPointerLock();
}

export type OuvinteMovimento = (dx: number, dy: number, t: number) => void;

/**
 * Escuta movimento relativo do mouse. Usa `pointerrawupdate` (frequência máxima, Chromium) quando existe,
 * e cai para `mousemove` se o evento raw não trouxer movementX (ex.: Firefox < 148).
 * Nunca soma as duas fontes.
 * Retorna a função para parar de ouvir.
 */
export function ouvirMovimento(cb: OuvinteMovimento): () => void {
  const temRaw = 'onpointerrawupdate' in window;
  let fonte: 'raw' | 'move' = temRaw ? 'raw' : 'move';
  let rawSoma = 0;
  let moveEventos = 0;

  const onRaw = (e: Event): void => {
    const pe = e as PointerEvent;
    rawSoma += Math.abs(pe.movementX) + Math.abs(pe.movementY);
    if (fonte === 'raw') cb(pe.movementX, pe.movementY, performance.now());
  };
  const onMove = (e: MouseEvent): void => {
    if (fonte === 'raw') {
      if (e.movementX !== 0 || e.movementY !== 0) moveEventos++;
      // pointerrawupdate existe mas não entrega movimento → troca para mousemove
      if (moveEventos > 15 && rawSoma === 0) fonte = 'move';
      return;
    }
    cb(e.movementX, e.movementY, performance.now());
  };
  if (temRaw) document.addEventListener('pointerrawupdate', onRaw);
  document.addEventListener('mousemove', onMove);
  return () => {
    if (temRaw) document.removeEventListener('pointerrawupdate', onRaw);
    document.removeEventListener('mousemove', onMove);
  };
}

export function suportaPointerLock(): boolean {
  return typeof document !== 'undefined' && 'requestPointerLock' in document.documentElement;
}

/** Dispositivo sem mouse (toque) ou tela pequena demais para o teste. */
export function ehDispositivoMovel(): boolean {
  const grosso = window.matchMedia('(pointer: coarse)').matches;
  const fino = window.matchMedia('(any-pointer: fine)').matches;
  return (grosso && !fino) || window.innerWidth < 900;
}
