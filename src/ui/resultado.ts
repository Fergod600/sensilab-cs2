/** Tela de resultado: o número para colocar no jogo, um motivo em uma frase e o histórico. */
import type { EstadoRefino, EtapaRefino, FimRefino, Sugestao } from '../analysis/suggest';
import { DURACAO_PRECISO } from './preciso';
import { semRelacao } from '../analysis/preciso';
import type { GameProfile } from '../core/games/types';
import type { ItemHistorico } from '../storage/history';
import { relativoCurva, type CurvaPessoal } from '../analysis/curva';
import { calcCm360, sensFromCm360 } from '../core/sensitivity';
import type { Estatisticas } from '../reaction/reacao';
import { esc } from './fmt';
import { revelarAoRolar } from './rolagem';
import { confirmarApagar } from './popup';

export interface AcoesResultado {
  testarSugerida: () => void;
  repetir: () => void;
  refinar: () => void;
  configurar: () => void;
  limparHistorico: () => void;
  /** abre a aba "Testar sensi" já com a sensi sugerida, para treinar com ela */
  treinar?: () => void;
  /** baixa os dados brutos deste teste ("Envie o feedback do seu teste") */
  baixarDados?: () => void;
}

/** Sensi no formato que o jogo aceita (ponto decimal). */
export function sensJogo(v: number, casas: number): string {
  return v.toFixed(casas);
}

/** Uma frase, em linguagem de jogador, explicando a sugestão. */
function motivo(s: Sugestao): string {
  if (s.resumo.acertos === 0) return 'Você não acertou nenhum alvo, então não deu para avaliar. Tente de novo com calma.';
  if (s.origem !== 'teste' && s.curva) {
    const n = s.curva.testes;
    if (s.direcao === 'manter') return `Juntando seus últimos ${n} testes, você já está na faixa de sensi em que rende melhor. Pode manter.`;
    return `Juntando seus últimos ${n} testes, você rendeu melhor com a sensi ${s.direcao === 'reduzir' ? 'um pouco menor' : 'um pouco maior'}.`;
  }
  if (s.direcao === 'reduzir') {
    return 'Sua mira passou do alvo várias vezes. Com a sensi um pouco menor, os flicks devem parar mais em cima do alvo.';
  }
  if (s.direcao === 'aumentar') {
    return 'Sua mira parou antes do alvo e precisou de ajustes. Com a sensi um pouco maior, você chega no alvo mais rápido.';
  }
  return 'Sua mira chegou no alvo na medida certa. Pode continuar com essa sensi.';
}

export function telaResultado(
  raiz: HTMLElement,
  jogo: GameProfile,
  s: Sugestao,
  historico: readonly ItemHistorico[],
  acoes: AcoesResultado,
  reacao: Estatisticas | null = null,
): void {
  const c = jogo.sensi.casas;
  const r = s.resumo;
  const mudou = sensJogo(s.sensRecomendada, c) !== sensJogo(s.sensAtual, c);
  const dicas: string[] = [];
  if (r.acertos > 0 && r.acertos < 6) dicas.push('Poucos acertos nesta rodada. Confirme no teste preciso antes de mudar no jogo.');
  if (s.avisos.some((a) => a.includes('raw input'))) dicas.push('Neste navegador o teste fica menos preciso. Use Chrome ou Edge.');

  raiz.innerHTML = `
    <div class="coluna">
      ${blocoNoJogo(jogo, s.sensRecomendada, s.sensAtual, s.dpi, true)}
      <p class="motivo">${esc(motivo(s))}</p>
      ${blocoReacao(reacao, historico)}
      ${dicas.map((d) => `<p class="aviso">${esc(d)}</p>`).join('')}
      ${blocoCurva(jogo, s.curva, s.dpi, s.sensAtual)}
      ${blocoConfirmar(sensJogo(s.sensRecomendada, c))}
      <div class="acoes acoes-col">
        <button type="button" class="btn btn-prim a-ref">Confirmar no teste preciso <span>${DURACAO_PRECISO}</span></button>
        ${acoes.treinar ? `<button type="button" class="btn a-treinar">Treinar com ${sensJogo(s.sensRecomendada, c)} <span>precisão e reação, ~30 s</span></button>` : ''}
        ${mudou ? `<button type="button" class="btn a-sug">Só um teste rápido com ${sensJogo(s.sensRecomendada, c)} <span>~20 s</span></button>` : ''}
        <button type="button" class="btn-link a-cfg">Voltar</button>
      </div>
      <p class="atalhos-dica"><kbd>Espaço</kbd> teste preciso
        <kbd>R</kbd> repetir com ${sensJogo(s.sensAtual, c)}</p>
      ${acoes.baixarDados ? blocoFeedback() : ''}
      <dl class="stats">
        <div><dt>Acertos</dt><dd>${r.acertos} de ${r.alvos}</dd></div>
        <div><dt>Precisão</dt><dd>${Math.round(r.precisao * 100)}%</dd></div>
        <div><dt>Cliques errados</dt><dd>${r.cliquesErrados}</dd></div>
        <div><dt>Tempo por alvo</dt><dd>${(r.tempoMedioMs / 1000).toFixed(2).replace('.', ',')} s</dd></div>
      </dl>
      ${blocoHistorico(jogo, historico, s.curva)}
    </div>`;
  ligarAcoes(raiz, acoes);
  revelarAoRolar(raiz);
}

