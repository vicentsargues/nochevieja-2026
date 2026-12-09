/* =========================================================
   NOCHEVIEJA 2026 → 2027 • INTERACTIVE CHAOS ROULETTE
   ========================================================= */

window.NYE_ROULETTE = (function () {
  const SLICE_COLORS = [
    '#2c1f52', '#421b4f', '#1c3552', '#473119', '#261f47', '#4a1c3f',
    '#193d47', '#3b2459', '#362e1c', '#451c4d', '#1e3a42', '#3d2238'
  ];

  let canvas = null;
  let ctx = null;
  let items = [];
  let currentAngle = 0;
  let spinning = false;

  function draw() {
    if (!ctx || !canvas || !items.length) return;
    const size = canvas.width;
    const cx = size / 2;
    const cy = size / 2;
    const radius = cx - 8;
    const arc = (Math.PI * 2) / items.length;

    ctx.clearRect(0, 0, size, size);

    // Outer metallic ring
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 5, 0, Math.PI * 2);
    ctx.fillStyle = '#f6c453';
    ctx.fill();

    const fontSize = items.length > 10 ? 11.5 : 13;
    const maxChars = items.length > 10 ? 20 : 22;

    items.forEach((label, i) => {
      const start = currentAngle + i * arc;
      const end = start + arc;

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, start, end);
      ctx.closePath();
      ctx.fillStyle = SLICE_COLORS[i % SLICE_COLORS.length];
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = 'rgba(246, 196, 83, 0.45)';
      ctx.stroke();

      // Label along slice
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(start + arc / 2);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#fbf8f1';
      ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
      const shortText = label.length > maxChars ? label.slice(0, maxChars - 1) + '…' : label;
      ctx.fillText(shortText, radius - 12, 4);
      ctx.restore();
    });

    // Center golden medallion
    ctx.beginPath();
    ctx.arc(cx, cy, 34, 0, Math.PI * 2);
    const grad = ctx.createRadialGradient(cx - 6, cy - 6, 4, cx, cy, 34);
    grad.addColorStop(0, '#fff4d6');
    grad.addColorStop(0.55, '#f6c453');
    grad.addColorStop(1, '#b87d1a');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0d0b1a';
    ctx.stroke();

    ctx.fillStyle = '#161005';
    ctx.font = '800 13px "Syne", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CAOS', cx, cy + 1);
  }

  function init(canvasEl, challengeList) {
    canvas = canvasEl;
    ctx = canvas ? canvas.getContext('2d') : null;
    items = challengeList.slice();
    draw();
  }

  function setItems(challengeList) {
    items = challengeList.slice();
    draw();
  }

  function spin(onComplete) {
    if (spinning || !items.length) return;
    spinning = true;

    const totalSpins = 5 + Math.random() * 4;
    const extraAngle = Math.random() * Math.PI * 2;
    const startAngle = currentAngle;
    const targetAngle = startAngle + totalSpins * Math.PI * 2 + extraAngle;
    const duration = 3800;
    const startTime = performance.now();

    function easeOutCubic(t) {
      return 1 - Math.pow(1 - t, 3);
    }

    function animate(now) {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      currentAngle = startAngle + (targetAngle - startAngle) * easeOutCubic(progress);
      draw();

      if (progress < 1) {
        requestAnimationFrame(animate);
      } else {
        spinning = false;
        const arc = (Math.PI * 2) / items.length;
        const normalized = (((-Math.PI / 2 - currentAngle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const index = Math.floor(normalized / arc) % items.length;
        if (onComplete) onComplete(items[index], index);
      }
    }

    requestAnimationFrame(animate);
  }

  return { init, setItems, spin, draw };
})();
