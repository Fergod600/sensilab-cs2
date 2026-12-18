/** SensiLab: fluxo principal (configuração → teste rápido ou preciso → resultado) e a aba Testar sensi. */
import '@fontsource-variable/archivo/wdth.css';
import './style.css';
import { metricasAlvo, type MetricasAlvo } from './analysis/metrics';
import { comSugestao, curvaPessoal, faixaComSugestao, rodadaParaCurva, rodadasDoHistorico } from './analysis/curva';
import {
  pontosComparacaoIds,
  pontuacaoRodada,
  refinoConcluido,
  registrarEtapa,
  sensDaEtapa,
  sugerir,
  type EstadoRefino,
  type PontoAlvo,
} from './analysis/suggest';
import { ehDispositivoMovel, suportaPointerLock } from './aim/input';
import { SEQ_CURTA, SEQ_TESTAR, sortearPreset, type PresetTreino, type Sequencia } from './aim/timeline';
import { fraseTestar, resumoTestar, sensParaTestar } from './analysis/testar';
import { fecharPreciso, iniciarPreciso, registrarEtapaPreciso, sugestaoDecidida } from './analysis/preciso';
import { mapaDaRodada, precarregarMapas, sortearMapa, sortearMapasPreciso, type Mapa } from './aim/mapas';
import { estatisticas, reacoesDosFlicks } from './reaction/reacao';
import type { RegistroRodada } from './aim/types';
import { calcProjecao } from './core/fov';
import { ligarFundoRolagem } from './ui/rolagem';
import { JOGOS, jogoPorId, type GameProfile } from './core/games';
import { calcCm360, sensFromCm360, sensNoJogo } from './core/sensitivity';
import { ICONES_JOGOS } from './ui/icones-jogos';
import {
  adicionarHistorico,
  lerConfig,
  lerHistorico,
  limparHistorico,
  adicionarHistoricoTestar,
  lerHistoricoTestar,
  limparHistoricoTestar,
  lerUltimoPreset,
  PONTUACAO_VERSAO,
  CURVA_VERSAO,
  type RodadaCurva,
  salvarConfig,
  sensSalva,
  salvarUltimoPreset,
  type ConfigUsuario,
} from './storage/history';
import { CONFIG_PADRAO, proporcaoMonitor, telaConfig, type ConversaoSensi } from './ui/config';
import { definirSom, somLigado, tocarAcerto } from './aim/som';
import { ligarAtalhos } from './ui/atalhos';
import { avisoCalibrar, telaResultadoTestar, telaTestar } from './ui/testar';
import { RODAPE_RAPIDO, confirmarPreciso, rodapeRodada, telaDecidida } from './ui/preciso';
import { arquivoFeedback, baixarJson, nomeArquivo, rodadaBruta, type ResultadoBruto, type RodadaBruta } from './storage/brutos';
import { sensJogo, telaResultado, telaResultadoRefino, type AcoesResultado } from './ui/resultado';

const app = document.getElementById('app')!;
const palco = document.getElementById('mira')!;

/** Configuração salva sobre a padrão; um jogo que não existe mais volta ao padrão. */
function carregarConfig(): ConfigUsuario {
  const c: ConfigUsuario = { ...CONFIG_PADRAO, ...(lerConfig() ?? {}) };
  if (!JOGOS.some((j) => j.id === c.jogoId)) c.jogoId = CONFIG_PADRAO.jogoId;
  return c;
}

let cfg = carregarConfig();
aplicarTema();

/** Perfil do jogo aberto. */
function jogoAberto(): GameProfile {
  return jogoPorId(cfg.jogoId);
}

/** Cores e foto do jogo aberto (`:root[data-jogo]` no style.css). */
function aplicarTema(): void {
  document.documentElement.dataset.jogo = cfg.jogoId;
}

/**
 * A sensi de outro jogo convertida para este, com o mesmo cm/360 e o mesmo DPI (para a dica da 1ª visita no jogo e
 * para o Testar sensi não começar num número qualquer).
 */
function sensConvertida(jogo: GameProfile): ConversaoSensi | null {
  for (const de of JOGOS) {
    if (de.id === jogo.id) continue;
    const s = sensSalva(de.id);
    if (s !== undefined) return { de, sensDe: s, sens: sensNoJogo(sensFromCm360(calcCm360(s, cfg.dpi, de.yaw), cfg.dpi, jogo.yaw), jogo) };
  }
  return null;
}