export function telaResultadoRefino(
  raiz: HTMLElement,
  jogo: GameProfile,
  e: EstadoRefino,
  fim: FimRefino,
  sensInicial: number,
  dpi: number,
  rawInput: boolean,
  historico: readonly ItemHistorico[],
  acoes: AcoesResultado,
  reacao: Estatisticas | null = null,
  curva: CurvaPessoal | null = null,
): void {
  const c = jogo.sensi.casas;
  const v = sensJogo(fim.sens, c);
  // "firme" só com faixa clara: sem relação entre sensi e desempenho (decisão 73) o quadro diz "Sem faixa clara" e o
  // passo 3 pede para refazer com calma; "Resultado firme" logo abaixo contradizia os dois. No passo parcial também
  // não: o passo 3 acabou de dizer que "ainda há um pouco de dúvida"
  const firme = curva?.confianca === 'alta' && !semRelacao(curva) && fim.desfecho !== 'passo';
  const proximo = proximoPassoRefino(fim.sens, sensInicial, firme, c);
  const comparacoes = blocoComparacoes(e.historico, c, fim.sens);
  raiz.innerHTML = `
    <div class="coluna">
      ${blocoNoJogo(jogo, fim.sens, sensInicial, dpi)}
      ${rawInput ? '' : '<p class="aviso">Neste navegador o teste fica menos preciso. Use Chrome ou Edge.</p>'}
      ${porQueRefino(fim, e.historico, sensInicial, curva, dpi, jogo)}
      ${blocoCurva(jogo, curva, dpi, fim.sens, true)}
      <section class="confirmar"><p>${proximo}</p></section>
      <div class="acoes acoes-col">
        ${acoes.treinar ? `<button type="button" class="btn btn-prim a-treinar">Treinar com ${v} <span>precisão e reação, ~30 s</span></button>` : ''}
        <button type="button" class="btn a-ref">Outro teste preciso com ${v} <span>${DURACAO_PRECISO}</span></button>
        <button type="button" class="btn-link a-cfg">Voltar</button>
      </div>
      <p class="atalhos-dica"><kbd>Espaço</kbd> outro teste preciso</p>
      ${blocoReacao(reacao, historico)}
      ${comparacoes ? `<details class="detalhes-teste"><summary>Ver detalhes do teste</summary>${comparacoes}</details>` : ''}
      ${acoes.baixarDados ? blocoFeedback() : ''}
      ${blocoHistorico(jogo, historico, curva)}
    </div>`;
  ligarAcoes(raiz, acoes);
  revelarAoRolar(raiz);
}

/** A partir de quanto a sugestão é uma mudança grande (30% mais rápida ou mais lenta): aí o resultado pede ir aos poucos. */
export const MUDANCA_GRANDE = 1.3;

/**
 * O que fazer depois do teste preciso. Numa mudança grande (decisão 76), ir aos poucos: um passo no meio do caminho
 * (média geométrica, a metade da mudança em "velocidade da mira") e depois a sugestão, lembrando o que o teste não
 * mede. O cálculo da sugestão não muda: só o conselho.
 */
export function proximoPassoRefino(sugestao: number, sensInicial: number, firme: boolean, casas: number): string {
  const v = sensJogo(sugestao, casas);
  const antes = sensJogo(sensInicial, casas);
  const r = sugestao / sensInicial;
  if (v !== antes && Math.max(r, 1 / r) >= MUDANCA_GRANDE) {
    const meio = sensJogo(Math.sqrt(sugestao * sensInicial), casas);
    const quanto =
      r >= 1.95
        ? `${String(Math.round(r * 10) / 10).replace('.', ',')} vezes mais rápida`
        : r > 1
          ? `${Math.round((r - 1) * 100)}% mais rápida`
          : `${Math.round((1 - r) * 100)}% mais lenta`;
    return `É uma mudança grande: com <strong>${v}</strong> a mira fica ${quanto} que com a sua ${antes}. Vá aos
      poucos: jogue alguns dias com <strong>${meio}</strong>, depois com <strong>${v}</strong>, e refaça o teste preciso
      a cada passo. O teste mede a rapidez para acertar alvos parados; spray e segurar ângulo ficam de fora, então leve
      em conta também como a mira fica no jogo.`;
  }
  return firme
    ? `Resultado firme: pode jogar com <strong>${v}</strong>. Refaça o teste preciso daqui a alguns dias
       para acompanhar.`
    : `Jogue alguns dias com <strong>${v}</strong> e refaça o teste preciso depois: cada teste entra na sua faixa de
       sensi e deixa a sugestão mais firme.`;
}

/**
 * "Por que este número?": o resultado do teste preciso em três passos, para quem nunca ouviu falar em sensi
 * (o que foi jogado, o que foi medido e a conclusão). A faixa da curva já contém a sugestão (decisão 72).
 */
export function porQueRefino(
  fim: FimRefino,
  etapas: readonly EtapaRefino[],
  sensInicial: number,
  curva: CurvaPessoal | null,
  dpi: number,
  jogo: GameProfile,
): string {
  const s = (x: number): string => sensJogo(x, jogo.sensi.casas);
  const jogadas = etapas.flatMap((p) => [p.baixa, p.alta]);
  const passos: string[] = [];
  if (jogadas.length)
    passos.push(
      `Você jogou ${jogadas.length} rodadas. Em cada uma a mira tinha uma velocidade diferente, de bem lenta
      (${s(Math.min(...jogadas))}) a bem rápida (${s(Math.max(...jogadas))}), sem você saber qual.`,
    );
  // a curva junta este teste com os anteriores: sem dizer isso, o passo 3 cita sensis que não aparecem no passo 1
  const anteriores = curva ? curva.testes - 1 : 0;
  passos.push(
    'Em cada rodada medimos quanto tempo você levou para acertar cada bola e quantas vezes errou o clique.' +
      (anteriores > 0
        ? ` Junto com este, ${anteriores === 1 ? 'entra o seu teste preciso anterior' : `entram os seus ${anteriores} testes anteriores`}.`
        : ''),
  );
  passos.push(conclusaoRefino(fim, etapas.length, sensInicial, curva, dpi, jogo));
  return `<section class="por-que">
    <p class="rotulo">Por que este número?</p>
    <ol class="pq-passos">${passos.map((p) => `<li><span>${p}</span></li>`).join('')}</ol>
  </section>`;
}

