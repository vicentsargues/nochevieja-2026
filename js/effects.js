/* =========================================================
   NOCHEVIEJA 2026 → 2027 • VISUAL FX & AUDIO SYNTH
   Ambient Champagne Sparkles + Fireworks + Confetti + Bells
   ========================================================= */

window.NYE_FX = (function () {
  const ambientCanvas = document.getElementById('ambient-canvas');
  const fxCanvas = document.getElementById('fx-canvas');
  const aCtx = ambientCanvas ? ambientCanvas.getContext('2d') : null;
  const fCtx = fxCanvas ? fxCanvas.getContext('2d') : null;

  let width = window.innerWidth;
  let height = window.innerHeight;

  const bubbles = [];
  const particles = [];

  const COLORS = ['#ffe094', '#f6c453', '#ff4d94', '#2ee6d6', '#9b7bff', '#ffffff', '#34d399'];

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    if (ambientCanvas) {
      ambientCanvas.width = width;
      ambientCanvas.height = height;
    }
    if (fxCanvas) {
      fxCanvas.width = width;
      fxCanvas.height = height;
    }
  }

  function initBubbles() {
    bubbles.length = 0;
    const count = Math.min(48, Math.floor(width / 28));
    for (let i = 0; i < count; i++) {
      bubbles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 2.4 + 0.8,
        speedY: Math.random() * 0.45 + 0.15,
        drift: (Math.random() - 0.5) * 0.25,
        alpha: Math.random() * 0.55 + 0.15,
        phase: Math.random() * Math.PI * 2,
        gold: Math.random() > 0.28
      });
    }
  }

  function burst(x, y, count = 56, spread = 7.5) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const velocity = Math.random() * spread + 2.2;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity - 1.2,
        size: Math.random() * 4.5 + 2.2,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        alpha: 1,
        decay: Math.random() * 0.016 + 0.011,
        gravity: 0.09,
        shape: Math.random() > 0.45 ? 'circle' : 'rect',
        rot: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 0.2
      });
    }
  }

  function launchFireworksShow(bursts = 5) {
    for (let i = 0; i < bursts; i++) {
      setTimeout(() => {
        const bx = width * (0.18 + Math.random() * 0.64);
        const by = height * (0.16 + Math.random() * 0.38);
        burst(bx, by, 68, 8.8);
      }, i * 260);
    }
  }

  function confettiPop(originX, originY) {
    burst(originX || width / 2, originY || height * 0.38, 80, 9.5);
  }

  function tick() {
    // 1. Ambient champagne bubbles
    if (aCtx) {
      aCtx.clearRect(0, 0, width, height);
      for (const b of bubbles) {
        b.y -= b.speedY;
        b.phase += 0.02;
        b.x += b.drift + Math.sin(b.phase) * 0.18;

        if (b.y < -10) {
          b.y = height + 10;
          b.x = Math.random() * width;
        }
        if (b.x < -10) b.x = width + 10;
        if (b.x > width + 10) b.x = -10;

        const twinkle = 0.65 + Math.sin(b.phase * 1.8) * 0.35;
        aCtx.beginPath();
        aCtx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        aCtx.fillStyle = b.gold
          ? `rgba(246, 196, 83, ${(b.alpha * twinkle).toFixed(3)})`
          : `rgba(255, 255, 255, ${(b.alpha * twinkle * 0.8).toFixed(3)})`;
        aCtx.fill();
      }
    }

    // 2. Fireworks & confetti particles
    if (fCtx) {
      fCtx.clearRect(0, 0, width, height);
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.vx *= 0.985;
        p.alpha -= p.decay;
        p.rot += p.vRot;

        if (p.alpha <= 0) {
          particles.splice(i, 1);
          continue;
        }

        fCtx.save();
        fCtx.globalAlpha = Math.max(0, p.alpha);
        fCtx.fillStyle = p.color;
        fCtx.translate(p.x, p.y);
        fCtx.rotate(p.rot);
        if (p.shape === 'circle') {
          fCtx.beginPath();
          fCtx.arc(0, 0, p.size * 0.65, 0, Math.PI * 2);
          fCtx.fill();
        } else {
          fCtx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
        }
        fCtx.restore();
      }
    }

    requestAnimationFrame(tick);
  }

  // Synthesized Bell Chime (Puerta del Sol style) via Web Audio API
  let audioCtx = null;
  function playBell(type = 'campanada') {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!audioCtx) audioCtx = new AudioContextClass();
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const now = audioCtx.currentTime;
      const baseFreq = type === 'cuarto' ? 660 : 440;
      const duration = type === 'cuarto' ? 0.9 : 2.1;

      const freqs = type === 'cuarto'
        ? [baseFreq, baseFreq * 1.5, baseFreq * 2.02]
        : [baseFreq, baseFreq * 1.498, baseFreq * 2.0, baseFreq * 2.75];

      freqs.forEach((f, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = idx === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(f, now);

        const peak = (type === 'cuarto' ? 0.12 : 0.18) / (idx + 1);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(peak, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration / (idx * 0.4 + 1));

        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + duration);
      });
    } catch (_) {
      // Ignore audio errors if blocked by browser policy
    }
  }

  window.addEventListener('resize', () => {
    resize();
    initBubbles();
  });

  resize();
  initBubbles();
  requestAnimationFrame(tick);

  return {
    burst,
    launchFireworksShow,
    confettiPop,
    playBell
  };
})();
