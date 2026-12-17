import { describe, expect, it } from 'vitest';
import { proximoPassoRefino } from '../src/ui/resultado';

describe('decisão 76: mudança grande no teste preciso pede ir aos poucos', () => {
  it('o dobro da sensi: passo no meio do caminho e o aviso do que o teste não mede', () => {
    const txt = proximoPassoRefino(1.57, 0.78, true, 2);
    expect(txt).toContain('É uma mudança grande');
    expect(txt).toContain('2 vezes mais rápida que com a sua 0.78');
    expect(txt).toContain('<strong>1.11</strong>, depois com <strong>1.57</strong>');
    expect(txt).toContain('spray');
    expect(txt).not.toContain('Resultado firme');
  });

  it('para baixo também vale, em %', () => {
    const txt = proximoPassoRefino(1.0, 1.5, false, 2);
    expect(txt).toContain('33% mais lenta');
    expect(txt).toContain('<strong>1.22</strong>');
  });

  it('mudança pequena continua como antes', () => {
    expect(proximoPassoRefino(1.4, 1.25, true, 2)).toContain('Resultado firme: pode jogar com <strong>1.40</strong>');
    expect(proximoPassoRefino(1.4, 1.25, false, 2)).toContain('Jogue alguns dias com <strong>1.40</strong>');
    expect(proximoPassoRefino(1.25, 1.25, true, 2)).not.toContain('mudança grande');
  });
});