/**
 * A conclusão do teste preciso em linguagem simples. Com a curva: a faixa em que a pessoa foi melhor e, se a sugestão
 * muda, quanto ela rendia a menos com a sensi de antes. O pico não aparece como um segundo número: dentro da faixa a
 * diferença é menor que a incerteza. Sem curva (sem raw input), vale `motivoRefino`.
 */
export function conclusaoRefino(
  fim: FimRefino,
  comparacoes: number,
  sensInicial: number,
  curva: CurvaPessoal | null,
  dpi: number,
  jogo: GameProfile,
): string {
  const casas = jogo.sensi.casas;
  const s = (x: number): string => sensJogo(x, casas);
  const v = s(fim.sens);
  if (!curva || fim.pico === undefined) return motivoRefino(fim, comparacoes, v, casas);
  const antes = s(sensInicial);
  const comFaixa = curva.confianca !== 'baixa' && !semRelacao(curva);
  const faixa = comFaixa
    ? `entre ${s(sensFromCm360(curva.faixa[1], dpi, jogo.yaw))} e ${s(sensFromCm360(curva.faixa[0], dpi, jogo.yaw))}`
    : null;
  if (v === antes)
    return faixa
      ? `Você foi melhor ${faixa}, e a sua ${v} já está nessa faixa. <strong>Pode manter ${v}.</strong>`
      : `Nenhuma velocidade foi claramente melhor: o seu desempenho variou mais de uma rodada para outra do que entre
        as velocidades. <strong>Pode manter ${v}.</strong> Se quiser confirmar, refaça o teste com calma, jogando
        todas as rodadas do mesmo jeito.`;
  const lado = fim.sens < sensInicial ? 'mais lenta' : 'mais rápida';
  if (fim.desfecho === 'passo')
    return `Você foi melhor com a mira ${lado} que a sua ${antes}${faixa ? `, ${faixa}` : ''}. Como ainda há um pouco de
      dúvida, a sugestão anda só parte do caminho: <strong>${v}</strong>. Jogue com ela alguns dias e refaça o teste.`;
  const relCm = (cm: number): number => relativoCurva(curva, cm);
  const quanto = (cm: number): string => {
    const perda = Math.round((1 - relCm(cm) / relCm(calcCm360(fim.sens, dpi, jogo.yaw))) * 100);
    return perda >= 1 ? `${perda}% menos` : 'um pouco menos';
  };
  const inicio = `Você foi melhor ${faixa ?? `com a mira ${lado}`}.`;
  // a sensi anterior pode nem ter sido jogada (o teste não sai de 20–80 cm/360): aí o número vem da ponta jogada,
  // nunca da curva prolongada além do que foi medido
  const cmAntes = calcCm360(sensInicial, dpi, jogo.yaw);
  const [cmMin, cmMax] = curva.testado;
  if (cmAntes < cmMin * 0.97 || cmAntes > cmMax * 1.03) {
    const rapida = cmAntes < cmMin;
    const ponta = rapida ? cmMin : cmMax;
    const qual = rapida ? 'mais rápida' : 'mais lenta';
    const todas = curva.testes > 1 ? 'todas as que você já jogou nos seus testes' : 'todas as que você jogou';
    return `${inicio} A sua ${antes} é ${qual} que ${todas}: na ${qual} delas
      (${s(sensFromCm360(ponta, dpi, jogo.yaw))}) você já rendeu ${quanto(ponta)}, por isso a sugestão é <strong>${v}</strong>.`;
  }
  return `${inicio} Com a sua ${antes} você rendeu ${quanto(cmAntes)}, por isso a sugestão é <strong>${v}</strong>.`;
}

/**
 * Por que o teste preciso ficou nesta sensi (sem curva), sem afirmar o que não aconteceu: quando todas as comparações empatam,
 * a sensi final nem foi jogada, então não dá para dizer que ela "foi a melhor".
 */
export function motivoRefino(fim: FimRefino, comparacoes: number, v: string, casas = 2): string {
  const rodadas = comparacoes * 2;
  if (fim.desfecho === 'passo' && fim.pico !== undefined)
    return `Juntando as ${rodadas} rodadas com os seus testes anteriores, o seu melhor provável está perto de
      <strong>${sensJogo(fim.pico, casas)}</strong>. Como ainda há incerteza, a sugestão anda só uma parte do caminho:
      <strong>${v}</strong>. O próximo teste preciso joga em volta do seu melhor provável e deixa a sugestão mais certeira.`;
  if (fim.desfecho === 'curva' && fim.pico !== undefined)
    return `Juntando as ${rodadas} rodadas com os seus testes anteriores, ficou claro que você rende melhor perto de
      <strong>${v}</strong>.`;
  if (fim.desfecho === 'empate' && fim.pico !== undefined)
    return `A sua sensi já está na faixa em que você rende melhor (o melhor provável fica perto de
      ${sensJogo(fim.pico, casas)}, e a diferença é pequena). Pode manter <strong>${v}</strong>.`;
  if (fim.desfecho === 'curva')
    return `Cada comparação sozinha não bastou para decidir. Juntando as ${comparacoes * 2} rodadas com os seus testes
      anteriores, a sua faixa de sensi mostra que você rende melhor perto de <strong>${v}</strong>.`;
  if (fim.desfecho === 'empate') {
    const lado = fim.tendencia === 'baixa' ? 'mais baixa' : fim.tendencia === 'alta' ? 'mais alta' : null;
    const nuance = lado
      ? ` Nas ${comparacoes} comparações a sensi ${lado} foi um pouco melhor, mas sem diferença clara.`
      : '';
    return `As sensis que você testou renderam parecido: você já está numa faixa boa. Pode manter <strong>${v}</strong>.${nuance}`;
  }
  return 'Entre as sensis que você testou, essa foi a que você acertou mais rápido e com mais precisão.';
}

