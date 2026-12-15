import { describe, expect, it } from 'vitest';
import { contarArranques, indiceDificuldade, metricasAlvo, metricasTracking, reamostrar } from '../src/analysis/metrics';
import { alvoSintetico, trackingSintetico } from './helpers';

describe('reamostrar', () => {
  it('mantém a posição entre eventos e termina no último ponto', () => {
    const pts = reamostrar(
      [
        { t: 0, yaw: 0, pitch: 0 },
        { t: 10, yaw: 1, pitch: 0 },
        { t: 13, yaw: 2, pitch: 0 },
      ],
      0,
      4,
    );
    expect(pts.map((p) => p.t)).toEqual([0, 4, 8, 12, 13]);
    expect(pts.map((p) => p.x)).toEqual([0, 0, 0, 1, 2]);
  });
});

describe('contarArranques', () => {
  it('conta subidas acima do limiar com histerese', () => {
    const v = [0, 50, 0, 0, 30, 25, 0, 40, 0];
    expect(contarArranques(v, 0, 20)).toBe(3);
  });
});

describe('metricasAlvo', () => {
  it('movimento perfeito: sem overshoot, sem undershoot, eficiência ~1', () => {
    const a = alvoSintetico(30, 1.5, [{ ate: 1, dur: 250, pausa: 60 }]);
    const m = metricasAlvo(a)!;
    expect(m.distancia).toBeCloseTo(30, 6);
    expect(m.overshoot).toBe(0);
    expect(m.undershoot).toBe(0);
    expect(m.correcoes).toBe(0);
    expect(m.eficiencia).toBeCloseTo(1, 2);
    expect(m.acertou).toBe(true);
  });

  it('overshoot de 30%: detecta ~7.5° além da borda', () => {
    const a = alvoSintetico(30, 1.5, [
      { ate: 1.3, dur: 250, pausa: 80 },
      { ate: 1, dur: 150, pausa: 60 },
    ]);
    const m = metricasAlvo(a)!;
    expect(m.overshoot).toBeCloseTo(9 - 1.5, 1);
    expect(m.undershoot).toBe(0);
    expect(m.correcoes).toBeGreaterThanOrEqual(1);
    expect(m.eficiencia).toBeGreaterThan(1.5);
  });

  it('undershoot de 30%: detecta ~7.5° antes da borda e correções', () => {
    const a = alvoSintetico(30, 1.5, [
      { ate: 0.7, dur: 250, pausa: 80 },
      { ate: 0.9, dur: 150, pausa: 80 },
      { ate: 1, dur: 120, pausa: 60 },
    ]);
    const m = metricasAlvo(a)!;
    // a parada é detectada quando a velocidade cai abaixo de 10% do pico, um pouco antes de 21°
    expect(m.undershoot).toBeGreaterThanOrEqual(7.5);
    expect(m.undershoot).toBeLessThan(7.8);
    expect(m.overshoot).toBe(0);
    expect(m.correcoes).toBe(2);
    expect(m.eficiencia).toBeCloseTo(1, 1);
  });

  it('erro do fim do movimento principal: negativo quando para antes, ~0 de lado sem desvio lateral', () => {
    const m = metricasAlvo(alvoSintetico(30, 1.5, [{ ate: 0.7, dur: 250, pausa: 80 }, { ate: 1, dur: 150, pausa: 60 }]))!;
    expect(m.erroFimPrincipal).toBeCloseTo(-(m.undershoot + m.raio), 5);
    expect(Math.abs(m.erroLateral)).toBeLessThan(0.01);
  });

  it('funciona para alvos à esquerda (yaw negativo) e atravessando ±180°', () => {
    const a = alvoSintetico(20, 1.5, [{ ate: 1.2, dur: 200, pausa: 80 }, { ate: 1, dur: 120, pausa: 40 }]);
    const espelhado = {
      ...a,
      yaw: 170 - 20,
      amostras: a.amostras.map((s) => ({ ...s, yaw: 170 - s.yaw })),
    };
    const atravessa = {
      ...a,
      yaw: -170,
      amostras: a.amostras.map((s) => ({ ...s, yaw: ((170 + s.yaw + 180) % 360) - 180 })),
    };
    const m0 = metricasAlvo(a)!;
    expect(metricasAlvo(espelhado)!.overshoot).toBeCloseTo(m0.overshoot, 6);
    expect(metricasAlvo(atravessa)!.overshoot).toBeCloseTo(m0.overshoot, 6);
    expect(metricasAlvo(atravessa)!.distancia).toBeCloseTo(20, 6);
  });

  it('tremor perto do alvo aumenta inversões por segundo', () => {
    const limpo = metricasAlvo(alvoSintetico(10, 0.6, [{ ate: 1, dur: 200, pausa: 300 }]))!;
    const tremido = metricasAlvo(
      alvoSintetico(10, 0.6, [{ ate: 1, dur: 200, pausa: 300 }], { ruido: 0.4 }),
    )!;
    expect(tremido.inversoesPorSeg).toBeGreaterThan(limpo.inversoesPorSeg + 5);
  });
});

describe('metricasTracking', () => {
  it('atrasado 1° → viés −1, 100% no alvo com raio 1.2', () => {
    const m = metricasTracking(trackingSintetico(-1), 1.2, 0)!;
    expect(m.vies).toBeCloseTo(-1, 6);
    expect(m.noAlvo).toBe(1);
  });
  it('adiantado 2° → viés +2, fora do alvo', () => {
    const m = metricasTracking(trackingSintetico(2), 1.2, 0)!;
    expect(m.vies).toBeCloseTo(2, 6);
    expect(m.noAlvo).toBe(0);
  });
  it('ignora o início do bloco', () => {
    const frames = trackingSintetico(0, 400);
    expect(metricasTracking(frames, 1.2, 0)).toBeNull();
  });
});

describe('métricas do estudo da NVIDIA', () => {
  it('índice de dificuldade de Fitts (Shannon)', () => {
    expect(indiceDificuldade(30, 1.5)).toBeCloseTo(Math.log2(11), 10);
  });

  it('reação e pico de velocidade do movimento principal', () => {
    const a = alvoSintetico(30, 1.5, [
      { ate: 0, dur: 0, pausa: 200 },
      { ate: 1, dur: 250, pausa: 60 },
    ]);
    const m = metricasAlvo(a)!;
    expect(m.reacaoMs).not.toBeNull();
    expect(m.reacaoMs!).toBeGreaterThan(170);
    expect(m.reacaoMs!).toBeLessThan(260);
    // perfil mínimo-jerk: pico = 1,875 × D / T = 225 °/s (a média móvel achata um pouco)
    expect(m.picoVel).toBeGreaterThan(200);
    expect(m.picoVel).toBeLessThan(235);
  });
});
