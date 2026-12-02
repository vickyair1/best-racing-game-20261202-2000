// audio.js — every sound is synthesised with WebAudio, no audio files: an engine whose
// pitch tracks the revs, tyre squeal while drifting, scrape and pad blips, countdown
// beeps and a finish jingle. Audio starts on the first user gesture, as browsers ask,
// and M mutes it. The game is fully playable silent — the visuals carry the feedback.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let skidGain = null;
  let muted = false;
  let lastLight = -1;

  function ensure() {
    if (ctx) return true;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return false;
    }
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    // Engine: two detuned saws through a lowpass, pitch follows speed.
    engineOsc = ctx.createOscillator();
    engineOsc.type = "sawtooth";
    const engineOsc2 = ctx.createOscillator();
    engineOsc2.type = "square";
    engineOsc2.detune.value = -1205;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 900;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(filter);
    engineOsc2.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
    engineOsc2.start();
    engineOsc._pair = engineOsc2;
    engineOsc._filter = filter;
    // Skid: looped noise through a bandpass, gain follows the slide.
    const len = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 1100;
    band.Q.value = 1.4;
    skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    noise.connect(band);
    band.connect(skidGain);
    skidGain.connect(master);
    noise.start();
    return true;
  }

  function blip(freq, dur, type = "sine", vol = 0.25, when = 0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  return {
    unlock() {
      if (ensure() && ctx.state === "suspended") ctx.resume();
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    get muted() {
      return muted;
    },
    // Called every frame with the player's state; cheap no-ops until audio exists.
    update(car, race) {
      if (!ctx || muted) return;
      const racing = race.phase === "racing";
      const revs = Math.min(1, Math.abs(car.speed) / car.spec.topSpeed);
      const freq = 55 + revs * 210 + (car.boosting ? 40 : 0);
      engineOsc.frequency.setTargetAtTime(freq, ctx.currentTime, 0.05);
      engineOsc._pair.frequency.setTargetAtTime(freq, ctx.currentTime, 0.05);
      engineOsc._filter.frequency.setTargetAtTime(500 + revs * 1600, ctx.currentTime, 0.08);
      engineGain.gain.setTargetAtTime(racing ? 0.05 + revs * 0.06 : 0, ctx.currentTime, 0.09);
      skidGain.gain.setTargetAtTime(car.drifting || car.skidTimer > 0 ? 0.11 : 0, ctx.currentTime, 0.05);
      if (race.phase === "countdown") {
        const light = Math.floor(3.4 - race.countdown);
        if (light !== lastLight && light >= 0 && light < 3) {
          lastLight = light;
          blip(440, 0.16, "square", 0.16);
        }
      }
    },
    event(event) {
      if (!ctx || muted) return;
      if (event.type === "go") blip(880, 0.4, "square", 0.2);
      else if (event.type === "scrape") blip(160, 0.09, "sawtooth", 0.12);
      else if (event.type === "pad") {
        blip(660, 0.12, "sine", 0.2);
        blip(990, 0.16, "sine", 0.18, 0.06);
      } else if (event.type === "lap") {
        blip(587, 0.12, "triangle", 0.18);
        blip(880, 0.18, "triangle", 0.16, 0.09);
      } else if (event.type === "finish" && event.car.driver.isPlayer) {
        [523, 659, 784, 1047].forEach((f, i) => blip(f, 0.3, "triangle", 0.22, i * 0.13));
      } else if (event.type === "drift-release") blip(330, 0.14, "sawtooth", 0.1);
    },
  };
}
