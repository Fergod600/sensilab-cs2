/**
 * Só em desenvolvimento (npm run dev): guarda os dados brutos de cada rodada (trajetória da mira, alvos, tracking)
 * para análise fora do app. Fica salvo no IndexedDB do navegador, então recarregar a página não apaga.
 * Um botão no canto baixa tudo num JSON; outro limpa. No build de produção este módulo não entra.
 */
import type { RegistroRodada } from '../aim/types';
import { baixarJson, nomeArquivo, rodadaBruta, type RodadaBruta } from '../storage/brutos';

const BANCO = 'sensilab-dev';
const LOJA = 'rodadas';

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, erro) => {
    const req = indexedDB.open(BANCO, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(LOJA, { autoIncrement: true });
    req.onsuccess = () => ok(req.result);
    req.onerror = () => erro(req.error);
  });
}

async function operar<T>(modo: IDBTransactionMode, f: (loja: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrir();
  try {
    return await new Promise<T>((ok, erro) => {
      const req = f(db.transaction(LOJA, modo).objectStore(LOJA));
      req.onsuccess = () => ok(req.result);
      req.onerror = () => erro(req.error);
    });
  } finally {
    db.close();
  }
}

export const todas = (): Promise<RodadaBruta[]> => operar('readonly', (l) => l.getAll() as IDBRequest<RodadaBruta[]>);

export async function guardarRodada(r: Omit<RodadaBruta, 'quando' | 'registro'>, reg: RegistroRodada): Promise<void> {
  try {
    await operar('readwrite', (l) => l.add(rodadaBruta(r, reg)));
  } catch (e) {
    console.error('Não foi possível guardar a rodada bruta', e);
  }
  await pintar();
}

async function baixar(): Promise<void> {
  baixarJson({ versao: 1, rodadas: await todas() }, nomeArquivo('sensilab-rodadas'));
}

let painel: HTMLDivElement | null = null;

/** Mostra (ou atualiza) os botões no canto da tela. */
export async function pintar(): Promise<void> {
  if (!painel) {
    painel = document.createElement('div');
    painel.style.cssText =
      'position:fixed;right:12px;bottom:12px;z-index:9999;display:flex;gap:6px;font:13px system-ui;opacity:.85';
    const estilo =
      'padding:8px 12px;border-radius:8px;border:1px solid #888;background:#1b1f27;color:#e6e6e6;cursor:pointer;font:inherit';
    const bBaixar = document.createElement('button');
    bBaixar.type = 'button';
    bBaixar.dataset.papel = 'baixar';
    bBaixar.title = 'Só em desenvolvimento: baixa a trajetória completa das rodadas gravadas';
    bBaixar.style.cssText = estilo;
    bBaixar.addEventListener('click', () => void baixar());
    const bLimpar = document.createElement('button');
    bLimpar.type = 'button';
    bLimpar.textContent = 'Limpar';
    bLimpar.title = 'Apaga as rodadas gravadas (depois de baixar)';
    bLimpar.style.cssText = estilo;
    bLimpar.addEventListener('click', () => {
      if (!confirm('Apagar todas as rodadas gravadas? Baixe antes se ainda precisar delas.')) return;
      void operar('readwrite', (l) => l.clear()).then(pintar);
    });
    painel.append(bBaixar, bLimpar);
    document.body.appendChild(painel);
  }
  let n = 0;
  try {
    n = await operar('readonly', (l) => l.count());
  } catch {
    /* sem IndexedDB: mostra 0 */
  }
  const b = painel.querySelector<HTMLButtonElement>('[data-papel="baixar"]')!;
  b.textContent = `Baixar dados brutos (${n} rodada${n === 1 ? '' : 's'})`;
  b.disabled = n === 0;
}
