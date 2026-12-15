import { describe, expect, it } from 'vitest';
import { metricasAlvo, metricasTracking, type MetricasAlvo } from '../src/analysis/metrics';
import {
  AJUSTE_MAX,
  calcComponentes,
  FAIXA_OTIMA_CM,
  fatorDoVies,
  limitarFaixaOtima,
  pontosPorAlvo,
  semAquecimento,
  testeT,
  iniciarRefino,
  pontuacaoRodada,
  refinoConcluido,
  registrarEtapa,
  sensDaEtapa,
  sugerir,
} from '../src/analysis/suggest';
import { CS2 } from '../src/core/games';
import { calcCm360, sensFromCm360 } from '../src/core/sensitivity';
import { alvoSintetico, trackingSintetico, type Fase } from './helpers';

function lote(fases: Fase[], n = 10, ruido = 0): MetricasAlvo[] {
  return Array.from({ length: n }, (_, i) =>
    metricasAlvo(alvoSintetico(20 + i * 3, 1.5, fases, { id: i, ruido }))!,
  );
}

const OVERSHOOT: Fase[] = [
  { ate: 1.25, dur: 250, pausa: 80 },
  { ate: 0.97, dur: 150, pausa: 60 },
  { ate: 1, dur: 80, pausa: 40 },
];
const UNDERSHOOT: Fase[] = [
  { ate: 0.75, dur: 250, pausa: 80 },
  { ate: 0.9, dur: 150, pausa: 80 },
  { ate: 1, dur: 120, pausa: 40 },
];
const PERFEITO: Fase[] = [{ ate: 1, dur: 250, pausa: 60 }];

const base = { jogo: CS2, sens: 2, dpi: 800, rawInput: true };

describe('sugerir', () => {
  it('muito overshoot → reduzir', () => {
    const s = sugerir({ ...base, alvos: lote(OVERSHOOT), tracking: null });
    expect(s.direcao).toBe('reduzir');
    expect(s.sensRecomendada).toBeLessThan(2);
    expect(s.cm360Recomendado).toBeGreaterThan(s.cm360Atual);
  });

  it('muito undershoot + correções → aumentar', () => {
    const s = sugerir({ ...base, alvos: lote(UNDERSHOOT), tracking: null });
    expect(s.direcao).toBe('aumentar');
    expect(s.sensRecomendada).toBeGreaterThan(2);
  });

  it('equilibrado → manter', () => {
    const s = sugerir({ ...base, alvos: lote(PERFEITO), tracking: null });
    expect(s.direcao).toBe('manter');
    expect(s.sensRecomendada).toBe(2);
    expect(s.faixa[0]).toBeLessThan(2);
    expect(s.faixa[1]).toBeGreaterThan(2);
  });

  it('ajuste nunca passa de ±15% por rodada', () => {
    const extremo: Fase[] = [
      { ate: 2.5, dur: 250, pausa: 80 },
      { ate: 1, dur: 200, pausa: 40 },
    ];
    const s = sugerir({ ...base, alvos: lote(extremo, 10, 0.5), tracking: null });
    expect(s.sensRecomendada).toBeGreaterThanOrEqual(2 * (1 - AJUSTE_MAX) - 0.005);
    const u: Fase[] = [
      { ate: 0.3, dur: 250, pausa: 80 },
      { ate: 0.6, dur: 200, pausa: 80 },
      { ate: 0.85, dur: 200, pausa: 80 },
      { ate: 1, dur: 200, pausa: 40 },
    ];
    const s2 = sugerir({ ...base, alvos: lote(u), tracking: null });
    expect(s2.sensRecomendada).toBeLessThanOrEqual(2 * (1 + AJUSTE_MAX) + 0.005);
  });

  it('cm/360 da sugestão é consistente com a sensi recomendada', () => {
    const s = sugerir({ ...base, alvos: lote(OVERSHOOT), tracking: null });
    expect(s.cm360Recomendado).toBeCloseTo(calcCm360(s.sensRecomendada, 800, CS2.yaw), 10);
    expect(s.edpiRecomendado).toBeCloseTo(800 * s.sensRecomendada, 10);
  });

  it('tracking adiantado empurra para reduzir quando o resto está neutro', () => {
    const trk = metricasTracking(trackingSintetico(3), 1.2, 0);
    const s = sugerir({ ...base, alvos: lote(PERFEITO), tracking: trk });
    expect(s.vies).toBeGreaterThan(0);
  });

  it('sem raw input → confiança baixa e aviso', () => {
    const s = sugerir({ ...base, rawInput: false, alvos: lote(OVERSHOOT), tracking: null });
    expect(s.confianca).toBe('baixa');
    expect(s.avisos.join(' ')).toMatch(/raw input/);
  });

  it('poucos alvos → confiança baixa', () => {
    const s = sugerir({ ...base, alvos: lote(OVERSHOOT, 3), tracking: null });
    expect(s.confianca).toBe('baixa');
  });

  it('sem nenhum acerto não quebra', () => {
    const s = sugerir({ ...base, alvos: [], tracking: null });
    expect(s.direcao).toBe('manter');
    expect(s.explicacao.length).toBeGreaterThan(0);
  });

  it('explicação em português menciona a direção', () => {
    const s = sugerir({ ...base, alvos: lote(OVERSHOOT), tracking: null });
    expect(s.explicacao.join(' ')).toMatch(/reduzir/);
  });
});

