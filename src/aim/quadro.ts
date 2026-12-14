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
import fundoUrl from '../assets/fundo-quadro.jpg';

const RAD = Math.PI / 180;

export class QuadroMira {
  private readonly quadro: HTMLElement;
  private readonly alvo: HTMLElement;
  private readonly mira: HTMLElement;
  private largura = 0;
  private altura = 0;
  private fx = 1;
  private fy = 1;
  /** metade do campo de visão (graus): limites da mira e dos alvos */
  readonly meioH: number;
  readonly meioV: number;

  constructor(
    raiz: HTMLElement,
    private readonly projecao: Projecao,
    private readonly esticado: boolean,
  ) {
    this.meioH = projecao.hfov / 2;
    this.meioV = projecao.vfov / 2;
    this.quadro = document.createElement('div');
    this.quadro.className = 'quadro';
    this.quadro.style.backgroundImage = `linear-gradient(rgb(0 0 0 / 0.28), rgb(0 0 0 / 0.28)), url("${fundoUrl}")`;
    this.quadro.innerHTML = '<div class="quadro-alvo" hidden></div><div class="quadro-mira" aria-hidden="true"></div>';
    raiz.prepend(this.quadro);
    this.alvo = this.quadro.querySelector('.quadro-alvo')!;
    this.mira = this.quadro.querySelector('.quadro-mira')!;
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
    const r = this.fy * Math.tan(raio * RAD);
    const s = this.alvo.style;
    s.width = s.height = `${2 * r}px`;
    s.transform = `translate3d(${this.x(yaw) - r}px, ${this.y(pitch) - r}px, 0)`;
    this.alvo.classList.toggle('amarelo', cor === 'amarelo');
    this.alvo.hidden = false;
  }

  esconderAlvo(): void {
    this.alvo.hidden = true;
  }

  destruir(): void {
    this.quadro.remove();
  }
}
