import { describe, expect, it } from 'vitest';
import { fraseTestar, mesmaSens, resumoTestar, sensParaTestar } from '../src/analysis/testar';
import type { AlvoRegistro } from '../src/aim/types';
import { CS2 } from '../src/core/games';
import { calcCm360 } from '../src/core/sensitivity';
import type { ItemHistorico, ItemTestar } from '../src/storage/history';

function alvo(id: number, tempo: number | null, cliquesErrados = 0): AlvoRegistro {
  return {
    id,
    tipo: 'micro',
    yaw: 0,
    pitch: 0,
    raio: 0.6,
    tInicio: 1000 * id,
    tAcerto: tempo === null ? undefined : 1000 * id + tempo,
    amostras: [{ t: 1000 * id, yaw: 0, pitch: 0 }],
    cliquesErrados,
  };
}

function hist(p: Partial<ItemHistorico>): ItemHistorico {
  return {
    id: 'x',
    data: '2026-12-16T15:00:00.000Z',
    tipo: 'refino',
    jogoId: CS2.id,
    dpi: 800,
    sensAtual: 1.25,
    sensRecomendada: 1.1,
    faixa: [1, 1.2],
    cm360Atual: calcCm360(1.25, 800, CS2.yaw),
    cm360Recomendado: calcCm360(1.1, 800, CS2.yaw),
    direcao: 'reduzir',
    confianca: 'alta',
    rawInput: true,
    ...p,
  };
}

function treino(sens: number, precisao: number, reacaoMs: number | null = 250): ItemTestar {
  return {
    id: 'y',
    data: '2026-12-16T15:00:00.000Z',
    jogoId: CS2.id,
    sens,
    dpi: 800,
    cm360: calcCm360(sens, 800, CS2.yaw),
    precisao,
    reacaoMs,
    tempoBolaMs: 600,
    acertos: 28,
    total: 30,
    cliquesErrados: 3,
  };
}

describe('resumoTestar', () => {
  it('precisão = acertos ÷ (acertos + cliques errados); bola perdida no tempo não é clique', () => {
    const r = resumoTestar([alvo(1, 500), alvo(2, 700, 2), alvo(3, null, 1), alvo(4, 600)]);
    expect(r.total).toBe(4);
    expect(r.acertos).toBe(3);
    expect(r.cliquesErrados).toBe(3);
    expect(r.precisao).toBeCloseTo(3 / 6);
    expect(r.tempoBolaMs).toBe(600);
  });
  it('sem nenhum clique: precisão 0 e sem tempos', () => {
    const r = resumoTestar([alvo(1, null)]);
    expect(r.precisao).toBe(0);
    expect(r.tempoBolaMs).toBeNull();
    expect(r.reacaoMs).toBeNull();
  });
});

describe('sensParaTestar', () => {
  const cfg = { sens: 1.25, dpi: 800 };
  it('sem teste de sensibilidade: a sensi da configuração', () => {
    expect(sensParaTestar([], cfg, CS2)).toEqual({ sens: 1.25, origem: 'config' });
  });
  it('com teste: a sensi recomendada pelo mais recente (o histórico vem do mais novo)', () => {
    const s = sensParaTestar([hist({ sensRecomendada: 1.1 }), hist({ sensRecomendada: 2, tipo: 'rodada' })], cfg, CS2);
    expect(s).toMatchObject({ sens: 1.1, origem: 'teste', tipo: 'refino' });
  });
  it('DPI trocado desde o teste: converte pelo cm/360 (mesma velocidade)', () => {
    const s = sensParaTestar([hist({ sensRecomendada: 1.1 })], { sens: 0.6, dpi: 1600 }, CS2);
    expect(s.sens).toBeCloseTo(0.55, 2);
  });
  it('só conta o jogo atual', () => {
    expect(sensParaTestar([hist({ jogoId: 'outro' })], cfg, CS2).origem).toBe('config');
  });
});

describe('fraseTestar', () => {
  const c = CS2.sensi.casas;
  it('primeiro teste', () => {
    expect(fraseTestar({ sens: 1.1, precisao: 0.8, reacaoMs: 250 }, [], c)).toEqual([
      'Seu primeiro teste aqui. Jogue outra sensi para comparar as duas.',
    ]);
  });
  it('mesma sensi: diferença de precisão em pontos, e o último com outra sensi', () => {
    const l = fraseTestar({ sens: 1.1, precisao: 0.84, reacaoMs: 245 }, [treino(1.1, 0.78, 262), treino(1.25, 0.8, 255)], c);
    expect(l[0]).toBe(`Com ${(1.1).toFixed(c)}: 6 pontos de precisão a mais que no seu último teste com ela (78%, reação 262 ms).`);
    expect(l[1]).toBe(`Seu último teste com ${(1.25).toFixed(c)}: precisão 80%, reação 255 ms.`);
    expect(l.at(-1)).toMatch(/algumas vezes/);
  });
  it('precisão menor e igual', () => {
    expect(fraseTestar({ sens: 1.1, precisao: 0.77, reacaoMs: 250 }, [treino(1.1, 0.78)], c)[0]).toMatch(/1 ponto de precisão a menos/);
    expect(fraseTestar({ sens: 1.1, precisao: 0.78, reacaoMs: 250 }, [treino(1.1, 0.78)], c)[0]).toMatch(/a mesma precisão/);
  });
  it('só outra sensi antes: não inventa comparação com a mesma', () => {
    const l = fraseTestar({ sens: 1.1, precisao: 0.8, reacaoMs: 250 }, [treino(1.25, 0.8, null)], c);
    expect(l[0]).toBe(`Seu último teste com ${(1.25).toFixed(c)}: precisão 80%, reação —.`);
  });
  it('mesma sensi = mesma na tela (arredondada)', () => {
    expect(mesmaSens(1.1, 1.1000001, c)).toBe(true);
    expect(mesmaSens(1.1, 1.2, c)).toBe(false);
  });
});
