import { describe, expect, it } from 'vitest';
import { rodapeRodada } from '../src/ui/preciso';
import { blocoComparacoes } from '../src/ui/resultado';
import { iniciarRefino, registrarEtapa } from '../src/analysis/suggest';

describe('teste preciso: progresso entre rodadas', () => {
  it('1ª rodada avisa que a sensi muda', () => expect(rodapeRodada(0, 6)).toBe('A sensi muda a cada rodada · jogue como numa partida · Esc pausa'));
  it('mostra feitas, metade e quanto falta', () => {
    expect(rodapeRodada(1, 6)).toBe('✓ 1 de 6 feitas · faltam ≈ 1min05 · Esc pausa');
    expect(rodapeRodada(3, 6)).toBe('✓ 3 de 6 feitas (metade!) · faltam ≈ 39 s · Esc pausa');
    expect(rodapeRodada(5, 6)).toBe('✓ 5 de 6 feitas · faltam ≈ 13 s · Esc pausa');
  });
});

describe('teste preciso: "ver detalhes" em palavras', () => {
  it('um item por par, com lado mais lento e mais rápido, barra e resultado em palavras', () => {
    let e = iniciarRefino(1.5);
    e = registrarEtapa(e, 2, 4, 6); // alta melhor
    e = registrarEtapa(e, 2, 5, 5); // empate
    const html = blocoComparacoes(e.historico, 2);
    expect(html).toContain('Rodada a rodada');
    expect(html.match(/<li>/g)).toHaveLength(2);
    expect(html).toContain('Rodadas 1 e 2');
    expect(html).toContain('Rodadas 3 e 4');
    expect(html).toContain('a mais rápida foi melhor: rendeu 33% mais');
    expect(html).toContain('empate: renderam igual');
    expect(html).toContain('cmp-lado venceu');
    expect(html).toContain('width:100%');
    expect(html).not.toContain(' × ');
    expect(html).not.toContain('ficou em');
    expect(blocoComparacoes([], 2)).toBe('');
  });

  it('explica quando a sugestão não foi jogada em nenhum par', () => {
    const etapas = [{ baixa: 0.73, alta: 1.64, pontosBaixa: 6.5, pontosAlta: 6.6, escolhida: 1.09 }];
    expect(blocoComparacoes(etapas, 2, 1.08)).toContain('A sugestão (1.08) não aparece nos pares');
    expect(blocoComparacoes(etapas, 2, 1.64)).not.toContain('não aparece nos pares');
  });
});