/** Troca o jogo: a sensi de cada um fica guardada, e a tela volta ao começo da aba aberta. */
function trocarJogo(id: string): void {
  if (id === cfg.jogoId) return;
  const jogo = JOGOS.find((j) => j.id === id);
  if (!jogo) return;
  const salva = sensSalva(id);
  cfg = { ...cfg, jogoId: id, sens: salva ?? sensConvertida(jogo)?.sens ?? jogo.sensi.padrao };
  salvarConfig(cfg, salva !== undefined);
  aplicarTema();
  window.scrollTo({ top: 0 });
  if (abaAtual === 'testar') void mostrarTestar();
  else mostrarConfig();
}

type Aba = 'sensi' | 'testar';

const ICONE_SOM =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const ICONE_MUDO =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
let abaAtual: Aba = 'sensi';
/** a tela aberta é a inicial da aba (o formulário)? Clicar na própria aba só não faz nada nesse caso */
let noInicioDaAba = false;
/** a primeira tela (abertura da página) não puxa o foco; as seguintes, sim */
let primeiraTela = true;
/** cancela ouvintes da tela anterior (ex.: atalhos de teclado do resultado) ao trocar de tela */
let ctrlTela = new AbortController();

interface OpcoesCasca {
  /** é a tela inicial da aba (formulário de configuração ou do Testar sensi) */
  inicio?: boolean;
  /** começo do título da aba do navegador (ex.: "Resultado") */
  titulo?: string;
}

function casca(conteudo: (el: HTMLElement) => void, aba: Aba = 'sensi', o: OpcoesCasca = {}): void {
  ctrlTela.abort();
  ctrlTela = new AbortController();
  abaAtual = aba;
  noInicioDaAba = !!o.inicio;
  const nomeSite = `SensiLab · ${jogoAberto().nomeCurto}`;
  document.title = o.titulo ? `${o.titulo} · ${nomeSite}` : nomeSite;
  app.innerHTML = `
    <div class="wrap">
      <header class="topo">
        <a class="marca" href="./" aria-label="SensiLab: voltar ao início" title="Voltar ao início">
          <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3v9M16 20v9M3 16h9M20 16h9" stroke="var(--yellow)" stroke-width="3.2"/><rect x="14.5" y="14.5" width="3" height="3" fill="var(--white)"/></svg>
          SensiLab
        </a>
        <nav class="jogos" aria-label="Jogo">
          ${JOGOS.map(
            (j) =>
              `<button type="button" class="jogo" data-jogo="${j.id}" aria-pressed="${j.id === cfg.jogoId}" aria-label="${j.nome}" title="${j.nome}">${ICONES_JOGOS[j.id] ?? ''}</button>`,
          ).join('')}
        </nav>
        <nav class="abas" aria-label="Testes">
          <button type="button" class="aba" data-aba="sensi" ${aba === 'sensi' ? 'aria-current="page"' : ''}>Sensibilidade</button>
          <button type="button" class="aba" data-aba="testar" ${aba === 'testar' ? 'aria-current="page"' : ''}>Testar sensi</button>
        </nav>
        <button type="button" class="som" aria-pressed="${somLigado()}" aria-label="Som de acerto"></button>
      </header>
      <main id="conteudo"></main>
      <footer class="rodape-site">
        SensiLab é um projeto independente, não afiliado à Valve nem à Riot Games.
        <a href="privacidade.html">Privacidade</a> · <a href="termos.html">Termos de uso</a>
      </footer>
    </div>`;
  const bSom = app.querySelector<HTMLButtonElement>('.som')!;
  const pintarSom = (): void => {
    const on = somLigado();
    // nome fixo e estado em aria-pressed: o leitor de tela diz "Som de acerto, pressionado"
    bSom.setAttribute('aria-pressed', String(on));
    bSom.title = on ? 'Som de acerto: ligado' : 'Som de acerto: desligado';
    bSom.innerHTML = on ? ICONE_SOM : ICONE_MUDO;
  };
  pintarSom();
  bSom.addEventListener('click', () => {
    definirSom(!somLigado());
    pintarSom();
    if (somLigado()) tocarAcerto();
  });
  // logo e nome: voltam para a tela inicial (ctrl/meio-clique abrem em outra aba pelo href)
  app.querySelector<HTMLAnchorElement>('.marca')!.addEventListener('click', (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button !== 0) return;
    ev.preventDefault();
    history.replaceState(null, '', location.pathname + location.search);
    window.scrollTo({ top: 0 });
    mostrarConfig();
  });
  app.querySelectorAll<HTMLButtonElement>('.jogo').forEach((b) => b.addEventListener('click', () => trocarJogo(b.dataset.jogo!)));
  app.querySelectorAll<HTMLButtonElement>('.aba').forEach((b) =>
    b.addEventListener('click', () => {
      const alvo = b.dataset.aba as Aba;
      // na própria aba só ignora se já está no começo dela (de um resultado, volta ao formulário)
      if (alvo === abaAtual && noInicioDaAba) return;
      if (alvo === 'testar') void mostrarTestar();
      else mostrarConfig();
    }),
  );
  conteudo(document.getElementById('conteudo')!);
  // troca de tela: o foco vai para o título da tela nova (teclado e leitor de tela não ficam perdidos no topo)
  if (primeiraTela) {
    primeiraTela = false;
    return;
  }
  requestAnimationFrame(() => {
    const alvo = app.querySelector<HTMLElement>('#conteudo h1, #conteudo .no-jogo, #conteudo h2');
    // a própria tela já pôs o foco num campo (ex.: "Testar outra sensi" abre o campo da sensi): não tira de lá
    const focoNaTela = document.activeElement instanceof HTMLInputElement && app.querySelector('#conteudo')?.contains(document.activeElement);
    if (!alvo || focoNaTela || document.querySelector('dialog[open]')) return;
    alvo.tabIndex = -1;
    alvo.classList.add('foco-tela');
    alvo.focus({ preventScroll: true });
  });
}

