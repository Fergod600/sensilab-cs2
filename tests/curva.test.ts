import { describe, expect, it } from 'vitest';
import { metricasAlvo } from '../src/analysis/metrics';
import {
  curvaPessoal,
  relativoCurva,
  rodadaParaCurva,
  rodadasDoHistorico,
  CURVA_MIN_RODADAS,
  CURVA_FAIXA_TETO,
} from '../src/analysis/curva';
import {
  CURVA_P_MANTER,
  CURVA_P_MUDAR,
  probForaDoPlato,
  recomendacaoDaCurva,
  semAquecimento,
  sugerir,
} from '../src/analysis/suggest';
import { CS2 } from '../src/core/games';
import { calcCm360, sensFromCm360 } from '../src/core/sensitivity';
import { CURVA_VERSAO, type ItemHistorico, type RodadaCurva } from '../src/storage/history';
import { alvoSintetico, type Fase } from './helpers';

/** ruído fixo (sem aleatoriedade) de ±6% por alvo, para os testes não dependerem de sorte */
const RUIDO = [1.05, 0.95, 1.02, 0.97, 1.06, 0.94, 1.01, 0.99];

/**
 * Rodadas sintéticas: desempenho = 6 bits/s × exp(−k · log2(cm ÷ pico)²), micros 20% abaixo dos flicks.
 * Dois testes por nível, 8 alvos (2 micros) por rodada.
 */
function rodadas(picoCm: number, cms: number[], k = 0.25, porNivel = 2): RodadaCurva[][] {
  const testes: RodadaCurva[][] = [];
  for (let r = 0; r < porNivel; r++) {
    testes.push(
      cms.map((cm, n) => ({
        cm,
        alvos: RUIDO.map((f, i): [number, 0 | 1] => {
          const micro = i % 4 === 3 ? 1 : 0;
          const ruido = RUIDO[(i + n + r * 3) % RUIDO.length]! * f;
          return [6 * Math.exp(-k * Math.log2(cm / picoCm) ** 2) * (micro ? 0.8 : 1) * ruido, micro];
        }),
      })),
    );
  }
  return testes;
}

const NIVEIS = [20, 28, 40, 56, 80];

