/** SensiLab CS2 — fluxo principal: Configuração → Teste → Resultado (e modo Refinar). */
import './style.css';
import { metricasAlvo, metricasTracking, type MetricasAlvo } from './analysis/metrics';
import { curvaPessoal, rodadaParaCurva, rodadasDoHistorico } from './analysis/curva';
import {
  iniciarRefino,
  pontosComparacaoIds,
  pontuacaoRodada,
  refinoConcluido,
  registrarEtapa,
  sensDaEtapa,
  sugerir,
  type PontoAlvo,
} from './analysis/suggest';
import { ehDispositivoMovel, suportaPointerLock } from './aim/input';
import { SEQ_COMPLETA, SEQ_CURTA, quandoAmarela, sortearPreset, type PresetTreino } from './aim/timeline';
import { estatisticas, reacoesDosFlicks } from './reaction/reacao';
import type { RegistroRodada } from './aim/types';
import { calcProjecao } from './core/fov';
import { JOGOS, type GameProfile } from './core/games';
import { calcCm360 } from './core/sensitivity';
import {
  adicionarHistorico,
  lerConfig,
  lerHistorico,
  limparHistorico,
  lerUltimoPreset,
  PONTUACAO_VERSAO,
  CURVA_VERSAO,
  type RodadaCurva,
  salvarConfig,
  salvarUltimoPreset,
  type ConfigUsuario,
} from './storage/history';
import { CONFIG_PADRAO, proporcaoMonitor, telaConfig } from './ui/config';
import { definirSom, somLigado, tocarAcerto } from './aim/som';
import { ligarAtalhos } from './ui/atalhos';
import { telaReacao } from './ui/reacao';
import { telaResultado, telaResultadoRefino, type AcoesResultado } from './ui/resultado';

const app = document.getElementById('app')!;
const palco = document.getElementById('mira')!;

let cfg: ConfigUsuario = { ...CONFIG_PADRAO, ...(lerConfig() ?? {}) };
if (!JOGOS.some((j) => j.id === cfg.jogoId)) cfg.jogoId = CONFIG_PADRAO.jogoId;

type Aba = 'sensi' | 'reacao';

const ICONE_SOM =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const ICONE_MUDO =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
let abaAtual: Aba = 'sensi';
/** cancela ouvintes da tela anterior (ex.: teste de reação em andamento) ao trocar de tela */
let ctrlTela = new AbortController();

function casca(conteudo: (el: HTMLElement) => void, aba: Aba = 'sensi'): void {
  ctrlTela.abort();
  ctrlTela = new AbortController();
  abaAtual = aba;
  app.innerHTML = `
    <div class="wrap">
      <header class="topo">
        <div class="marca">
          <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3v9M16 20v9M3 16h9M20 16h9" stroke="var(--yellow)" stroke-width="3.2"/><rect x="14.5" y="14.5" width="3" height="3" fill="var(--white)"/></svg>
          SensiLab
        </div>
        <nav class="abas" aria-label="Testes">
          <button type="button" class="aba" data-aba="sensi" ${aba === 'sensi' ? 'aria-current="page"' : ''}>Sensibilidade</button>
          <button type="button" class="aba" data-aba="reacao" ${aba === 'reacao' ? 'aria-current="page"' : ''}>Reação</button>
        </nav>
        <button type="button" class="som" aria-pressed="${somLigado()}" title="Som de acerto"></button>
      </header>
      <main id="conteudo"></main>
    </div>`;
  const bSom = app.querySelector<HTMLButtonElement>('.som')!;
  const pintarSom = (): void => {
    const on = somLigado();
    bSom.setAttribute('aria-pressed', String(on));
    bSom.setAttribute('aria-label', on ? 'Som ligado' : 'Som desligado');
    bSom.innerHTML = on ? ICONE_SOM : ICONE_MUDO;
  };
  pintarSom();
  bSom.addEventListener('click', () => {
    definirSom(!somLigado());
    pintarSom();
    if (somLigado()) tocarAcerto();
  });
  app.querySelectorAll<HTMLButtonElement>('.aba').forEach((b) =>
    b.addEventListener('click', () => {
      const alvo = b.dataset.aba as Aba;
      if (alvo === abaAtual) return;
      history.replaceState(null, '', alvo === 'reacao' ? '#reacao' : location.pathname + location.search);
      if (alvo === 'reacao') mostrarReacao();
      else mostrarConfig();
    }),
  );
  conteudo(document.getElementById('conteudo')!);
}

function mostrarReacao(): void {
  casca((el) => telaReacao(el, ctrlTela.signal, ehDispositivoMovel() ? 'O teste de reação precisa de mouse. Abra esta página num computador.' : null), 'reacao');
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
  // pré-carrega o módulo 3D para o clique em "Começar" abrir o teste sem atraso
  void import('./aim/session');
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
    ),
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
  curta?: boolean;
  /** false = mantém a tela do teste aberta (próxima rodada do refino) */
  fecharAoFim?: boolean;
}