/**
 * Aba "Testar sensi". Sem nenhum teste de sensibilidade deste jogo no histórico, pergunta antes se a pessoa quer
 * calibrar primeiro (uma vez por entrada na aba: `avisar` = false ao voltar do resultado).
 * @param sensCampo sensi para pôr no campo (ao voltar de um teste interrompido ou do "Treinar com X")
 * @param escolherOutra abre em "Escolher outra", com o campo vazio ("Testar outra sensi" no resultado)
 */
async function mostrarTestar(avisar = true, sensCampo?: number, escolherOutra = false): Promise<void> {
  history.replaceState(null, '', '#testar');
  const jogo = jogoAberto();
  const sugestao = sensParaTestar(lerHistorico(), cfg, jogo);
  const bloqueio = motivoBloqueio();
  // pré-carrega o módulo 3D para o "Começar" abrir o teste sem atraso
  void import('./aim/session');
  casca(
    (el) =>
      telaTestar(
        el,
        { jogo, cfg, sugestao, sensCampo, escolherOutra, historico: lerHistoricoTestar().filter((i) => i.jogoId === jogo.id), bloqueio },
        { comecar: (sens) => void rodadaTestar(jogo, sens), calibrar: mostrarConfig, limpar: limparHistoricoTestar },
      ),
    'testar',
    { inicio: true, titulo: 'Testar sensi' },
  );
  if (avisar && !bloqueio && sugestao.origem === 'config' && (await avisoCalibrar()) === 'calibrar') mostrarConfig();
}

function motivoBloqueio(): string | null {
  if (ehDispositivoMovel()) {
    return 'O teste de mira precisa de mouse e de uma tela de computador. Abra esta página num desktop para testar; aqui você ainda pode ver os cálculos.';
  }
  if (!suportaPointerLock()) {
    return 'Este navegador não permite capturar o mouse (Pointer Lock). Use Chrome ou Edge atualizados.';
  }
  return null;
}

function mostrarConfig(): void {
  // vindo da aba "Testar sensi" (ou de um teste começado nela), o endereço perde o #testar
  if (location.hash === '#testar') history.replaceState(null, '', location.pathname + location.search);
  // pré-carrega o módulo 3D para o clique em "Começar" abrir o teste sem atraso
  void import('./aim/session');
  const sensDoJogo = sensSalva(cfg.jogoId);
  casca((el) =>
    telaConfig(
      el,
      cfg,
      {
        mudou: (c) => {
          cfg = c;
          salvarConfig(c);
        },
        iniciar: (c, jogo) => {
          cfg = c;
          void rodadaSimples(jogo, c.sens);
        },
        refinar: (c, jogo) => {
          cfg = c;
          void refinar(jogo, c.sens);
        },
      },
      motivoBloqueio(),
      // 1ª visita no jogo (nenhuma sensi dele salva ainda): o campo começa vazio, com a dica da sensi do outro jogo
      sensDoJogo !== undefined,
      sensDoJogo === undefined ? sensConvertida(jogoAberto()) : null,
    ),
    'sensi',
    { inicio: true },
  );
}