describe('curva pessoal', () => {
  it('acha o pico e o platô de uma curva conhecida', () => {
    const c = curvaPessoal(rodadas(40, NIVEIS))!;
    expect(c).not.toBeNull();
    expect(c.picoCm).toBeGreaterThan(36);
    expect(c.picoCm).toBeLessThan(44);
    // platô de 97%: |log2(cm/40)| ≤ sqrt(ln(1/0,97)/0,25) ≈ 0,35 → ~31 a ~51 cm
    expect(c.plato[0]).toBeGreaterThan(28);
    expect(c.plato[0]).toBeLessThan(34);
    expect(c.plato[1]).toBeGreaterThan(46);
    expect(c.plato[1]).toBeLessThan(56);
    expect(c.noLimite).toBeNull();
    expect(c.confianca).toBe('alta');
    expect(relativoCurva(c, c.picoCm)).toBeCloseTo(1, 5);
    expect(relativoCurva(c, 80)).toBeLessThan(0.85);
  });

  it('a faixa fica em volta do pico, dentro do platô e com no máximo ±15% de sensi', () => {
    for (const [pico, k] of [[40, 0.25], [40, 0.08], [30, 0.12], [60, 0.05]] as const) {
      const c = curvaPessoal(rodadas(pico, NIVEIS, k))!;
      expect(c.faixa[0]).toBeLessThanOrEqual(c.picoCm);
      expect(c.faixa[1]).toBeGreaterThanOrEqual(c.picoCm);
      expect(c.faixa[0]).toBeGreaterThanOrEqual(c.plato[0] - 1e-9);
      expect(c.faixa[1]).toBeLessThanOrEqual(c.plato[1] + 1e-9);
      expect(c.faixa[1] / c.picoCm).toBeLessThanOrEqual(1 + CURVA_FAIXA_TETO + 1e-9);
      expect(c.picoCm / c.faixa[0]).toBeLessThanOrEqual(1 + CURVA_FAIXA_TETO + 1e-9);
    }
  });

  it('curva em U (melhor nas duas pontas, pior no meio): sem forma de pico, faixa numa ponta só', () => {
    // como no teste real que mostrou a faixa 0.83–1.88: as pontas renderam mais que o meio
    const c = curvaPessoal(rodadas(40, NIVEIS, -0.15).map((t, k) => (k ? t : t.map((r) => (r.cm === 80 ? { ...r, alvos: r.alvos.map(([p, m]): [number, 0 | 1] => [p * 1.08, m]) } : r)))))!;
    expect(c.confianca).toBe('baixa');
    expect(c.noLimite).not.toBeNull();
    // a faixa encosta na ponta que rendeu mais (80 cm), não cobre o trecho testado todo
    expect(c.faixa[1]).toBeCloseTo(80, 5);
    expect(c.faixa[0]).toBeGreaterThan(60);
    expect(c.faixa[1] / c.faixa[0]).toBeLessThanOrEqual((1 + CURVA_FAIXA_TETO) ** 2 + 1e-9);
  });

  it('o tipo de alvo não muda o pico, mesmo com mais micros num lado', () => {
    const t = rodadas(40, NIVEIS);
    // nas rodadas de cm baixo, troca flicks por micros (rendem 20% menos em qualquer sensi)
    const torto = t.map((teste) =>
      teste.map((r) =>
        r.cm < 40 ? { ...r, alvos: r.alvos.map(([p, m], i): [number, 0 | 1] => (i < 4 && !m ? [p * 0.8, 1] : [p, m])) } : r,
      ),
    );
    const c = curvaPessoal(torto)!;
    expect(Math.abs(Math.log2(c.picoCm / 40))).toBeLessThan(0.15);
  });

  it('pico na ponta testada: avisa e não extrapola', () => {
    const c = curvaPessoal(rodadas(160, NIVEIS))!;
    expect(c.noLimite).toBe('cm-alto');
    expect(c.picoCm).toBeLessThanOrEqual(80.01);
    const baixo = curvaPessoal(rodadas(10, NIVEIS))!;
    expect(baixo.noLimite).toBe('cm-baixo');
    expect(baixo.picoCm).toBeGreaterThanOrEqual(19.99);
  });

  it('sem dados suficientes não monta curva', () => {
    expect(curvaPessoal([])).toBeNull();
    // um nível só
    expect(curvaPessoal(rodadas(40, [40, 40, 40], 0.25, 2))).toBeNull();
    // poucas rodadas
    expect(curvaPessoal([rodadas(40, [20, 40, 80], 0.25, 1)[0]!.slice(0, CURVA_MIN_RODADAS - 3)])).toBeNull();
    // amplitude pequena (35–45 cm)
    expect(curvaPessoal(rodadas(40, [35, 38, 40, 42, 45]))).toBeNull();
  });

  it('decide só com certeza: manter no platô, ir para o pico bem fora dele', () => {
    const c = curvaPessoal(rodadas(40, NIVEIS, 0.4))!;
    expect(probForaDoPlato(c, 40)).toBeLessThanOrEqual(CURVA_P_MANTER);
    expect(recomendacaoDaCurva(c, 40)).toEqual({ cm: 40, noPlato: true });
    expect(probForaDoPlato(c, 80)).toBeGreaterThanOrEqual(CURVA_P_MUDAR);
    const r = recomendacaoDaCurva(c, 80)!;
    expect(r.noPlato).toBe(false);
    expect(Math.abs(Math.log2(r.cm / 40))).toBeLessThan(0.15);
    // fora do trecho testado a curva não decide
    expect(recomendacaoDaCurva(c, 150)).toBeNull();
  });

  it('com ruído grande a curva não decide', () => {
    const t = rodadas(40, NIVEIS, 0.1).map((teste, k) =>
      teste.map((r, n) => ({ ...r, alvos: r.alvos.map(([p, m]): [number, 0 | 1] => [p * ((n + k) % 2 ? 1.5 : 0.6), m]) })),
    );
    const c = curvaPessoal(t)!;
    expect(recomendacaoDaCurva(c, 56)).toBeNull();
  });
});

