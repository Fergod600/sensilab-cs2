/**
 * Só em desenvolvimento: um robô que joga as rodadas, para testar o fluxo inteiro no painel do app (lá o navegador
 * não deixa prender o mouse). Ligado com `?robo` no endereço: `?robo=humano` (padrão, ritmo de pessoa) ou
 * `?robo=rapido` (quase sem esperas). Esc durante a rodada faz o papel de soltar o mouse.
 *
 * O robô lê onde está o alvo e leva a mira até ele numa curva suave (mínimo-jerk), com um pouco de erro no fim; às
 * vezes clica fora e corrige. Passa pelos mesmos caminhos de movimento e clique de uma pessoa (`RodadaMira`).
 */
import type { ApiRobo, PilotoRobo } from '../aim/session';

interface Ritmo {
  /** espera antes do clique que começa a rodada (ms) */
  clicarAposMs: number;
  reacaoMs: number;
  /** tempo do movimento: base + por bit de dificuldade (lei de Fitts) */
  movBaseMs: number;
  movPorBitMs: number;
  /** erro do ponto final, em raios do alvo (desvio) */
  erroRaios: number;
  /** chance de clicar mesmo com a mira fora do alvo */
  chanceClicarFora: number;
}

const RITMOS: Record<string, Ritmo> = {
  humano: { clicarAposMs: 900, reacaoMs: 230, movBaseMs: 140, movPorBitMs: 110, erroRaios: 0.55, chanceClicarFora: 0.25 },
  rapido: { clicarAposMs: 150, reacaoMs: 20, movBaseMs: 30, movPorBitMs: 12, erroRaios: 0.4, chanceClicarFora: 0.2 },
};

export function ligarRobo(modo: string): void {
  const ritmo = RITMOS[modo] ?? RITMOS.humano!;
  (globalThis as { __pilotoRobo?: PilotoRobo }).__pilotoRobo = { clicarAposMs: ritmo.clicarAposMs, jogar: (api) => jogar(api, ritmo) };
  console.info(`[robô] ligado (${RITMOS[modo] ? modo : 'humano'}): ele joga as rodadas sozinho. Esc cancela a rodada.`);
}

function gauss(): number {
  return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
}

function minJerk(u: number): number {
  return u * u * u * (10 - 15 * u + 6 * u * u);
}

interface Plano {
  deYaw: number;
  dePitch: number;
  paraYaw: number;
  paraPitch: number;
  t0: number;
  dur: number;
}

function jogar(api: ApiRobo, r: Ritmo): () => void {
  let alvoId = -1;
  let tAlvo = 0;
  let tentativas = 0;
  let plano: Plano | null = null;

  const planejar = (agora: number, erroRaios: number): Plano => {
    const e = api.estado();
    const a = e.alvo!;
    const ang = Math.random() * 2 * Math.PI;
    const erro = Math.abs(gauss()) * erroRaios * a.raio;
    const paraYaw = a.yaw + Math.cos(ang) * erro;
    const paraPitch = a.pitch + Math.sin(ang) * erro;
    const d = Math.hypot(paraYaw - e.yaw, paraPitch - e.pitch);
    const bits = Math.log2(d / (2 * a.raio) + 1);
    return { deYaw: e.yaw, dePitch: e.pitch, paraYaw, paraPitch, t0: agora, dur: r.movBaseMs + r.movPorBitMs * bits };
  };

  const passo = (): void => {
    const e = api.estado();
    const agora = performance.now();
    if (e.fase !== 'alvos' || !e.alvo) {
      plano = null;
      return;
    }
    if (e.alvo.id !== alvoId) {
      alvoId = e.alvo.id;
      tAlvo = agora;
      tentativas = 0;
      plano = null;
    }
    if (agora - tAlvo < r.reacaoMs) return;
    plano ??= planejar(agora, r.erroRaios);
    const u = Math.min(1, Math.max(0, (agora - plano.t0) / plano.dur));
    const s = minJerk(u);
    const yaw = plano.deYaw + (plano.paraYaw - plano.deYaw) * s;
    const pitch = plano.dePitch + (plano.paraPitch - plano.dePitch) * s;
    // graus → counts (o eixo vertical do mouse é invertido em relação ao pitch)
    api.mover((yaw - e.yaw) / e.degX, -(pitch - e.pitch) / e.degY);
    if (u < 1) return;
    const fim = api.estado();
    const a = fim.alvo!;
    const dentro = Math.hypot(a.yaw - fim.yaw, a.pitch - fim.pitch) <= a.raio;
    tentativas++;
    if (dentro || Math.random() < r.chanceClicarFora) api.clicar();
    // errou ou parou fora: corrige com um movimento curto, cada vez mais certeiro
    if (!dentro) plano = planejar(agora + 60, tentativas >= 2 ? 0 : r.erroRaios * 0.5);
  };

  const id = window.setInterval(passo, 8);
  return () => clearInterval(id);
}
