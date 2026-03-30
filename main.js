(() => {
  const c = document.getElementById("honeycomb");
  const ctx = c.getContext("2d");

  let w = c.width = window.innerWidth;
  let h = c.height = window.innerHeight;

  const HR = 28;

  const opts = {
    len: HR,
    count: 800,
    baseTime: 10,
    addedTime: 10,
    dieChance: 0.05,
    spawnChance: 1,
    sparkChance: 0.1,
    sparkDist: 10,
    sparkSize: 2,

    baseLight: 50,
    addedLight: 10,
    shadowToTimePropMult: 6,
    baseLightInputMultiplier: 0.01,
    addedLightInputMultiplier: 0.02,

    cx: w / 2,
    cy: h / 2,
    repaintAlpha: 0.04,
  };

  const baseRad = Math.PI * 2 / 6;

  let tick = 0;
  const lines = [];

  let phase = "fill";
  const FILL_DURATION = 600;
  let phaseTimer = 0;
  let pulseAlpha = { val: 1 };

  // --- Text mask ---
  const maskCanvas = document.createElement("canvas");
  const maskCtx = maskCanvas.getContext("2d");
  let maskData = null;
  let maskPixels = [];

  function buildMask() {
    maskCanvas.width = w;
    maskCanvas.height = h;
    maskCtx.clearRect(0, 0, w, h);

    const padding = w * 0.08;
    let fontSize = Math.floor(h * 0.5);
    maskCtx.font = `900 ${fontSize}px Arial, Helvetica, sans-serif`;
    let metrics = maskCtx.measureText("LOADING");
    while (metrics.width > w - padding * 2 && fontSize > 20) {
      fontSize -= 2;
      maskCtx.font = `900 ${fontSize}px Arial, Helvetica, sans-serif`;
      metrics = maskCtx.measureText("LOADING");
    }

    maskCtx.fillStyle = "#fff";
    maskCtx.textAlign = "center";
    maskCtx.textBaseline = "middle";
    maskCtx.fillText("LOADING", w / 2, h / 2);

    maskData = maskCtx.getImageData(0, 0, w, h).data;

    maskPixels = [];
    const step = 4;
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        if (maskData[(y * w + x) * 4 + 3] > 128) {
          maskPixels.push([x, y]);
        }
      }
    }
  }
  buildMask();

  function isInMask(px, py) {
    const ix = Math.round(px);
    const iy = Math.round(py);
    if (ix < 0 || iy < 0 || ix >= w || iy >= h) return false;
    return maskData[(iy * w + ix) * 4 + 3] > 128;
  }

  function randomMaskPoint() {
    return maskPixels[(Math.random() * maskPixels.length) | 0];
  }

  // --- Line (particle) class ---
  function Line() {
    this.reset();
  }

  Line.prototype.reset = function () {
    const p = randomMaskPoint();
    this.originX = (p[0] - opts.cx) / opts.len;
    this.originY = (p[1] - opts.cy) / opts.len;
    this.x = 0;
    this.y = 0;
    this.addedX = 0;
    this.addedY = 0;
    this.rad = baseRad * ((Math.random() * 6) | 0);
    this.lightInputMultiplier = opts.baseLightInputMultiplier + opts.addedLightInputMultiplier * Math.random();
    this.cumulativeTime = 0;
    this.beginPhase();
  };

  Line.prototype.beginPhase = function () {
    this.x += this.addedX;
    this.y += this.addedY;
    this.time = 0;
    this.targetTime = (opts.baseTime + opts.addedTime * Math.random()) | 0;
    this.rad += baseRad * (Math.random() < 0.5 ? 1 : -1);
    this.addedX = Math.cos(this.rad);
    this.addedY = Math.sin(this.rad);

    const px = opts.cx + (this.originX + this.x) * opts.len;
    const py = opts.cy + (this.originY + this.y) * opts.len;
    if (Math.random() < opts.dieChance || !isInMask(px, py)) {
      this.reset();
    }
  };

  Line.prototype.screenPos = function () {
    const prop = this.time / this.targetTime;
    const wave = Math.sin(prop * Math.PI / 2);
    const x = this.addedX * wave;
    const y = this.addedY * wave;
    return [
      opts.cx + (this.originX + this.x + x) * opts.len,
      opts.cy + (this.originY + this.y + y) * opts.len,
      prop
    ];
  };

  // --- Two layers ---
  // lineCanvas: fading trails (visible moving lines)
  const lineCanvas = document.createElement("canvas");
  const lineCtx = lineCanvas.getContext("2d");
  lineCanvas.width = w;
  lineCanvas.height = h;

  // fillCanvas: permanent accumulation (the glow that stays)
  const fillCanvas = document.createElement("canvas");
  const fillCtx = fillCanvas.getContext("2d");
  fillCanvas.width = w;
  fillCanvas.height = h;

  ctx.fillStyle = "black";
  ctx.fillRect(0, 0, w, h);

  function drawParticle(px, py, prop, line) {
    const light = opts.baseLight + opts.addedLight * Math.sin(line.cumulativeTime * line.lightInputMultiplier);
    const hue = 5 + Math.sin(line.cumulativeTime * 0.005) * 10;
    const color = `hsl(${hue},100%,${light}%)`;
    const dimColor = `hsla(${hue},100%,${light * 0.4}%,0.3)`;

    // Moving line layer — bright core + soft halo (no shadowBlur)
    lineCtx.fillStyle = dimColor;
    lineCtx.fillRect(px - 3, py - 3, 8, 8);
    lineCtx.fillStyle = color;
    lineCtx.fillRect(px, py, 2, 2);

    // Permanent fill layer — only soft glow
    fillCtx.fillStyle = dimColor;
    fillCtx.fillRect(px - 2, py - 2, 6, 6);
    fillCtx.fillStyle = color;
    fillCtx.fillRect(px, py, 2, 2);

    if (Math.random() < opts.sparkChance) {
      const sx = px + Math.random() * opts.sparkDist * (Math.random() < 0.5 ? 1 : -1) - opts.sparkSize / 2;
      const sy = py + Math.random() * opts.sparkDist * (Math.random() < 0.5 ? 1 : -1) - opts.sparkSize / 2;
      if (isInMask(sx, sy)) {
        lineCtx.fillStyle = color;
        lineCtx.fillRect(sx, sy, opts.sparkSize, opts.sparkSize);
        fillCtx.fillStyle = color;
        fillCtx.fillRect(sx, sy, opts.sparkSize, opts.sparkSize);
      }
    }
  }

  // --- FPS counter ---
  let fpsFrames = 0;
  let fpsLast = performance.now();
  let fpsDisplay = 0;

  function drawFps() {
    fpsFrames++;
    const now = performance.now();
    if (now - fpsLast >= 1000) {
      fpsDisplay = fpsFrames;
      fpsFrames = 0;
      fpsLast = now;
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.font = "14px monospace";
    ctx.fillStyle = "#0f0";
    ctx.fillText(`${fpsDisplay} FPS`, 10, 20);
  }

  function loop() {
    window.requestAnimationFrame(loop);
    ++tick;
    ++phaseTimer;

    if (phase === "fill") {
      // Fade the line layer (creates visible moving trails)
      lineCtx.globalCompositeOperation = "source-over";
      lineCtx.shadowBlur = 0;
      lineCtx.fillStyle = `rgba(0,0,0,${opts.repaintAlpha})`;
      lineCtx.fillRect(0, 0, w, h);

      // Both layers use additive blending, no shadowBlur
      lineCtx.globalCompositeOperation = "lighter";
      lineCtx.shadowBlur = 0;
      fillCtx.globalCompositeOperation = "lighter";
      fillCtx.shadowBlur = 0;

      // Spawn & step
      if (lines.length < opts.count && Math.random() < opts.spawnChance) {
        lines.push(new Line());
      }

      for (const line of lines) {
        ++line.time;
        ++line.cumulativeTime;
        if (line.time >= line.targetTime) line.beginPhase();

        const [px, py, prop] = line.screenPos();
        if (!isInMask(px, py)) continue;

        drawParticle(px, py, prop, line);
      }

      // Composite: black + fill (permanent glow) + lines (moving trails)
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(fillCanvas, 0, 0);
      ctx.drawImage(lineCanvas, 0, 0);
      ctx.globalCompositeOperation = "source-over";

      drawFps();

      if (phaseTimer >= FILL_DURATION) {
        phase = "pulse";
        lines.length = 0;
        pulseAlpha = { val: 1 };
        gsap.to(pulseAlpha, {
          val: 0.3,
          duration: 1.5,
          yoyo: true,
          repeat: -1,
          ease: "sine.inOut",
        });
      }

    } else if (phase === "pulse") {
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = pulseAlpha.val;
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(fillCanvas, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";

      drawFps();
    }
  }

  loop();

  window.addEventListener("resize", () => {
    w = c.width = window.innerWidth;
    h = c.height = window.innerHeight;
    lineCanvas.width = w;
    lineCanvas.height = h;
    fillCanvas.width = w;
    fillCanvas.height = h;
    ctx.fillStyle = "black";
    ctx.fillRect(0, 0, w, h);
    opts.cx = w / 2;
    opts.cy = h / 2;
    buildMask();
    phase = "fill";
    phaseTimer = 0;
    lines.length = 0;
  });
})();