/** Rótulo da firmeza da curva, na língua do jogador. */
export const FIRMEZA = { baixa: 'Em formação', media: 'Resultado quase firme', alta: 'Resultado firme' } as const;

/**
 * Faixa de sensi (curva pessoal): a faixa em que a pessoa rende a ≥ 97% do melhor é a protagonista, não o pico.
 * O pico só aparece como número quando a curva está firme e a sensi atual ficou fora da faixa; dentro dela, a
 * diferença entre o pico e a sensi atual é menor que a incerteza da própria curva (seria precisão falsa).
 */
export function blocoCurva(
  jogo: GameProfile,
  c: CurvaPessoal | null,
  dpi: number,
  sensAgora: number,
  /** resultado do teste preciso: a conclusão já está em "Por que este número?", então o texto de cima sai */
  compacto = false,
): string {
  if (!c) return '';
  const casas = jogo.sensi.casas;
  const sensDe = (cm: number): string => sensJogo(sensFromCm360(cm, dpi, jogo.yaw), casas);
  const agora = sensJogo(sensAgora, casas);
  // sem relação entre sensi e desempenho (decisão 73), não há "melhor faixa" para mostrar
  const solta = semRelacao(c);
  const incerta = c.confianca === 'baixa' || solta;
  const firme = c.confianca === 'alta' && !solta;
  const cmAgora = calcCm360(sensAgora, dpi, jogo.yaw);
  const dentro = dentroComoMostrado(sensAgora, c.faixa, dpi, jogo);
  // cm/360 maior = sensi menor: a ponta baixa da faixa vem do maior cm/360
  const faixa = `${sensDe(c.faixa[1])} – ${sensDe(c.faixa[0])}`;
  let texto: string;
  // a faixa aparece sempre, para dar um norte; sem resultado claro ela vem como "provável" e o texto diz isso
  if (solta) {
    texto = `Nenhuma velocidade se destacou com clareza: os pontos sobem e descem bastante. A faixa amarela é só um
      norte, onde a curva ficou mais alta até agora; cada teste preciso a deixa mais firme.`;
  } else if (incerta) {
    texto = `A faixa amarela é só um norte, por enquanto: o seu melhor pode estar entre a sensi
      ${sensDe(c.intervalo[1])} e ${sensDe(c.intervalo[0])}. O teste preciso joga várias sensis de uma vez e deixa a
      faixa firme.`;
  } else {
    texto = 'É onde você rendeu melhor nos seus testes. Dentro dela a diferença entre uma sensi e outra é pequena.';
    if (!firme) texto += ' Ela ainda pode se mover um pouco: cada teste preciso a deixa mais firme.';
    else if (dentro) texto += ` A sua ${agora} está dentro dela.`;
    else texto += ` A sua ${agora} ficou fora: você rende melhor perto de <strong>${sensDe(c.picoCm)}</strong>.`;
    if (compacto) texto = firme ? '' : 'Ela ainda pode se mover um pouco: cada teste preciso a deixa mais firme.';
  }
  const limite =
    c.noLimite && !incerta
      ? `<p class="sub">O melhor ficou na ponta do que você testou: vale um teste preciso com sensi ${
          c.noLimite === 'cm-baixo' ? 'mais alta' : 'mais baixa'
        }.</p>`
      : '';
  return `<section class="curva-pessoal">
    <div class="cp-topo">
      <div>
        <p class="rotulo">${incerta ? 'Sua provável faixa' : 'Sua melhor faixa'}</p>
        <p class="cp-faixa">${faixa}</p>
      </div>
      <span class="cp-firmeza cp-f-${solta ? 'baixa' : c.confianca}">${FIRMEZA[solta ? 'baixa' : c.confianca]}</span>
    </div>
    ${texto ? `<p class="sub">${texto}</p>` : ''}
    ${limite}
    ${graficoCurva(c, cmAgora, agora, sensDe, incerta, compacto ? 'sugerida' : 'você')}
    <p class="cp-rodape"><span class="cp-ponto" aria-hidden="true"></span> Cada bolinha é uma velocidade que você
      jogou: quanto mais alta, melhor você foi.${incerta ? ' A faixa amarela é onde a curva ficou mais alta até agora.' : ' A faixa destacada é onde você foi melhor; dentro dela a diferença é pequena.'}
      <span class="cp-conta">${c.alvos} bolas em ${c.testes} ${c.testes === 1 ? 'teste' : 'testes'}</span></p>
  </section>`;
}

/**
 * Gráfico SVG: eixo x = sensi crescendo para a direita (cm/360 em log, invertido), eixo y = desempenho relativo ao
 * melhor, com linhas de 100% e 90% para não exagerar as quedas. A faixa boa e a sensi atual ("você") têm rótulo.
 */