/** Próximo preset de treino: nunca repete o da rodada anterior (fica salvo entre visitas). */
function proximoPreset(): PresetTreino {
  const p = sortearPreset(lerUltimoPreset());
  salvarUltimoPreset(p.id);
  return p;
}

interface OpcoesExecucao {
  rotulo?: string;
  titulo?: string;
  rodape?: string;
  curta?: boolean;
  /** sequência de alvos (padrão: a do teste rápido; `curta` = a do teste preciso) */
  sequencia?: Sequencia;
  /** false = mantém a tela do teste aberta (próxima rodada do refino) */
  fecharAoFim?: boolean;
  /** recebe os dados brutos da rodada (para o "Envie o feedback do seu teste") */
  brutos?: RodadaBruta[];
}

async function executarRodada(
  jogo: GameProfile,
  sens: number,
  preset: PresetTreino,
  mapa: Mapa,
  o: OpcoesExecucao = {},
): Promise<RegistroRodada | null> {
  const projecao = calcProjecao(jogo, { largura: cfg.largura, altura: cfg.altura }, cfg.modo, proporcaoMonitor());
  palco.hidden = false;
  if (!document.fullscreenElement) {
    try {
      // tela cheia é opcional: se o navegador não responder em 1,5 s, o teste segue na janela
      await Promise.race([
        document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }),
        new Promise((res) => setTimeout(res, 1500)),
      ]);
    } catch {
      /* tela cheia é opcional */
    }
  }
  // Three.js só é carregado quando o teste começa (bundle inicial menor)
  const { RodadaMira, RodadaCancelada } = await import('./aim/session');
  const rodada = new RodadaMira(palco, {
    jogo,
    sens,
    projecao,
    esticado: cfg.modo === 'esticado',
    fatorCalibracao: cfg.fatorCalibracao,
    seed: preset.seed,
    preset,
    fundo: mapa.url,
    rotulo: o.rotulo,
    titulo: o.titulo,
    rodape: o.rodape,
    sequencia: o.sequencia ?? (o.curta ? SEQ_CURTA : undefined),
    contagemMs: o.curta ? 1_500 : undefined,
  });
  let reg: RegistroRodada | null = null;
  try {
    reg = await rodada.iniciar();
    const r = reg;
    const meta = {
      jogoId: jogo.id,
      titulo: o.titulo ?? null,
      preset: { id: preset.id, nome: preset.nome, seed: preset.seed },
      mapa: mapa.id,
      config: { ...cfg, proporcaoMonitor: proporcaoMonitor(), projecao },
    };
    o.brutos?.push(rodadaBruta(meta, r));
    if (import.meta.env.DEV) void import('./dev/gravacao').then((m) => m.guardarRodada(meta, r));
    return reg;
  } catch (e) {
    if (!(e instanceof RodadaCancelada)) console.error(e);
    return null;
  } finally {
    if (!reg || o.fecharAoFim !== false) await fecharPalco();
  }
}

async function fecharPalco(): Promise<void> {
  palco.hidden = true;
  palco.innerHTML = '';
  if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
}

function analisar(reg: RegistroRodada): MetricasAlvo[] {
  return reg.alvos.map(metricasAlvo).filter((m): m is MetricasAlvo => m !== null);
}

/**
 * Tela de interrupção. Com `retomar`, o teste preciso continua da comparação em que parou (as já terminadas ficam
 * guardadas); sem ele, o teste recomeça do zero.
 */
