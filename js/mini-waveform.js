// Only run on desktop
if (window.innerWidth > 768) {
  // Create or get waveform container
  const waveformContainer = document.getElementById("mini-waveform") || (() => {
    const div = document.createElement("div");
    div.id = "mini-waveform";
    document.body.appendChild(div);
    return div;
  })();

  const barsCount = 20;
  const bars = [];
  for (let i = 0; i < barsCount; i++) {
    const bar = document.createElement("div");
    bar.classList.add("wave-bar");
    waveformContainer.appendChild(bar);
    bars.push(bar);
  }

  const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  const analyser = audioCtx.createAnalyser();
  // 2048-point FFT = 1024 bins about 21 Hz wide, so the low bars each get their own bins instead of all sharing one 700 Hz-wide bin
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.82;
  const dataArray = new Float32Array(analyser.frequencyBinCount);

  // Log-spaced bands, 40 Hz to 16 kHz. Each bar averages the energy of its own bins.
  const F_MIN = 40, F_MAX = 16000;
  const DB_FLOOR = -92, DB_CEIL = -30;   // level range shown, in dB
  const TILT_DB_PER_OCT = 4.5;           // music falls off with frequency; lift the highs so the display reads like what you hear
  let bandEdges = null;
  function buildBands() {
    const binHz = audioCtx.sampleRate / analyser.fftSize;
    bandEdges = [];
    for (let i = 0; i < barsCount; i++) {
      const lo = F_MIN * Math.pow(F_MAX / F_MIN, i / barsCount);
      const hi = F_MIN * Math.pow(F_MAX / F_MIN, (i + 1) / barsCount);
      const centre = Math.sqrt(lo * hi);
      bandEdges.push({
        a: lo / binHz,
        b: Math.max(hi / binHz, lo / binHz + 1),
        tilt: TILT_DB_PER_OCT * Math.log2(centre / 1000),
      });
    }
  }

  let currentSource = null;
  const connectedPlayers = new WeakSet();

  function attachPlayer(player) {
    // Only attach once per audio element
    if (connectedPlayers.has(player)) return;

    // Resume AudioContext if not running
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }

    try {
      const source = audioCtx.createMediaElementSource(player);
      source.connect(analyser);
      analyser.connect(audioCtx.destination);
      connectedPlayers.add(player);
    } catch (err) {
      console.warn("Waveform attach failed:", err);
    }
  }

const playingAudios = new Set();

// Instead of toggling display, toggle 'show' class
document.addEventListener(
  "play",
  (e) => {
    const player = e.target.closest("audio");
    if (!player) return;
    playingAudios.add(player);

    // Add 'show' class to fade in and slide up
    waveformContainer.classList.add("show");

    attachPlayer(player);
  },
  true
);

document.addEventListener(
  "pause",
  (e) => {
    const player = e.target.closest("audio");
    if (!player) return;
    playingAudios.delete(player);

    // Remove 'show' class if no audios playing
    if (playingAudios.size === 0) {
      waveformContainer.classList.remove("show");
    }
  },
  true
);

document.addEventListener(
  "ended",
  (e) => {
    const player = e.target.closest("audio");
    if (!player) return;
    playingAudios.delete(player);

    if (playingAudios.size === 0) {
      waveformContainer.classList.remove("show");
    }
  },
  true
);


  function animate() {
    requestAnimationFrame(animate);
    if (!bandEdges) buildBands();
    analyser.getFloatFrequencyData(dataArray);

    bars.forEach((bar, i) => {
      const { a, b, tilt } = bandEdges[i];
      // average power (not dB) across the band's bins, with fractional edges so narrow low bands still get a smooth value
      let sum = 0, weight = 0;
      for (let k = Math.floor(a); k < Math.ceil(b) && k < dataArray.length; k++) {
        const w = Math.min(k + 1, b) - Math.max(k, a);
        if (w <= 0) continue;
        sum += w * Math.pow(10, dataArray[k] / 10);
        weight += w;
      }
      const db = weight ? 10 * Math.log10(sum / weight + 1e-12) + tilt : DB_FLOOR;
      const value = Math.min(1, Math.max(0, (db - DB_FLOOR) / (DB_CEIL - DB_FLOOR)));
      bar.style.height = `${Math.max(value, 0.05) * 100}%`;
    });
  }

  animate();
}