describe('dados da curva no histórico', () => {
  const PERFEITO: Fase[] = [{ ate: 1, dur: 250, pausa: 60 }];

  it('rodadaParaCurva guarda só os alvos acertados sem aquecimento, marcando os micros', () => {
    const alvos = Array.from({ length: 10 }, (_, i) =>
      metricasAlvo(alvoSintetico(20 + i * 3, 1.5, PERFEITO, { id: i, tipo: i % 3 === 0 ? 'micro' : 'flick' }))!,
    );
    const r = rodadaParaCurva(alvos, 39.987);
    expect(r.cm).toBe(39.99);
    const usados = semAquecimento(alvos).filter((a) => a.acertou);
    expect(r.alvos).toHaveLength(usados.length);
    expect(r.alvos.map(([, m]) => m)).toEqual(usados.map((a) => (a.tipo === 'micro' ? 1 : 0)));
    expect(r.alvos.every(([p]) => p > 0)).toBe(true);
  });

  it('rodadasDoHistorico usa só o jogo, raw input e a versão atual dos pontos', () => {
    const item = (o: Partial<ItemHistorico>): ItemHistorico =>
      ({
        id: Math.random().toString(36),
        data: '',
        tipo: 'rodada',
        jogoId: 'cs2',
        dpi: 800,
        sensAtual: 1,
        sensRecomendada: 1,
        faixa: [1, 1],
        cm360Atual: 52,
        cm360Recomendado: 52,
        direcao: 'manter',
        confianca: 'alta',
        rawInput: true,
        rodadas: [{ cm: 52, alvos: [[5, 0]] }],
        curvaVersao: CURVA_VERSAO,
        ...o,
      }) as ItemHistorico;
    const h = [item({}), item({ rawInput: false }), item({ jogoId: 'valorant' }), item({ curvaVersao: undefined }), item({ rodadas: undefined })];
    expect(rodadasDoHistorico(h, 'cs2')).toHaveLength(1);
  });
});

describe('sugerir com a curva', () => {
  const PERFEITO: Fase[] = [{ ate: 1, dur: 250, pausa: 60 }];
  const alvos = Array.from({ length: 10 }, (_, i) => metricasAlvo(alvoSintetico(20 + i * 3, 1.5, PERFEITO, { id: i }))!);

  it('curva com certeza decide a sensi e a explicação diz isso', () => {
    const c = curvaPessoal(rodadas(40, NIVEIS, 0.4))!;
    const sens = sensFromCm360(80, 800, CS2.yaw);
    const s = sugerir({ jogo: CS2, sens, dpi: 800, rawInput: true, alvos, tracking: null, curva: c });
    expect(s.origem).toBe('curva');
    expect(s.direcao).toBe('aumentar');
    expect(Math.abs(Math.log2(s.cm360Recomendado / 40))).toBeLessThan(0.2);
    expect(s.explicacao[0]).toMatch(/curva pessoal/);
    // faixa = platô da curva, em sensi
    expect(calcCm360(s.faixa[1], 800, CS2.yaw)).toBeLessThan(40);
    expect(calcCm360(s.faixa[0], 800, CS2.yaw)).toBeGreaterThan(40);
  });

  it('no platô com certeza: mantém, mesmo que a regra quisesse mudar', () => {
    const c = curvaPessoal(rodadas(40, NIVEIS, 0.4))!;
    const sens = sensFromCm360(40, 800, CS2.yaw);
    const s = sugerir({ jogo: CS2, sens, dpi: 800, rawInput: true, alvos, tracking: null, curva: c });
    expect(s.origem).toBe('curva');
    expect(s.direcao).toBe('manter');
  });

  it('sem curva, ou sem certeza, vale a regra do teste', () => {
    const sens = sensFromCm360(80, 800, CS2.yaw);
    const sem = sugerir({ jogo: CS2, sens, dpi: 800, rawInput: true, alvos, tracking: null });
    expect(sem.origem).toBe('teste');
    expect(sem.curva).toBeNull();
    const c = curvaPessoal(rodadas(40, [20, 28, 40], 0.4))!;
    const fora = sugerir({ jogo: CS2, sens, dpi: 800, rawInput: true, alvos, tracking: null, curva: c });
    expect(fora.origem).toBe('teste');
    expect(fora.sensRecomendada).toBe(sem.sensRecomendada);
  });
});
