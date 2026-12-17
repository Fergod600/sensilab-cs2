/**
 * Uma rodada do teste num quadro 2D, por ALVOS (não por tempo):
 * contagem → bolas vermelhas (grandes, depois pequenas; o tamanho só muda entre um acerto e o próximo alvo)
 * → aviso de 5 s com a bola amarela parada → bola amarela andando (tracking).
 * Converte movementX/Y em rotação exatamente como o jogo: graus = counts × sensi × m_yaw.
 */
import { anguloEntre } from '../core/fov';
import type { Projecao } from '../core/fov';
import type { GameProfile } from '../core/games/types';
import { countsParaGraus } from '../core/sensitivity';
import { ouvirMovimento, soltarPonteiro, travarPonteiro } from './input';
import { QuadroMira } from './quadro';
import { tocarAcerto, tocarErro } from './som';
import {
  BLOCOS,
  PRESETS,
  Roteiro,
  SEQ_COMPLETA,
  TIMEOUT_ALVO_MS,
  proximoTipo,
  type PresetTreino,
  type Sequencia,
  type TrajetoriaTracking,
} from './timeline';
import type { AlvoRegistro, FrameTracking, RegistroRodada } from './types';

export const CONTAGEM_MS = 3000;
/** Quanto o "Pronto!" fica na tela no fim da rodada, antes do resultado (ou da próxima rodada). */
export const PRONTO_MS = 600;

export interface OpcoesRodada {
  jogo: GameProfile;
  sens: number;
  projecao: Projecao;
  esticado: boolean;
  fatorCalibracao: number;
  seed: number;
  /** Texto curto mostrado no HUD (ex.: "Sensi 1.25"). */
  rotulo?: string;
  /** Quantos alvos de cada tipo e se tem bola amarela (padrão: teste rápido). */
  sequencia?: Sequencia;
  /** Contagem regressiva depois do clique (padrão 3 s). */
  contagemMs?: number;
  /** Título mostrado acima de "Clique para começar" (ex.: rodada do teste preciso). */
  titulo?: string;
  /** Linha pequena abaixo de "Clique para começar" (padrão "Esc cancela"). */
  rodape?: string;
  /** Preset de treino (roteiro e estilo dos flicks). */
  preset?: PresetTreino;
  /** Imagem de fundo do quadro (um dos mapas de mapas.ts). */
  fundo: string;
}

/** Só mexe no DOM quando o texto muda (o loop roda a cada quadro). */
function texto(el: HTMLElement, v: string): void {
  if (el.textContent !== v) el.textContent = v;
}

export class RodadaCancelada extends Error {
  constructor() {
    super('Rodada cancelada');
  }
}

type Fase = 'contagem' | 'alvos' | 'preparo' | 'tracking' | 'fim';

/** O que um robô de desenvolvimento enxerga e pode fazer numa rodada (src/dev/robo.ts). */
export interface ApiRobo {
  estado(): {
    fase: Fase;
    yaw: number;
    pitch: number;
    alvo: { id: number; yaw: number; pitch: number; raio: number } | null;
    degX: number;
    degY: number;
  };
  /** movimento em counts do mouse, como o movementX/Y */
  mover(dx: number, dy: number): void;
  clicar(): void;
}

/**
 * Só em desenvolvimento (`?robo` no endereço): um robô joga as rodadas, porque o painel do app não deixa prender o
 * mouse. `clicarAposMs` é a espera antes do clique que começa a rodada; `jogar` devolve a função que para o robô.
 * Fica em `globalThis.__pilotoRobo` (e não num export) porque o servidor de desenvolvimento pode carregar duas cópias
 * deste módulo depois de uma edição.
 */
export interface PilotoRobo {
  clicarAposMs: number;
  jogar: (api: ApiRobo) => () => void;
}

export class RodadaMira {
  private yaw = 0;
  private pitch = 0;
  private t0 = 0;
  private fase: Fase = 'contagem';
  private cena!: QuadroMira;
  private alvoAtual: AlvoRegistro | null = null;
  private alvos: AlvoRegistro[] = [];
  private erros = 0;
  private tracking: FrameTracking[] = [];
  private trajetoria: TrajetoriaTracking | null = null;
  private tPreparoFim = 0;
  private tTracking = 0;
  private readonly roteiro: Roteiro;
  private readonly seq: Sequencia;
  private readonly total: number;
  private raw = false;
  private proxId = 0;
  private raf = 0;
  private pararMovimento: (() => void) | null = null;
  private resolver!: (r: RegistroRodada) => void;
  private rejeitar!: (e: Error) => void;
  private readonly hudTempo: HTMLElement;
  private readonly hudBloco: HTMLElement;
  private readonly hudCentro: HTMLElement;
  private readonly degX: number;
  private readonly degY: number;

