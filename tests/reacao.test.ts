import { describe, expect, it } from 'vitest';
import { alvoSintetico } from './helpers';
import {
  CONFIG_REACAO,
  comparar,
  criarRng,
  detectarReacao,
  estatisticas,
  reacoesDosFlicks,
  resumir,
  sortearAtraso,
  sortearPosicao,
  type Movimento,
  type Tentativa,
} from '../src/reaction/reacao';

describe('sorteio', () => {
  it('espera aleatória dentro dos limites e não repetitiva', () => {
    const rng = criarRng(5);
    const v = Array.from({ length: 200 }, () => sortearAtraso(rng));
    for (const a of v) {
      expect(a).toBeGreaterThanOrEqual(CONFIG_REACAO.atrasoMinMs);
      expect(a).toBeLessThanOrEqual(CONFIG_REACAO.atrasoMaxMs);
    }
    expect(new Set(v.map((x) => Math.round(x))).size).toBeGreaterThan(150);
  });

  it('posição sempre dentro da área e longe do alvo anterior', () => {
    const rng = criarRng(11);
    const L = 1000;
    const A = 600;
    const borda = CONFIG_REACAO.raioPx + CONFIG_REACAO.margemPx;
    let ant = null;
    for (let i = 0; i < 300; i++) {
      const p = sortearPosicao(rng, L, A, ant);
      expect(p.x).toBeGreaterThanOrEqual(borda);
      expect(p.x).toBeLessThanOrEqual(L - borda);
      expect(p.y).toBeGreaterThanOrEqual(borda);
      expect(p.y).toBeLessThanOrEqual(A - borda);
      if (ant) expect(Math.hypot(p.x - ant.x, p.y - ant.y)).toBeGreaterThanOrEqual(0.25 * A);
      ant = p;
    }
  });
});

describe('detecção da reação (mouse parado ou em movimento)', () => {
  const ALVO = { x: 500, y: 0 };
  const VEL_MIN = CONFIG_REACAO.velMinPx;
  /** gera pontos a cada 2 ms, de t0 a t1, com x(t) dado */
  const trajeto = (t0: number, t1: number, x: (t: number) => number): Movimento[] => {
    const r: Movimento[] = [];
    for (let t = t0; t <= t1; t += 2) r.push({ t, x: x(t), y: 0 });
    return r;
  };

  it('mouse parado: reação = início do movimento em direção ao alvo', () => {
    const pts = [{ t: 900, x: 0, y: 0 }, ...trajeto(1250, 1400, (t) => (t - 1248) * 1.2)];
    const r = detectarReacao(pts, 1000, ALVO, 1400, VEL_MIN).reacaoMs!;
    expect(r).toBeGreaterThanOrEqual(248);
    expect(r).toBeLessThanOrEqual(256);
  });

  it('mouse já indo na direção do alvo: reação = quando acelera', () => {
    const x = (t: number): number => (t < 1300 ? t * 0.3 : 1300 * 0.3 + (t - 1300) * 1.5);
    const r = detectarReacao(trajeto(800, 1450, x), 1000, { x: 2000, y: 0 }, 1450, VEL_MIN).reacaoMs!;
    expect(r).toBeGreaterThanOrEqual(295);
    expect(r).toBeLessThanOrEqual(310);
  });

  it('mouse indo para o lado contrário: reação = quando vira em direção ao alvo', () => {
    // anda para a esquerda (longe do alvo à direita) e vira aos 280 ms
    const x = (t: number): number => (t < 1280 ? -(t - 800) * 0.4 : -(480 * 0.4) + (t - 1280) * 1.2);
    const r = detectarReacao(trajeto(800, 1450, x), 1000, ALVO, 1450, VEL_MIN).reacaoMs!;
    expect(r).toBeGreaterThanOrEqual(275);
    expect(r).toBeLessThanOrEqual(300);
  });

  it('movimento que começa antes de 100 ms não conta como reação', () => {
    // começou a ir para o alvo aos 50 ms: é chute (ou movimento que já existia), não reação
    const pts = [{ t: 900, x: 0, y: 0 }, ...trajeto(1050, 1300, (t) => (t - 1048) * 1.2)];
    expect(detectarReacao(pts, 1000, ALVO, 1300, VEL_MIN).reacaoMs).toBeNull();
    // acelerou aos 60 ms depois de parado: antecipação
    const pts2 = [{ t: 900, x: 0, y: 0 }, ...trajeto(1060, 1300, (t) => (t - 1058) * (t < 1100 ? 0.2 : 1.5))];
    expect(detectarReacao(pts2, 1000, ALVO, 1300, VEL_MIN).reacaoMs).toBeNull();
  });

  it('sem movimento → sem medida', () => {
    expect(detectarReacao([], 1000, ALVO, 1500, VEL_MIN).motivo).toBe('sem-movimento');
    expect(detectarReacao([{ t: 900, x: 0, y: 0 }, { t: 1200, x: 0.5, y: 0 }], 1000, ALVO, 1500, VEL_MIN).motivo).toBe(
      'sem-movimento',
    );
  });
});

