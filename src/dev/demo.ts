/**
 * Apenas em desenvolvimento (`npm run dev`, abrir com #demo): mostra a tela de resultado com dados sintéticos,
 * para revisar o layout sem precisar jogar o teste. Não entra no build de produção.
 */
import { metricasAlvo, metricasTracking, type MetricasAlvo } from '../analysis/metrics';
import { sugerir } from '../analysis/suggest';
import { estatisticas } from '../reaction/reacao';
import { CS2 } from '../core/games';
import { telaResultado } from '../ui/resultado';
import { alvoSintetico, trackingSintetico } from '../../tests/helpers';

export function mostrarDemo(el: HTMLElement): void {
  const alvos: MetricasAlvo[] = [];
  for (let i = 0; i < 8; i++) {
    const over = i % 3 !== 2;
    alvos.push(
      metricasAlvo(
        alvoSintetico(
          18 + i * 4,
          1.5,
          over
            ? [{ ate: 1.15 + (i % 3) * 0.08, dur: 250, pausa: 80 }, { ate: 1, dur: 140, pausa: 40 }]
            : [{ ate: 0.85, dur: 250, pausa: 80 }, { ate: 1, dur: 140, pausa: 40 }],
          { id: i },
        ),
      )!,
    );
  }
  for (let i = 0; i < 5; i++) {
    alvos.push(
      metricasAlvo(
        alvoSintetico(3 + i, 0.6, [{ ate: 1.1, dur: 150, pausa: 60 }, { ate: 1, dur: 90, pausa: 30 }], {
          id: 8 + i,
          tipo: 'micro',
          ruido: 0.15,
        }),
      )!,
    );
  }
  const naoAcertado = { ...alvos[alvos.length - 1]!, acertou: false, overshoot: 0, overshootPct: 0 };
  alvos.push(naoAcertado);
  const trk = metricasTracking(trackingSintetico(0.8), 1.2, 0);
  const s = sugerir({ jogo: CS2, sens: 1.6, dpi: 800, rawInput: true, alvos, tracking: trk });
  const nada = (): void => undefined;
  telaResultado(
    el,
    CS2,
    s,
    [],
    { testarSugerida: nada, repetir: nada, refinar: nada, configurar: nada, limparHistorico: nada },
    estatisticas([231, 248, 262, 219, 240, 255]),
  );
}

/** #cena: quadro com um alvo na borda do campo de visão e a mira no centro (sem pointer lock). */
export async function mostrarCena(
  palco: HTMLElement,
  modo: 'nativo' | 'esticado' | 'bordas',
  resolucao?: [number, number],
): Promise<void> {
  const { QuadroMira } = await import('../aim/quadro');
  const { sortearMapa } = await import('../aim/mapas');
  const { calcProjecao } = await import('../core/fov');
  const [w, h] = resolucao ?? (modo === 'nativo' ? [1920, 1080] : [1280, 960]);
  const res = { largura: w, altura: h };
  const p = calcProjecao(CS2, res, modo, window.innerWidth / window.innerHeight);
  palco.hidden = false;
  palco.innerHTML = '';
  palco.insertAdjacentHTML(
    'beforeend',
    `<div class="mira-hud"><span class="hud-bloco">Flicks</span><span class="hud-tempo">12,4</span><span class="hud-rotulo">${w}×${h} ${modo} · janela ${window.innerWidth}×${window.innerHeight}</span></div>`,
  );
  const q = new QuadroMira(palco, p, modo === 'esticado', sortearMapa().url);
  if (location.hash.includes('aviso')) {
    // tela de preparo da bola amarela
    palco.insertAdjacentHTML(
      'beforeend',
      '<div class="mira-centro"><span class="mira-aviso"><strong>Agora siga a bola amarela</strong>Coloque a mira em cima dela e acompanhe quando ela andar. Não clique.<b>4</b></span></div>',
    );
    q.mostrarAlvo(-20, 0, 1.2, 'amarelo');
    q.posicionarMira(-5, -8);
    return;
  }
  // alvo encostado na borda direita e um amarelo à esquerda
  q.mostrarAlvo(p.hfov / 2 - 1.5, 0, 1.5);
  q.posicionarMira(-20, 5);
  window.addEventListener('resize', () => {
    q.ajustarTamanho();
    q.mostrarAlvo(p.hfov / 2 - 1.5, 0, 1.5);
    q.posicionarMira(-20, 5);
  });
}

/** #reacao-demo: resultado do teste de reação com dados sintéticos. */
export async function mostrarDemoReacao(el: HTMLElement): Promise<void> {
  const { concluirDemo } = await import('../ui/reacao');
  const reacoes = [262, 241, 298, 255, null, 233, 281, 247, 270, 226, 309, 251, 244, null, 266, 238, 259, 290, 249, 236];
  concluirDemo(
    el,
    reacoes.map((r, i) => ({
      indice: i,
      x: 0,
      y: 0,
      atrasoMs: 400 + ((i * 137) % 1000),
      reacaoMs: r,
      motivoSemReacao: r === null ? ('sem-movimento' as const) : undefined,
      cliqueMs: (r ?? 250) + 160 + ((i * 53) % 90),
      cliquesFora: i % 7 === 0 ? 1 : 0,
    })),
  );
}
