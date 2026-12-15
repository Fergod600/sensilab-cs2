import { describe, expect, it } from 'vitest';
import type { RegistroRodada } from '../src/aim/types';
import { arquivoFeedback, nomeArquivo, rodadaBruta } from '../src/storage/brutos';
import { blocoFeedback } from '../src/ui/resultado';

const reg = {
  sens: 1.3,
  rawInput: true,
  duracaoMs: 1234.5678,
  alvos: [{ amostras: [{ t: 12.3456, yaw: 1.234567, pitch: -0.987654 }] }],
  tracking: [{ t: 1.23456, yaw: 0.123456, pitch: 0.654321, alvoYaw: 0.111111, alvoPitch: 0.222222 }],
  raioTracking: 1,
  inicioTracking: 0,
} as unknown as RegistroRodada;
const meta = { jogoId: 'cs2', titulo: 'Teste rápido · sensi 1.30', preset: { id: 1, nome: 'x', seed: 7 }, config: { dpi: 800 } };

describe('dados brutos do feedback', () => {
  it('rodada compactada com data e configuração', () => {
    const r = rodadaBruta(meta, reg, new Date('2026-12-15T17:00:00Z'));
    expect(r.quando).toBe('2026-12-15T17:00:00.000Z');
    expect(r.titulo).toBe('Teste rápido · sensi 1.30');
    expect(r.registro.alvos[0]!.amostras[0]).toEqual({ t: 12.35, yaw: 1.2346, pitch: -0.9877 });
    expect(r.registro.tracking[0]!.alvoYaw).toBe(0.1111);
  });

  it('guarda onde caíram os cliques errados', () => {
    const comErro = { ...reg, alvos: [{ ...reg.alvos[0]!, errosClique: [{ t: 5.555, yaw: 1.111111, pitch: 2.222222 }] }] };
    const r = rodadaBruta(meta, comErro as RegistroRodada);
    expect(r.registro.alvos[0]!.errosClique).toEqual([{ t: 5.56, yaw: 1.1111, pitch: 2.2222 }]);
  });

  it('arquivo no mesmo formato da gravação de desenvolvimento, com o resultado', () => {
    const arq = arquivoFeedback(
      [rodadaBruta(meta, reg)],
      { tipo: 'rapido', sensAtual: 1.3, sensRecomendada: 1.25 },
      new Date(),
      'abc12345',
    );
    expect(arq.jogadorId).toBe('abc12345');
    expect(arq).not.toHaveProperty('perfil');
    expect(arq.app.curvaVersao).toBeGreaterThan(0);
    expect(arq.versao).toBe(1);
    expect(arq.origem).toBe('feedback');
    expect(arq.rodadas).toHaveLength(1);
    expect(arq.resultado.sensRecomendada).toBe(1.25);
    expect(JSON.parse(JSON.stringify(arq)).rodadas[0].registro.sens).toBe(1.3);
  });

  it('nome do arquivo com data e hora', () => {
    expect(nomeArquivo('sensilab-feedback', new Date(2026, 11, 5, 9, 7))).toBe('sensilab-feedback-20261205-0907.json');
  });

  it('botão com o nome pedido e sem perguntas', () => {
    const h = blocoFeedback();
    expect(h).toContain('>Envie o feedback do seu teste</button>');
    expect(h).not.toContain('<select');
  });
});
