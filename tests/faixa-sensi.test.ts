import { describe, expect, it } from 'vitest';
import { curvaPessoal, type CurvaPessoal } from '../src/analysis/curva';
import { CS2 } from '../src/core/games';
import { calcCm360, sensFromCm360 } from '../src/core/sensitivity';
import type { RodadaCurva } from '../src/storage/history';
import { blocoCurva, conclusaoRefino, dentroComoMostrado, porQueRefino } from '../src/ui/resultado';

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
    expect(html).toContain('Sua melhor faixa');
    expect(html).toMatch(/<p class="cp-faixa">\d\.\d\d – \d\.\d\d<\/p>/);
    expect(html).toContain('Resultado quase firme');
    expect(html).toContain('pode se mover um pouco');
    expect(html).not.toContain('rende melhor perto de');
  });

  it('dentro da faixa não mostra o pico como um segundo número', () => {
    const c = { ...curva40(), confianca: 'alta' as const };
    const html = blocoCurva(CS2, c, 800, sens(42));
    expect(html).toContain(`A sua ${sens(42).toFixed(2)} está dentro dela.`);
    expect(html).not.toContain('<strong>');
    expect(html).toContain('>Resultado firme<');
  });

  it('firme e fora da faixa: aponta o pico', () => {
    const c = { ...curva40(), confianca: 'alta' as const };
    const html = blocoCurva(CS2, c, 800, sens(75));
    expect(html).toContain('ficou fora: você rende melhor perto de <strong>');
  });

  it('em formação: a faixa aparece como norte ("provável faixa"), com a curva tracejada', () => {
    const c = { ...curva40(), confianca: 'baixa' as const };
    const html = blocoCurva(CS2, c, 800, sens(40));
    expect(html).toMatch(/<p class="cp-faixa">\d\.\d\d – \d\.\d\d<\/p>/);
    expect(html).toContain('Sua provável faixa');
    expect(html).toContain('>Em formação<');
    expect(html).toContain('cp-linha-incerta');
    expect(html).toContain('class="cp-plato"');
    expect(html).toContain('>provável faixa<');
    expect(html).toContain('A faixa amarela é só um norte');
  });

  it('no gráfico a sensi cresce da esquerda para a direita, com palavras em vez de % e o marcador "você"', () => {
    const html = blocoCurva(CS2, curva40(), 800, sens(40));
    const eixo = [...html.matchAll(/class="cp-eixo" x="([\d.]+)"[^>]*>(\d\.\d\d)</g)].map((m) => [+m[1]!, +m[2]!] as const);
    expect(eixo.length).toBeGreaterThanOrEqual(2);
    const porX = [...eixo].sort((a, b) => a[0] - b[0]).map((e) => e[1]);
    expect(porX).toEqual([...porX].sort((a, b) => a - b));
    expect(html).not.toContain('%<');
    expect(html).toContain('↑ melhor');
    expect(html).toContain('← mira mais lenta');
    expect(html).toContain('mais rápida →');
    expect(html).toContain('sua melhor faixa');
    expect(html).toContain('Cada bolinha é uma velocidade que você');
    expect(html).toContain(`você · ${sens(40).toFixed(2)}`);
  });
});