function telaCancelada(
  proxima: () => void,
  retomar?: { feitas: number; total: number; rodada: number; continuar: () => void },
  /** botão de saída e aba destacada (a aba "Testar sensi" volta para ela mesma) */
  voltar: { texto: string; ir: () => void; aba: Aba } = { texto: 'Voltar ao início', ir: mostrarConfig, aba: 'sensi' },
): void {
  casca((el) => {
    const texto = retomar
      ? // em rodadas, como no convite entre elas ("✓ 4 de 14 feitas"); as rodadas vão em pares, então uma
        // rodada sozinha (a 1ª de um par) é jogada de novo
        `O mouse foi liberado antes do fim (Esc ou troca de janela). As ${retomar.feitas * 2} primeiras rodadas, de
         ${retomar.total * 2}, ficaram guardadas.`
      : 'O mouse foi liberado antes do fim (Esc ou troca de janela). Nenhum dado foi salvo.';
    el.innerHTML = `<div class="entre"><div class="painel">
      <h2>${retomar ? 'Teste pausado' : 'Teste interrompido'}</h2>
      <p>${texto}</p>
      <div class="acoes" style="justify-content:center">
        ${retomar ? `<button type="button" class="btn btn-prim b-continuar">Continuar da rodada ${retomar.rodada}</button>` : ''}
        <button type="button" class="btn ${retomar ? '' : 'btn-prim'} b-de-novo">${retomar ? 'Recomeçar do zero' : 'Tentar de novo'}</button>
        <button type="button" class="btn b-cfg">${voltar.texto}</button>
      </div>
      <p class="atalhos-dica"><kbd>Espaço</kbd> ${retomar ? `continuar da rodada ${retomar.rodada}` : 'tentar de novo'}</p>
      </div></div>`;
    if (retomar) el.querySelector('.b-continuar')!.addEventListener('click', retomar.continuar);
    el.querySelector('.b-de-novo')!.addEventListener('click', proxima);
    el.querySelector('.b-cfg')!.addEventListener('click', voltar.ir);
    ligarAtalhos(ctrlTela.signal, { espaco: retomar ? retomar.continuar : proxima });
  }, voltar.aba, { titulo: retomar ? 'Teste pausado' : 'Teste interrompido' });
}

/** "Envie o feedback do seu teste": baixa as rodadas do teste e o que o app concluiu, num JSON. */
function baixarFeedback(brutos: readonly RodadaBruta[], resultado: ResultadoBruto): void {
  baixarJson(arquivoFeedback(brutos, resultado), nomeArquivo('sensilab-feedback'));
}

function acoesPadrao(jogo: GameProfile, sensSugerida: number, sensAtual: number): AcoesResultado {
  return {
    testarSugerida: () => {
      cfg = { ...cfg, sens: sensSugerida };
      salvarConfig(cfg);
      void rodadaSimples(jogo, sensSugerida);
    },
    repetir: () => void rodadaSimples(jogo, sensAtual),
    refinar: () =>
      void confirmarPreciso().then((ok) => {
        if (ok) void refinar(jogo, sensSugerida);
      }),
    configurar: mostrarConfig,
    treinar: () => void mostrarTestar(false, sensSugerida),
    limparHistorico,
  };
}

async function rodadaSimples(jogo: GameProfile, sens: number): Promise<void> {
  const v = sens.toFixed(jogo.sensi.casas);
  const brutos: RodadaBruta[] = [];
  const reg = await executarRodada(jogo, sens, proximoPreset(), sortearMapa(), {
    rotulo: `Sensi ${v}`,
    titulo: `Teste rápido · sensi ${v}`,
    rodape: RODAPE_RAPIDO,
    brutos,
  });
  if (!reg) return telaCancelada(() => void rodadaSimples(jogo, sens));
  const alvos = analisar(reg);
  // curva pessoal com este teste e os anteriores (só rodadas com raw input entram)
  const rodadaAtual = rodadaParaCurva(alvos, calcCm360(sens, cfg.dpi, jogo.yaw));
  const anteriores = rodadasDoHistorico(lerHistorico(), jogo.id);
  const curva = curvaPessoal(reg.rawInput ? [[rodadaAtual], ...anteriores] : anteriores);
  const s = sugerir({ jogo, sens, dpi: cfg.dpi, rawInput: reg.rawInput, alvos, curva });
  const reacao = estatisticas(reacoesDosFlicks(reg.alvos));
  adicionarHistorico({
    tipo: 'rodada',
    jogoId: jogo.id,
    dpi: cfg.dpi,
    sensAtual: sens,
    sensRecomendada: s.sensRecomendada,
    faixa: s.faixa,
    cm360Atual: s.cm360Atual,
    cm360Recomendado: s.cm360Recomendado,
    direcao: s.direcao,
    confianca: s.confianca,
    rawInput: reg.rawInput,
    reacaoMs: reacao?.mediana ?? null,
    precisao: s.resumo.precisao,
    pontuacao: pontuacaoRodada(alvos),
    pontuacaoVersao: PONTUACAO_VERSAO,
    rodadas: [rodadaAtual],
    curvaVersao: CURVA_VERSAO,
  });
  const acoes = {
    ...acoesPadrao(jogo, s.sensRecomendada, sens),
    baixarDados: () =>
      baixarFeedback(brutos, {
        tipo: 'rapido',
        sensAtual: sens,
        sensRecomendada: s.sensRecomendada,
        direcao: s.direcao,
        confianca: s.confianca,
        origem: s.origem,
        dpi: cfg.dpi,
      }),
  };
  casca((el) => telaResultado(el, jogo, s, lerHistorico(), acoes, reacao), 'sensi', { titulo: 'Resultado' });
  // Espaço = botão principal da tela (o teste preciso, que confirma a estimativa); R = repetir com a mesma sensi
  ligarAtalhos(ctrlTela.signal, { espaco: acoes.refinar, r: acoes.repetir });
}

