/**
 * Som curto de acerto, gerado na hora com Web Audio (sem arquivo de áudio).
 * O AudioContext só é criado no primeiro acerto, que sempre vem de um clique (exigência dos navegadores).
 */
let ctx: AudioContext | null = null;

export function tocarAcerto(): void {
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
