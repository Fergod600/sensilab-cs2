import { describe, expect, it } from 'vitest';
import { erroDpi, erroSens, numBr, zoomParaAvisar } from '../src/ui/config-regras';
import { MINUTOS_PRECISO } from '../src/ui/preciso';

describe('tela de configuração', () => {
  it('erros da sensi: vazia, fora da faixa (com vírgula) e boa', () => {
    expect(erroSens('', Number.NaN, 0.05, 10, 'CS2')).toBe('Digite a sua sensi atual do CS2.');
    expect(erroSens('0', 0, 0.05, 10, 'CS2')).toBe('A sensi vai de 0,05 a 10.');
    expect(erroSens('abc', Number.NaN, 0.05, 10, 'CS2')).toBe('A sensi vai de 0,05 a 10.');
    expect(erroSens('1,25', 1.25, 0.05, 10, 'CS2')).toBe('');
  });

  it('erros do DPI', () => {
    expect(erroDpi(' ', Number.NaN)).toBe('Digite o DPI do seu mouse.');
    expect(erroDpi('50', 50)).toBe('O DPI vai de 100 a 32000.');
    expect(erroDpi('800', 800)).toBe('');
  });

  it('numBr escreve com vírgula', () => {
    expect(numBr(0.05)).toBe('0,05');
    expect(numBr(10)).toBe('10');
  });

  it('aviso de zoom: só no Windows, com zoom e sem calibração', () => {
    expect(zoomParaAvisar(1.25, true, 1)).toBe(125);
    expect(zoomParaAvisar(1.5, true, 1)).toBe(150);
    expect(zoomParaAvisar(1, true, 1)).toBeNull();
    expect(zoomParaAvisar(2, false, 1)).toBeNull(); // Mac com tela retina
    expect(zoomParaAvisar(1.25, true, 0.8)).toBeNull(); // já calibrou
  });

  it('o título usa a duração do teste preciso', () => {
    expect(MINUTOS_PRECISO).toBe(3);
  });
});
