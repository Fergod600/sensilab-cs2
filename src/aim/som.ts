/**
 * Som curto de acerto, gerado na hora com Web Audio (sem arquivo de áudio).
 * O AudioContext só é criado no primeiro acerto, que sempre vem de um clique (exigência dos navegadores).
 * A preferência liga/desliga fica salva no navegador.
 */
const CHAVE = 'sensilab:som:v1';
let ctx: AudioContext | null = null;
let ligado = lerPreferencia();

function lerPreferencia(): boolean {
  try {
    return localStorage.getItem(CHAVE) !== 'off';
  } catch {
    return true;
  }
}

export function somLigado(): boolean {
  return ligado;
}

export function definirSom(v: boolean): void {
  ligado = v;
  try {
    localStorage.setItem(CHAVE, v ? 'on' : 'off');
  } catch {
    /* armazenamento indisponível: vale só nesta visita */
  }
}

export function tocarAcerto(): void {
  if (!ligado) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const ganho = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.exponentialRampToValueAtTime(1320, t + 0.05);
    ganho.gain.setValueAtTime(0.0001, t);
    ganho.gain.exponentialRampToValueAtTime(0.18, t + 0.005);
    ganho.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    osc.connect(ganho).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.1);
  } catch {
    /* sem áudio disponível: o teste continua sem som */
  }
}

/** Som curto e grave de clique fora da bola: avisa na hora, sem assustar. */
export function tocarErro(): void {
  if (!ligado) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const ganho = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(150, t + 0.06);
    ganho.gain.setValueAtTime(0.0001, t);
    ganho.gain.exponentialRampToValueAtTime(0.06, t + 0.005);
    ganho.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    osc.connect(ganho).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.09);
  } catch {
    /* sem áudio disponível: o teste continua sem som */
  }
}