function graficoCurva(
  c: CurvaPessoal,
  cmAgora: number,
  agora: string,
  sensDe: (cm: number) => string,
  /** resultado ainda sem faixa firme: a faixa vira "provável faixa" e a linha fica tracejada */
  incerta: boolean,
  /** rótulo do marcador: 'você' (sensi atual, teste rápido) ou 'sugerida' (resultado do teste preciso) */
  marcador = 'você',
): string {
  const L = 340;
  const A = 166;
  const m = { e: 38, d: 10, t: 20, b: 38 };
  const x0 = Math.log2(c.testado[0]) - 0.12;
  const x1 = Math.log2(c.testado[1]) + 0.12;
  const yMin = Math.min(0.86, ...c.niveis.map((n) => n.rel - 0.02));
  const yMax = Math.max(1.04, ...c.niveis.map((n) => n.rel + 0.02));
  // sensi maior = cm/360 menor: o cm/360 cresce para a ESQUERDA
  const X = (cm: number): number => m.e + ((x1 - Math.log2(cm)) / (x1 - x0)) * (L - m.e - m.d);
  const Y = (r: number): number => m.t + ((yMax - r) / (yMax - yMin)) * (A - m.t - m.b);
  const f = (v: number): string => v.toFixed(1);
  const base = A - m.b;
  const linha = Array.from({ length: 41 }, (_, i) => {
    const cm = c.testado[0] * (c.testado[1] / c.testado[0]) ** (i / 40);
    return `${i ? 'L' : 'M'}${f(X(cm))},${f(Y(relativoCurva(c, cm)))}`;
  }).join('');
  // sem porcentagens: "melhor" em cima, "pior" embaixo e a velocidade em palavras no eixo de baixo
  const grade = `<line class="cp-grade" x1="${m.e}" x2="${L - m.d}" y1="${f(Y(1))}" y2="${f(Y(1))}" />
    <text class="cp-eixo cp-eixo-y" x="2" y="${m.t + 4}">↑ melhor</text>
    <text class="cp-eixo cp-eixo-y" x="2" y="${base}">↓ pior</text>
    <text class="cp-eixo cp-eixo-pal" x="${m.e}" y="${A - 4}" text-anchor="start">← mira mais lenta</text>
    <text class="cp-eixo cp-eixo-pal" x="${L - m.d}" y="${A - 4}" text-anchor="end">mais rápida →</text>`;
  const pontos = c.niveis
    .map((n) => `<circle class="cp-nivel" cx="${f(X(n.cm))}" cy="${f(Y(n.rel))}" r="${f(2.5 + Math.sqrt(n.alvos) / 2)}"><title>Sensi ${sensDe(n.cm)}: ${Math.round(n.rel * 100)}% do seu melhor (${n.alvos} alvos, ${Math.round(n.cm)} cm/360)</title></circle>`)
    .join('');
  // rótulos do eixo x: as pontas da faixa boa primeiro, depois as pontas do que foi testado, sem encavalar
  const candidatos = [c.faixa[1], c.faixa[0], c.testado[1], c.testado[0]];
  const usados: number[] = [];
  const rotulos = candidatos
    .filter((cm) => {
      const x = X(cm);
      if (usados.some((u) => Math.abs(u - x) < 34)) return false;
      usados.push(x);
      return true;
    })
    .map((cm) => `<text class="cp-eixo" x="${f(X(cm))}" y="${base + 14}" text-anchor="middle">${sensDe(cm)}</text>`)
    .join('');
  const xa = X(Math.min(Math.max(cmAgora, c.testado[0]), c.testado[1]));
  const agoraNoTrecho = cmAgora >= c.testado[0] * 0.9 && cmAgora <= c.testado[1] * 1.1;
  const voce = agoraNoTrecho
    ? `<line class="cp-agora" x1="${f(xa)}" x2="${f(xa)}" y1="${m.t}" y2="${base}" />
       <text class="cp-voce" x="${f(Math.min(Math.max(xa, m.e + 28), L - m.d - 28))}" y="${m.t - 7}" text-anchor="middle">${marcador} · ${agora}</text>`
    : '';
  const xp0 = X(c.faixa[1]);
  const xp1 = X(c.faixa[0]);
  const faixa = `<rect class="cp-plato" x="${f(xp0)}" y="${m.t}" width="${f(xp1 - xp0)}" height="${base - m.t}" />
       <text class="cp-plato-txt" x="${f((xp0 + xp1) / 2)}" y="${base - 6}" text-anchor="middle">${incerta ? 'provável faixa' : 'sua melhor faixa'}</text>`;
  return `<svg class="cp-grafico" viewBox="0 0 ${L} ${A}" role="img" aria-label="Seu desempenho em cada velocidade de mira testada">
    ${faixa}
    ${grade}
    <path class="cp-linha${incerta ? ' cp-linha-incerta' : ''}" d="${linha}" />
    ${voce}
    ${pontos}
    ${rotulos}
  </svg>`;
}

/** Tempo de reação medido nos flicks do próprio teste, comparado com a média das pessoas. */
/**
 * Tempo de reação nos flicks, comparado com os seus testes anteriores (o histórico já inclui este teste, no topo).
 * Não compara com "a média das pessoas": a referência pública mede outra coisa (clicar quando a tela muda de cor, como no Human Benchmark).
 */
function blocoReacao(reacao: Estatisticas | null, historico: readonly ItemHistorico[] = []): string {
  if (!reacao) return '';
  const v = Math.round(reacao.mediana);
  const antes = historico
    .slice(1, 9)
    .map((i) => i.reacaoMs)
    .filter((x): x is number => typeof x === 'number');
  let frase = 'quando o mouse começa a ir até o alvo';
  if (antes.length) {
    const media = Math.round(antes.reduce((a, b) => a + b, 0) / antes.length);
    const d = v - media;
    frase = Math.abs(d) < 5 ? `igual à sua média (${media} ms)` : `${Math.abs(d)} ms ${d < 0 ? 'mais rápido' : 'mais lento'} que a sua média (${media} ms)`;
  }
  return `<div class="reacao-linha">
    <span class="rl-rotulo">Tempo de reação</span>
    <strong>${v} ms</strong>
    <span class="rl-comp">${frase}</span>
  </div>`;
}

/**
 * "Ver detalhes do teste" em texto corrido, para quem nunca ouviu falar de sensi: como o teste funciona, o que
 * aconteceu em cada dupla de rodadas (quem foi melhor, por quanto, e para onde o teste foi depois) e um resumo que
 * diz de onde sai a sugestão. Antes eram barras e frases curtas ("empate: renderam igual") que pouca gente entendia.
 */
