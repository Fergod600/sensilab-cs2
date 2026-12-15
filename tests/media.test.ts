import { describe, expect, it } from 'vitest';
import { sensiMedia } from '../src/analysis/media';
import { calcCm360 } from '../src/core/sensitivity';
import { PONTUACAO_VERSAO, type ItemHistorico } from '../src/storage/history';

const YAW = 0.022;
let seq = 0;

function item(sens: number, extra: Partial<ItemHistorico> = {}): ItemHistorico {
  const dpi = extra.dpi ?? 800;
  return {
    id: `i${seq++}`,
    data: '2026-12-14T12:00:00Z',
    tipo: 'rodada',
    jogoId: 'cs2',
    dpi,
    sensAtual: 1.25,
    sensRecomendada: sens,
    faixa: [sens * 0.95, sens * 1.05],
    cm360Atual: calcCm360(1.25, dpi, YAW),
    cm360Recomendado: calcCm360(sens, dpi, YAW),
    direcao: 'manter',
    confianca: 'alta',
    rawInput: true,
    ...extra,
  };
}

describe('sensi média', () => {
  it('precisa de pelo menos 2 testes do jogo', () => {
    expect(sensiMedia([item(1.2)], 'cs2', YAW)).toBeNull();
    expect(sensiMedia([item(1.2), item(1.3, { jogoId: 'outro' })], 'cs2', YAW)).toBeNull();
  });

  it('pesos iguais: fica entre as duas sensis', () => {
    const m = sensiMedia([item(1.0), item(1.5)], 'cs2', YAW)!;
    expect(m.sens).toBeGreaterThan(1.0);
    expect(m.sens).toBeLessThan(1.5);
    expect(m.n).toBe(2);
  });

  it('o teste com melhor desempenho puxa a média para ele', () => {
    const v = PONTUACAO_VERSAO;
    const m = sensiMedia([item(1.0, { pontuacao: 4, pontuacaoVersao: v }), item(1.5, { pontuacao: 2, pontuacaoVersao: v })], 'cs2', YAW)!;
    // pesos 1 e 0,25: a média fica bem mais perto de 1.0
    expect(Math.abs(m.sens - 1.0)).toBeLessThan(Math.abs(m.sens - 1.5));
    expect(m.pesos.get([...m.pesos.keys()][1]!)).toBeCloseTo(0.25, 6);
  });

  it('pontuação de outro cálculo não se compara: conta como sem dado', () => {
    // a antiga (sem versão = 1) é numericamente maior, mas é de outra escala
    const antiga = item(1.5, { pontuacao: 10 });
    const nova = item(1.0, { pontuacao: 4, pontuacaoVersao: PONTUACAO_VERSAO });
    const m = sensiMedia([nova, antiga], 'cs2', YAW)!;
    expect(m.pesos.get(nova.id)).toBeCloseTo(1, 6);
    expect(m.pesos.get(antiga.id)).toBeCloseTo(0.5, 6);
  });

  it('teste preciso pesa o dobro do rápido; confiança baixa pesa menos', () => {
    const a = item(1.0, { tipo: 'refino' });
    const b = item(1.5, { confianca: 'baixa' });
    const m = sensiMedia([a, b], 'cs2', YAW)!;
    expect(m.pesos.get(a.id)).toBeCloseTo(2 * 0.5, 6);
    expect(m.pesos.get(b.id)).toBeCloseTo(0.4 * 0.5, 6);
  });

  it('média em cm/360: DPI diferente não distorce, e volta no DPI mais recente', () => {
    // mesma sensibilidade física (mesmo cm/360) com DPI 400 e 800
    const m = sensiMedia([item(1.0, { dpi: 800 }), item(2.0, { dpi: 400 })], 'cs2', YAW)!;
    expect(m.sens).toBeCloseTo(1.0, 6);
    expect(m.dpi).toBe(800);
  });

  it('usa só os 10 testes mais recentes', () => {
    const h = [...Array.from({ length: 10 }, () => item(1.0)), item(3.0)];
    expect(sensiMedia(h, 'cs2', YAW)!.sens).toBeCloseTo(1.0, 6);
  });
});
