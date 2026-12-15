import { describe, expect, it } from 'vitest';
import { curvaPessoal } from '../src/analysis/curva';
import { fecharRefino, type EstadoRefino, type EtapaRefino } from '../src/analysis/suggest';
import { CS2 } from '../src/core/games';
import { calcCm360, sensFromCm360 } from '../src/core/sensitivity';
import type { RodadaCurva } from '../src/storage/history';
import { motivoRefino } from '../src/ui/resultado';

const etapa = (baixa: number, alta: number, pb: number, pa: number, escolhida: number): EtapaRefino => ({
  baixa,
  alta,
  pontosBaixa: pb,
  pontosAlta: pa,
  escolhida,
});
const estado = (centro: number, historico: EtapaRefino[]): EstadoRefino => ({
  centro,
  delta: 0.0625,
  etapa: historico.length,
  maxEtapas: historico.length,
  historico,
});

/** O teste preciso de 15/12: começou em 1.30 e as 3 comparações empataram, todas pendendo para a mais baixa. */
const EMPATE_REAL = estado(1.3, [
  etapa(0.87, 1.95, 6.41, 5.69, 1.3),
  etapa(1.04, 1.63, 6.35, 5.48, 1.3),
  etapa(1.16, 1.46, 6.34, 6.19, 1.3),
]);

/** Curva sintética com pico em 40 cm (2 testes por nível, ruído fixo). */
function curva40(): ReturnType<typeof curvaPessoal> {
  const ruido = [1.05, 0.95, 1.02, 0.97, 1.06, 0.94, 1.01, 0.99];
  const testes: RodadaCurva[][] = [0, 1].map((r) =>
    [20, 28, 40, 56, 80].map((cm, n) => ({
      cm,
      alvos: ruido.map((f, i): [number, 0 | 1] => {
        const micro = i % 4 === 3 ? 1 : 0;
        return [6 * Math.exp(-0.25 * Math.log2(cm / 40) ** 2) * (micro ? 0.8 : 1) * f * ruido[(i + n + r * 3) % 8]!, micro];
      }),
    })),
  );
  return curvaPessoal(testes);
}

describe('fim do teste preciso', () => {
  it('tudo empatado: fica no centro e diz que é empate, com a tendência', () => {
    const fim = fecharRefino(EMPATE_REAL, null, 800, CS2);
    expect(fim).toEqual({ sens: 1.3, desfecho: 'empate', tendencia: 'baixa' });
  });

  it('empate sem tendência clara não inventa um lado', () => {
    const e = estado(1.3, [etapa(0.87, 1.95, 6.4, 5.7, 1.3), etapa(1.04, 1.63, 5.5, 6.3, 1.3)]);
    expect(fecharRefino(e, null, 800, CS2).tendencia).toBeNull();
  });

  it('alguma comparação venceu: desfecho "venceu"', () => {
    const e = estado(1.04, [etapa(0.87, 1.95, 7.5, 5.0, 0.87), etapa(0.7, 1.04, 5.0, 6.5, 1.04)]);
    expect(fecharRefino(e, null, 800, CS2)).toMatchObject({ sens: 1.04, desfecho: 'venceu' });
  });

  it('a curva decide quando tem certeza de que o centro ficou fora do platô', () => {
    const c = curva40()!;
    const longe = sensFromCm360(80, 800, CS2.yaw); // 80 cm: bem fora do platô de quem rende melhor em 40
    const fim = fecharRefino(estado(Math.round(longe * 100) / 100, EMPATE_REAL.historico), c, 800, CS2);
    expect(fim.desfecho).toBe('curva');
    expect(calcCm360(fim.sens, 800, CS2.yaw)).toBeGreaterThan(34);
    expect(calcCm360(fim.sens, 800, CS2.yaw)).toBeLessThan(47);
  });

  it('no platô a curva não mexe', () => {
    const c = curva40()!;
    const s = Math.round(sensFromCm360(40, 800, CS2.yaw) * 100) / 100;
    expect(fecharRefino(estado(s, EMPATE_REAL.historico), c, 800, CS2).desfecho).toBe('empate');
  });
});

describe('texto do resultado do teste preciso', () => {
  it('empate não diz que a sensi "foi a melhor"', () => {
    const t = motivoRefino({ sens: 1.3, desfecho: 'empate', tendencia: 'baixa' }, 3, '1.30');
    expect(t).toContain('renderam parecido');
    expect(t).toContain('Pode manter <strong>1.30</strong>');
    expect(t).toContain('Nas 3 comparações a sensi mais baixa foi um pouco melhor');
    expect(t).not.toContain('mais rápido');
  });
  it('empate sem tendência fica só com a frase principal', () => {
    expect(motivoRefino({ sens: 1.3, desfecho: 'empate', tendencia: null }, 3, '1.30')).not.toContain('comparações');
  });
  it('curva explica que juntou as rodadas', () => {
    expect(motivoRefino({ sens: 1.1, desfecho: 'curva', tendencia: null }, 3, '1.10')).toContain('Juntando as 6 rodadas');
  });
  it('vitória mantém a frase de antes', () => {
    expect(motivoRefino({ sens: 1.1, desfecho: 'venceu', tendencia: null }, 3, '1.10')).toContain('mais rápido e com mais precisão');
  });
});