export function blocoComparacoes(etapas: readonly EtapaRefino[], casas: number, sugestao?: number): string {
  if (!etapas.length) return '';
  const s = (x: number): string => `<strong>${sensJogo(x, casas)}</strong>`;
  const centro = (p: EtapaRefino): number => Math.sqrt(p.baixa * p.alta);
  let empates = 0;
  let lentas = 0;
  let rapidas = 0;
  const itens = etapas
    .map((p, i) => {
      const ficou = sensJogo(p.escolhida, casas);
      const venceu = ficou === sensJogo(p.baixa, casas) ? 'baixa' : ficou === sensJogo(p.alta, casas) ? 'alta' : null;
      // diferença em % do lado melhor
      const dif = Math.round((Math.abs(p.pontosBaixa - p.pontosAlta) / Math.max(p.pontosBaixa, p.pontosAlta, 1e-9)) * 100);
      let etiqueta: string;
      let frase: string;
      if (venceu) {
        const [melhor, pior] = venceu === 'baixa' ? [p.baixa, p.alta] : [p.alta, p.baixa];
        const lado = venceu === 'baixa' ? 'mais lenta' : 'mais rápida';
        if (venceu === 'baixa') lentas++;
        else rapidas++;
        etiqueta = `a ${lado} foi melhor`;
        // a ordem alterna (main.ts, refinar): nas duplas 1, 3, 5… a mais lenta vem primeiro. A 2ª rodada joga bolas já
        // vistas e rende um pouco mais (~6% nos testes reais do autor; decisão 75)
        const lentaPrimeiro = i % 2 === 0;
        const venceuDepois = (venceu === 'baixa') !== lentaPrimeiro;
        const ordem = venceuDepois
          ? ' Ela foi a 2ª rodada da dupla, com as bolas já conhecidas, o que costuma ajudar um pouco.'
          : ' E ela foi jogada primeiro, então a vantagem não veio de já conhecer as bolas.';
        // o vencedor sai do teste bola a bola: pode ganhar por menos de 1% na média, mas de forma constante
        frase =
          (dif >= 1
            ? `Você foi melhor com a mira ${lado}, ${s(melhor)}: rendeu ${dif}% mais do que com ${s(pior)}.`
            : `Você foi melhor com a mira ${lado}, ${s(melhor)}, do que com ${s(pior)}. Na média a diferença foi
               pequena, mas apareceu em quase todas as bolas, então conta.`) + ordem;
      } else {
        empates++;
        etiqueta = 'empate';
        frase =
          dif >= 1
            ? `Deu empate entre ${s(p.baixa)} (mais lenta) e ${s(p.alta)} (mais rápida): a diferença foi de só ${dif}%,
               do tamanho da variação normal de uma rodada para outra.`
            : `Deu empate entre ${s(p.baixa)} (mais lenta) e ${s(p.alta)} (mais rápida): você rendeu igual nas duas.`;
      }
      const prox = etapas[i + 1];
      let depois = '';
      if (prox) {
        const mesma = sensJogo(prox.baixa, casas) === sensJogo(p.baixa, casas) && sensJogo(prox.alta, casas) === sensJogo(p.alta, casas);
        const razao = centro(prox) / centro(p);
        depois = mesma
          ? 'A dupla seguinte repetiu as mesmas velocidades, para confirmar.'
          : razao > 1.1
            ? 'A dupla seguinte foi para velocidades mais rápidas.'
            : razao < 1 / 1.1
              ? 'A dupla seguinte foi para velocidades mais lentas.'
              : prox.alta / prox.baixa < (p.alta / p.baixa) * 0.85
                ? 'A dupla seguinte aproximou as duas velocidades, para enxergar diferenças menores.'
                : prox.alta / prox.baixa > (p.alta / p.baixa) * 1.15
                  ? 'A dupla seguinte afastou as duas velocidades, para procurar numa faixa maior.'
                  : 'A dupla seguinte ficou em volta das mesmas velocidades.';
      }
      return `<li>
        <p class="cmp-titulo">Rodadas ${2 * i + 1} e ${2 * i + 2} <span class="cmp-res${venceu ? ' tem-vencedora' : ''}">${etiqueta}</span></p>
        <p class="cmp-texto">${frase}${depois ? ` ${depois}` : ''}</p>
      </li>`;
    })
    .join('');

  const n = etapas.length;
  const partes = [
    empates ? `${empates} ${empates === 1 ? 'empate' : 'empates'}` : '',
    lentas ? `${lentas} ${lentas === 1 ? 'vitória' : 'vitórias'} da mira mais lenta` : '',
    rapidas ? `${rapidas} ${rapidas === 1 ? 'vitória' : 'vitórias'} da ${lentas ? '' : 'mira '}mais rápida` : '',
  ].filter(Boolean);
  const lista = partes.length > 1 ? `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}` : partes[0];
  const resumo =
    n === 1
      ? `Na única dupla, ${empates ? 'deu empate' : lentas ? 'a mira mais lenta foi melhor' : 'a mais rápida foi melhor'}.`
      : empates === n
        ? `As ${n} duplas deram empate.`
        : `Das ${n} duplas: ${lista}.`;
  const normal =
    empates * 2 >= n
      ? ' Muitos empates é normal: perto da sensi certa, várias velocidades funcionam quase igual para você.'
      : '';
  const jogadas = new Set(etapas.flatMap((p) => [sensJogo(p.baixa, casas), sensJogo(p.alta, casas)]));
  const v = sugestao === undefined ? null : sensJogo(sugestao, casas);
  const fecho = !v
    ? `A sugestão junta todas as bolas das ${2 * n} rodadas: é onde você foi melhor no geral, não só numa dupla.`
    : jogadas.has(v)
      ? `A sugestão, <strong>${v}</strong>, junta todas as bolas das ${2 * n} rodadas: é onde você foi melhor no geral,
         não só numa dupla.`
      : `A sugestão, <strong>${v}</strong>, não foi jogada em nenhuma rodada, e está certo assim: ela junta todas as
         bolas das ${2 * n} rodadas e fica onde você foi melhor no geral, que pode ser entre duas velocidades testadas.`;

  return `<section class="comparacoes">
    <p class="rotulo">Como o teste funciona</p>
    <div class="cmp-intro">
      <p>Você jogou ${2 * n} rodadas, de duas em duas. Nas duas rodadas de cada dupla as bolas apareciam nos mesmos
        lugares; só a velocidade da mira mudava: numa ela andava mais devagar (sensi menor), na outra mais rápido
        (sensi maior).</p>
      <p>Como as bolas eram as mesmas, a diferença vem quase toda da velocidade. Na 2ª rodada você já viu onde as
        bolas aparecem, o que ajuda um pouco; por isso a ordem troca a cada dupla: numa a mais lenta vem primeiro, na
        outra a mais rápida. <em>Melhor</em> quer dizer acertar as bolas em menos tempo e errar menos cliques. <em>Empate</em> quer dizer que as duas
        velocidades serviram parecido para você.</p>
      <p>Depois de cada dupla, o teste olha tudo o que você jogou até ali e escolhe as duas próximas velocidades em
        volta de onde parece estar o seu ponto ideal.</p>
    </div>
    <p class="rotulo">O que aconteceu em cada dupla</p>
    <ol>${itens}</ol>
    <p class="rotulo">Resumo</p>
    <p class="cmp-resumo">${resumo}${normal} ${fecho}</p>
  </section>`;
}

