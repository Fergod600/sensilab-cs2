/**
 * Apenas em desenvolvimento (`npm run dev`, abrir com #demo): mostra a tela de resultado com dados sintéticos,
 * para revisar o layout sem precisar jogar o teste. Não entra no build de produção.
 */
import { metricasAlvo, metricasTracking, type MetricasAlvo } from '../analysis/metrics';
import { sugerir } from '../analysis/suggest';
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
  telaResultado(el, CS2, s, alvos, [], {
    testarSugerida: nada,
    repetir: nada,
    refinar: nada,
    configurar: nada,
    limparHistorico: nada,
  });
}

/** #cena: renderiza a cena com alvos em ângulos conhecidos para conferir o FOV (sem pointer lock). */
export async function mostrarCena(palco: HTMLElement, modo: 'nativo' | 'esticado'): Promise<void> {
  const { CenaMira } = await import('../aim/scene');
  const { calcProjecao } = await import('../core/fov');
  const res = modo === 'esticado' ? { largura: 1280, altura: 960 } : { largura: 1920, altura: 1080 };
  const p = calcProjecao(CS2, res, modo, 16 / 9);
  palco.hidden = false;
  palco.innerHTML = '<canvas class="mira-canvas"></canvas><div class="mira-cruz"></div>';
  const cena = new CenaMira(palco.querySelector('canvas')!, p, modo === 'esticado');
  // alvo na borda horizontal: yaw = hfov/2 deve encostar na borda da imagem
  cena.mostrarAlvo(p.hfov / 2 - 1.5, 0, 1.5);
  cena.render(0, 0);
}
