/**
 * Quadro 2D do teste (substitui a cena 3D): uma imagem fixa, a mira e um alvo, tudo em elementos HTML movidos por
 * `transform` (composição na GPU, sem WebGL e sem redesenhar o fundo). Leve em Chrome, Edge, Brave e Firefox.
 *
 * A mira se move pelo quadro em vez de a câmera girar. Ângulo → tela usa a mesma projeção do jogo:
 *   x = centro + fx·tan(yaw),  y = centro − fy·tan(pitch),  fx = (largura/2)/tan(hFOV/2).
 * Assim um alvo a θ graus aparece no mesmo ponto da tela em que apareceria no jogo, e alcançá-lo exige o mesmo
 * movimento de mão (θ / (sensi × m_yaw) counts).
 */
import type { Projecao } from '../core/fov';

const RAD = Math.PI / 180;
/** Proporção das imagens de fundo (mapas em 16:9, ver mapas.ts). */
const PROPORCAO_FUNDO = 16 / 9;

export class QuadroMira {
  private readonly quadro: HTMLElement;
  private readonly alvo: HTMLElement;
  private readonly mira: HTMLElement;
  private readonly acerto: HTMLElement;
  private largura = 0;
  private altura = 0;
  private fx = 1;
  private fy = 1;
  /** último alvo desenhado, para redesenhar quando a janela muda de tamanho */
  private ultimoAlvo: [number, number, number, 'amarelo' | undefined] | null = null;
  /** metade do campo de visão (graus): limites da mira e dos alvos */
  readonly meioH: number;
  readonly meioV: number;

  constructor(
    raiz: HTMLElement,
    private readonly projecao: Projecao,
    private readonly esticado: boolean,
    fundoUrl: string,
  ) {
    this.meioH = projecao.hfov / 2;
    this.meioV = projecao.vfov / 2;
    this.quadro = document.createElement('div');
    this.quadro.className = 'quadro';
    this.quadro.style.backgroundImage = `linear-gradient(rgb(0 0 0 / 0.28), rgb(0 0 0 / 0.28)), url("${fundoUrl}")`;
    this.quadro.innerHTML = '<div class="quadro-acerto" aria-hidden="true"></div><div class="quadro-alvo" hidden></div><div class="quadro-mira" aria-hidden="true"></div>';
    raiz.prepend(this.quadro);
    this.alvo = this.quadro.querySelector('.quadro-alvo')!;
    this.mira = this.quadro.querySelector('.quadro-mira')!;
    this.acerto = this.quadro.querySelector('.quadro-acerto')!;
    this.ajustarTamanho();
  }

  /** Tamanho do quadro: no esticado ocupa a tela toda; nos outros modos mantém a proporção (barras pretas). */
  ajustarTamanho(): void {
    const W = window.innerWidth;
    const H = window.innerHeight;
    let w = W;
    let h = H;
    if (!this.esticado) {
      const pr = this.projecao.proporcaoRender;
      if (W / H > pr) w = Math.round(H * pr);
      else h = Math.round(W / pr);
    }
    this.largura = w;
    this.altura = h;
    this.quadro.style.width = `${w}px`;
    this.quadro.style.height = `${h}px`;
    this.fx = w / 2 / Math.tan(this.meioH * RAD);
    this.fy = h / 2 / Math.tan(this.meioV * RAD);
    // fundo: "cover" na proporção renderizada pelo jogo; no esticado, esticado para os lados como no jogo
    const pr = this.projecao.proporcaoRender;
    const wRender = h * pr;
    let bw = PROPORCAO_FUNDO > pr ? h * PROPORCAO_FUNDO : wRender;
    const bh = PROPORCAO_FUNDO > pr ? h : wRender / PROPORCAO_FUNDO;
    bw *= w / wRender;
    this.quadro.style.backgroundSize = `${Math.ceil(bw)}px ${Math.ceil(bh)}px`;
    // mira e textos acompanham o tamanho do quadro (1 = quadro de 1080 px de altura)
    this.quadro.style.setProperty('--esc', String(Math.min(2, Math.max(0.6, h / 1080))));
    if (this.ultimoAlvo && !this.alvo.hidden) this.mostrarAlvo(...this.ultimoAlvo);
  }

  private x(yaw: number): number {
    return this.largura / 2 + this.fx * Math.tan(yaw * RAD);
  }
  private y(pitch: number): number {
    return this.altura / 2 - this.fy * Math.tan(pitch * RAD);
  }

  posicionarMira(yaw: number, pitch: number): void {
    this.mira.style.transform = `translate3d(${this.x(yaw)}px, ${this.y(pitch)}px, 0)`;
  }

  /**
   * Desenha o alvo como círculo, no ponto em que ele apareceria no jogo. O raio é o do centro da tela
   * (na borda o jogo esticaria o círculo para os lados; aqui ele fica redondo).
   */
  mostrarAlvo(yaw: number, pitch: number, raio: number, cor?: 'amarelo'): void {
    this.ultimoAlvo = [yaw, pitch, raio, cor];
    const r = this.fy * Math.tan(raio * RAD);
    const s = this.alvo.style;
    s.width = s.height = `${2 * r}px`;
    s.transform = `translate3d(${this.x(yaw) - r}px, ${this.y(pitch) - r}px, 0)`;
    this.alvo.classList.toggle('amarelo', cor === 'amarelo');
    this.alvo.hidden = false;
  }

  /**
   * Efeito de acerto (o mesmo da prévia do pop-up): um anel branco sai do lugar da bola, cresce e some em ~0,35 s.
   * Fica atrás da mira e do próximo alvo e não recebe clique, então não atrapalha a próxima bola.
   */
  efeitoAcerto(): void {
    if (!this.ultimoAlvo || this.alvo.hidden) return;
    const [yaw, pitch, raio] = this.ultimoAlvo;
    const r = this.fy * Math.tan(raio * RAD);
    const s = this.acerto.style;
    s.width = s.height = `${2 * r}px`;
    const pos = `translate3d(${this.x(yaw) - r}px, ${this.y(pitch) - r}px, 0)`;
    this.acerto.getAnimations().forEach((a) => a.cancel());
    this.acerto.animate(
      [
        { transform: `${pos} scale(1)`, opacity: 1 },
        { transform: `${pos} scale(2.4)`, opacity: 0 },
      ],
      { duration: 350, easing: 'ease-out' },
    );
  }

  esconderAlvo(): void {
    this.alvo.hidden = true;
  }

  destruir(): void {
    this.quadro.remove();
  }
}