describe('embasamento da pesquisa', () => {
  it('undershoot pesa menos que overshoot do mesmo tamanho (Elliott et al. 2004)', () => {
    const m = lote(PERFEITO)[0]!;
    const over = { ...m, overshoot: 2, overshootPct: 0.1, undershoot: 0, undershootPct: 0 };
    const under = { ...m, overshoot: 0, overshootPct: 0, undershoot: 2, undershootPct: 0.1 };
    const cOver = calcComponentes([over], null).overUnder;
    const cUnder = calcComponentes([under], null).overUnder;
    expect(cOver).toBeGreaterThan(0);
    expect(cUnder).toBeLessThan(0);
    expect(Math.abs(cUnder)).toBeLessThan(Math.abs(cOver));
  });

  it('não aumenta a sensi para menos de 20 cm/360 (Boudaoud et al.)', () => {
    const sensRapida = sensFromCm360(21, 800, CS2.yaw);
    const s = sugerir({ ...base, sens: sensRapida, alvos: lote(UNDERSHOOT), tracking: null });
    expect(s.cm360Recomendado).toBeGreaterThanOrEqual(FAIXA_OTIMA_CM[0] - 0.1);
    expect(s.avisos.join(' ')).toMatch(/NVIDIA/);
  });

  it('não reduz a sensi para mais de 80 cm/360', () => {
    const sensLenta = sensFromCm360(78, 800, CS2.yaw);
    const s = sugerir({ ...base, sens: sensLenta, alvos: lote(OVERSHOOT), tracking: null });
    expect(s.cm360Recomendado).toBeLessThanOrEqual(FAIXA_OTIMA_CM[1] + 0.3);
  });

  it('fora da faixa, a sensi só anda em direção a ela', () => {
    const muitoRapida = sensFromCm360(12, 800, CS2.yaw);
    expect(limitarFaixaOtima(muitoRapida, 1.1, 800, CS2.yaw)).toEqual({ sens: muitoRapida, limitou: true });
    const r = limitarFaixaOtima(muitoRapida, 0.9, 800, CS2.yaw);
    expect(r.limitou).toBe(false);
    expect(r.sens).toBeCloseTo(muitoRapida * 0.9, 10);
  });

  it('dentro da faixa não limita', () => {
    expect(limitarFaixaOtima(2, 0.9, 800, CS2.yaw)).toEqual({ sens: 1.8, limitou: false });
  });
});

