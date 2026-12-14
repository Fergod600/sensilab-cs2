import { describe, expect, it } from 'vitest';
import {
  anguloEntre,
  calcProjecao,
  hfovParaVfov,
  vfovDoJogo,
  vfovParaHfov,
  wrap180,
} from '../src/core/fov';
import { CS2 } from '../src/core/games';

describe('FOV do CS2 (Hor+, 90° em 4:3)', () => {
  it('vertical ≈ 73.74°', () => {
    expect(vfovDoJogo(CS2)).toBeCloseTo(73.74, 2);
  });
  it('16:9 → horizontal ≈ 106.26°', () => {
    expect(vfovParaHfov(vfovDoJogo(CS2), 16 / 9)).toBeCloseTo(106.26, 2);
  });
  it('4:3 → horizontal = 90°', () => {
    expect(vfovParaHfov(vfovDoJogo(CS2), 4 / 3)).toBeCloseTo(90, 8);
  });
  it('hfov ↔ vfov são inversas', () => {
    for (const p of [4 / 3, 16 / 10, 16 / 9, 21 / 9]) {
      expect(hfovParaVfov(vfovParaHfov(60, p), p)).toBeCloseTo(60, 10);
    }
  });
});

describe('calcProjecao', () => {
  it('1920x1080 nativo: 106.26° e sem distorção', () => {
    const p = calcProjecao(CS2, { largura: 1920, altura: 1080 }, 'nativo', 16 / 9);
    expect(p.hfov).toBeCloseTo(106.26, 2);
    expect(p.vfov).toBeCloseTo(73.74, 2);
    expect(p.fatorPercepcaoHorizontal).toBeCloseTo(1, 10);
  });
  it('1280x960 esticado em monitor 16:9: 90° renderizados, percepção 1.333×', () => {
    const p = calcProjecao(CS2, { largura: 1280, altura: 960 }, 'esticado', 16 / 9);
    expect(p.hfov).toBeCloseTo(90, 8);
    expect(p.proporcaoExibida).toBeCloseTo(16 / 9, 10);
    expect(p.fatorPercepcaoHorizontal).toBeCloseTo(4 / 3, 10);
  });
  it('1280x960 com bordas: 90°, sem distorção', () => {
    const p = calcProjecao(CS2, { largura: 1280, altura: 960 }, 'bordas', 16 / 9);
    expect(p.hfov).toBeCloseTo(90, 8);
    expect(p.fatorPercepcaoHorizontal).toBeCloseTo(1, 10);
  });
  it('resolução não muda o FOV vertical', () => {
    const a = calcProjecao(CS2, { largura: 1280, altura: 960 }, 'esticado', 16 / 9);
    const b = calcProjecao(CS2, { largura: 2560, altura: 1440 }, 'nativo', 16 / 9);
    expect(a.vfov).toBeCloseTo(b.vfov, 10);
  });
});

describe('anguloEntre', () => {
  it('mesmo ponto = 0', () => expect(anguloEntre(10, 5, 10, 5)).toBeCloseTo(0, 10));
  it('diferença pura de yaw no horizonte', () => {
    expect(anguloEntre(0, 0, 30, 0)).toBeCloseTo(30, 8);
  });
  it('diferença pura de pitch', () => {
    expect(anguloEntre(0, 0, 0, -12)).toBeCloseTo(12, 8);
  });
  it('yaw atravessando ±180', () => {
    expect(anguloEntre(179, 0, -179, 0)).toBeCloseTo(2, 8);
  });
});

describe('wrap180', () => {
  it('normaliza', () => {
    expect(wrap180(190)).toBe(-170);
    expect(wrap180(-190)).toBe(170);
    expect(wrap180(180)).toBe(180);
    expect(wrap180(720 + 5)).toBe(5);
  });
});