describe('resultado do teste preciso em linguagem simples', () => {
  const etapas = [
    { baixa: 0.52, alta: 3, pontosBaixa: 5, pontosAlta: 5, escolhida: 1.25 },
    { baixa: 0.62, alta: 1.68, pontosBaixa: 6, pontosAlta: 5, escolhida: 0.62 },
  ];
  const c = (): CurvaPessoal => ({ ...curva40(), confianca: 'alta' as const });
  const v40 = sens(40);

  it('três passos: o que jogou, o que mediu e a conclusão', () => {
    const html = porQueRefino({ sens: v40, desfecho: 'empate', tendencia: null, pico: v40, certeza: 0 }, etapas, v40, c(), 800, CS2);
    expect(html).toContain('Por que este número?');
    expect(html.match(/<li>/g)).toHaveLength(3);
    expect(html).toContain('<li><span>');
    expect(html).toContain('Você jogou 4 rodadas');
    expect(html).toContain('de bem lenta\n      (0.52) a bem rápida (3.00)');
  });

  it('manter: cita a faixa, que contém a sensi, e não mostra o pico como outro número', () => {
    const curva = c();
    const pico = sensFromCm360(curva.picoCm, 800, CS2.yaw);
    const t = conclusaoRefino({ sens: v40, desfecho: 'empate', tendencia: null, pico: pico + 0.1, certeza: 0 }, 2, v40, curva, 800, CS2);
    expect(t).toContain(`Pode manter ${v40.toFixed(2)}`);
    expect(t).toContain('já está nessa faixa');
    expect(t).not.toContain((pico + 0.1).toFixed(2));
  });

  it('ir para o pico: diz quanto rendia a menos com a sensi de antes', () => {
    const t = conclusaoRefino({ sens: v40, desfecho: 'curva', tendencia: null, pico: v40, certeza: 0.99 }, 7, sens(78), c(), 800, CS2);
    expect(t).toMatch(new RegExp(`Com a sua ${sens(78).toFixed(2)} você rendeu \\d+% menos`));
    expect(t).toContain(`<strong>${v40.toFixed(2)}</strong>`);
  });

  it('sensi de antes que não foi jogada: o número vem da ponta jogada, sem prolongar a curva', () => {
    // testado de 20 a 80 cm/360; a sensi de antes (7 cm/360) é bem mais rápida que tudo o que foi jogado
    const fim = { sens: v40, desfecho: 'curva' as const, tendencia: null, pico: v40, certeza: 1 };
    const t = conclusaoRefino(fim, 7, sens(7), c(), 800, CS2);
    expect(t).toContain(`A sua ${sens(7).toFixed(2)} é mais rápida que todas as que você já jogou nos seus testes`);
    expect(t).toMatch(new RegExp(`na mais rápida delas\\s+\\(${sens(20).toFixed(2)}\\) você já rendeu (\\d+% menos|um pouco menos)`));
    expect(t).not.toContain(`Com a sua ${sens(7).toFixed(2)}`);
    const lenta = conclusaoRefino(fim, 7, sens(200), c(), 800, CS2);
    expect(lenta).toContain('é mais lenta que todas as que você já jogou nos seus testes');
    expect(lenta).toContain(`(${sens(80).toFixed(2)})`);
  });

  it('passo parcial: diz o lado e que anda só parte do caminho', () => {
    const t = conclusaoRefino({ sens: sens(50), desfecho: 'passo', tendencia: null, pico: v40, certeza: 0.6 }, 7, sens(70), c(), 800, CS2);
    expect(t).toContain('mira mais rápida');
    expect(t).toContain('parte do caminho');
  });

  it('sem curva: vale o texto de antes', () => {
    const t = conclusaoRefino({ sens: 1.3, desfecho: 'empate', tendencia: null }, 3, 1.3, null, 800, CS2);
    expect(t).toContain('renderam parecido');
  });
});

describe('resultado que junta testes anteriores', () => {
  const etapas = [{ baixa: 0.6, alta: 1.5, pontosBaixa: 5, pontosAlta: 5, escolhida: 1 }];
  const c = (testes: number): CurvaPessoal => ({ ...curva40(), confianca: 'alta' as const, testes });
  const fim = { sens: sens(40), desfecho: 'curva' as const, tendencia: null, pico: sens(40), certeza: 1 };

  it('o passo 2 diz que os testes anteriores entram, e o passo 3 fala "nos seus testes"', () => {
    const html = porQueRefino(fim, etapas, sens(7), c(3), 800, CS2);
    expect(html).toContain('Junto com este, entram os seus 2 testes anteriores.');
    expect(html).toContain('que todas as que você já jogou nos seus testes');
    expect(porQueRefino(fim, etapas, sens(7), c(2), 800, CS2)).toContain('Junto com este, entra o seu teste preciso anterior.');
  });

  it('com um teste só, nada disso aparece', () => {
    const html = porQueRefino(fim, etapas, sens(7), c(1), 800, CS2);
    expect(html).not.toContain('Junto com este');
    expect(html).toContain('que todas as que você jogou:');
  });
});

describe('dentro da faixa como a tela mostra', () => {
  it('1.25 conta como dentro de uma faixa mostrada como 0.94 – 1.25, mesmo com a ponta exata em 1.2549', () => {
    const faixa: [number, number] = [calcCm360(1.2549, 800, CS2.yaw), calcCm360(0.94, 800, CS2.yaw)];
    expect(dentroComoMostrado(1.25, faixa, 800, CS2)).toBe(true);
    expect(dentroComoMostrado(1.26, faixa, 800, CS2)).toBe(false);
    expect(dentroComoMostrado(0.93, faixa, 800, CS2)).toBe(false);
  });
});