  constructor(
    private readonly raiz: HTMLElement,
    private readonly o: OpcoesRodada,
  ) {
    const preset = o.preset ?? PRESETS[4]!;
    this.roteiro = new Roteiro(o.seed, o.projecao.hfov / 2, preset);
    this.seq = o.sequencia ?? SEQ_COMPLETA;
    this.total = this.seq.flicks + this.seq.micros;
    // graus por count já com calibração
    this.degX = countsParaGraus(1, o.sens, o.jogo.yaw, o.fatorCalibracao);
    this.degY = countsParaGraus(1, o.sens, o.jogo.pitch, o.fatorCalibracao);
    raiz.innerHTML = `
      <div class="mira-hud">
        <span class="hud-bloco"></span>
        <span class="hud-tempo"></span>
        <span class="hud-rotulo">${o.rotulo ?? ''}</span>
      </div>
      <div class="mira-centro" role="status" aria-live="polite"></div>`;
    this.hudTempo = raiz.querySelector('.hud-tempo')!;
    this.hudBloco = raiz.querySelector('.hud-bloco')!;
    this.hudCentro = raiz.querySelector('.mira-centro')!;
  }

  /** Inicia a rodada. Deve ser chamado a partir de um clique (pointer lock exige gesto do usuário). */
  async iniciar(): Promise<RegistroRodada> {
    this.cena = new QuadroMira(this.raiz, this.o.projecao, this.o.esticado, this.o.fundo);
    this.cena.posicionarMira(0, 0);
    const piloto = import.meta.env.DEV ? ((globalThis as { __pilotoRobo?: PilotoRobo }).__pilotoRobo ?? null) : null;
    try {
      this.raw = (await this.esperarCliqueETravar(piloto?.clicarAposMs)).raw;
    } catch (e) {
      this.cena.destruir();
      throw e;
    }
    if (piloto) {
      // sem pointer lock de verdade: o robô move e clica; Esc faz o papel de soltar o mouse
      const pararRobo = piloto.jogar({
        estado: () => ({
          fase: this.fase,
          yaw: this.yaw,
          pitch: this.pitch,
          alvo: this.alvoAtual && { id: this.alvoAtual.id, yaw: this.alvoAtual.yaw, pitch: this.alvoAtual.pitch, raio: this.alvoAtual.raio },
          degX: this.degX,
          degY: this.degY,
        }),
        mover: (dx, dy) => this.mover(dx, dy, performance.now()),
        clicar: () => this.onClique(new MouseEvent('mousedown', { button: 0 })),
      });
      const esc = (e: KeyboardEvent): void => {
        if (e.key === 'Escape') this.encerrar(new RodadaCancelada());
      };
      document.addEventListener('keydown', esc);
      this.pararMovimento = () => {
        pararRobo();
        document.removeEventListener('keydown', esc);
      };
    } else {
      this.pararMovimento = ouvirMovimento((dx, dy, t) => this.mover(dx, dy, t));
    }
    document.addEventListener('pointerlockchange', this.onLockChange);
    document.addEventListener('mousedown', this.onClique);
    window.addEventListener('resize', this.onResize);
    return new Promise<RegistroRodada>((res, rej) => {
      this.resolver = res;
      this.rejeitar = rej;
      this.t0 = performance.now() + (this.o.contagemMs ?? CONTAGEM_MS);
      this.loop();
    });
  }

  /**
   * O pointer lock só é aceito dentro de um gesto do usuário "fresco". Depois de entrar em tela cheia o gesto do botão "Começar" já foi consumido, então pedimos um clique na própria tela do teste.
   */
  private esperarCliqueETravar(roboClicaAposMs?: number): Promise<{ raw: boolean }> {
    const palco = this.raiz;
    palco.classList.add('aguardando');
    const convite = (txt: string): string =>
      `<span class="mira-convite">${this.o.titulo ? `<em>${this.o.titulo}</em>` : ''}${txt}<small>${this.o.rodape ?? 'Esc cancela'}</small></span>`;
    this.hudCentro.innerHTML = convite('Clique para começar');
    // em tela cheia o navegador consome o Esc; sair da tela cheia também cancela
    const estavaCheia = !!document.fullscreenElement;
    return new Promise((resolve, reject) => {
      let timerRobo = 0;
      const limpar = (): void => {
        clearTimeout(timerRobo);
        palco.removeEventListener('mousedown', tentar);
        document.removeEventListener('keydown', onTecla);
        document.removeEventListener('fullscreenchange', onTelaCheia);
        palco.classList.remove('aguardando');
        this.hudCentro.textContent = '';
      };
      const cancelar = (): void => {
        limpar();
        reject(new RodadaCancelada());
      };
      const tentar = (e: MouseEvent): void => {
        if (e.button !== 0) return;
        // chamado de forma síncrona dentro do clique
        travarPonteiro(this.raiz).then(
          (r) => {
            limpar();
            resolve(r);
          },
          () => {
            this.hudCentro.innerHTML = convite('Não deu para prender o mouse. Clique de novo.');
          },
        );
      };
      const onTecla = (e: KeyboardEvent): void => {
        if (e.key === 'Escape') cancelar();
      };
      const onTelaCheia = (): void => {
        if (estavaCheia && !document.fullscreenElement) cancelar();
      };
      palco.addEventListener('mousedown', tentar);
      document.addEventListener('keydown', onTecla);
      document.addEventListener('fullscreenchange', onTelaCheia);
      if (import.meta.env.DEV && roboClicaAposMs !== undefined) {
        // robô de desenvolvimento: "clica" sozinho e finge que o mouse foi preso (com raw input)
        timerRobo = window.setTimeout(() => {
          limpar();
          resolve({ raw: true });
        }, roboClicaAposMs);
      }
    });
  }

