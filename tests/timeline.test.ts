import { describe, expect, it } from 'vitest';
import {
  BLOCOS,
  PRESETS,
  Roteiro,
  SEQ_COMPLETA,
  SEQ_CURTA,
  criarRng,
  proximoTipo,
  sortearPreset,
} from '../src/aim/timeline';
import { anguloEntre } from '../src/core/fov';

describe('roteiro do teste', () => {
  it('teste rápido: 20 alvos, 13 grandes e depois 7 pequenos (o tamanho muda só entre alvos)', () => {
    expect(SEQ_COMPLETA.flicks + SEQ_COMPLETA.micros).toBe(20);
    const tipos = Array.from({ length: 21 }, (_, i) => proximoTipo(i, SEQ_COMPLETA));
    expect(tipos.slice(0, 13).every((t) => t === 'flick')).toBe(true);
    expect(tipos.slice(13, 20).every((t) => t === 'micro')).toBe(true);
    expect(tipos[20]).toBeNull();
    expect(SEQ_COMPLETA.trackingMs).toBe(0);
    expect(BLOCOS.flick.raio).toBeGreaterThan(BLOCOS.micro.raio);
  });

  it('mesma seed → mesma sequência', () => {
    const a = new Roteiro(42, 53);
    const b = new Roteiro(42, 53);
    for (let i = 0; i < 10; i++) expect(a.proximoFlick(0, 0)).toEqual(b.proximoFlick(0, 0));
    const r1 = criarRng(1);
    const r2 = criarRng(1);
    expect([r1(), r1()]).toEqual([r2(), r2()]);
  });

  it('flicks: 15° a 60°, lados alternados e sempre dentro do campo de visão', () => {
    for (const meioHfov of [45, 53.13]) {
      const r = new Roteiro(7, meioHfov);
      let ladoAnt = 0;
      for (let i = 0; i < 50; i++) {
        const p = r.proximoFlick(0, 0);
        const d = anguloEntre(0, 0, p.yaw, p.pitch);
        expect(d).toBeGreaterThanOrEqual(BLOCOS.flick.distMin - 1e-9);
        expect(d).toBeLessThanOrEqual(Math.min(BLOCOS.flick.distMax, meioHfov - 4) + 0.5);
        expect(Math.abs(p.yaw)).toBeLessThan(meioHfov);
        const lado = Math.sign(p.yaw);
        expect(lado).not.toBe(ladoAnt);
        ladoAnt = lado;
      }
    }
  });

  it('micro-ajuste: 2° a 8°', () => {
    const r = new Roteiro(9, 45);
    for (let i = 0; i < 50; i++) {
      const p = r.proximoMicro(10, 5);
      const d = anguloEntre(10, 5, p.yaw, p.pitch);
      expect(d).toBeGreaterThanOrEqual(1.9);
      expect(d).toBeLessThanOrEqual(8.1);
    }
  });

  it('tracking: velocidade constante e 2–3 viradas', () => {
    const t = new Roteiro(3, 45).trajetoriaTracking(0, 0);
    expect(t.viradas.length).toBeGreaterThanOrEqual(2);
    expect(t.viradas.length).toBeLessThanOrEqual(3);
    const a = t.em(100);
    const b = t.em(200);
    if (t.viradas[0]! > 200) expect(Math.abs(b.yaw - a.yaw)).toBeCloseTo(3, 6); // 30°/s × 0,1 s
    const depois = t.em(t.viradas[0]! + 10);
    expect(Math.sign(depois.velYaw)).toBe(-t.dir0);
  });

  it('sem bola amarela nos testes: rápido com 20 alvos, rodada do preciso com 14', () => {
    expect(SEQ_COMPLETA.trackingMs).toBe(0);
    expect(SEQ_CURTA.trackingMs).toBe(0);
    expect(SEQ_CURTA.flicks + SEQ_CURTA.micros).toBe(14);
    expect(proximoTipo(9, SEQ_CURTA)).toBe('flick');
    expect(proximoTipo(13, SEQ_CURTA)).toBe('micro');
    expect(proximoTipo(14, SEQ_CURTA)).toBeNull();
  });

  it('o motor ainda roda a bola amarela quando pedida (experimentos)', () => {
    const t = new Roteiro(3, 45).trajetoriaTracking(0, 0, 2_500);
    expect(t.viradas.length).toBe(1);
  });

  it('5 presets e nunca o mesmo duas vezes seguidas', () => {
    expect(PRESETS).toHaveLength(5);
    expect(new Set(PRESETS.map((p) => p.seed)).size).toBe(5);
    const rng = criarRng(99);
    let ant: number | null = null;
    const usados = new Set<number>();
    for (let i = 0; i < 500; i++) {
      const p = sortearPreset(ant, rng);
      expect(p.id).not.toBe(ant);
      usados.add(p.id);
      ant = p.id;
    }
    expect(usados.size).toBe(5);
  });

  it('alvos e trajeto da bola amarela sempre dentro do quadro, em qualquer preset', () => {
    for (const meio of [45, 53.13]) {
      for (const preset of PRESETS) {
        const r = new Roteiro(preset.seed, meio, preset);
        let yaw = 0;
        let pitch = 0;
        for (let i = 0; i < 60; i++) {
          const f = r.proximoFlick(yaw, pitch);
          expect(Math.abs(f.yaw) + f.raio).toBeLessThan(meio);
          const m = r.proximoMicro(f.yaw, f.pitch);
          expect(Math.abs(m.yaw) + m.raio).toBeLessThan(meio);
          yaw = m.yaw;
          pitch = m.pitch;
        }
        for (const dur of [4_000, 2_500]) {
          const t = r.trajetoriaTracking(null, 0, dur);
          for (let ms = 0; ms <= dur; ms += 50) expect(Math.abs(t.em(ms).yaw)).toBeLessThan(meio);
        }
      }
    }
  });
});
