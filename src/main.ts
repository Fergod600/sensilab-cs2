/** SensiLab CS2 — fluxo principal: Configuração → Teste → Resultado (e modo Refinar). */
import './style.css';
import { metricasAlvo, metricasTracking, type MetricasAlvo } from './analysis/metrics';
import {
  iniciarRefino,
  pontuacaoRodada,
  refinoConcluido,
  registrarEtapa,
  sensDaEtapa,
  sugerir,
  type EstadoRefino,
} from './analysis/suggest';
import { ehDispositivoMovel, suportaPointerLock } from './aim/input';
import type { RegistroRodada } from './aim/types';
import { calcProjecao } from './core/fov';
import { JOGOS, getJogo, type GameProfile } from './core/games';
import { calcCm360 } from './core/sensitivity';
import {
  adicionarHistorico,
  lerConfig,
  lerHistorico,
  limparHistorico,
  salvarConfig,
  type ConfigUsuario,
} from './storage/history';
import { CONFIG_PADRAO, proporcaoMonitor, telaConfig } from './ui/config';
import { esc, num } from './ui/fmt';
import { telaReacao } from './ui/reacao';
import { telaResultado, telaResultadoRefino, type AcoesResultado } from './ui/resultado';

const app = document.getElementById('app')!;
const palco = document.getElementById('mira')!;

let cfg: ConfigUsuario = { ...CONFIG_PADRAO, ...(lerConfig() ?? {}) };
if (!JOGOS.some((j) => j.id === cfg.jogoId)) cfg.jogoId = CONFIG_PADRAO.jogoId;

type Aba = 'sensi' | 'reacao';
let abaAtual: Aba = 'sensi';
/** cancela ouvintes da tela anterior (ex.: teste de reação em andamento) ao trocar de tela */
let ctrlTela = new AbortController();

function casca(conteudo: (el: HTMLElement) => void, aba: Aba = 'sensi'): void {
  ctrlTela.abort();
  ctrlTela = new AbortController();
  abaAtual = aba;
  const jogo = getJogo(cfg.jogoId);
  app.innerHTML = `
    <div class="wrap">
      <header class="topo">
        <div class="marca">
          <svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="11" fill="none" stroke="var(--accent)" stroke-width="3"/><circle cx="16" cy="16" r="3" fill="var(--accent)"/></svg>
          SensiLab
        </div>
        <nav class="abas" aria-label="Testes">
          <button type="button" class="aba" data-aba="sensi" ${aba === 'sensi' ? 'aria-current="page"' : ''}>Sensibilidade</button>
          <button type="button" class="aba" data-aba="reacao" ${aba === 'reacao' ? 'aria-current="page"' : ''}>Tempo de reação</button>
        </nav>
        <div class="jogo-sel" ${aba === 'sensi' ? '' : 'hidden'}>Jogo: <strong style="color:var(--text)">${esc(jogo.nome)}</strong></div>
      </header>
      <main id="conteudo"></main>
    </div>`;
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

let seedBase = Math.floor(Math.random() * 1e9);

async function executarRodada(jogo: GameProfile, sens: number, seed: number, rotulo?: string): Promise<RegistroRodada | null> {
  const projecao = calcProjecao(jogo, { largura: cfg.largura, altura: cfg.altura }, cfg.modo, proporcaoMonitor());
  palco.hidden = false;
  try {
    await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
  } catch {
    /* tela cheia é opcional */
  }
  // Three.js só é carregado quando o teste começa (bundle inicial menor)
  const { RodadaMira, RodadaCancelada } = await import('./aim/session');
  const rodada = new RodadaMira(palco, {
    jogo,
    sens,
    projecao,
    esticado: cfg.modo === 'esticado',
    fatorCalibracao: cfg.fatorCalibracao,
    seed,
    rotulo,
  });
  try {
    return await rodada.iniciar();
  } catch (e) {
    if (!(e instanceof RodadaCancelada)) console.error(e);
    return null;
  } finally {
    palco.hidden = true;
    palco.innerHTML = '';
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
  }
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
    limparHistorico: () => {
      limparHistorico();
      app.querySelectorAll('.bloco').forEach((b) => {
        if (b.querySelector('h2')?.textContent === 'Histórico') {
          b.innerHTML = '<h2>Histórico</h2><p class="vazio">Histórico apagado.</p>';
        }
      });
    },
  };
}