  private onResize = (): void => this.cena.ajustarTamanho();

  private flashTimer = 0;
  /** Retorno rápido: borda vermelha (erro) e/ou uma palavra curta no centro. */
  private flash(txt: string | null, erro: boolean): void {
    if (erro) {
      this.raiz.classList.add('errou');
      window.setTimeout(() => this.raiz.classList.remove('errou'), 160);
    }
    if (!txt) return;
    this.hudCentro.innerHTML = `<span class="mira-flash">${txt}</span>`;
    clearTimeout(this.flashTimer);
    this.flashTimer = window.setTimeout(() => {
      if (this.hudCentro.querySelector('.mira-flash')) this.hudCentro.textContent = '';
    }, 700);
  }

  private onLockChange = (): void => {
    if (!document.pointerLockElement) this.encerrar(new RodadaCancelada());
  };

  private onClique = (e: MouseEvent): void => {
    // só as bolas vermelhas aceitam clique; na amarela o clique é ignorado
    if (e.button !== 0 || this.fase !== 'alvos' || !this.alvoAtual) return;
    const t = performance.now() - this.t0;
    const a = this.alvoAtual;
    if (anguloEntre(this.yaw, this.pitch, a.yaw, a.pitch) <= a.raio) {
      a.tAcerto = t;
      a.amostras.push({ t, yaw: this.yaw, pitch: this.pitch });
      tocarAcerto();
      this.cena.efeitoAcerto();
      this.proximoAlvo(t);
    } else {
      a.cliquesErrados++;
      (a.errosClique ??= []).push({ t, yaw: this.yaw, pitch: this.pitch });
      this.erros++;
      tocarErro();
      this.flash(null, true);
    }
  };

  private mover(dx: number, dy: number, tAbs: number): void {
    // a mira para na borda do quadro (= borda do campo de visão)
    const mh = this.cena.meioH;
    const mv = this.cena.meioV;
    this.yaw = Math.max(-mh, Math.min(mh, this.yaw + dx * this.degX));
    this.pitch = Math.max(-mv, Math.min(mv, this.pitch - dy * this.degY));
    if (this.fase === 'alvos' && this.alvoAtual) {
      this.alvoAtual.amostras.push({ t: tAbs - this.t0, yaw: this.yaw, pitch: this.pitch });
    }
  }

  /** Fecha o alvo atual (acertado ou pulado) e mostra o próximo; acabou → aviso da bola amarela (ou fim). */
  private proximoAlvo(t: number): void {
    this.alvoAtual = null;
    this.cena.esconderAlvo();
    const tipo = proximoTipo(this.alvos.length, this.seq);
    if (tipo) {
      this.criarAlvo(tipo, t);
      return;
    }
    if (this.seq.trackingMs <= 0) {
      this.fase = 'fim';
      this.encerrar(null);
      return;
    }
    // aviso com contagem: a bola amarela já aparece parada onde vai começar, para o jogador pôr a mira nela
    this.fase = 'preparo';
    this.trajetoria = this.roteiro.trajetoriaTracking(null, 0, this.seq.trackingMs);
    const p0 = this.trajetoria.em(0);
    this.cena.mostrarAlvo(p0.yaw, p0.pitch, BLOCOS.tracking.raio, 'amarelo');
    this.tPreparoFim = t + this.seq.preparoMs;
  }