describe('estudo da NVIDIA aplicado', () => {
  it('mais correções puxam para reduzir, não para aumentar (correções crescem com a sensi)', () => {
    const umaCorrecao: Fase[] = [
      { ate: 0.7, dur: 220, pausa: 90 },
      { ate: 1, dur: 150, pausa: 40 },
    ];
    const tresCorrecoes: Fase[] = [
      { ate: 0.7, dur: 220, pausa: 90 },
      { ate: 0.82, dur: 110, pausa: 90 },
      { ate: 0.92, dur: 100, pausa: 90 },
      { ate: 1, dur: 100, pausa: 40 },
    ];
    const a = sugerir({ ...base, alvos: lote(umaCorrecao), tracking: null });
    const b = sugerir({ ...base, alvos: lote(tresCorrecoes), tracking: null });
    expect(a.componentes.correcoes).toBe(0);
    expect(b.componentes.correcoes).toBeGreaterThan(0.5);
    expect(b.vies).toBeGreaterThan(a.vies);
  });

  it('mão perto da velocidade máxima do braço → aumentar (sensi muito baixa)', () => {
    const sensLenta = sensFromCm360(150, 800, CS2.yaw);
    const rapido: Fase[] = [{ ate: 1, dur: 150, pausa: 60 }];
    const s = sugerir({ ...base, sens: sensLenta, alvos: lote(rapido), tracking: null });
    expect(s.componentes.velocidadeMao).toBeGreaterThan(0.5);
    expect(s.direcao).toBe('aumentar');
  });

  it('a mesma mão, com sensi normal, não dispara o sinal de velocidade', () => {
    const s = sugerir({ ...base, alvos: lote([{ ate: 1, dur: 150, pausa: 60 }]), tracking: null });
    expect(s.componentes.velocidadeMao).toBe(0);
  });

  it('aquecimento: tira os 2 primeiros alvos só quando sobram pelo menos 6', () => {
    const ids = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i }));
    expect(semAquecimento(ids(10)).map((a) => a.id)).toEqual([2, 3, 4, 5, 6, 7, 8, 9]);
    expect(semAquecimento(ids(7))).toHaveLength(7);
  });

  it('pontuação desconta o tempo de reação', () => {
    const comEspera: Fase[] = [
      { ate: 0, dur: 0, pausa: 220 },
      { ate: 1, dur: 250, pausa: 60 },
    ];
    const alvos = Array.from({ length: 8 }, (_, i) => metricasAlvo(alvoSintetico(30, 1.5, comEspera, { id: i }))!);
    const m = alvos[0]!;
    expect(m.reacaoMs).not.toBeNull();
    const p = pontosPorAlvo(alvos, null);
    // sem bola amarela o bônus de tracking é 0,7
    const semDesconto = (m.dificuldade / (m.tempoMs / 1000)) * 0.7;
    expect(p[0]!).toBeGreaterThan(semDesconto * 1.6);
  });

  it('teste t: sinal e tamanho', () => {
    expect(testeT([1, 1.1, 0.9, 1], [2, 2.1, 1.9, 2])).toBeGreaterThan(5);
    expect(testeT([2, 2.1, 1.9], [1, 1.1, 0.9])).toBeLessThan(-5);
    expect(testeT([1], [2])).toBe(0);
  });

  it('refino: diferença dentro do ruído mantém o centro', () => {
    const e = registrarEtapa(iniciarRefino(2), 2, [5, 7, 4, 8, 6, 5, 7, 6], [6, 5, 8, 4, 7, 7, 5, 6.5]);
    expect(e.centro).toBe(2);
    expect(Math.abs(e.historico[0]!.t!)).toBeLessThan(1);
  });

  it('refino: diferença clara escolhe o lado vencedor', () => {
    const e = registrarEtapa(iniciarRefino(2), 2, [5, 5.2, 4.9, 5.1, 5, 4.8], [6, 6.2, 5.9, 6.1, 6, 5.8]);
    expect(e.centro).toBe(2.3);
  });
});

describe('fatorDoVies', () => {
  it('zona morta', () => expect(fatorDoVies(0.05)).toBe(1));
  it('limites', () => {
    expect(fatorDoVies(1)).toBeCloseTo(0.85, 10);
    expect(fatorDoVies(-1)).toBeCloseTo(1.15, 10);
  });
});

describe('refino (PSA)', () => {
  it('converge para o lado vencedor e reduz o delta pela metade', () => {
    let e = iniciarRefino(2);
    expect(sensDaEtapa(e, 2)).toEqual({ baixa: 1.7, alta: 2.3 });
    e = registrarEtapa(e, 2, 10, 8); // baixa venceu
    expect(e.centro).toBe(1.7);
    expect(e.delta).toBeCloseTo(0.075, 10);
    e = registrarEtapa(e, 2, 5, 9); // alta venceu
    expect(e.centro).toBeCloseTo(1.83, 2);
    e = registrarEtapa(e, 2, 10, 10.1); // empate → centro mantém
    expect(e.centro).toBeCloseTo(1.83, 2);
    e = registrarEtapa(e, 2, 1, 1);
    expect(refinoConcluido(e)).toBe(true);
    expect(e.historico).toHaveLength(4);
  });

  it('pontuação maior para rodadas mais rápidas', () => {
    const rapido = lote([{ ate: 1, dur: 200, pausa: 40 }]);
    const lento = lote(UNDERSHOOT);
    expect(pontuacaoRodada(rapido, null)).toBeGreaterThan(pontuacaoRodada(lento, null));
  });
});
