import { beforeEach, describe, expect, it } from 'vitest';
import { rodadasDoHistorico } from '../src/analysis/curva';
import { CS2, JOGOS, VALORANT } from '../src/core/games';
import { calcProjecao } from '../src/core/fov';
import { calcCm360, sensFromCm360, sensNoJogo } from '../src/core/sensitivity';
import { apagarDadosLocais, lerConfig, salvarConfig, sensSalva, type ConfigUsuario, type ItemHistorico } from '../src/storage/history';
import { blocoNoJogo } from '../src/ui/resultado';

/** localStorage de mentira (os testes rodam no node) */
const guardado = new Map<string, string>();
(globalThis as { localStorage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'> }).localStorage = {
  getItem: (k) => guardado.get(k) ?? null,
  setItem: (k, v) => void guardado.set(k, v),
  removeItem: (k) => void guardado.delete(k),
  key: (i) => [...guardado.keys()][i] ?? null,
  get length() {
    return guardado.size;
  },
};

const base: ConfigUsuario = { jogoId: 'cs2', sens: 0.78, dpi: 800, largura: 1920, altura: 1080, modo: 'nativo', zoomRatio: null, fatorCalibracao: 1 };

describe('decisão 77: Valorant', () => {
  beforeEach(() => guardado.clear());

  it('está registrado e converte com o mesmo cm/360 (0.78 no CS2 = 0.245 no Valorant, a 800 DPI)', () => {
    expect(JOGOS.map((j) => j.id)).toEqual(['cs2', 'valorant']);
    const cm = calcCm360(0.78, 800, CS2.yaw);
    const val = sensNoJogo(sensFromCm360(cm, 800, VALORANT.yaw), VALORANT);
    expect(val).toBe(0.245);
    expect(calcCm360(val, 800, VALORANT.yaw)).toBeCloseTo(cm, 0);
  });

  it('esticado no Valorant não muda a imagem; no CS2 continua parecendo mais rápido', () => {
    const v = calcProjecao(VALORANT, { largura: 1280, altura: 960 }, 'esticado', 16 / 9);
    expect(v.fatorPercepcaoHorizontal).toBe(1);
    expect(v.hfov).toBeCloseTo(103, 1);
    const c = calcProjecao(CS2, { largura: 1280, altura: 960 }, 'esticado', 16 / 9);
    expect(c.fatorPercepcaoHorizontal).toBeCloseTo(4 / 3, 5);
    expect(c.hfov).toBeCloseTo(90, 1);
  });

  it('cada jogo guarda a sua sensi; jogo escolhido sem sensi digitada continua sem sensi', () => {
    salvarConfig(base);
    expect(sensSalva('cs2')).toBe(0.78);
    expect(sensSalva('valorant')).toBeUndefined();
    // troca para o Valorant sem digitar nada
    salvarConfig({ ...base, jogoId: 'valorant', sens: 0.245 }, false);
    expect(sensSalva('valorant')).toBeUndefined();
    expect(sensSalva('cs2')).toBe(0.78);
    salvarConfig({ ...base, jogoId: 'valorant', sens: 0.3 });
    expect(sensSalva('valorant')).toBe(0.3);
    expect(lerConfig()?.sensPorJogo).toEqual({ cs2: 0.78, valorant: 0.3 });
  });

  it('config antiga (sem sensPorJogo) continua valendo para o jogo dela', () => {
    guardado.set('sensilab:config:v1', JSON.stringify(base));
    expect(sensSalva('cs2')).toBe(0.78);
    expect(sensSalva('valorant')).toBeUndefined();
    salvarConfig({ ...base, jogoId: 'valorant', sens: 0.3 });
    expect(lerConfig()?.sensPorJogo).toEqual({ cs2: 0.78, valorant: 0.3 });
  });

  it('o resultado do Valorant copia só o número, com 3 casas, e diz onde colocar', () => {
    const html = blocoNoJogo(VALORANT, 0.4361, 0.245, 800);
    expect(html).toContain('data-cmd="0.436"');
    expect(html).not.toContain('sensitivity');
    expect(html).toContain('Configurações → Geral → Mouse → Sensibilidade: mira');
    expect(blocoNoJogo(CS2, 1.2, 1, 800)).toContain('data-cmd="sensitivity 1.20"');
  });

  it('a curva de um jogo não usa os testes do outro', () => {
    const item = (jogoId: string): ItemHistorico =>
      ({ jogoId, rawInput: true, curvaVersao: 2, rodadas: [{ cm: 40, alvos: [[5, 0]] }] }) as unknown as ItemHistorico;
    const h = [item('cs2'), item('valorant'), item('cs2')];
    expect(rodadasDoHistorico(h, 'valorant')).toHaveLength(1);
    expect(rodadasDoHistorico(h, 'cs2')).toHaveLength(2);
  });
});

describe('página de privacidade: apagar os dados deste navegador', () => {
  beforeEach(() => guardado.clear());

  it('apaga só as chaves do SensiLab', () => {
    for (const k of ['sensilab:config:v1', 'sensilab:historico:v1', 'sensilab-jogador-id', 'outro-site']) guardado.set(k, '1');
    apagarDadosLocais();
    expect([...guardado.keys()]).toEqual(['outro-site']);
  });
});
