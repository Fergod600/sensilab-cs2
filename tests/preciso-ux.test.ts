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

describe('teste preciso: "ver detalhes" em texto para leigos', () => {
  const sem = (h: string): string => h.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');

  it('explica o teste, conta cada dupla em frases e para onde o teste foi depois', () => {
    let e = iniciarRefino(1.5);
    e = registrarEtapa(e, 2, 4, 6); // alta melhor
    e = registrarEtapa(e, 2, 5, 5); // empate
    const html = blocoComparacoes(e.historico, 2);
    const t = sem(html);
    expect(t).toContain('Como o teste funciona');
    expect(t).toContain('Você jogou 4 rodadas, de duas em duas.');
    expect(html.match(/<li>/g)).toHaveLength(2);
    expect(t).toContain('Rodadas 1 e 2 a mais rápida foi melhor');
    expect(t).toMatch(/Você foi melhor com a mira mais rápida, [\d.]+: rendeu 33% mais do que com [\d.]+\./);
    expect(t).toMatch(/Rodadas 3 e 4 empate Deu empate entre [\d.]+ \(mais lenta\) e [\d.]+ \(mais rápida\): você rendeu igual nas duas\./);
    expect(t).toMatch(/A dupla seguinte (foi para|aproximou|ficou|repetiu)/);
    expect(t).toContain('Das 2 duplas: 1 empate e 1 vitória da mira mais rápida.');
    expect(t).toContain('Muitos empates é normal');
    expect(html).not.toContain('cmp-trilho');
    expect(blocoComparacoes([], 2)).toBe('');
  });

  it('direção da dupla seguinte e empate com diferença pequena', () => {
    const etapas = [
      { baixa: 1, alta: 2, pontosBaixa: 10, pontosAlta: 9.6, escolhida: 1.41 },
      { baixa: 0.5, alta: 1, pontosBaixa: 8, pontosAlta: 10, escolhida: 1 },
      { baixa: 0.5, alta: 1, pontosBaixa: 8, pontosAlta: 10, escolhida: 1 },
      { baixa: 0.35, alta: 1.4, pontosBaixa: 8, pontosAlta: 8, escolhida: 0.7 },
    ];
    const t = sem(blocoComparacoes(etapas, 2));
    expect(t).toContain('a diferença foi de só 4%, do tamanho da variação normal');
    expect(t).toContain('A dupla seguinte foi para velocidades mais lentas.');
    expect(t).toContain('A dupla seguinte repetiu as mesmas velocidades, para confirmar.');
    expect(t).toContain('A dupla seguinte afastou as duas velocidades, para procurar numa faixa maior.');
    expect(t).toContain('Das 4 duplas: 2 empates e 2 vitórias da mira mais rápida.');
  });

  it('diz se a vencedora foi a 1ª ou a 2ª rodada da dupla (a 2ª joga bolas já vistas)', () => {
    // a ordem alterna como em main.ts: nas duplas 1 e 3 a mais lenta vem primeiro; na 2, a mais rápida
    const etapas = [
      { baixa: 1, alta: 2, pontosBaixa: 8, pontosAlta: 10, escolhida: 2 }, // a rápida veio depois
      { baixa: 1, alta: 2, pontosBaixa: 8, pontosAlta: 10, escolhida: 2 }, // a rápida veio primeiro
      { baixa: 1, alta: 2, pontosBaixa: 10, pontosAlta: 8, escolhida: 1 }, // a lenta veio primeiro
    ];
    const itens = [...blocoComparacoes(etapas, 2).matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => sem(m[1]!));
    expect(itens[0]).toContain('Ela foi a 2ª rodada da dupla, com as bolas já conhecidas');
    expect(itens[1]).toContain('E ela foi jogada primeiro, então a vantagem não veio de já conhecer as bolas.');
    expect(itens[2]).toContain('E ela foi jogada primeiro');
    expect(sem(blocoComparacoes(etapas, 2))).toContain('por isso a ordem troca a cada dupla');
  });

  it('explica quando a sugestão não foi jogada em nenhuma rodada', () => {
    const etapas = [{ baixa: 0.73, alta: 1.64, pontosBaixa: 6.5, pontosAlta: 6.6, escolhida: 1.09 }];
    expect(sem(blocoComparacoes(etapas, 2, 1.08))).toContain('A sugestão, 1.08, não foi jogada em nenhuma rodada');
    expect(sem(blocoComparacoes(etapas, 2, 1.64))).toContain('A sugestão, 1.64, junta todas as bolas das 2 rodadas');
    expect(sem(blocoComparacoes(etapas, 2, 1.08))).toContain('Na única dupla, deu empate.');
  });
});