/**
 * Depois do teste rápido: mostra que ele é o passo 1 de 2 e por que o preciso vale mais.
 * Uma rodada só é ruidosa (o overshoot por rodada varia muito); o preciso compara sensis vizinhas nos mesmos alvos
 * (t pareado, decisão 65) e alimenta a curva pessoal (decisão 66).
 */
function blocoConfirmar(sens: string): string {
  return `<section class="confirmar" aria-label="Próximo passo">
    <ol class="etapas">
      <li class="feito"><span aria-hidden="true">✓</span> Teste rápido</li>
      <li class="agora"><span aria-hidden="true">2</span> Teste preciso</li>
    </ol>
    <p>Uma rodada só varia bastante: dois testes rápidos na mesma sensi podem dar números diferentes.
    O teste preciso começa em <strong>${sens}</strong> e compara com as sensis vizinhas nos <strong>mesmos alvos</strong>,
    em 14 rodadas, até achar a sua. Ele também monta a sua faixa de sensi.</p>
  </section>`;
}

/** O número para colocar no jogo, com o comando pronto para copiar. O DPI nunca muda. */
export function blocoNoJogo(jogo: GameProfile, sens: number, sensAntes: number, dpi: number, estimativa = false): string {
  const c = jogo.sensi.casas;
  const v = sensJogo(sens, c);
  const igual = sensJogo(sensAntes, c) === v;
  // o CS2 tem console (copia o comando pronto); o Valorant não (copia só o número)
  const copiar = jogo.comando ? `${esc(jogo.comando)} ${v}` : v;
  return `<section class="no-jogo" aria-live="polite">
    <p class="rotulo">${estimativa ? 'Primeira estimativa' : 'Sua sensi'} no ${esc(jogo.nome)}</p>
    <p class="valor">${v}</p>
    <p class="o-que-e">Sensi é a velocidade da mira: quanto ela gira quando você move o mouse.</p>
    <p class="sub">${igual ? 'É a mesma que você já usa' : `Antes você usava ${sensJogo(sensAntes, c)}`}</p>
    <button type="button" class="comando a-copiar" data-cmd="${copiar}" title="${jogo.comando ? 'Copiar para colar no console do jogo' : 'Copiar o número da sensi'}">
      <code>${copiar}</code><span>Copiar</span>
    </button>
    <p class="como-colocar">${
      jogo.comando
        ? `Cole o comando no console do ${esc(jogo.nomeCurto)} ou ajuste em ${esc(jogo.ondeAjustar)}.`
        : `Coloque em ${esc(jogo.ondeAjustar)}.`
    } Mantenha o mouse em ${dpi} DPI.</p>
  </section>`;
}