async function executarRodada(
  jogo: GameProfile,
  sens: number,
  preset: PresetTreino,
  o: OpcoesExecucao = {},
): Promise<RegistroRodada | null> {
  const projecao = calcProjecao(jogo, { largura: cfg.largura, altura: cfg.altura }, cfg.modo, proporcaoMonitor());
  palco.hidden = false;
  if (!document.fullscreenElement) {
    try {
      await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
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
    rotulo: o.rotulo,
    titulo: o.titulo,
    sequencia: o.curta ? SEQ_CURTA : undefined,
    contagemMs: o.curta ? 1_500 : undefined,
  });
  let reg: RegistroRodada | null = null;
  try {
    reg = await rodada.iniciar();
    if (import.meta.env.DEV) {
      const r = reg;
      const meta = {
        jogoId: jogo.id,
        titulo: o.titulo ?? null,
        preset: { id: preset.id, nome: preset.nome, seed: preset.seed },
        config: { ...cfg, proporcaoMonitor: proporcaoMonitor(), projecao },
      };
      void import('./dev/gravacao').then((m) => m.guardarRodada(meta, r));
    }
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

function analisar(reg: RegistroRodada): { alvos: MetricasAlvo[]; trk: ReturnType<typeof metricasTracking> } {
  const alvos = reg.alvos.map(metricasAlvo).filter((m): m is MetricasAlvo => m !== null);
  const trk = metricasTracking(reg.tracking, reg.raioTracking, reg.inicioTracking);
  return { alvos, trk };
}

function telaCancelada(proxima: () => void): void {
  casca((el) => {
    el.innerHTML = `<div class="entre"><div class="painel">
      <h2>Teste interrompido</h2>
      <p>O mouse foi liberado antes do fim (Esc ou troca de janela). Nenhum dado foi salvo.</p>
      <div class="acoes" style="justify-content:center">
        <button type="button" class="btn btn-prim b-de-novo">Tentar de novo</button>
        <button type="button" class="btn b-cfg">Voltar à configuração</button>
      </div></div></div>`;
    el.querySelector('.b-de-novo')!.addEventListener('click', proxima);
    el.querySelector('.b-cfg')!.addEventListener('click', mostrarConfig);
  });
}

function acoesPadrao(jogo: GameProfile, sensSugerida: number, sensAtual: number): AcoesResultado {
  return {
    testarSugerida: () => {
      cfg = { ...cfg, sens: sensSugerida };
      salvarConfig(cfg);
      void rodadaSimples(jogo, sensSugerida);
    },
    repetir: () => void rodadaSimples(jogo, sensAtual),
    refinar: () => void refinar(jogo, sensSugerida),
    configurar: mostrarConfig,
    limparHistorico,
  };
}

async function rodadaSimples(jogo: GameProfile, sens: number): Promise<void> {
  const reg = await executarRodada(jogo, sens, proximoPreset(), { rotulo: `Sensi ${sens.toFixed(jogo.sensi.casas)}` });
  if (!reg) return telaCancelada(() => void rodadaSimples(jogo, sens));
  const { alvos, trk } = analisar(reg);
  // curva pessoal com este teste e os anteriores (só rodadas com raw input entram)
  const rodadaAtual = rodadaParaCurva(alvos, calcCm360(sens, cfg.dpi, jogo.yaw));
  const anteriores = rodadasDoHistorico(lerHistorico(), jogo.id);
  const curva = curvaPessoal(reg.rawInput ? [[rodadaAtual], ...anteriores] : anteriores);
  const s = sugerir({ jogo, sens, dpi: cfg.dpi, rawInput: reg.rawInput, alvos, tracking: trk, curva });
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
    pontuacao: pontuacaoRodada(alvos, trk),
    pontuacaoVersao: PONTUACAO_VERSAO,
    rodadas: [rodadaAtual],
    curvaVersao: CURVA_VERSAO,
  });
  const acoes = acoesPadrao(jogo, s.sensRecomendada, sens);
  casca((el) => telaResultado(el, jogo, s, lerHistorico(), acoes, reacao));
  // Espaço = botão principal da tela; R = repetir com a mesma sensi
  const mudou = s.sensRecomendada.toFixed(jogo.sensi.casas) !== sens.toFixed(jogo.sensi.casas);
  ligarAtalhos(ctrlTela.signal, { espaco: mudou ? acoes.testarSugerida : acoes.refinar, r: acoes.repetir });
}

/* ---------- modo refinar (estilo PSA) ---------- */

/**
 * Refino: 3 etapas × 2 rodadas curtas de 10 alvos + bola amarela de 2,5 s (cerca de 1 minuto e meio no total). A tela do teste fica aberta entre as
 * rodadas; cada rodada começa com um clique (exigência do pointer lock), sem telas intermediárias.
 * O DPI nunca muda: só a sensibilidade varia.
 */
