/**
 * Cena 3D do teste: câmera em primeira pessoa (só rotação), sala com grade e alvos esféricos.
 * Convenção: yaw positivo = direita, pitch positivo = cima, em graus.
 */
import * as THREE from 'three';
import type { Projecao } from '../core/fov';

const RAD = Math.PI / 180;
/** Distância dos alvos até a câmera (unidades da cena). */
const DIST_ALVO = 20;

/** Vetor de direção a partir de yaw/pitch. */
export function direcao(yaw: number, pitch: number): THREE.Vector3 {
  const y = yaw * RAD;
  const p = pitch * RAD;
  return new THREE.Vector3(Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p));
}

export class CenaMira {
  readonly renderer: THREE.WebGLRenderer;
  private readonly cena = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly alvo: THREE.Mesh;
  private readonly matAlvo: THREE.MeshBasicMaterial;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly projecao: Projecao,
    private readonly modoEsticado: boolean,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.camera = new THREE.PerspectiveCamera(projecao.vfov, projecao.proporcaoRender, 0.1, 500);
    this.camera.rotation.order = 'YXZ';
    this.cena.background = new THREE.Color('#1b222c');
    this.montarSala();

    this.matAlvo = new THREE.MeshBasicMaterial({ color: '#ff5a4e' });
    this.alvo = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), this.matAlvo);
    this.alvo.visible = false;
    this.cena.add(this.alvo);

    this.ajustarTamanho();
  }

  private montarSala(): void {
    // sala cúbica vista por dentro com textura de grade — referência visual para a rotação
    const tam = 512;
    const c = document.createElement('canvas');
    c.width = c.height = tam;
    const g = c.getContext('2d')!;
    g.fillStyle = '#222a35';
    g.fillRect(0, 0, tam, tam);
    g.strokeStyle = '#3a4656';
    g.lineWidth = 2;
    for (let i = 0; i <= 8; i++) {
      const p = (i * tam) / 8;
      g.beginPath();
      g.moveTo(p, 0);
      g.lineTo(p, tam);
      g.moveTo(0, p);
      g.lineTo(tam, p);
      g.stroke();
    }
    g.strokeStyle = '#4b5a6e';
    g.lineWidth = 4;
    g.strokeRect(0, 0, tam, tam);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 2);
    tex.anisotropy = 8;
    tex.colorSpace = THREE.SRGBColorSpace;
    const sala = new THREE.Mesh(
      new THREE.BoxGeometry(120, 60, 120),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide }),
    );
    this.cena.add(sala);

    // faixa no horizonte para dar noção de nível
    const faixa = new THREE.Mesh(
      new THREE.CylinderGeometry(59, 59, 0.15, 96, 1, true),
      new THREE.MeshBasicMaterial({ color: '#3b4a5c', side: THREE.BackSide }),
    );
    this.cena.add(faixa);
  }

  /** Dimensiona o canvas: esticado ocupa a janela toda; nativo/bordas mantém a proporção com barras. */
  ajustarTamanho(): void {
    const W = window.innerWidth;
    const H = window.innerHeight;
    let cssW = W;
    let cssH = H;
    if (!this.modoEsticado) {
      const pr = this.projecao.proporcaoRender;
      if (W / H > pr) cssW = Math.round(H * pr);
      else cssH = Math.round(W / pr);
    }
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    // resolução interna sempre na proporção da renderização (no esticado, o CSS distorce)
    const internoH = cssH;
    const internoW = Math.round(internoH * this.projecao.proporcaoRender);
    this.renderer.setSize(internoW, internoH, false);
    this.camera.aspect = this.projecao.proporcaoRender;
    this.camera.updateProjectionMatrix();
  }

  mostrarAlvo(yaw: number, pitch: number, raio: number, cor = '#ff5a4e'): void {
    const d = direcao(yaw, pitch).multiplyScalar(DIST_ALVO);
    this.alvo.position.copy(d);
    // raio angular r ⇒ esfera de raio R = d·sen(r)
    const R = DIST_ALVO * Math.sin(raio * RAD);
    this.alvo.scale.setScalar(R);
    this.matAlvo.color.set(cor);
    this.alvo.visible = true;
  }

  esconderAlvo(): void {
    this.alvo.visible = false;
  }

  render(yaw: number, pitch: number): void {
    this.camera.rotation.y = -yaw * RAD;
    this.camera.rotation.x = pitch * RAD;
    this.renderer.render(this.cena, this.camera);
  }

  destruir(): void {
    this.renderer.dispose();
  }
}
