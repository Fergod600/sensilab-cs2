import { describe, expect, it } from 'vitest';
import { fraseReacao } from '../src/ui/reacao';
import type { ItemReacao } from '../src/storage/history';

const item = (m: number | null): ItemReacao =>
  ({ id: String(m), data: '', alvos: 20, medianaReacao: m, mediaReacao: m, melhorReacao: m, medianaClique: null, cliquesFora: 0 }) as ItemReacao;

describe('frase do resultado de reação (compara com você mesmo)', () => {
  it('primeiro teste', () => expect(fraseReacao(250, [])).toMatch(/primeiro teste/));
  it('sem medida', () => expect(fraseReacao(null, [item(240)])).toMatch(/Não deu para medir/));
  it('novo recorde', () => expect(fraseReacao(220, [item(240), item(260)])).toBe('Novo recorde! O anterior era 240 ms.'));
  it('compara com a sua média', () => {
    expect(fraseReacao(270, [item(240), item(260)])).toBe('20 ms mais lento que a sua média dos últimos 2 testes (250 ms).');
    expect(fraseReacao(252, [item(240), item(260), item(null)])).toBe('Igual à sua média dos últimos 2 testes (250 ms).');
  });
});