/* ---------- aba "Testar sensi" ---------- */

/** Uma rodada de treino com a sensi escolhida: não entra na curva pessoal nem muda a sensi salva. */
async function rodadaTestar(jogo: GameProfile, sens: number): Promise<void> {
  const v = sens.toFixed(jogo.sensi.casas);
  const reg = await executarRodada(jogo, sens, proximoPreset(), sortearMapa(), {
    rotulo: `Sensi ${v}`,
    titulo: `Testar sensi · ${v}`,
    rodape: RODAPE_RAPIDO,
    sequencia: SEQ_TESTAR,
  });
  if (!reg) {
    return telaCancelada(() => void rodadaTestar(jogo, sens), undefined, {
      texto: 'Voltar',
      ir: () => void mostrarTestar(false, sens),
      aba: 'testar',
    });
  }
  const r = resumoTestar(reg.alvos);
  const anteriores = lerHistoricoTestar().filter((i) => i.jogoId === jogo.id);
  const frase = fraseTestar({ sens, ...r }, anteriores, jogo.sensi.casas);
  adicionarHistoricoTestar({ jogoId: jogo.id, sens, dpi: cfg.dpi, cm360: calcCm360(sens, cfg.dpi, jogo.yaw), ...r });
  const semCalibrar = sensParaTestar(lerHistorico(), cfg, jogo).origem === 'config';
  casca((el) =>
    telaResultadoTestar(
      el,
      jogo,
      sens,
      r,
      frase,
      lerHistoricoTestar().filter((i) => i.jogoId === jogo.id),
      {
        deNovo: () => void rodadaTestar(jogo, sens),
        outra: () => void mostrarTestar(false, undefined, true),
        calibrar: semCalibrar ? mostrarConfig : undefined,
        limpar: limparHistoricoTestar,
      },
      ctrlTela.signal,
    ),
    'testar',
    { titulo: 'Resultado do treino' },
  );
}

/* ---------- modo refinar (estilo PSA) ---------- */

/**
 * Refino: até 7 etapas × 2 rodadas curtas de 14 alvos (cerca de 3 minutos no total, decisão 70). A tela do teste fica
 * aberta entre as rodadas; cada rodada começa com um clique (exigência do pointer lock), sem telas intermediárias. Só
 * quando a sugestão fica decidida antes do fim (critério muito rígido, `sugestaoDecidida`: quase nunca) aparece uma
 * tela no meio, uma vez, para terminar ali ou continuar até o fim.
 * O DPI nunca muda: só a sensibilidade varia.
 */
/** O que o teste preciso já guardou: as etapas (comparações) terminadas. Uma etapa pela metade é jogada de novo. */
interface ProgressoRefino {
  estado: EstadoRefino;
  tudoRaw: boolean;
  reacoes: number[];
  todosPontos: number[];
  rodadasCurva: RodadaCurva[];
  brutos: RodadaBruta[];
  /** ordem dos mapas (troca a cada 4 rodadas; retomar mantém a mesma) */
  mapas: Mapa[];
  /** sugestão que sairia ao fim de cada etapa (para ver se as últimas concordam) */
  sugestoes: number[];
  /** a tela "Sua sugestão já está decidida" já apareceu (ela aparece uma vez só, mesmo depois de pausar e continuar) */
  perguntou: boolean;
}

