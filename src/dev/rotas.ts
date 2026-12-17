/**
 * Só em desenvolvimento: endereços que abrem uma tela direto, sem jogar (demonstrações, simulação, último teste).
 * Ficam fora do build: o main.ts só importa este módulo com `import.meta.env.DEV`.
 */
import type { AcoesResultado } from '../ui/resultado';

type Aba = 'sensi' | 'testar';

export interface ContextoDev {
  palco: HTMLElement;
  casca: (conteudo: (el: HTMLElement) => void, aba?: Aba, o?: { titulo?: string }) => void;
  /** sinal da tela aberta (muda a cada `casca`) */
  sinalTela: () => AbortSignal;
  mostrarConfig: () => void;
  /** relê a configuração salva (depois de gravar ou desfazer a simulação) */
  recarregarConfig: () => void;
  sensAtual: () => number;
  acoesPadrao: (sensSugerida: number, sensAtual: number) => AcoesResultado;
}

/** Abre a tela do endereço (#cena, #demo, …). Devolve false se o endereço não for de desenvolvimento. */
export function abrirRotaDev(c: ContextoDev): boolean {
  const h = location.hash;
  const semHash = (): void => history.replaceState(null, '', location.pathname + location.search);
  if (h.startsWith('#cena')) {
    // #cena, #cena-esticado ou #cena?r=1280x960&m=esticado|bordas|nativo
    const q = new URLSearchParams(h.split('?')[1] ?? '');
    const r = q.get('r')?.split('x').map(Number) as [number, number] | undefined;
    const m = (q.get('m') ?? (h.startsWith('#cena-esticado') ? 'esticado' : 'nativo')) as 'nativo' | 'esticado' | 'bordas';
    void import('./demo').then((d) => d.mostrarCena(c.palco, m, r));
  } else if (h === '#demo') {
    void import('./demo').then((d) => c.casca((el) => d.mostrarDemo(el)));
  } else if (h === '#testar-demo') {
    void import('./demo').then((d) => c.casca((el) => void d.mostrarDemoTestar(el, c.sinalTela()), 'testar'));
  } else if (h === '#simular-1.1') {
    // como se tivesse acabado um teste preciso que saiu 1.10 (grava no histórico do localhost; #simular-desfazer volta)
    void import('./demo').then((d) => {
      d.gravarSimulacao();
      c.recarregarConfig();
      semHash();
      c.casca((el) => void d.mostrarDemoPreciso(el, 'simular', c.acoesPadrao(d.SENS_SIMULADA, c.sensAtual())));
    });
  } else if (h === '#simular-desfazer') {
    void import('./demo').then((d) => {
      const voltou = d.desfazerSimulacao();
      c.recarregarConfig();
      semHash();
      c.mostrarConfig();
      console.info(voltou ? 'Simulação desfeita: histórico e configuração de antes de volta.' : 'Não havia simulação para desfazer.');
    });
  } else if (h.startsWith('#resultado-preciso')) {
    const variante = h.split('-').at(-1) ?? 'manter';
    void import('./demo').then((d) => c.casca((el) => void d.mostrarDemoPreciso(el, variante)));
  } else if (h === '#ultimo-preciso') {
    // a tela de resultado do último teste preciso jogado neste navegador, com "Ver detalhes" aberto
    void import('./ultimo').then((m) =>
      c.casca((el) => void m.mostrarUltimoPreciso(el, (rec, ini) => c.acoesPadrao(rec, ini)), 'sensi', { titulo: 'Resultado' }),
    );
  } else if (h === '#popup') {
    c.mostrarConfig();
    void import('../ui/instrucoes').then((m) => m.confirmarInstrucoes('Teste rápido', '20 bolas vermelhas, cerca de 20 segundos', null));
  } else {
    return false;
  }
  return true;
}
