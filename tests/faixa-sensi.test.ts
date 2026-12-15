import { describe, expect, it } from 'vitest';
import { curvaPessoal, type CurvaPessoal } from '../src/analysis/curva';
import { CS2 } from '../src/core/games';
import { sensFromCm360 } from '../src/core/sensitivity';
import type { RodadaCurva } from '../src/storage/history';
import { blocoCurva } from '../src/ui/resultado';

/** Curva sintética com pico em 40 cm/360 (≈ sensi 1.30 a 800 DPI), ruído fixo. */
function curva40(): CurvaPessoal {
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
  return curvaPessoal(testes)!;
}
const sens = (cm: number): number => Math.round(sensFromCm360(cm, 800, CS2.yaw) * 100) / 100;

describe('faixa de sensi', () => {
  it('a faixa é o destaque e a firmeza aparece no selo', () => {
    const c = { ...curva40(), confianca: 'media' as const };
    const html = blocoCurva(CS2, c, 800, sens(40));
    expect(html).toContain('Sua faixa de sensi');
    expect(html).toMatch(/<p class="cp-faixa">\d\.\d\d – \d\.\d\d<\/p>/);
    expect(html).toContain('Quase firme');
    expect(html).toContain('pode se mover um pouco');
    expect(html).not.toContain('rende melhor perto de');
  });

  it('dentro da faixa não mostra o pico como um segundo número', () => {
    const c = { ...curva40(), confianca: 'alta' as const };
    const html = blocoCurva(CS2, c, 800, sens(42));
    expect(html).toContain(`A sua ${sens(42).toFixed(2)} está dentro dela.`);
    expect(html).not.toContain('<strong>');
    expect(html).toContain('>Firme<');
  });

  it('firme e fora da faixa: aponta o pico', () => {
    const c = { ...curva40(), confianca: 'alta' as const };
    const html = blocoCurva(CS2, c, 800, sens(75));
    expect(html).toContain('ficou fora: você rende melhor perto de <strong>');
  });

  it('em formação: sem faixa, curva tracejada', () => {
    const c = { ...curva40(), confianca: 'baixa' as const };
    const html = blocoCurva(CS2, c, 800, sens(40));
    expect(html).toContain('<p class="cp-faixa">Em formação</p>');
    expect(html).toContain('cp-linha-incerta');
    expect(html).not.toContain('class="cp-plato"');
  });

  it('no gráfico a sensi cresce da esquerda para a direita, com 100% e 90% e o marcador "você"', () => {
    const html = blocoCurva(CS2, curva40(), 800, sens(40));
    const eixo = [...html.matchAll(/class="cp-eixo" x="([\d.]+)"[^>]*>(\d\.\d\d)</g)].map((m) => [+m[1]!, +m[2]!] as const);
    expect(eixo.length).toBeGreaterThanOrEqual(2);
    const porX = [...eixo].sort((a, b) => a[0] - b[0]).map((e) => e[1]);
    expect(porX).toEqual([...porX].sort((a, b) => a - b));
    expect(html).toContain('>100%<');
    expect(html).toContain('>90%<');
    expect(html).toContain(`você · ${sens(40).toFixed(2)}`);
  });
});
