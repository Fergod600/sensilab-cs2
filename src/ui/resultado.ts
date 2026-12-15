/** Tela de resultado: o número para colocar no jogo, um motivo em uma frase e o histórico. */
import type { EstadoRefino, EtapaRefino, FimRefino, Sugestao } from '../analysis/suggest';
import type { GameProfile } from '../core/games/types';
import type { ItemHistorico } from '../storage/history';
import { sensiMedia } from '../analysis/media';
import { relativoCurva, type CurvaPessoal } from '../analysis/curva';
import { calcCm360, sensFromCm360 } from '../core/sensitivity';
import type { Estatisticas } from '../reaction/reacao';
import { esc } from './fmt';

export interface AcoesResultado {
  testarSugerida: () => void;
  repetir: () => void;
  refinar: () => void;
  configurar: () => void;
  limparHistorico: () => void;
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
        <button type="button" class="btn btn-prim a-ref">Confirmar no teste preciso <span>~1,5 min</span></button>
        ${mudou ? `<button type="button" class="btn a-sug">Só um teste rápido com ${sensJogo(s.sensRecomendada, c)} <span>~30 s</span></button>` : ''}
        <button type="button" class="btn-link a-cfg">Voltar</button>
      </div>
      <p class="atalhos-dica"><kbd>Espaço</kbd> teste preciso
        <kbd>R</kbd> repetir com ${sensJogo(s.sensAtual, c)}</p>
      <dl class="stats">
        <div><dt>Acertos</dt><dd>${r.acertos} de ${r.alvos}</dd></div>
        <div><dt>Precisão</dt><dd>${Math.round(r.precisao * 100)}%</dd></div>
        <div><dt>Cliques errados</dt><dd>${r.cliquesErrados}</dd></div>
        <div><dt>Tempo por alvo</dt><dd>${(r.tempoMedioMs / 1000).toFixed(2).replace('.', ',')} s</dd></div>
      </dl>
      ${blocoHistorico(jogo, historico)}
    </div>`;
  ligarAcoes(raiz, acoes);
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
  const firme = curva?.confianca === 'alta';
  const proximo = firme
    ? `Sua faixa de sensi já está firme: pode jogar com <strong>${v}</strong>. Refaça o teste preciso daqui a alguns dias
       para acompanhar.`
    : `Cada teste preciso entra na sua faixa de sensi. Mais um, começando em <strong>${v}</strong>, deixa a faixa mais
       firme e a sugestão mais segura.`;
  raiz.innerHTML = `
    <div class="coluna">
      ${blocoNoJogo(jogo, fim.sens, sensInicial, dpi)}
      <p class="motivo">${motivoRefino(fim, e.historico.length, v)}</p>
      ${blocoReacao(reacao, historico)}
      ${rawInput ? '' : '<p class="aviso">Neste navegador o teste fica menos preciso. Use Chrome ou Edge.</p>'}
      ${blocoComparacoes(e.historico, c)}
      ${blocoCurva(jogo, curva, dpi, fim.sens)}
      <section class="confirmar"><p>${proximo}</p></section>
      <div class="acoes acoes-col">
        <button type="button" class="btn ${firme ? '' : 'btn-prim'} a-ref">Outro teste preciso com ${v} <span>~1,5 min</span></button>
        <button type="button" class="btn-link a-cfg">Voltar</button>
      </div>
      <p class="atalhos-dica"><kbd>Espaço</kbd> outro teste preciso</p>
      ${blocoHistorico(jogo, historico)}
    </div>`;
  ligarAcoes(raiz, acoes);
}

/**
 * Por que o teste preciso ficou nesta sensi, sem afirmar o que não aconteceu: quando todas as comparações empatam,
 * a sensi final nem foi jogada, então não dá para dizer que ela "foi a melhor".
 */
export function motivoRefino(fim: FimRefino, comparacoes: number, v: string): string {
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
export const FIRMEZA = { baixa: 'Em formação', media: 'Quase firme', alta: 'Firme' } as const;

/**
 * Faixa de sensi (curva pessoal): a faixa em que a pessoa rende a ≥ 97% do melhor é a protagonista, não o pico.
 * O pico só aparece como número quando a curva está firme e a sensi atual ficou fora da faixa; dentro dela, a
 * diferença entre o pico e a sensi atual é menor que a incerteza da própria curva (seria precisão falsa).
 */
export function blocoCurva(jogo: GameProfile, c: CurvaPessoal | null, dpi: number, sensAgora: number): string {
  if (!c) return '';
  const casas = jogo.sensi.casas;
  const sensDe = (cm: number): string => sensJogo(sensFromCm360(cm, dpi, jogo.yaw), casas);
  const agora = sensJogo(sensAgora, casas);
  const incerta = c.confianca === 'baixa';
  const firme = c.confianca === 'alta';
  const cmAgora = calcCm360(sensAgora, dpi, jogo.yaw);
  const dentro = cmAgora >= c.plato[0] && cmAgora <= c.plato[1];
  // cm/360 maior = sensi menor: a ponta baixa da faixa vem do maior cm/360
  const faixa = `${sensDe(c.plato[1])} – ${sensDe(c.plato[0])}`;
  let texto: string;
  if (incerta) {
    texto = `Por enquanto, o seu melhor pode estar entre a sensi ${sensDe(c.intervalo[1])} e ${sensDe(c.intervalo[0])}.
      O teste preciso joga várias sensis de uma vez e deixa a faixa firme.`;
  } else {
    texto = 'Em qualquer sensi dessa faixa você rende a menos de 3% do seu melhor.';
    if (!firme) texto += ' Ela ainda pode se mover um pouco: cada teste preciso a deixa mais firme.';
    else if (dentro) texto += ` A sua ${agora} está dentro dela.`;
    else texto += ` A sua ${agora} ficou fora: você rende melhor perto de <strong>${sensDe(c.picoCm)}</strong>.`;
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
        <p class="rotulo">Sua faixa de sensi</p>
        <p class="cp-faixa">${incerta ? 'Em formação' : faixa}</p>
      </div>
      <span class="cp-firmeza cp-f-${c.confianca}">${FIRMEZA[c.confianca]}</span>
    </div>
    <p class="sub">${texto}</p>
    ${limite}
    ${graficoCurva(c, cmAgora, agora, sensDe, !incerta)}
    <p class="cp-rodape"><span class="cp-ponto" aria-hidden="true"></span> cada sensi que você jogou ·
      ${c.alvos} alvos em ${c.testes} ${c.testes === 1 ? 'teste' : 'testes'}</p>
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
  mostrarFaixa: boolean,
): string {
  const L = 340;
  const A = 150;
  const m = { e: 38, d: 10, t: 20, b: 22 };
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
  const grade = [1, 0.9]
    .map(
      (r) => `<line class="cp-grade" x1="${m.e}" x2="${L - m.d}" y1="${f(Y(r))}" y2="${f(Y(r))}" />
      <text class="cp-eixo" x="${m.e - 4}" y="${f(Y(r) + 3.5)}" text-anchor="end">${Math.round(r * 100)}%</text>`,
    )
    .join('');
  const pontos = c.niveis
    .map((n) => `<circle class="cp-nivel" cx="${f(X(n.cm))}" cy="${f(Y(n.rel))}" r="${f(2.5 + Math.sqrt(n.alvos) / 2)}"><title>Sensi ${sensDe(n.cm)}: ${Math.round(n.rel * 100)}% do seu melhor (${n.alvos} alvos, ${Math.round(n.cm)} cm/360)</title></circle>`)
    .join('');
  // rótulos do eixo x: as pontas da faixa boa primeiro, depois as pontas do que foi testado, sem encavalar
  const candidatos = [...(mostrarFaixa ? [c.plato[1], c.plato[0]] : []), c.testado[1], c.testado[0]];
  const usados: number[] = [];
  const rotulos = candidatos
    .filter((cm) => {
      const x = X(cm);
      if (usados.some((u) => Math.abs(u - x) < 34)) return false;
      usados.push(x);
      return true;
    })
    .map((cm) => `<text class="cp-eixo" x="${f(X(cm))}" y="${A - 6}" text-anchor="middle">${sensDe(cm)}</text>`)
    .join('');
  const xa = X(Math.min(Math.max(cmAgora, c.testado[0]), c.testado[1]));
  const agoraNoTrecho = cmAgora >= c.testado[0] * 0.9 && cmAgora <= c.testado[1] * 1.1;
  const voce = agoraNoTrecho
    ? `<line class="cp-agora" x1="${f(xa)}" x2="${f(xa)}" y1="${m.t}" y2="${base}" />
       <text class="cp-voce" x="${f(Math.min(Math.max(xa, m.e + 28), L - m.d - 28))}" y="${m.t - 7}" text-anchor="middle">você · ${agora}</text>`
    : '';
  const xp0 = X(c.plato[1]);
  const xp1 = X(c.plato[0]);
  const faixa = mostrarFaixa
    ? `<rect class="cp-plato" x="${f(xp0)}" y="${m.t}" width="${f(xp1 - xp0)}" height="${base - m.t}" />
       ${xp1 - xp0 > 90 ? `<text class="cp-plato-txt" x="${f((xp0 + xp1) / 2)}" y="${A - 6}" text-anchor="middle">faixa boa</text>` : ''}`
    : '';
  return `<svg class="cp-grafico" viewBox="0 0 ${L} ${A}" role="img" aria-label="Seu desempenho em cada sensi testada">
    ${faixa}
    ${grade}
    <path class="cp-linha${mostrarFaixa ? '' : ' cp-linha-incerta'}" d="${linha}" />
    ${voce}
    ${pontos}
    ${rotulos}
  </svg>`;
}

/** Tempo de reação medido nos flicks do próprio teste, comparado com a média das pessoas. */
/**
 * Tempo de reação nos flicks, comparado com os seus testes anteriores (o histórico já inclui este teste, no topo).
 * Não compara com "a média das pessoas": a referência pública mede outra coisa (ver ui/reacao.ts).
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
 * "Como chegamos aqui": as comparações do teste preciso, uma por linha, com a sensi que ficou de cada uma.
 * Mostrar o caminho dá confiança no número final (o teste é cego enquanto roda).
 */
export function blocoComparacoes(etapas: readonly EtapaRefino[], casas: number): string {
  if (!etapas.length) return '';
  const linhas = etapas
    .map((p, i) => {
      const baixa = sensJogo(p.baixa, casas);
      const alta = sensJogo(p.alta, casas);
      const ficou = sensJogo(p.escolhida, casas);
      const venceu = ficou === baixa ? 'baixa' : ficou === alta ? 'alta' : null;
      const resultado = venceu
        ? `<strong>${ficou}</strong> foi melhor`
        : `sem diferença clara: ficou em <strong>${ficou}</strong>`;
      return `<li>
        <span class="cmp-n">${i + 1}ª</span>
        <span class="cmp-par"><span class="${venceu === 'baixa' ? 'venceu' : ''}">${baixa}</span> × <span class="${venceu === 'alta' ? 'venceu' : ''}">${alta}</span></span>
        <span class="cmp-res">${resultado}</span>
      </li>`;
    })
    .join('');
  return `<section class="comparacoes">
    <p class="rotulo">Como chegamos aqui</p>
    <ol>${linhas}</ol>
    <p class="sub">Em cada comparação, as duas sensis jogaram exatamente os mesmos alvos. A cada passo, elas ficam mais próximas.</p>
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
    em 6 rodadas, até achar a sua. Ele também monta a sua faixa de sensi.</p>
  </section>`;
}

/** O número para colocar no jogo, com o comando pronto para copiar. O DPI nunca muda. */
function blocoNoJogo(jogo: GameProfile, sens: number, sensAntes: number, dpi: number, estimativa = false): string {
  const c = jogo.sensi.casas;
  const v = sensJogo(sens, c);
  const igual = sensJogo(sensAntes, c) === v;
  return `<section class="no-jogo" aria-live="polite">
    <p class="rotulo">${estimativa ? 'Primeira estimativa' : 'Sua sensi'} no ${esc(jogo.nome)}</p>
    <p class="valor">${v}</p>
    <p class="sub">${igual ? 'Mesma sensi que você já usa' : `Antes: ${sensJogo(sensAntes, c)}`} · ${dpi} DPI</p>
    <button type="button" class="comando a-copiar" data-cmd="sensitivity ${v}" title="Copiar para colar no console do jogo">
      <code>sensitivity ${v}</code><span>Copiar</span>
    </button>
  </section>`;
}

function blocoHistorico(jogo: GameProfile, h: readonly ItemHistorico[]): string {
  const c = jogo.sensi.casas;
  const itens = h.filter((i) => i.jogoId === jogo.id).slice(0, 8);
  if (!itens.length) return '';
  const media = sensiMedia(h, jogo.id, jogo.yaw);
  const linhas = itens
    .map((i) => {
      const d = new Date(i.data);
      const peso = media?.pesos.get(i.id);
      const dica = peso === undefined ? 'Fora da sensi média' : `Peso na sensi média: ${peso.toFixed(2).replace('.', ',')}`;
      return `<li title="${dica}">
        <span>${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
        <span>${i.tipo === 'refino' ? 'Preciso' : 'Rápido'}</span>
        <span class="num">${sensJogo(i.sensAtual, c)} → <strong>${sensJogo(i.sensRecomendada, c)}</strong></span>
        <span class="num rl-hist">${typeof i.reacaoMs === 'number' ? `${Math.round(i.reacaoMs)} ms` : '—'}</span>
      </li>`;
    })
    .join('');
  return `<section class="historico">
    <h2>Seus testes</h2>
    ${media ? blocoMedia(jogo, media.sens, media.n, media.dpi) : ''}
    <ul class="lista-hist">${linhas}</ul>
    <button type="button" class="btn-link a-limpar">Apagar</button>
  </section>`;
}

/** Sensi média do histórico: só referência (sem copiar), para não competir com o número do topo. */
function blocoMedia(jogo: GameProfile, sens: number, n: number, dpi: number): string {
  const v = sensJogo(sens, jogo.sensi.casas);
  return `<div class="sensi-media sm-ref">
    <div>
      <p class="rotulo">Sua sensi média</p>
      <p class="sub">Média dos seus últimos ${n} testes (${dpi} DPI); os precisos e os que você foi melhor pesam mais.
      É só uma referência do histórico: a sensi para colocar no jogo é a do topo.</p>
    </div>
    <p class="sm-valor">${v}</p>
  </div>`;
}

function ligarAcoes(raiz: HTMLElement, a: AcoesResultado): void {
  raiz.querySelector('.a-sug')?.addEventListener('click', a.testarSugerida);
  raiz.querySelector('.a-rep')?.addEventListener('click', a.repetir);
  raiz.querySelector('.a-ref')?.addEventListener('click', a.refinar);
  raiz.querySelector('.a-cfg')?.addEventListener('click', a.configurar);
  raiz.querySelector('.a-limpar')?.addEventListener('click', () => {
    a.limparHistorico();
    raiz.querySelector('.historico')?.remove();
  });
  // dois botões de copiar: a sensi sugerida e a sensi média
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