async function refinar(jogo: GameProfile, sensInicial: number): Promise<void> {
  let estado = iniciarRefino(sensInicial);
  let tudoRaw = true;
  const reacoes: number[] = [];
  const todosPontos: number[] = [];
  const rodadasCurva: RodadaCurva[] = [];
  const c = jogo.sensi.casas;

  while (!refinoConcluido(estado)) {
    const { baixa, alta } = sensDaEtapa(estado, c);
    // alterna a ordem a cada etapa para equilibrar o efeito de aquecimento
    const ordem = estado.etapa % 2 === 0 ? [baixa, alta] : [alta, baixa];
    // um preset por etapa: as duas sensis da etapa jogam exatamente o mesmo roteiro
    const preset = proximoPreset();
    const pontos: PontoAlvo[][] = [];
    for (let i = 0; i < 2; i++) {
      const sens = ordem[i]!;
      const ultima = estado.etapa === estado.maxEtapas - 1 && i === 1;
      const reg = await executarRodada(jogo, sens, preset, {
        rotulo: `${estado.etapa * 2 + i + 1} de ${estado.maxEtapas * 2}`,
        titulo: `Teste preciso: rodada ${estado.etapa * 2 + i + 1} de ${estado.maxEtapas * 2}`,
        curta: true,
        fecharAoFim: ultima,
      });
      if (!reg) return telaCancelada(() => void refinar(jogo, sensInicial));
      tudoRaw &&= reg.rawInput;
      reacoes.push(...reacoesDosFlicks(reg.alvos));
      const { alvos, trk } = analisar(reg);
      pontos.push(pontosComparacaoIds(alvos));
      rodadasCurva.push(rodadaParaCurva(alvos, calcCm360(sens, cfg.dpi, jogo.yaw)));
      todosPontos.push(pontuacaoRodada(alvos, trk));
    }
    const pBaixa = ordem[0] === baixa ? pontos[0]! : pontos[1]!;
    const pAlta = ordem[0] === baixa ? pontos[1]! : pontos[0]!;
    estado = registrarEtapa(estado, c, pBaixa, pAlta);
  }

  const cm0 = calcCm360(sensInicial, cfg.dpi, jogo.yaw);
  const cm1 = calcCm360(estado.centro, cfg.dpi, jogo.yaw);
  const d = estado.delta * 2;
  adicionarHistorico({
    tipo: 'refino',
    jogoId: jogo.id,
    dpi: cfg.dpi,
    sensAtual: sensInicial,
    sensRecomendada: estado.centro,
    faixa: [estado.centro * (1 - d), estado.centro * (1 + d)],
    cm360Atual: cm0,
    cm360Recomendado: cm1,
    direcao: estado.centro < sensInicial ? 'reduzir' : estado.centro > sensInicial ? 'aumentar' : 'manter',
    confianca: tudoRaw ? 'alta' : 'baixa',
    rawInput: tudoRaw,
    reacaoMs: estatisticas(reacoes)?.mediana ?? null,
    pontuacao: todosPontos.reduce((a, b) => a + b, 0) / todosPontos.length,
    pontuacaoVersao: PONTUACAO_VERSAO,
    rodadas: rodadasCurva,
    curvaVersao: CURVA_VERSAO,
  });
  const curva = curvaPessoal(rodadasDoHistorico(lerHistorico(), jogo.id));
  const acoesRefino = acoesPadrao(jogo, estado.centro, sensInicial);
  casca((el) =>
    telaResultadoRefino(el, jogo, estado, sensInicial, cfg.dpi, tudoRaw, lerHistorico(), acoesRefino, estatisticas(reacoes), curva),
  );
  const mudouRefino = estado.centro.toFixed(c) !== sensInicial.toFixed(c);
  ligarAtalhos(ctrlTela.signal, { espaco: mudouRefino ? acoesRefino.testarSugerida : acoesRefino.refinar, r: acoesRefino.refinar });
}

// gravação das rodadas brutas para análise (só em desenvolvimento): botões aparecem já ao abrir a página
if (import.meta.env.DEV) void import('./dev/gravacao').then((m) => m.pintar());

if (import.meta.env.DEV && location.hash.startsWith('#cena')) {
  // #cena, #cena-esticado ou #cena?r=1280x960&m=esticado|bordas|nativo
  const q = new URLSearchParams(location.hash.split('?')[1] ?? '');
  const r = q.get('r')?.split('x').map(Number) as [number, number] | undefined;
  const m = (q.get('m') ?? (location.hash.startsWith('#cena-esticado') ? 'esticado' : 'nativo')) as 'nativo' | 'esticado' | 'bordas';
  void import('./dev/demo').then((d) => d.mostrarCena(palco, m, r));
} else if (import.meta.env.DEV && location.hash === '#demo') {
  void import('./dev/demo').then((m) => casca((el) => m.mostrarDemo(el)));
} else if (import.meta.env.DEV && location.hash === '#reacao-demo') {
  void import('./dev/demo').then((m) => casca((el) => void m.mostrarDemoReacao(el), 'reacao'));
} else if (import.meta.env.DEV && location.hash === '#popup') {
  mostrarConfig();
  void import('./ui/instrucoes').then((m) => m.confirmarInstrucoes(
      'Teste rápido',
      '20 bolas vermelhas e a bola amarela, cerca de 30 segundos',
      quandoAmarela(SEQ_COMPLETA, false),
    ));
} else if (location.hash === '#reacao') {
  mostrarReacao();
} else {
  mostrarConfig();
}
