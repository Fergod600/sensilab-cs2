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

describe('teste preciso: "como chegamos aqui"', () => {
  it('uma linha por comparação, com a vencedora destacada e o empate explicado', () => {
    let e = iniciarRefino(1.5);
    e = registrarEtapa(e, 2, 4, 6); // alta melhor
    e = registrarEtapa(e, 2, 5, 5); // empate: fica no centro
    const html = blocoComparacoes(e.historico, 2);
    expect(html).toContain('Como chegamos aqui');
    expect(html.match(/<li>/g)).toHaveLength(2);
    expect(html).toContain('<span class="venceu">2.25</span>');
    // no empate não diz que uma sensi não jogada "ficou"
    expect(html).toContain('nenhuma foi claramente melhor');
    expect(html).not.toContain('ficou em');
    expect(blocoComparacoes([], 2)).toBe('');
  });
});
