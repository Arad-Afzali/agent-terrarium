  // ---------- sound: browsers only allow it after a tap ----------
  function canPlay() { return soundOn && audio && settings.sound === "on" && !isNight(); }
  function tone(f0, f1, at, dur, type, vol) {
    const t = audio.currentTime + at;
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  function boop(force) {
    if (!audio || (!force && !canPlay())) return;
    tone(520, 780, 0, 0.12, "sine", 0.22);
    tone(780, 620, 0.11, 0.18, "sine", 0.18);
  }
  function knockSound(force) {
    if (!audio || (!force && !canPlay())) return;
    [0, 0.17].forEach((at) => {
      tone(190, 70, at, 0.11, "triangle", 0.5);
      tone(900, 300, at, 0.03, "square", 0.05);
    });
  }
  function cheerSound() {
    if (!canPlay()) return;
    [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.09, 0.2, "sine", 0.14));
  }
  function unlockSound() {
    if (soundOn) return;
    try {
      if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
      audio.resume();
      soundOn = true;
      if (settings.sound === "on" && !isNight()) boop(true);   // so you hear that it works
    } catch (e) {}
    render();
  }
