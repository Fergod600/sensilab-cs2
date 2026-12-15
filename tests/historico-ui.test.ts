import { describe, expect, it } from 'vitest';
import type { CurvaPessoal } from '../src/analysis/curva';
import { CS2 } from '../src/core/games';
import { calcCm360 } from '../src/core/sensitivity';
import type { ItemHistorico } from '../src/storage/history';
import { blocoHistorico, rotuloDia } from '../src/ui/resultado';

const AGORA = new Date(2026, 11, 15, 15, 0);
const item = (id: string, data: Date, tipo: 'rodada' | 'refino', antes: number, sug: number, extra: Partial<ItemHistorico> = {}): ItemHistorico => ({
  id,
  data: data.toISOString(),
  tipo,
  jogoId: CS2.id,
  dpi: 800,
  sensAtual: antes,
  sensRecomendada: sug,
  faixa: [sug * 0.9, sug * 1.1],
  cm360Atual: calcCm360(antes, 800, CS2.yaw),
  cm360Recomendado: calcCm360(sug, 800, CS2.yaw),
  direcao: 'manter',
  confianca: 'alta',
  rawInput: true,
  reacaoMs: 180,
  ...extra,
});
/** só o que o histórico usa da curva: a faixa boa (1.01–1.63 a 800 DPI) e a firmeza */
const curva = (confianca: CurvaPessoal['confianca']): CurvaPessoal =>
  ({ plato: [calcCm360(1.63, 800, CS2.yaw), calcCm360(1.01, 800, CS2.yaw)], confianca }) as CurvaPessoal;

const H = [
  item('a', new Date(2026, 11, 15, 14, 6), 'refino', 1.3, 1.3),
  item('b', new Date(2026, 11, 15, 0, 30), 'rodada', 0.97, 1.32),
  item('c', new Date(2026, 11, 14, 22, 10), 'rodada', 1.6, 0.9, { confianca: 'baixa', reacaoMs: null }),
  item('d', new Date(2026, 11, 12, 18, 0), 'rodada', 1.25, 1.1),
];

describe('histórico: dias', () => {
  it('Hoje, Ontem ou a data', () => {
    expect(rotuloDia(new Date(2026, 11, 15, 0, 5), AGORA)).toBe('Hoje');
    expect(rotuloDia(new Date(2026, 11, 14, 23, 59), AGORA)).toBe('Ontem');
    expect(rotuloDia(new Date(2026, 11, 12, 18, 0), AGORA)).toBe('12/12');
  });
});

describe('histórico: lista', () => {
  it('agrupa por dia e tem cabeçalho', () => {
    const html = blocoHistorico(CS2, H, curva('media'), AGORA);
    expect([...html.matchAll(/class="hist-dia">([^<]+)</g)].map((m) => m[1])).toEqual(['Hoje', 'Ontem', '12/12']);
    expect(html).toContain('Antes → sugerida');
    expect(html).toContain('>Reação<');
  });

  it('marca se a sugestão caiu na faixa e resume', () => {
    const html = blocoHistorico(CS2, H, curva('alta'), AGORA);
    expect(html.match(/hist-dentro/g)).toHaveLength(3);
    expect(html.match(/hist-fora/g)).toHaveLength(1);
    expect(html).toContain('Últimos 4 testes · <strong>3</strong> dentro da sua');
    expect(html).toContain('(1.01 – 1.63)');
  });

  it('sem faixa firme não marca nada nem fala de faixa', () => {
    const html = blocoHistorico(CS2, H, curva('baixa'), AGORA);
    expect(html).not.toContain('hist-marca');
    expect(html).not.toContain('dentro da sua');
  });

  it('preciso em destaque e teste fraco avisado', () => {
    const html = blocoHistorico(CS2, H, null, AGORA);
    expect(html.match(/hist-preciso/g)).toHaveLength(1);
    expect(html.match(/hist-item hist-fraco/g)).toHaveLength(1);
    expect(html).toContain('pouco confiável');
  });

  it('não mostra mais a sensi média e apagar é um botão separado', () => {
    const html = blocoHistorico(CS2, H, curva('alta'), AGORA);
    expect(html).not.toContain('sensi média');
    expect(html).toContain('data-total="4"');
    expect(html).toContain('class="btn-perigo a-limpar">Apagar histórico');
  });
});