async function rodadaSimples(jogo: GameProfile, sens: number): Promise<void> {
  const reg = await executarRodada(jogo, sens, seedBase++, `Sensi ${num(sens, jogo.sensi.casas)}`);
  if (!reg) return telaCancelada(() => void rodadaSimples(jogo, sens));
  const { alvos, trk } = analisar(reg);
  const s = sugerir({ jogo, sens, dpi: cfg.dpi, rawInput: reg.rawInput, alvos, tracking: trk });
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
  });
  casca((el) => telaResultado(el, jogo, s, alvos, lerHistorico(), acoesPadrao(jogo, s.sensRecomendada, sens)));
}

/* ---------- modo refinar (estilo PSA) ---------- */

function telaEntreRodadas(
  e: EstadoRefino,
  jogo: GameProfile,
  sensProxima: number,
  ordem: 1 | 2,
  continuar: () => void,
): void {
  const c = jogo.sensi.casas;
  const barras = Array.from({ length: e.maxEtapas }, (_, i) => `<span class="${i < e.etapa ? 'feita' : ''}"></span>`).join('');
  casca((el) => {
    el.innerHTML = `<div class="entre"><div class="painel">
      <h2>Etapa ${e.etapa + 1} de ${e.maxEtapas}, rodada ${ordem} de 2</h2>
      <div class="etapas" aria-hidden="true">${barras}</div>
      <p>Próxima sensi: <strong style="color:var(--text)">${num(sensProxima, c)}</strong>
      (${num(calcCm360(sensProxima, cfg.dpi, jogo.yaw), 1)} cm/360). Jogue normalmente; a comparação é feita pelos números.</p>
      <div class="acoes" style="justify-content:center">
        <button type="button" class="btn btn-prim b-ir">Começar rodada</button>
        <button type="button" class="btn b-sair">Parar refino</button>
      </div></div></div>`;
    const b = el.querySelector<HTMLButtonElement>('.b-ir')!;
    b.addEventListener('click', continuar);
    b.focus();
    el.querySelector('.b-sair')!.addEventListener('click', mostrarConfig);
  });
}

async function refinar(jogo: GameProfile, sensInicial: number): Promise<void> {
  let estado = iniciarRefino(sensInicial);
  let tudoRaw = true;
  const c = jogo.sensi.casas;

  const etapa = (): void => {
    if (refinoConcluido(estado)) return concluir();
    const { baixa, alta } = sensDaEtapa(estado, c);
    // alterna a ordem a cada etapa para equilibrar o efeito de aquecimento
    const ordem = estado.etapa % 2 === 0 ? [baixa, alta] : [alta, baixa];
    const seed = seedBase++;
    const pontos = new Map<number, number>();

    const jogar = (idx: 0 | 1): void => {
      const sens = ordem[idx]!;
      telaEntreRodadas(estado, jogo, sens, (idx + 1) as 1 | 2, () => {
        void (async () => {
          const reg = await executarRodada(
            jogo,
            sens,
            seed,
            `Refino ${estado.etapa + 1}/${estado.maxEtapas}, sensi ${num(sens, c)}`,
          );
          if (!reg) return telaCancelada(() => jogar(idx));
          tudoRaw &&= reg.rawInput;
          const { alvos, trk } = analisar(reg);
          pontos.set(idx, pontuacaoRodada(alvos, trk));
          if (idx === 0) return jogar(1);
          const pBaixa = ordem[0] === baixa ? pontos.get(0)! : pontos.get(1)!;
          const pAlta = ordem[0] === baixa ? pontos.get(1)! : pontos.get(0)!;
          estado = registrarEtapa(estado, c, pBaixa, pAlta);
          etapa();
        })();
      });
    };
    jogar(0);
  };

  const concluir = (): void => {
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
    });
    casca((el) =>
      telaResultadoRefino(
        el,
        jogo,
        estado,
        sensInicial,
        cfg.dpi,
        tudoRaw,
        lerHistorico(),
        acoesPadrao(jogo, estado.centro, sensInicial),
      ),
    );
  };

  etapa();
}

if (import.meta.env.DEV && location.hash.startsWith('#cena')) {
  void import('./dev/demo').then((m) => m.mostrarCena(palco, location.hash === '#cena-esticado' ? 'esticado' : 'nativo'));
} else if (import.meta.env.DEV && location.hash === '#demo') {
  void import('./dev/demo').then((m) => casca((el) => m.mostrarDemo(el)));
} else if (import.meta.env.DEV && location.hash === '#reacao-demo') {
  void import('./dev/demo').then((m) => casca((el) => void m.mostrarDemoReacao(el), 'reacao'));
} else if (location.hash === '#reacao') {
  mostrarReacao();
} else {
  mostrarConfig();
}
