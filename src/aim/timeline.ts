/**
 * Roteiro do teste: sequência por ALVOS (não por tempo) e posições determinísticas por preset.
 * Mesma seed → mesma sequência de alvos, o que permite comparar rodadas (teste preciso).
 */
import { wrap180 } from '../core/fov';

export const BLOCOS = {
  flick: { raio: 1.5, distMin: 15, distMax: 60, pitchMax: 10 },
  micro: { raio: 0.6, distMin: 2, distMax: 8 },
  tracking: { raio: 1.2, velocidade: 30 },
} as const;

/**
 * Sequência de uma rodada. O tamanho do alvo só muda entre um acerto e o próximo alvo
 * (os primeiros `flicks` são grandes, os `micros` seguintes são pequenos).
 */
export interface Sequencia {
  flicks: number;
  micros: number;
  /** duração da bola amarela (0 = sem bola amarela) */
  trackingMs: number;
  /** aviso com contagem antes da bola amarela */
  preparoMs: number;
}

/**
 * Teste rápido: 20 alvos (13 grandes + 7 pequenos), sem bola amarela.
 * A bola amarela (tracking) saiu dos testes (decisão 67): não entrava no cálculo, variava de 4% a 77% na mesma sensi
 * e era difícil de seguir no navegador. O motor ainda sabe rodá-la (trackingMs > 0), para experimentos.
 */
export const SEQ_COMPLETA: Sequencia = { flicks: 13, micros: 7, trackingMs: 0, preparoMs: 0 };

/**
 * Rodada do teste preciso: 14 alvos (10 + 4), sem bola amarela. O tempo que era da bola virou 4 alvos a mais por
 * rodada: mais pares para comparar as duas sensis de cada etapa (sim: perda 6,5% → 5,1% nos robôs humanos).
 */
export const SEQ_CURTA: Sequencia = { flicks: 10, micros: 4, trackingMs: 0, preparoMs: 0 };

/**
 * Aba "Testar sensi": 30 alvos (20 grandes + 10 pequenos, a proporção do teste rápido), ~30 s. Mais alvos deixam a
 * precisão e a reação mais estáveis entre um teste e outro.
 */
export const SEQ_TESTAR: Sequencia = { flicks: 20, micros: 10, trackingMs: 0, preparoMs: 0 };