describe('estatísticas', () => {
  it('média, mediana, melhor, pior e desvio', () => {
    const e = estatisticas([300, 200, 250, 250])!;
    expect(e.n).toBe(4);
    expect(e.media).toBe(250);
    expect(e.mediana).toBe(250);
    expect(e.melhor).toBe(200);
    expect(e.pior).toBe(300);
    expect(e.desvio).toBeCloseTo(Math.sqrt(5000 / 3), 6);
    expect(estatisticas([270, 280, 290])!.mediana).toBe(280);
    expect(estatisticas([])).toBeNull();
  });

  it('comparação com a referência', () => {
    expect(comparar(250, 273).texto).toBe('23 ms mais rápido que a referência');
    expect(comparar(300, 273).diffMs).toBe(27);
    expect(comparar(275, 273).texto).toBe('praticamente igual à referência');
  });

  it('resumo ignora alvos sem reação só na estatística de reação', () => {
    const t = (reacaoMs: number | null, cliqueMs: number, cliquesFora = 0): Tentativa => ({
      indice: 0, x: 0, y: 0, atrasoMs: 500, reacaoMs, cliqueMs, cliquesFora,
    });
    const r = resumir([t(250, 500), t(null, 520, 1), t(270, 480)], 2);
    expect(r.reacao!.n).toBe(2);
    expect(r.reacao!.mediana).toBe(260);
    expect(r.clique!.n).toBe(3);
    expect(r.cliquesFora).toBe(1);
    expect(r.semReacao).toBe(1);
    expect(r.antecipacoes).toBe(2);
  });
});

describe('reação nos flicks do teste de sensibilidade', () => {
  it('mede a pausa antes do flick (perfil de movimento humano)', () => {
    const alvo = alvoSintetico(30, 1.5, [
      { ate: 0, dur: 0, pausa: 220 },
      { ate: 1, dur: 300, pausa: 50 },
    ]);
    const [r] = reacoesDosFlicks([alvo]);
    expect(r).toBeGreaterThanOrEqual(220);
    expect(r).toBeLessThanOrEqual(250);
  });

  it('ignora micro-ajustes, alvos não acertados e movimentos antes de 100 ms', () => {
    const micro = alvoSintetico(5, 0.6, [{ ate: 0, dur: 0, pausa: 220 }, { ate: 1, dur: 200, pausa: 50 }], { tipo: 'micro' });
    const semAcerto = { ...alvoSintetico(30, 1.5, [{ ate: 0, dur: 0, pausa: 220 }, { ate: 1, dur: 300, pausa: 50 }]), tAcerto: undefined };
    const chute = alvoSintetico(30, 1.5, [{ ate: 1, dur: 300, pausa: 50 }]);
    expect(reacoesDosFlicks([micro, semAcerto, chute])).toEqual([]);
  });
});
