import { describe, expect, it } from 'vitest';
import { metricasAlvo, metricasTracking, type MetricasAlvo } from '../src/analysis/metrics';
import {
  CENTRO_CM,
  estimarLog2,
  FAIXA_OTIMA_CM,
  fatorDaEstimativa,
  INCLINACAO_NEUTRA,
  PASSO_MAX,
  sinaisRodada,
  limitarFaixaOtima,
  pontosComparacao,
  pontosPorAlvo,
  semAquecimento,
  testeT,
  testeTPareado,
  pontosComparacaoIds,
  PONTUACAO_CURVA,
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

/** Flicks em que a mão está no limite: o tempo cresce com a distância, o pico de velocidade não. */
function loteMaoNoLimite(n = 10): MetricasAlvo[] {
  return Array.from({ length: n }, (_, i) => {
    const D = 15 + i * 5;
    return metricasAlvo(alvoSintetico(D, 1.5, [{ ate: 1, dur: D * 12, pausa: 60 }], { id: i }))!;
  });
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
/** Sensi em que o giro fica em CENTRO_CM (40 cm/360) com 800 DPI. */
const SENS_CENTRO = sensFromCm360(CENTRO_CM, 800, CS2.yaw);

describe('sugerir', () => {
  it('muito overshoot → reduzir', () => {
    const s = sugerir({ ...base, alvos: lote(OVERSHOOT), tracking: null });
    expect(s.direcao).toBe('reduzir');
    expect(s.sensRecomendada).toBeLessThan(2);
    expect(s.cm360Recomendado).toBeGreaterThan(s.cm360Atual);
  });

  it('cliques fora e inclinação não mudam a estimativa (hábitos do jogador nas gravações reais)', () => {
    const limpo = sinaisRodada(lote(PERFEITO))!;
    expect(estimarLog2({ ...limpo, erroClique: 0.4 }, 40)).toBe(estimarLog2(limpo, 40));
    expect(estimarLog2({ ...limpo, inclinacaoPico: 0.2 }, 40)).toBe(estimarLog2(limpo, 40));
    expect(sinaisRodada(loteMaoNoLimite())!.inclinacaoPico).toBeLessThan(0.3);
  });

  it('muitos cliques fora ganham um aviso de pressa na explicação', () => {
    const alvos = lote(PERFEITO).map((a) => ({ ...a, cliquesErrados: 1 }));
    const s = sugerir({ ...base, sens: SENS_CENTRO, alvos, tracking: null });
    expect(s.explicacao.join(' ')).toMatch(/pressa/);
  });

  it('undershoot sozinho não muda a sensi (Elliott et al. 2004)', () => {
    const a = sugerir({ ...base, sens: SENS_CENTRO, alvos: lote(UNDERSHOOT), tracking: null });
    const b = sugerir({ ...base, sens: SENS_CENTRO, alvos: lote(PERFEITO), tracking: null });
    expect(a.estimativa).toBeCloseTo(b.estimativa, 6);
  });

  it('rodada típica perto de 40 cm/360 (~1 overshoot a cada 4 alvos) → manter', () => {
    const alvos = lote(PERFEITO).map((a, i) => (i % 4 === 0 ? metricasAlvo(alvoSintetico(20 + i * 3, 1.5, OVERSHOOT, { id: i }))! : a));
    const s = sugerir({ ...base, sens: SENS_CENTRO, alvos, tracking: null });
    expect(s.direcao).toBe('manter');
    expect(s.faixa[0]).toBeLessThan(s.sensRecomendada);
    expect(s.faixa[1]).toBeGreaterThan(s.sensRecomendada);
  });

  it('passo por rodada limitado a dobrar ou cortar pela metade', () => {
    expect(fatorDaEstimativa(10)).toBeCloseTo(2 ** PASSO_MAX, 10);
    expect(fatorDaEstimativa(-10)).toBeCloseTo(2 ** -PASSO_MAX, 10);
    expect(fatorDaEstimativa(0.1)).toBe(1);
  });

  it('cm/360 da sugestão é consistente com a sensi recomendada', () => {
    const s = sugerir({ ...base, alvos: lote(OVERSHOOT), tracking: null });
    expect(s.cm360Recomendado).toBeCloseTo(calcCm360(s.sensRecomendada, 800, CS2.yaw), 10);
    expect(s.edpiRecomendado).toBeCloseTo(800 * s.sensRecomendada, 10);
  });

  it('tracking não muda a sugestão (o atraso nas gravações era igual em qualquer sensi)', () => {
    const trk = metricasTracking(trackingSintetico(-3), 1.2, 0);
    const s = sugerir({ ...base, alvos: lote(PERFEITO), tracking: trk });
    const s0 = sugerir({ ...base, alvos: lote(PERFEITO), tracking: null });
    expect(s.estimativa).toBe(s0.estimativa);
    expect(s.explicacao.join(' ')).toMatch(/atrasado/);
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
  it('não aumenta a sensi para menos de 20 cm/360 (Boudaoud et al.)', () => {
    const sensRapida = sensFromCm360(21, 800, CS2.yaw);
    const s = sugerir({ ...base, sens: sensRapida, alvos: loteMaoNoLimite(), tracking: null });
    expect(s.cm360Recomendado).toBeGreaterThanOrEqual(FAIXA_OTIMA_CM[0] - 0.1);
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
  it('mais overshoot puxa para reduzir (sensi alta; Casiez et al. 2008)', () => {
    const limpo = sinaisRodada(lote(PERFEITO))!;
    expect(estimarLog2({ ...limpo, overshootPond: 0.8 }, 40)).toBeLessThan(estimarLog2(limpo, 40));
  });

  it('overshoot nos alvos difíceis pesa mais que nos fáceis (Casiez, NVIDIA, Bohan)', () => {
    // 8 alvos analisados; um overshoot no alvo mais difícil (mais longe) contra um no mais fácil
    const alvos = lote(PERFEITO);
    const over = metricasAlvo(alvoSintetico(20 + 9 * 3, 1.5, OVERSHOOT, { id: 9 }))!;
    const overFacil = metricasAlvo(alvoSintetico(20 + 2 * 3, 1.5, OVERSHOOT, { id: 2 }))!;
    const dificil = sinaisRodada(alvos.map((a) => (a.id === 9 ? over : a)))!;
    const facil = sinaisRodada(alvos.map((a) => (a.id === 2 ? overFacil : a)))!;
    expect(dificil.overshoot).toBe(facil.overshoot);
    expect(dificil.overshootPond).toBeGreaterThan(facil.overshootPond);
  });

  it('mão perto da velocidade máxima do braço: nunca sugere reduzir (Casiez et al. 2008)', () => {
    const rapido: Fase[] = [{ ate: 1, dur: 150, pausa: 60 }];
    const lenta = sinaisRodada(lote(rapido), 150)!;
    expect(lenta.maoLimite).toBeGreaterThan(0.5);
    expect(sinaisRodada(lote(rapido), 40)!.maoLimite).toBe(0);
    const s = sugerir({ ...base, sens: sensFromCm360(150, 800, CS2.yaw), alvos: lote(rapido), tracking: null });
    expect(s.direcao).toBe('aumentar');
    expect(s.explicacao.join(' ')).toMatch(/velocidade máxima/);
    // muito overshoot pediria reduzir, mas com a mão no limite a sugestão fica em manter
    const comOver = lote(rapido).map((a) => ({ ...a, overshoot: 1, overshootPct: 0.2 }));
    const r = sugerir({ ...base, sens: sensFromCm360(70, 800, CS2.yaw), alvos: comOver, tracking: null });
    expect(r.sinais!.maoLimite).toBeGreaterThan(0);
    expect(r.direcao).not.toBe('reduzir');
  });

  it('quanto mais longe de 40 cm/360, mais a estimativa puxa para o centro da faixa ótima', () => {
    const s = sinaisRodada(lote(PERFEITO))!;
    expect(estimarLog2(s, 80)).toBeGreaterThan(estimarLog2(s, 40));
    expect(estimarLog2(s, 20)).toBeLessThan(estimarLog2(s, 40));
  });

  it('sinais: inclinação neutra sem variação de distância; null com poucos acertos', () => {
    const iguais = Array.from({ length: 10 }, (_, i) => metricasAlvo(alvoSintetico(30, 1.5, PERFEITO, { id: i }))!);
    expect(sinaisRodada(iguais)!.inclinacaoPico).toBe(INCLINACAO_NEUTRA);
    expect(sinaisRodada(lote(PERFEITO, 5))).toBeNull();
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
    const p = pontosPorAlvo(alvos);
    const semDesconto = m.dificuldade / (m.tempoMs / 1000);
    expect(p[0]!).toBeGreaterThan(semDesconto * 1.6);
  });

  it('comparação do teste preciso: tracking não entra; cliques fora pesam só no próprio alvo', () => {
    const alvos = lote(PERFEITO);
    const base0 = pontosComparacao(alvos);
    expect(base0).toHaveLength(8);
    const comErro = pontosComparacao(alvos.map((a, i) => (i === 5 ? { ...a, cliquesErrados: 1 } : a)));
    expect(comErro[3]!).toBeCloseTo(base0[3]! * 0.75, 10); // id 5 é o 4º depois do aquecimento
    expect(comErro[0]!).toBe(base0[0]!);
  });

  it('comparação do teste preciso desconta uma reação fixa, não a detectada (decisão 71)', () => {
    const alvos = lote(PERFEITO);
    const p = pontosComparacaoIds(alvos);
    const usados = semAquecimento(alvos);
    // a mesma bola com a reação detectada bem maior: com a reação fixa os pontos não mudam
    const outra = pontosComparacaoIds(alvos.map((a) => (a.id === usados[0]!.id ? { ...a, reacaoMs: (a.reacaoMs ?? 0) + 80 } : a)));
    expect(outra[0]!.pontos).toBe(p[0]!.pontos);
    const a = usados[0]!;
    const mov = Math.max(80, a.tempoMs - PONTUACAO_CURVA.reacaoFixaMs); // 80 ms = MOV_MIN_MS
    expect(PONTUACAO_CURVA.reacao).toBe('fixa');
    expect(p[0]!.pontos).toBeCloseTo(a.dificuldade / (mov / 1000), 6);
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
    expect(e.centro).toBe(3);
  });

  it('refino pareado: compara cada alvo com ele mesmo e tira a diferença entre alvos', () => {
    // alvos muito diferentes entre si (2 a 9 pontos), mas a sensi alta é sempre ~10% melhor no mesmo alvo
    const base = [2, 9, 4, 7, 3, 8, 5, 6];
    const baixa = base.map((p, i) => ({ id: i + 3, pontos: p }));
    const alta = base.map((p, i) => ({ id: i + 3, pontos: p * (1.1 + (i % 2 ? 0.02 : -0.02)) }));
    const nums = (x: { pontos: number }[]): number[] => x.map((p) => p.pontos);
    expect(Math.abs(testeT(nums(baixa), nums(alta)))).toBeLessThan(1); // Welch não vê
    const par = testeTPareado(baixa, alta);
    expect(par.n).toBe(8);
    expect(par.t).toBeGreaterThan(5);
    expect(registrarEtapa(iniciarRefino(2), 2, baixa, alta).centro).toBe(3);
  });

  it('refino pareado: só entram alvos acertados nas duas rodadas', () => {
    const a = [{ id: 3, pontos: 5 }, { id: 4, pontos: 6 }, { id: 5, pontos: 4 }, { id: 6, pontos: 5 }];
    const b = [{ id: 3, pontos: 5.1 }, { id: 5, pontos: 4.2 }, { id: 6, pontos: 4.9 }, { id: 9, pontos: 7 }];
    expect(testeTPareado(a, b).n).toBe(3);
    expect(testeTPareado(a.slice(0, 2), b.slice(0, 2))).toEqual({ t: 0, n: 1 });
  });

  it('pontosComparacaoIds guarda o id do alvo e dá os mesmos pontos', () => {
    const alvos = lote(PERFEITO);
    const ids = pontosComparacaoIds(alvos);
    expect(ids.map((p) => p.pontos)).toEqual(pontosComparacao(alvos));
    expect(ids.map((p) => p.id)).toEqual(semAquecimento(alvos).filter((a) => a.acertou).map((a) => a.id));
  });
});

describe('refino (PSA)', () => {
  it('converge para o lado vencedor e reduz o delta pela metade (passos simétricos em escala log)', () => {
    let e = iniciarRefino(2);
    expect(sensDaEtapa(e, 2)).toEqual({ baixa: 1.33, alta: 3 });
    e = registrarEtapa(e, 2, 10, 8); // baixa venceu
    expect(e.centro).toBe(1.33);
    expect(e.delta).toBeCloseTo(0.25, 10);
    expect(sensDaEtapa(e, 2)).toEqual({ baixa: 1.06, alta: 1.66 });
    e = registrarEtapa(e, 2, 5, 9); // alta venceu
    expect(e.centro).toBeCloseTo(1.66, 2);
    e = registrarEtapa(e, 2, 10, 10.1); // empate → centro mantém
    expect(e.centro).toBeCloseTo(1.66, 2);
    e = registrarEtapa(e, 2, 1, 1);
    expect(refinoConcluido(e)).toBe(true);
    expect(e.historico).toHaveLength(4);
  });

  it('pontuação maior para rodadas mais rápidas', () => {
    const rapido = lote([{ ate: 1, dur: 200, pausa: 40 }]);
    const lento = lote(UNDERSHOOT);
    expect(pontuacaoRodada(rapido)).toBeGreaterThan(pontuacaoRodada(lento));
  });
});
