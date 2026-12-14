/**
 * Uma rodada de 15 s num quadro 2D: contagem regressiva, flicks → micro-ajuste → tracking.
 * Converte movementX/Y em rotação exatamente como o jogo: graus = counts × sensi × m_yaw.
 */
import { anguloEntre } from '../core/fov';
import type { Projecao } from '../core/fov';
import type { GameProfile } from '../core/games/types';
import { countsParaGraus } from '../core/sensitivity';
import { ouvirMovimento, soltarPonteiro, travarPonteiro } from './input';
import { QuadroMira } from './quadro';
import { tocarAcerto } from './som';
import {
  BLOCOS,
  PRESETS,
  Roteiro,
  TEMPOS_COMPLETO,
  blocoNoTempo,
  type Bloco,
  type PresetTreino,
  type Tempos,
  type TrajetoriaTracking,
} from './timeline';
import type { AlvoRegistro, FrameTracking, RegistroRodada } from './types';

export const CONTAGEM_MS = 3000;

export interface OpcoesRodada {
  jogo: GameProfile;
  sens: number;
  projecao: Projecao;
  esticado: boolean;
  fatorCalibracao: number;
  seed: number;
  /** Texto curto mostrado no HUD (ex.: "Refino 2/4 · sensi 1,70"). */
  rotulo?: string;
  /** Duração dos blocos (padrão: teste completo de 15 s). */
  tempos?: Tempos;
  /** Contagem regressiva depois do clique (padrão 3 s). */
  contagemMs?: number;
  /** Título mostrado acima de "Clique para começar" (ex.: etapa do refino). */
  titulo?: string;
  /** Preset de treino (roteiro e estilo dos flicks). */
  preset?: PresetTreino;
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

const NOME_BLOCO: Record<Bloco, string> = {
  flick: 'Flicks',
  micro: 'Micro-ajuste',
  tracking: 'Tracking: siga a bola amarela',
  fim: 'Fim',
};

export class RodadaMira {
  private yaw = 0;
  private pitch = 0;
  private t0 = 0;
  private ativo = false;
  private cena!: QuadroMira;
  private alvoAtual: AlvoRegistro | null = null;
  private alvos: AlvoRegistro[] = [];
  private tracking: FrameTracking[] = [];
  private trajetoria: TrajetoriaTracking | null = null;
  private roteiro: Roteiro;
  private blocoAtual: Bloco = 'flick';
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
  private readonly tempos: Tempos;

  constructor(
    private readonly raiz: HTMLElement,
    private readonly o: OpcoesRodada,
  ) {
    const preset = o.preset ?? PRESETS[4]!;
    this.roteiro = new Roteiro(o.seed, o.projecao.hfov / 2, preset);
    this.tempos = o.tempos ?? TEMPOS_COMPLETO;
    // graus por count já com calibração
    this.degX = countsParaGraus(1, o.sens, o.jogo.yaw, o.fatorCalibracao);
    this.degY = countsParaGraus(1, o.sens, o.jogo.pitch, o.fatorCalibracao);
    raiz.innerHTML = `
      <div class="mira-hud">
        <span class="hud-bloco"></span>
        <span class="hud-tempo"></span>
        <span class="hud-rotulo">${[o.rotulo, `Treino ${preset.id}: ${preset.nome}`].filter(Boolean).join(' · ')}</span>
      </div>
      <div class="mira-centro" role="status" aria-live="polite"></div>`;
    this.hudTempo = raiz.querySelector('.hud-tempo')!;
    this.hudBloco = raiz.querySelector('.hud-bloco')!;
    this.hudCentro = raiz.querySelector('.mira-centro')!;
  }

  /** Inicia a rodada. Deve ser chamado a partir de um clique (pointer lock exige gesto do usuário). */
  async iniciar(): Promise<RegistroRodada> {
    this.cena = new QuadroMira(this.raiz, this.o.projecao, this.o.esticado);
    this.cena.posicionarMira(0, 0);
    try {
      this.raw = (await this.esperarCliqueETravar()).raw;
    } catch (e) {
      this.cena.destruir();
      throw e;
    }
    this.pararMovimento = ouvirMovimento((dx, dy, t) => this.mover(dx, dy, t));
    document.addEventListener('pointerlockchange', this.onLockChange);
    document.addEventListener('mousedown', this.onClique);
    window.addEventListener('resize', this.onResize);
    return new Promise<RegistroRodada>((res, rej) => {
      this.resolver = res;
      this.rejeitar = rej;
      const inicioContagem = performance.now();
      this.t0 = inicioContagem + (this.o.contagemMs ?? CONTAGEM_MS);
      this.loop();
    });
  }