  private criarAlvo(tipo: 'flick' | 'micro', t: number): void {
    const pos =
      tipo === 'flick' ? this.roteiro.proximoFlick(this.yaw, this.pitch) : this.roteiro.proximoMicro(this.yaw, this.pitch);
    const alvo: AlvoRegistro = {
      id: this.proxId++,
      tipo,
      yaw: pos.yaw,
      pitch: pos.pitch,
      raio: pos.raio,
      tInicio: t,
      amostras: [{ t, yaw: this.yaw, pitch: this.pitch }],
      cliquesErrados: 0,
    };
    this.alvos.push(alvo);
    this.alvoAtual = alvo;
    this.cena.mostrarAlvo(pos.yaw, pos.pitch, pos.raio);
  }

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop);
    const t = performance.now() - this.t0;

    switch (this.fase) {
      case 'contagem':
        if (t < 0) {
          texto(this.hudCentro, String(Math.ceil(-t / 1000)));
          texto(this.hudBloco, 'Prepare-se');
          break;
        }
        this.fase = 'alvos';
        texto(this.hudCentro, '');
        this.criarAlvo('flick', t);
        break;

      case 'alvos': {
        // alvo esquecido: pula depois de 4 s (conta como não acertado)
        if (this.alvoAtual && t - this.alvoAtual.tInicio > TIMEOUT_ALVO_MS) {
          this.flash('Pulada: muito tempo', false);
          this.proximoAlvo(t);
        }
        if (this.fase !== 'alvos') break;
        const n = Math.min(this.alvos.length, this.total);
        texto(this.hudBloco, 'Bolas vermelhas');
        texto(this.hudTempo, `${n}/${this.total}`);
        break;
      }

      case 'preparo': {
        const falta = this.tPreparoFim - t;
        if (falta > 0) {
          texto(this.hudBloco, 'Bola amarela');
          texto(this.hudTempo, '');
          // aviso com fração (1,5 s no teste preciso) mostra décimos, para bater com o que o pop-up promete
          const n =
            this.seq.preparoMs % 1000 === 0
              ? String(Math.ceil(falta / 1000))
              : (Math.ceil(falta / 100) / 10).toFixed(1).replace('.', ',');
          if (this.hudCentro.dataset.n !== n) {
            this.hudCentro.dataset.n = n;
            this.hudCentro.innerHTML = `<span class="mira-aviso"><strong>Agora siga a bola amarela</strong>
              Coloque a mira em cima dela e acompanhe quando ela andar. Não clique.<b>${n}</b></span>`;
          }
          break;
        }
        this.fase = 'tracking';
        this.tTracking = t;
        delete this.hudCentro.dataset.n;
        this.hudCentro.textContent = '';
        break;
      }

      case 'tracking': {
        const tl = t - this.tTracking;
        if (tl >= this.seq.trackingMs || !this.trajetoria) {
          this.fase = 'fim';
          this.encerrar(null);
          return;
        }
        const p = this.trajetoria.em(tl);
        this.cena.mostrarAlvo(p.yaw, p.pitch, BLOCOS.tracking.raio, 'amarelo');
        this.tracking.push({
          t,
          yaw: this.yaw,
          pitch: this.pitch,
          alvoYaw: p.yaw,
          alvoPitch: p.pitch,
          alvoVelYaw: p.velYaw,
          tUltimaVirada: p.tUltimaVirada,
        });
        texto(this.hudBloco, 'Siga a bola amarela');
        texto(this.hudTempo, ((this.seq.trackingMs - tl) / 1000).toFixed(1).replace('.', ','));
        break;
      }

      case 'fim':
        return;
    }
    this.cena.posicionarMira(this.yaw, this.pitch);
  };

  private encerrar(erro: Error | null): void {
    if (this.raf === -1) return;
    cancelAnimationFrame(this.raf);
    this.raf = -1;
    this.pararMovimento?.();
    document.removeEventListener('pointerlockchange', this.onLockChange);
    document.removeEventListener('mousedown', this.onClique);
    window.removeEventListener('resize', this.onResize);
    clearTimeout(this.flashTimer);
    if (erro) {
      soltarPonteiro();
      this.cena.destruir();
      this.rejeitar(erro);
      return;
    }
    const registro: RegistroRodada = {
      sens: this.o.sens,
      rawInput: this.raw,
      duracaoMs: performance.now() - this.t0,
      alvos: this.alvos,
      tracking: this.tracking,
      raioTracking: BLOCOS.tracking.raio,
      inicioTracking: this.tTracking,
    };
    this.cena.esconderAlvo();
    this.hudCentro.innerHTML = '<span class="mira-pronto">Pronto!</span>';
    window.setTimeout(() => {
      soltarPonteiro();
      this.cena.destruir();
      this.hudCentro.textContent = '';
      this.resolver(registro);
    }, PRONTO_MS);
  }
}
