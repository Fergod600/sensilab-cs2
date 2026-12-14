import { describe, expect, it } from 'vitest';
import {
  CONFIG_REACAO,
  comparar,
  criarRng,
  detectarReacao,
  estatisticas,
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

describe('detecção da reação', () => {
  const mov = (pares: Array<[number, number]>): Movimento[] => pares.map(([t, x]) => ({ t, x, y: 0 }));

  it('reação = primeiro ponto que passa do limiar', () => {
    const m = mov([
      [1000, 100],
      [1200, 101],
      [1250, 102],
      [1260, 104],
      [1270, 120],
    ]);
    expect(detectarReacao(m, 1000, null)).toEqual({ reacaoMs: 260 });
  });

  it('ignora movimentos anteriores ao alvo', () => {
    const m = mov([
      [900, 0],
      [950, 50],
      [1300, 50],
      [1310, 60],
    ]);
    expect(detectarReacao(m, 1000, 500).reacaoMs).toBe(310);
  });

  it('mouse em movimento quando o alvo apareceu → sem medida', () => {
    expect(detectarReacao(mov([[1100, 0], [1150, 10]]), 1000, 950)).toEqual({ reacaoMs: null, motivo: 'movendo' });
  });

  it('menos de 100 ms → antecipação', () => {
    expect(detectarReacao(mov([[1000, 0], [1060, 10]]), 1000, null).motivo).toBe('antecipou');
  });

  it('sem movimento → sem medida', () => {
    expect(detectarReacao([], 1000, null).motivo).toBe('sem-movimento');
    expect(detectarReacao(mov([[1100, 0], [1200, 1]]), 1000, null).motivo).toBe('sem-movimento');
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