  /**
   * O pointer lock só é aceito dentro de um gesto do usuário "fresco". Depois de entrar em tela cheia e carregar
   * o Three.js o gesto do botão "Começar" já foi consumido, então pedimos um clique na própria tela do teste.
   */
  private esperarCliqueETravar(): Promise<{ raw: boolean }> {
    const palco = this.raiz;
    palco.classList.add('aguardando');
    const convite = (txt: string): string =>
      `<span class="mira-convite">${this.o.titulo ? `<em>${this.o.titulo}</em>` : ''}${txt}<small>Esc cancela</small></span>`;
    this.hudCentro.innerHTML = convite('Clique para começar');
    // em tela cheia o navegador consome o Esc; sair da tela cheia também cancela
    const estavaCheia = !!document.fullscreenElement;
    return new Promise((resolve, reject) => {
      const limpar = (): void => {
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
            this.hudCentro.innerHTML = convite('Clique de novo para capturar o mouse');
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
    });
  }

  private onResize = (): void => this.cena.ajustarTamanho();

  private onLockChange = (): void => {
    if (!document.pointerLockElement) this.encerrar(new RodadaCancelada());
  };

  private onClique = (e: MouseEvent): void => {
    if (e.button !== 0 || !this.ativo || !this.alvoAtual) return;
    const t = performance.now() - this.t0;
    const a = this.alvoAtual;
    const ang = anguloEntre(this.yaw, this.pitch, a.yaw, a.pitch);
    if (ang <= a.raio) {
      a.tAcerto = t;
      a.amostras.push({ t, yaw: this.yaw, pitch: this.pitch });
      this.alvoAtual = null;
      this.cena.esconderAlvo();
      tocarAcerto();
      if (this.blocoAtual === 'flick' || this.blocoAtual === 'micro') this.criarAlvo(this.blocoAtual, t);
    } else {
      a.cliquesErrados++;
    }
  };

  private mover(dx: number, dy: number, tAbs: number): void {
    // a mira para na borda do quadro (= borda do campo de visão)
    const mh = this.cena.meioH;
    const mv = this.cena.meioV;
    this.yaw = Math.max(-mh, Math.min(mh, this.yaw + dx * this.degX));
    this.pitch = Math.max(-mv, Math.min(mv, this.pitch - dy * this.degY));
    if (this.ativo && this.alvoAtual) {
      this.alvoAtual.amostras.push({ t: tAbs - this.t0, yaw: this.yaw, pitch: this.pitch });
    }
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
    const agora = performance.now();
    const t = agora - this.t0;

    if (t < 0) {
      texto(this.hudCentro, String(Math.ceil(-t / 1000)));
      texto(this.hudBloco, 'Prepare-se');
      this.cena.posicionarMira(this.yaw, this.pitch);
      return;
    }
    if (!this.ativo) {
      this.ativo = true;
      this.hudCentro.textContent = '';
      this.blocoAtual = 'flick';
      this.criarAlvo('flick', t);
    }

    const bloco = blocoNoTempo(t, this.tempos);
    if (bloco !== this.blocoAtual) this.trocarBloco(bloco, t);
    if (bloco === 'fim') return;

    if (bloco === 'tracking' && this.trajetoria) {
      const p = this.trajetoria.em(t - this.tempos.microFim);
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
    }

    texto(this.hudBloco, NOME_BLOCO[bloco]);
    // lembrete do que fazer com a bola amarela no primeiro segundo do tracking
    if (bloco === 'tracking') {
      texto(this.hudCentro, t - this.tempos.microFim < 1_200 ? 'Siga a bola amarela, sem clicar' : '');
    }
    texto(this.hudTempo, (Math.max(0, this.tempos.total - t) / 1000).toFixed(1).replace('.', ','));
    this.cena.posicionarMira(this.yaw, this.pitch);
  };

  private trocarBloco(novo: Bloco, t: number): void {
    // alvo não acertado no fim do bloco fica registrado sem tAcerto
    this.alvoAtual = null;
    this.cena.esconderAlvo();
    this.blocoAtual = novo;
    if (novo === 'micro') this.criarAlvo('micro', t);
    else if (novo === 'tracking')
      this.trajetoria = this.roteiro.trajetoriaTracking(null, this.pitch, this.tempos.total - this.tempos.microFim);
    else if (novo === 'fim') this.encerrar(null);
  }

  private encerrar(erro: Error | null): void {
    if (this.raf === -1) return;
    cancelAnimationFrame(this.raf);
    this.raf = -1;
    this.ativo = false;
    this.pararMovimento?.();
    document.removeEventListener('pointerlockchange', this.onLockChange);
    document.removeEventListener('mousedown', this.onClique);
    window.removeEventListener('resize', this.onResize);
    soltarPonteiro();
    this.cena.destruir();
    if (erro) {
      this.rejeitar(erro);
      return;
    }
    this.resolver({
      sens: this.o.sens,
      rawInput: this.raw,
      duracaoMs: this.tempos.total,
      alvos: this.alvos,
      tracking: this.tracking,
      raioTracking: BLOCOS.tracking.raio,
      inicioTracking: this.tempos.microFim,
    });
  }
}