async function refinar(jogo: GameProfile, sensInicial: number, prog?: ProgressoRefino): Promise<void> {
  // rodadas dos testes anteriores (o histórico não muda durante o teste: lido uma vez)
  const anteriores = rodadasDoHistorico(lerHistorico(), jogo.id);
  // teste adaptativo: a 1ª etapa joga em volta do melhor provável dos testes anteriores (decisão 69)
  let estado = prog?.estado ?? iniciarPreciso(sensInicial, anteriores, cfg.dpi, jogo);
  let tudoRaw = prog?.tudoRaw ?? true;
  const reacoes: number[] = [...(prog?.reacoes ?? [])];
  const todosPontos: number[] = [...(prog?.todosPontos ?? [])];
  const rodadasCurva: RodadaCurva[] = [...(prog?.rodadasCurva ?? [])];
  const brutos: RodadaBruta[] = [...(prog?.brutos ?? [])];
  const sugestoes: number[] = [...(prog?.sugestoes ?? [])];
  let perguntou = prog?.perguntou ?? false;
  const mapas = prog?.mapas ?? sortearMapasPreciso();
  precarregarMapas(mapas);
  const c = jogo.sensi.casas;

  while (!refinoConcluido(estado)) {
    // ponto de retomada: tudo o que já foi guardado até o começo desta etapa
    const salvo: ProgressoRefino = {
      estado,
      tudoRaw,
      reacoes: [...reacoes],
      todosPontos: [...todosPontos],
      rodadasCurva: [...rodadasCurva],
      brutos: [...brutos],
      mapas,
      sugestoes: [...sugestoes],
      perguntou,
    };
    const { baixa, alta } = sensDaEtapa(estado, c);
    // alterna a ordem a cada etapa para equilibrar o efeito de aquecimento
    const ordem = estado.etapa % 2 === 0 ? [baixa, alta] : [alta, baixa];
    // um preset por etapa: as duas sensis da etapa jogam exatamente o mesmo roteiro
    const preset = proximoPreset();
    const pontos: PontoAlvo[][] = [];
    for (let i = 0; i < 2; i++) {
      const sens = ordem[i]!;
      const ultima = estado.etapa === estado.maxEtapas - 1 && i === 1;
      const n = estado.etapa * 2 + i + 1;
      const total = estado.maxEtapas * 2;
      const reg = await executarRodada(jogo, sens, preset, mapaDaRodada(mapas, n), {
        rotulo: `Rodada ${n} de ${total}`,
        titulo: `Teste preciso: rodada ${n} de ${total}`,
        rodape: rodapeRodada(n - 1, total),
        curta: true,
        fecharAoFim: ultima,
        brutos,
      });
      if (!reg) {
        const recomecar = (): void => void refinar(jogo, sensInicial);
        if (salvo.estado.etapa === 0) return telaCancelada(recomecar);
        return telaCancelada(recomecar, {
          feitas: salvo.estado.etapa,
          total: salvo.estado.maxEtapas,
          rodada: salvo.estado.etapa * 2 + 1,
          continuar: () => void refinar(jogo, sensInicial, salvo),
        });
      }
      tudoRaw &&= reg.rawInput;
      reacoes.push(...reacoesDosFlicks(reg.alvos));
      const alvos = analisar(reg);
      pontos.push(pontosComparacaoIds(alvos));
      rodadasCurva.push(rodadaParaCurva(alvos, calcCm360(sens, cfg.dpi, jogo.yaw)));
      todosPontos.push(pontuacaoRodada(alvos));
    }
    const pBaixa = ordem[0] === baixa ? pontos[0]! : pontos[1]!;
    const pAlta = ordem[0] === baixa ? pontos[1]! : pontos[0]!;
    // com raw input, a próxima etapa vai para o pico da curva (rodadas deste teste + anteriores); sem, o teste t decide
    estado = tudoRaw
      ? registrarEtapaPreciso(estado, pBaixa, pAlta, rodadasCurva, anteriores, cfg.dpi, jogo)
      : registrarEtapa(estado, c, pBaixa, pAlta);
    if (!tudoRaw || refinoConcluido(estado)) continue;
    // a sugestão já está decidida? (raro: só com certeza total e as últimas etapas concordando)
    const curvaAgora = curvaPessoal([rodadasCurva, ...anteriores]);
    const agora = fecharPreciso(estado, curvaAgora, cfg.dpi, jogo);
    const decidida = sugestaoDecidida(curvaAgora, agora, rodadasCurva.length, cfg.dpi, jogo, sugestoes);
    sugestoes.push(agora.sens);
    if (!decidida || perguntou) continue;
    perguntou = true;
    await fecharPalco();
    // continuar é o padrão: as rodadas que faltam ainda afinam a faixa
    if ((await telaDecidida(sensJogo(agora.sens, c), (estado.maxEtapas - estado.etapa) * 2)) === 'terminar') break;
  }

  // as rodadas do teste juntas (com os testes anteriores) na curva pessoal decidem a sugestão (passo parcial). Sem raw
  // input o teste não entra na curva (nem no histórico dela) e a sugestão vem do teste t.
  const curvaFim = curvaPessoal(tudoRaw ? [rodadasCurva, ...anteriores] : anteriores);
  const fim = fecharPreciso(estado, tudoRaw ? curvaFim : null, cfg.dpi, jogo);
  const cm0 = calcCm360(sensInicial, cfg.dpi, jogo.yaw);
  const cm1 = calcCm360(fim.sens, cfg.dpi, jogo.yaw);
  // decisão 72: a faixa contém a sugestão
  const faixaFim = tudoRaw && curvaFim ? faixaComSugestao(curvaFim, cm1) : null;
  adicionarHistorico({
    tipo: 'refino',
    jogoId: jogo.id,
    dpi: cfg.dpi,
    sensAtual: sensInicial,
    sensRecomendada: fim.sens,
    // faixa da curva (cm/360 maior = sensi menor); sem curva, ±15% em volta da sugestão
    faixa:
      faixaFim
        ? [sensFromCm360(faixaFim[1], cfg.dpi, jogo.yaw), sensFromCm360(faixaFim[0], cfg.dpi, jogo.yaw)]
        : [fim.sens / 1.15, fim.sens * 1.15],
    cm360Atual: cm0,
    cm360Recomendado: cm1,
    direcao: fim.sens < sensInicial ? 'reduzir' : fim.sens > sensInicial ? 'aumentar' : 'manter',
    confianca: tudoRaw ? 'alta' : 'baixa',
    rawInput: tudoRaw,
    reacaoMs: estatisticas(reacoes)?.mediana ?? null,
    pontuacao: todosPontos.reduce((a, b) => a + b, 0) / todosPontos.length,
    pontuacaoVersao: PONTUACAO_VERSAO,
    rodadas: rodadasCurva,
    curvaVersao: CURVA_VERSAO,
  });
  // a curva do histórico (com este teste) é a mesma curvaFim: as mesmas rodadas, na mesma ordem
  const curva = curvaFim ? comSugestao(curvaFim, cm1) : null;
  const acoesRefino = {
    ...acoesPadrao(jogo, fim.sens, sensInicial),
    baixarDados: () =>
      baixarFeedback(brutos, {
        tipo: 'preciso',
        sensAtual: sensInicial,
        sensRecomendada: fim.sens,
        desfecho: fim.desfecho,
        tendencia: fim.tendencia,
        comparacoes: estado.historico,
        dpi: cfg.dpi,
      }),
  };
  casca((el) =>
    telaResultadoRefino(el, jogo, estado, fim, sensInicial, cfg.dpi, tudoRaw, lerHistorico(), acoesRefino, estatisticas(reacoes), curva),
    'sensi',
    { titulo: 'Resultado' },
  );
  // Espaço (e R) = outro teste preciso, a partir da sensi que ele achou
  ligarAtalhos(ctrlTela.signal, { espaco: acoesRefino.refinar, r: acoesRefino.refinar });
}