/** Frase exata de quando a bola amarela aparece, para o pop-up de instruções (sai dos números da sequência). */
export function quandoAmarela(seq: Sequencia, porRodada: boolean): string {
  const s = (ms: number) => (ms / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const n = seq.flicks + seq.micros;
  const onde = porRodada ? `Em toda rodada, logo depois da ${n}ª bola vermelha` : `Logo depois da ${n}ª bola vermelha`;
  return `${onde}, ela aparece parada e uma contagem de ${s(seq.preparoMs)} s mostra quando vai começar a andar. Ela anda por ${s(seq.trackingMs)} s.`;
}

/** Alvo não acertado em 4 s é pulado (conta como não acertado), para o teste nunca travar. */
export const TIMEOUT_ALVO_MS = 4_000;

/** Tipo do próximo alvo depois de `concluidos` alvos (acertados ou pulados); null = acabaram os alvos. */
export function proximoTipo(concluidos: number, seq: Sequencia): 'flick' | 'micro' | null {
  if (concluidos < seq.flicks) return 'flick';
  if (concluidos < seq.flicks + seq.micros) return 'micro';
  return null;
}

/** Limite de pitch absoluto dos alvos para não exigir olhar muito para cima/baixo. */
const PITCH_ABS_MAX = 20;

/** Gerador aleatório mulberry32: pequeno, rápido e determinístico (a mesma semente dá as mesmas bolas). */
export function criarRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function entre(rng: () => number, min: number, max: number): number {
  return min + (max - min) * rng();
}

/**
 * Presets de treino: cada um tem um roteiro fixo (seed própria) e um estilo de flick.
 * O mesmo preset nunca é usado duas vezes seguidas (ver sortearPreset).
 */
export interface PresetTreino {
  id: number;
  nome: string;
  seed: number;
  /** desvio vertical máximo dos flicks (graus) */
  pitchMax: number;
  /** fatia da faixa de distância usada pelos flicks (0 = mais perto, 1 = mais longe) */
  faixa: readonly [number, number];
}

export const PRESETS: readonly PresetTreino[] = [
  { id: 1, nome: 'Horizontal', seed: 1101, pitchMax: 2, faixa: [0, 1] },
  { id: 2, nome: 'Diagonais', seed: 2203, pitchMax: 12, faixa: [0, 1] },
  { id: 3, nome: 'Longe', seed: 3307, pitchMax: 6, faixa: [0.4, 1] },
  { id: 4, nome: 'Perto', seed: 4409, pitchMax: 6, faixa: [0, 0.6] },
  { id: 5, nome: 'Misto', seed: 5501, pitchMax: 8, faixa: [0, 1] },
];

/** Escolhe um preset aleatório diferente do anterior. */
export function sortearPreset(anteriorId: number | null, aleatorio: () => number = Math.random): PresetTreino {
  const opcoes = PRESETS.filter((p) => p.id !== anteriorId);
  return opcoes[Math.min(opcoes.length - 1, Math.floor(aleatorio() * opcoes.length))]!;
}

export interface PosicaoAlvo {
  yaw: number;
  pitch: number;
  raio: number;
}

export class Roteiro {
  private rng: () => number;
  private ladoFlick = 1;

  /**
   * @param seed semente do roteiro
   * @param meioHfov metade do FOV horizontal renderizado (os flicks ficam sempre visíveis)
   */
  /** maior |yaw| que um alvo pode ter: o alvo fica dentro do quadro com folga para overshoot */
  private readonly limYaw: number;

  constructor(
    seed: number,
    private readonly meioHfov: number,
    private readonly preset: PresetTreino = PRESETS[4]!,
  ) {
    this.rng = criarRng(seed);
    // folga de 25% até a borda: se o jogador passar do alvo, a mira ainda tem espaço para mostrar o overshoot
    // (a mira para na borda do quadro e cortaria a medida)
    this.limYaw = meioHfov * 0.75;
  }

  /**
   * Próximo alvo de flick: distância 15°–60° (limitada ao que cabe no quadro), lado alternado quando possível.
   * O alvo sempre fica dentro do quadro: se o lado da vez não cabe, usa o outro.
   */
  proximoFlick(mYaw: number, mPitch: number): PosicaoAlvo {
    const b = BLOCOS.flick;
    const distMax = Math.max(b.distMin + 5, Math.min(b.distMax, this.meioHfov - 4));
    const [f0, f1] = this.preset.faixa;
    const dist = entre(this.rng, b.distMin + (distMax - b.distMin) * f0, b.distMin + (distMax - b.distMin) * f1);
    const dPitch = entre(this.rng, -1, 1) * Math.min(this.preset.pitchMax, dist * 0.3);
    let dYaw = Math.sqrt(Math.max(0, dist * dist - dPitch * dPitch));
    // espaço livre até a borda de cada lado
    const espaco = (l: number): number => this.limYaw - l * mYaw;
    let lado = this.ladoFlick;
    if (espaco(lado) < dYaw && espaco(-lado) >= dYaw) lado = -lado;
    else if (espaco(lado) < dYaw && espaco(-lado) > espaco(lado)) lado = -lado;
    // nenhum lado comporta a distância sorteada: usa a maior que cabe
    dYaw = Math.min(dYaw, espaco(lado));
    this.ladoFlick = -lado;
    return { yaw: wrap180(mYaw + lado * dYaw), pitch: limitarPitch(mPitch + dPitch), raio: b.raio };
  }

  /** Próximo alvo de micro-ajuste: 2°–8° em qualquer direção. */
  proximoMicro(mYaw: number, mPitch: number): PosicaoAlvo {
    const b = BLOCOS.micro;
    const dist = entre(this.rng, b.distMin, b.distMax);
    const ang = entre(this.rng, 0, Math.PI * 2);
    let dYaw = dist * Math.cos(ang);
    // espelha para dentro se sair do quadro
    if (Math.abs(mYaw + dYaw) > this.limYaw) dYaw = -dYaw;
    return {
      yaw: wrap180(Math.max(-this.limYaw, Math.min(this.limYaw, mYaw + dYaw))),
      pitch: limitarPitch(mPitch + dist * Math.sin(ang)),
      raio: b.raio,
    };
  }

  /** Cria a trajetória do alvo de tracking (strafe horizontal; 2–3 viradas em 4 s, 1 virada em blocos curtos). */
  /** @param yaw0 yaw inicial; null = posição automática que mantém o trajeto dentro do quadro */
  trajetoriaTracking(
    yaw0: number | null,
    pitch0: number,
    dur = 4_000,
  ): TrajetoriaTracking {
    const sorteio = this.rng();
    const nViradas = dur < 3_500 ? 1 : sorteio < 0.5 ? 2 : 3;
    const viradas: number[] = [];
    const fatia = dur / (nViradas + 1);
    for (let i = 1; i <= nViradas; i++) {
      viradas.push(fatia * i + entre(this.rng, -fatia * 0.25, fatia * 0.25));
    }
    const dir0 = this.rng() < 0.5 ? -1 : 1;
    // começa um pouco para o lado oposto ao da primeira corrida, para o trajeto caber no quadro
    const inicio = Math.max(-this.limYaw + 20, Math.min(this.limYaw - 20, yaw0 === null ? -dir0 * 20 : yaw0));
    return new TrajetoriaTracking(inicio, limitarPitch(pitch0), BLOCOS.tracking.velocidade, dir0, viradas);
  }
}

function limitarPitch(p: number): number {
  return Math.max(-PITCH_ABS_MAX, Math.min(PITCH_ABS_MAX, p));
}

export class TrajetoriaTracking {
  constructor(
    readonly yaw0: number,
    readonly pitch: number,
    readonly velocidade: number,
    readonly dir0: number,
    /** Tempos (ms, relativos ao início do bloco) em que o alvo inverte a direção. */
    readonly viradas: readonly number[],
  ) {}

  /** Posição e velocidade no tempo local `t` (ms desde o início do bloco). */
  em(t: number): { yaw: number; pitch: number; velYaw: number; tUltimaVirada: number } {
    let yaw = this.yaw0;
    let dir = this.dir0;
    let tAnt = 0;
    let tUltima = 0;
    for (const v of this.viradas) {
      if (t <= v) break;
      yaw += dir * this.velocidade * ((v - tAnt) / 1000);
      dir = -dir;
      tAnt = v;
      tUltima = v;
    }
    yaw += dir * this.velocidade * ((Math.max(t, tAnt) - tAnt) / 1000);
    return { yaw: wrap180(yaw), pitch: this.pitch, velYaw: dir * this.velocidade, tUltimaVirada: tUltima };
  }
}
