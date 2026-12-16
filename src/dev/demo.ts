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

/**
 * #resultado-preciso-manter | -pico | -passo: o resultado do teste preciso com uma curva sintética (melhor perto de
 * 1.07 a 800 DPI, como no teste real de 16/12), partindo de 1.25 (manter), 2.00 (ir para o pico) ou 0.70.
 */
export async function mostrarDemoPreciso(el: HTMLElement, variante: string): Promise<void> {
  const { comSugestao, curvaPessoal } = await import('../analysis/curva');
  const { fecharPreciso, iniciarPreciso } = await import('../analysis/preciso');
  const { calcCm360 } = await import('../core/sensitivity');
  const { telaResultadoRefino } = await import('../ui/resultado');
  const pares: [number, number][] = [[0.52, 3], [0.42, 2.77], [0.36, 2.44], [0.62, 1.68], [0.61, 1.67], [0.63, 1.66], [0.67, 1.61]];
  const cmPico = calcCm360(1.07, 800, CS2.yaw);
  const ruido = [1.04, 0.96, 1.02, 0.98, 1.05, 0.95, 1.01, 0.99, 1.03, 0.97, 1, 1.02];
  const rodadas = pares.flat().map((sens, r) => {
    const cm = calcCm360(sens, 800, CS2.yaw);
    return {
      cm,
      alvos: ruido.map((f, i): [number, 0 | 1] => {
        const micro = i % 4 === 3 ? 1 : 0;
        return [6 * Math.exp(-0.2 * Math.log2(cm / cmPico) ** 2) * (micro ? 0.8 : 1) * f * ruido[(i + r) % ruido.length]!, micro];
      }),
    };
  });
  const curva = curvaPessoal([rodadas])!;
  const inicial = variante === 'pico' ? 2 : variante === 'passo' ? 0.7 : 1.25;
  const e = {
    ...iniciarPreciso(inicial, [], 800, CS2),
    etapa: pares.length,
    historico: pares.map(([baixa, alta], i) => ({ baixa, alta, pontosBaixa: 5, pontosAlta: 5, escolhida: i === 3 ? baixa : i === 5 ? alta : inicial })),
  };
  const fim = fecharPreciso(e, curva, 800, CS2);
  // passo parcial forçado na variante "passo" (na curva sintética a certeza sai alta demais para ele aparecer)
  const fimVar = variante === 'passo' ? { ...fim, sens: 0.85, desfecho: 'passo' as const } : fim;
  const nada = (): void => undefined;
  telaResultadoRefino(
    el,
    CS2,
    e,
    fimVar,
    inicial,
    800,
    true,
    [],
    { testarSugerida: nada, repetir: nada, refinar: nada, configurar: nada, limparHistorico: nada, baixarDados: nada },
    estatisticas([171, 160, 175, 162, 168]),
    comSugestao(curva, calcCm360(fimVar.sens, 800, CS2.yaw)),
  );
}
