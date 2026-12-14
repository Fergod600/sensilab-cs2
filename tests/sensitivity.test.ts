import { describe, expect, it } from 'vitest';
import {
  arredondarSens,
  calcCm360,
  calcEDPI,
  converterSensEntreJogos,
  countsParaGraus,
  degPerCount,
  fatorCalibracao,
  sensComZoom,
  sensFromCm360,
} from '../src/core/sensitivity';
import { CS2 } from '../src/core/games';

const YAW = CS2.yaw;

describe('constantes do CS2', () => {
  it('m_yaw e m_pitch padrão = 0.022', () => {
    expect(CS2.yaw).toBe(0.022);
    expect(CS2.pitch).toBe(0.022);
  });
});

describe('degPerCount', () => {
  it('sensi 1 → 0.022° por count', () => {
    expect(degPerCount(1, YAW)).toBeCloseTo(0.022, 12);
  });
  it('sensi 2.5 → 0.055° por count', () => {
    expect(degPerCount(2.5, YAW)).toBeCloseTo(0.055, 12);
  });
  it('rejeita valores inválidos', () => {
    expect(() => degPerCount(0, YAW)).toThrow(RangeError);
    expect(() => degPerCount(-1, YAW)).toThrow(RangeError);
    expect(() => degPerCount(Number.NaN, YAW)).toThrow(RangeError);
  });
});

describe('calcEDPI', () => {
  it('400 DPI × 2 = 800', () => expect(calcEDPI(400, 2)).toBe(800));
  it('800 DPI × 1.25 = 1000', () => expect(calcEDPI(800, 1.25)).toBe(1000));
});

describe('calcCm360', () => {
  it('400 DPI, sensi 3.09 ≈ 33.6 cm (valor de referência da CSDB)', () => {
    expect(calcCm360(3.09, 400, YAW)).toBeCloseTo(33.63, 2);
  });
  it('800 DPI, sensi 1 ≈ 51.95 cm', () => {
    expect(calcCm360(1, 800, YAW)).toBeCloseTo(51.9545, 3);
  });
  it('400 DPI, sensi 2 ≈ 51.95 cm (mesmo eDPI → mesmo cm/360)', () => {
    expect(calcCm360(2, 400, YAW)).toBeCloseTo(calcCm360(1, 800, YAW), 10);
  });
  it('dobrar a sensi divide o cm/360 por 2', () => {
    expect(calcCm360(2, 800, YAW)).toBeCloseTo(calcCm360(1, 800, YAW) / 2, 10);
  });
});

describe('sensFromCm360', () => {
  it('é a inversa exata de calcCm360', () => {
    for (const dpi of [400, 800, 1600, 3200]) {
      for (const sens of [0.3, 0.75, 1.1, 2.0, 3.09, 5]) {
        const cm = calcCm360(sens, dpi, YAW);
        expect(sensFromCm360(cm, dpi, YAW)).toBeCloseTo(sens, 10);
      }
    }
  });
  it('51.95 cm a 800 DPI → sensi 1', () => {
    expect(sensFromCm360(51.9545454545, 800, YAW)).toBeCloseTo(1, 6);
  });
});

describe('countsParaGraus', () => {
  it('counts × sensi × yaw', () => {
    expect(countsParaGraus(100, 2, YAW)).toBeCloseTo(4.4, 10);
  });
  it('um giro completo: counts por 360 produzem 360°', () => {
    const sens = 1.7;
    const counts = 360 / degPerCount(sens, YAW);
    expect(countsParaGraus(counts, sens, YAW)).toBeCloseTo(360, 8);
  });
  it('aplica o fator de calibração', () => {
    expect(countsParaGraus(100, 2, YAW, 0.5)).toBeCloseTo(2.2, 10);
  });
  it('sinal é preservado', () => {
    expect(countsParaGraus(-50, 1, YAW)).toBeCloseTo(-1.1, 10);
  });
});

describe('fatorCalibracao', () => {
  it('10 cm a 800 DPI deveriam ser ~3149.6 counts; recebendo isso → fator 1', () => {
    const esperado = (10 / 2.54) * 800;
    expect(fatorCalibracao(10, 800, esperado)).toBeCloseTo(1, 10);
  });
  it('navegador que dobra movementX (DPR 2) → fator 0.5', () => {
    const esperado = (10 / 2.54) * 800;
    expect(fatorCalibracao(10, 800, esperado * 2)).toBeCloseTo(0.5, 10);
  });
});

describe('conversões auxiliares', () => {
  it('converter entre jogos mantém graus por count', () => {
    const yawOutro = 0.07;
    const s = converterSensEntreJogos(2, YAW, yawOutro);
    expect(s * yawOutro).toBeCloseTo(2 * YAW, 12);
  });
  it('sensi com zoom: ratio 1, FOV 40/90', () => {
    expect(sensComZoom(2, 1, 40, 90)).toBeCloseTo(0.8889, 4);
  });
  it('arredondarSens', () => {
    expect(arredondarSens(1.23456, 2)).toBe(1.23);
    expect(arredondarSens(0.999, 2)).toBe(1);
  });
});
