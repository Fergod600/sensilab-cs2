import type { AlvoRegistro, Amostra } from '../src/aim/types';

/** Fase de movimento: ir até `ate` × D em `dur` ms (perfil mínimo-jerk), depois parar `pausa` ms. */
export interface Fase {
  ate: number;
  dur: number;
  pausa: number;
}

/** Perfil de posição mínimo-jerk (0→1). */
function minJerk(s: number): number {
  return 10 * s ** 3 - 15 * s ** 4 + 6 * s ** 5;
}

/** Gera um alvo sintético no eixo yaw a partir de uma sequência de submovimentos. */
export function alvoSintetico(
  D: number,
  r: number,
  fases: Fase[],
  opts: { id?: number; dt?: number; ruido?: number; tipo?: 'flick' | 'micro' } = {},
): AlvoRegistro {
  const dt = opts.dt ?? 2;
  const amostras: Amostra[] = [{ t: 0, yaw: 0, pitch: 0 }];
  let t = 0;
  let pos = 0;
  let seed = 7;
  const rnd = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647 - 0.5;
  };
  for (const f of fases) {
    const alvo = f.ate * D;
    const de = pos;
    for (let k = 1; k * dt <= f.dur; k++) {
      t += dt;
      const p = de + (alvo - de) * minJerk((k * dt) / f.dur);
      amostras.push({ t, yaw: p + (opts.ruido ? rnd() * opts.ruido : 0), pitch: 0 });
    }
    pos = alvo;
    for (let k = 1; k * dt <= f.pausa; k++) {
      t += dt;
      amostras.push({ t, yaw: pos + (opts.ruido ? rnd() * opts.ruido : 0), pitch: 0 });
    }
  }
  return {
    id: opts.id ?? 0,
    tipo: opts.tipo ?? 'flick',
    yaw: D,
    pitch: 0,
    raio: r,
    tInicio: 0,
    tAcerto: t,
    amostras,
    cliquesErrados: 0,
  };
}