/** "Hoje", "Ontem" ou dd/mm, para agrupar os testes por dia. */
export function rotuloDia(d: Date, agora: Date = new Date()): string {
  const dia = (x: Date): number => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dif = Math.round((dia(agora) - dia(d)) / 86_400_000);
  if (dif === 0) return 'Hoje';
  if (dif === 1) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

/**
 * A sensi está dentro da faixa como a tela mostra os números (arredondados nas casas do jogo)? Comparar em cm/360
 * exato marcava "fora" uma sugestão de 1.25 com a faixa mostrada como 0.94 – 1.25 (a ponta era 1.2549…).
 */
export function dentroComoMostrado(sens: number, faixa: readonly [number, number], dpi: number, jogo: GameProfile): boolean {
  const r = (x: number): number => Number(x.toFixed(jogo.sensi.casas));
  const lo = r(sensFromCm360(faixa[1], dpi, jogo.yaw));
  const hi = r(sensFromCm360(faixa[0], dpi, jogo.yaw));
  return r(sens) >= lo && r(sens) <= hi;
}

/**
 * "Seus testes": os últimos 8, agrupados por dia. Cada linha diz se a sugestão caiu dentro da faixa de sensi atual
 * (é o que mostra se a sensi está se firmando); o preciso tem destaque e o teste pouco confiável fica apagado.
 * Sem "sensi média": a faixa já responde onde a pessoa rende bem, e um terceiro número só competia com o do topo.
 */
export function blocoHistorico(
  jogo: GameProfile,
  h: readonly ItemHistorico[],
  curva: CurvaPessoal | null = null,
  agora: Date = new Date(),
): string {
  const c = jogo.sensi.casas;
  const doJogo = h.filter((i) => i.jogoId === jogo.id);
  const itens = doJogo.slice(0, 8);
  if (!itens.length) return '';
  const faixa = curva && curva.confianca !== 'baixa' ? curva.faixa : null;
  const naFaixa = (i: ItemHistorico): boolean | null =>
    faixa ? dentroComoMostrado(i.sensRecomendada, faixa, i.dpi, jogo) : null;
  const dentro = itens.filter((i) => naFaixa(i)).length;
  let diaAnterior = '';
  const linhas = itens
    .map((i) => {
      const d = new Date(i.data);
      const dia = rotuloDia(d, agora);
      const cabeca = dia !== diaAnterior ? `<li class="hist-dia">${dia}</li>` : '';
      diaAnterior = dia;
      const fraco = !i.rawInput || i.confianca === 'baixa';
      const preciso = i.tipo === 'refino';
      const nf = naFaixa(i);
      const marca =
        nf === null
          ? ''
          : nf
            ? '<span class="hist-marca hist-dentro" title="A sugestão caiu dentro da sua faixa de sensi">✓</span>'
            : '<span class="hist-marca hist-fora" title="A sugestão ficou fora da sua faixa de sensi">fora</span>';
      return `${cabeca}<li class="hist-item${fraco ? ' hist-fraco' : ''}">
        <span class="hist-hora">${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
        <span class="hist-tipo${preciso ? ' hist-preciso' : ''}">${preciso ? 'Preciso' : 'Rápido'}${
          fraco ? '<small>pouco confiável</small>' : ''
        }</span>
        <span class="num">${sensJogo(i.sensAtual, c)} → <strong>${sensJogo(i.sensRecomendada, c)}</strong></span>
        <span class="hist-col-marca">${marca}</span>
        <span class="num rl-hist">${typeof i.reacaoMs === 'number' ? `${Math.round(i.reacaoMs)} ms` : '—'}</span>
      </li>`;
    })
    .join('');
  const resumo = faixa
    ? `${itens.length === 1 ? 'Último teste' : `Últimos ${itens.length} testes`} · <strong>${dentro}</strong> dentro da sua
       faixa de sensi <span class="nowrap">(${sensJogo(sensFromCm360(faixa[1], itens[0]!.dpi, jogo.yaw), c)} – ${sensJogo(sensFromCm360(faixa[0], itens[0]!.dpi, jogo.yaw), c)})</span>`
    : `${itens.length === 1 ? 'Último teste' : `Últimos ${itens.length} testes`}`;
  return `<section class="historico" data-total="${h.length}">
    <h2>Seus testes</h2>
    <p class="hist-resumo">${resumo}</p>
    <ul class="lista-hist${faixa ? ' com-faixa' : ''}">
      <li class="hist-cab" aria-hidden="true">
        <span></span><span>Teste</span><span class="num"><span class="cab-longo">Antes → sugerida</span><span class="cab-curto">Sensi</span></span><span class="cab-longo">${faixa ? 'Faixa' : ''}</span><span class="num">Reação</span>
      </li>
      ${linhas}
    </ul>
    <div class="hist-rodape">
      <button type="button" class="btn-perigo a-limpar">Apagar histórico</button>
    </div>
  </section>`;
}

/**
 * "Envie o feedback do seu teste": baixa um arquivo com os dados brutos do teste (os movimentos da mira em cada
 * rodada, onde caíram os cliques e a sensi sugerida), para o testador mandar e ajudar a calibrar o cálculo.
 * Tudo vem do próprio teste: nada é perguntado e nada é enviado sozinho.
 */
export function blocoFeedback(): string {
  return `<section class="feedback">
    <h3>Ajude a melhorar a sugestão</h3>
    <p class="sub">Cada pessoa mira de um jeito. Com os dados do seu teste dá para conferir e melhorar o cálculo da sugestão.</p>
    <button type="button" class="btn a-feedback">Envie o feedback do seu teste</button>
    <p class="sub">Baixa um arquivo com os movimentos da sua mira em cada rodada e a sensi sugerida, sem nome nem e-mail
      (só um código aleatório que junta os seus testes). É ele que você envia. Nada sai do seu computador sozinho.</p>
  </section>`;
}

function ligarAcoes(raiz: HTMLElement, a: AcoesResultado): void {
  raiz.querySelector('.a-sug')?.addEventListener('click', a.testarSugerida);
  raiz.querySelector('.a-rep')?.addEventListener('click', a.repetir);
  raiz.querySelector('.a-ref')?.addEventListener('click', a.refinar);
  if (a.treinar) raiz.querySelector('.a-treinar')?.addEventListener('click', a.treinar);
  raiz.querySelector('.a-cfg')?.addEventListener('click', a.configurar);
  const bFeedback = raiz.querySelector<HTMLButtonElement>('.a-feedback');
  bFeedback?.addEventListener('click', () => {
    a.baixarDados?.();
    bFeedback.textContent = 'Arquivo baixado ✓ (clique para baixar de novo)';
  });
  // o histórico é também o que monta a faixa de sensi: apagar pede confirmação
  const rodape = raiz.querySelector<HTMLElement>('.historico .hist-rodape');
  if (rodape) {
    const total = Number(raiz.querySelector<HTMLElement>('.historico')!.dataset.total);
    const aviso = `Apagar ${total === 1 ? 'o seu teste' : `os ${total} testes`} e a sua faixa de sensi? Não dá para desfazer.`;
    confirmarApagar(rodape, '.a-limpar', aviso, () => {
      a.limparHistorico();
      raiz.querySelector('.historico')?.remove();
      raiz.querySelector('.curva-pessoal')?.remove();
      // o botão sumiu com a lista: o foco volta para o botão principal, sem rolar a página
      raiz.querySelector<HTMLButtonElement>('.btn-prim')?.focus({ preventScroll: true });
    });
  }
  // botão de copiar a sensi do topo
  raiz.querySelectorAll<HTMLButtonElement>('.a-copiar').forEach((copiar) =>
    copiar.addEventListener('click', () => {
      const rotulo = copiar.querySelector('span')!;
      navigator.clipboard?.writeText(copiar.dataset.cmd ?? '').then(
        () => (rotulo.textContent = 'Copiado'),
        () => (rotulo.textContent = 'Não deu para copiar'),
      );
    }),
  );
}
