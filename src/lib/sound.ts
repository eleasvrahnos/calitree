let ctx: AudioContext | null = null;

/** A short beep (and a buzz on phones that support it) when a timer ends or a hold reaches its target. */
export function beep(enabled: boolean, times = 1) {
  navigator.vibrate?.(times > 1 ? [120, 80, 120] : 150);
  if (!enabled) return;
  try {
    ctx ??= new AudioContext();
    for (let i = 0; i < times; i++) {
      const start = ctx.currentTime + i * 0.22;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.2);
    }
  } catch {
    /* audio not available */
  }
}

/** Browsers only allow sound after a tap, so unlock audio on the first one. */
export function unlockAudio() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    /* audio not available */
  }
}