ligarFundoRolagem();

// robô que joga as rodadas sozinho (só em desenvolvimento): ?robo, ?robo=humano ou ?robo=rapido
const modoRobo = import.meta.env.DEV ? new URLSearchParams(location.search).get('robo') : null;
if (import.meta.env.DEV && modoRobo !== null) void import('./dev/robo').then((m) => m.ligarRobo(modoRobo));

// gravação das rodadas brutas para análise (só em desenvolvimento): botões aparecem já ao abrir a página
if (import.meta.env.DEV) void import('./dev/gravacao').then((m) => m.pintar());
// __auditar() no console: contraste, nomes acessíveis e rolagem horizontal da tela aberta
if (import.meta.env.DEV) void import('./dev/auditoria');

/** Tela de abertura: a aba do endereço (#testar; #reacao é o endereço da antiga aba Reação) ou a configuração. */
function abrirInicial(): void {
  if (location.hash === '#testar' || location.hash === '#reacao') void mostrarTestar();
  else mostrarConfig();
}

if (import.meta.env.DEV) {
  // endereços de desenvolvimento (#demo, #cena, #ultimo-preciso…) abrem uma tela direto, sem jogar
  void import('./dev/rotas').then((m) => {
    const aberta = m.abrirRotaDev({
      palco,
      casca,
      sinalTela: () => ctrlTela.signal,
      mostrarConfig,
      recarregarConfig: () => {
        cfg = carregarConfig();
        aplicarTema();
      },
      sensAtual: () => cfg.sens,
      acoesPadrao: (rec, ini) => acoesPadrao(jogoAberto(), rec, ini),
    });
    if (!aberta) abrirInicial();
  });
} else {
  abrirInicial();
}
