const controls = {
  duration: document.querySelector("#durationInput"),
  time: document.querySelector("#timeSlider"),
  x0: document.querySelector("#x0Input"),
  y0: document.querySelector("#y0Input"),
  speed0: document.querySelector("#speed0Input"),
  alpha: document.querySelector("#alphaInput"),
};

const ui = {
  play: document.querySelector("#playButton"),
  reset: document.querySelector("#resetButton"),
  timeReadout: document.querySelector("#timeReadout"),
  thetaReadout: document.querySelector("#thetaReadout"),
  positionReadout: document.querySelector("#positionReadout"),
  omegaReadout: document.querySelector("#omegaReadout"),
  velocityVectorOutput: document.querySelector("#velocityVectorOutput"),
  radiusOutput: document.querySelector("#radiusOutput"),
  plotsPanel: document.querySelector("#plotsPanel"),
  statusMessage: document.querySelector("#statusMessage"),
};

const canvases = {
  motion: document.querySelector("#motionCanvas"),
  x: document.querySelector("#xPlot"),
  y: document.querySelector("#yPlot"),
  theta: document.querySelector("#thetaPlot"),
};

let animationFrame = null;
let lastFrameTime = 0;
let currentTime = 0;
let sampleCache = [];
let plotsVisible = false;

function numberFrom(input) {
  if (input.value.trim() === "") return null;
  const value = Number.parseFloat(input.value);
  return Number.isFinite(value) ? value : null;
}

function fieldError(input, label, options = {}) {
  const value = numberFrom(input);
  if (value === null) return { value, error: `${label} is required.` };
  if (options.positive && value <= 0) return { value, error: `${label} must be greater than 0.` };
  return { value, error: null };
}

function getValidation() {
  const checks = {
    duration: fieldError(controls.duration, "Duration", { positive: true }),
    x0: fieldError(controls.x0, "Initial x"),
    y0: fieldError(controls.y0, "Initial y"),
    speed0: fieldError(controls.speed0, "Initial velocity"),
    alpha: fieldError(controls.alpha, "Angular acceleration"),
  };
  const errors = Object.values(checks)
    .map((check) => check.error)
    .filter(Boolean);

  if (errors.length > 0) return { params: null, errors };

  const duration = checks.duration.value;
  const rawX = checks.x0.value;
  const rawY = checks.y0.value;
  const rawLength = Math.hypot(rawX, rawY);
  if (rawLength <= 0.00001) {
    return { params: null, errors: ["Initial position cannot be (0, 0)."] };
  }

  const radius = rawLength;
  const theta0 = Math.atan2(rawY, rawX);
  const speed0 = checks.speed0.value;
  const alpha = checks.alpha.value;
  const vx0 = -speed0 * Math.sin(theta0);
  const vy0 = speed0 * Math.cos(theta0);
  const omega0 = speed0 / radius;

  return { params: { duration, radius, theta0, omega0, alpha, vx0, vy0 }, errors: [] };
}

function getParams() {
  return getValidation().params;
}

function stateAt(t, params) {
  const theta = params.theta0 + params.omega0 * t + 0.5 * params.alpha * t * t;
  return {
    t,
    theta,
    x: params.radius * Math.cos(theta),
    y: params.radius * Math.sin(theta),
  };
}

function buildSamples(params) {
  const count = Math.max(160, Math.min(900, Math.round(params.duration * 60)));
  return Array.from({ length: count + 1 }, (_, index) => {
    const t = (params.duration * index) / count;
    return stateAt(t, params);
  });
}

function resizeCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.round(rect.width * ratio));
  const height = Math.max(1, Math.round(rect.height * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { ctx, width: rect.width, height: rect.height };
}

function drawAxes(ctx, width, height, padding, labelX = "x", labelY = "y") {
  ctx.strokeStyle = "#d7ded8";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padding, height - padding);
  ctx.lineTo(width - padding, height - padding);
  ctx.moveTo(padding, padding);
  ctx.lineTo(padding, height - padding);
  ctx.stroke();

  ctx.fillStyle = "#607067";
  ctx.font = "12px system-ui, sans-serif";
  ctx.fillText(labelX, width - padding + 6, height - padding + 4);
  ctx.fillText(labelY, padding - 8, padding - 8);
}

function drawMotion(params, samples, activeState) {
  const { ctx, width, height } = resizeCanvas(canvases.motion);
  ctx.clearRect(0, 0, width, height);

  const padding = 44;
  const centerX = width / 2;
  const centerY = height / 2;
  const scale = (Math.min(width, height) - padding * 2) / (params.radius * 2.3);
  const toCanvas = (x, y) => [centerX + x * scale, centerY - y * scale];

  ctx.strokeStyle = "#d7ded8";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padding, centerY);
  ctx.lineTo(width - padding, centerY);
  ctx.moveTo(centerX, padding);
  ctx.lineTo(centerX, height - padding);
  ctx.stroke();

  ctx.fillStyle = "#607067";
  ctx.font = "12px system-ui, sans-serif";
  ctx.fillText("x", width - padding + 7, centerY + 4);
  ctx.fillText("y", centerX - 4, padding - 10);
  ctx.fillText("0", centerX + 6, centerY + 15);

  ctx.strokeStyle = "#b9c5bd";
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.arc(centerX, centerY, params.radius * scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = "#0f7b6c";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  samples.forEach((point, index) => {
    const [x, y] = toCanvas(point.x, point.y);
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  const [px, py] = toCanvas(activeState.x, activeState.y);
  ctx.strokeStyle = "#c56728";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(centerX, centerY);
  ctx.lineTo(px, py);
  ctx.stroke();

  ctx.fillStyle = "#c56728";
  ctx.beginPath();
  ctx.arc(px, py, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#18201c";
  ctx.font = "13px system-ui, sans-serif";
  ctx.fillText(`r = ${params.radius.toFixed(2)}`, centerX + params.radius * scale + 8, centerY - 8);
}

function formatTick(value) {
  if (Math.abs(value) < 0.000001) return "0";
  if (Math.abs(value) >= 100) return value.toFixed(0);
  if (Math.abs(value) >= 10) return value.toFixed(1);
  return value.toFixed(2);
}

function drawPlot(canvas, samples, activeState, valueKey, color, yLabel, bounds = null) {
  const { ctx, width, height } = resizeCanvas(canvas);
  ctx.clearRect(0, 0, width, height);

  const padding = { left: 58, right: 18, top: 18, bottom: 38 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const values = samples.map((sample) => sample[valueKey]);
  let min = bounds ? bounds.min : Math.min(...values);
  let max = bounds ? bounds.max : Math.max(...values);
  min = Math.min(min, 0);
  max = Math.max(max, 0);
  if (Math.abs(max - min) < 0.00001) {
    min -= 1;
    max += 1;
  }

  const duration = samples.at(-1).t || 1;
  const xScale = (t) => padding.left + (t / duration) * plotWidth;
  const yScale = (value) => padding.top + (1 - (value - min) / (max - min)) * plotHeight;
  const axisBottom = height - padding.bottom;
  const zeroY = yScale(0);

  ctx.fillStyle = "#607067";
  ctx.font = "11px system-ui, sans-serif";
  ctx.textBaseline = "middle";
  ctx.textAlign = "right";

  const yTicks = [
    { value: max, label: formatTick(max) },
    { value: 0, label: "0" },
    { value: min, label: formatTick(min) },
  ];

  yTicks.forEach((tick) => {
    const y = yScale(tick.value);
    ctx.strokeStyle = tick.value === 0 ? "rgba(24, 32, 28, 0.55)" : "#e5ebe6";
    ctx.lineWidth = tick.value === 0 ? 1.4 : 1;
    ctx.beginPath();
    ctx.moveTo(padding.left, y);
    ctx.lineTo(width - padding.right, y);
    ctx.stroke();

    ctx.strokeStyle = "#9ca9a1";
    ctx.beginPath();
    ctx.moveTo(padding.left - 5, y);
    ctx.lineTo(padding.left, y);
    ctx.stroke();
    ctx.fillText(tick.label, padding.left - 8, y);
  });

  const xTickCount = Math.max(6, Math.min(10, Math.floor(plotWidth / 72)));
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (let index = 0; index <= xTickCount; index += 1) {
    const t = (duration * index) / xTickCount;
    const x = xScale(t);
    ctx.strokeStyle = index === 0 ? "#9ca9a1" : "#edf2ee";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, padding.top);
    ctx.lineTo(x, axisBottom);
    ctx.stroke();

    ctx.strokeStyle = "#9ca9a1";
    ctx.beginPath();
    ctx.moveTo(x, axisBottom);
    ctx.lineTo(x, axisBottom + 5);
    ctx.stroke();
    ctx.fillText(formatTick(t), x, axisBottom + 9);
  }

  ctx.strokeStyle = "#9ca9a1";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padding.left, padding.top);
  ctx.lineTo(padding.left, axisBottom);
  ctx.lineTo(width - padding.right, axisBottom);
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(yLabel, padding.left + 7, padding.top + 6);
  ctx.textAlign = "right";
  ctx.fillText("t", width - padding.right, axisBottom + 25);

  ctx.strokeStyle = color;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  samples.forEach((sample, index) => {
    const x = xScale(sample.t);
    const y = yScale(sample[valueKey]);
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  const markerX = xScale(activeState.t);
  const markerY = yScale(activeState[valueKey]);
  ctx.strokeStyle = "rgba(24, 32, 28, 0.35)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(markerX, padding.top);
  ctx.lineTo(markerX, height - padding.bottom);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(markerX, markerY, 4.5, 0, Math.PI * 2);
  ctx.fill();
}

function clearPlotCanvases() {
  [canvases.x, canvases.y, canvases.theta].forEach((canvas) => {
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  });
}

function clearCanvas(canvas) {
  const { ctx, width, height } = resizeCanvas(canvas);
  ctx.clearRect(0, 0, width, height);
}

function showStatus(errors) {
  ui.statusMessage.textContent = errors.join(" ");
  ui.statusMessage.hidden = false;
}

function hideStatus() {
  ui.statusMessage.textContent = "";
  ui.statusMessage.hidden = true;
}

function render() {
  const { params } = getValidation();
  if (!params) {
    stopPlayback();
    ui.timeReadout.textContent = "Needs input";
    ui.thetaReadout.textContent = "Needs input";
    ui.positionReadout.textContent = "Needs input";
    ui.omegaReadout.textContent = "omega0 = Needs input";
    ui.velocityVectorOutput.textContent = "v = Needs input";
    ui.radiusOutput.textContent = "r = Needs input";
    ui.plotsPanel.classList.toggle("plots-hidden", !plotsVisible);
    clearCanvas(canvases.motion);
    clearPlotCanvases();
    return;
  }

  controls.time.max = params.duration;
  currentTime = Math.min(Math.max(currentTime, 0), params.duration);
  controls.time.value = currentTime;
  sampleCache = buildSamples(params);
  const activeState = stateAt(currentTime, params);

  ui.timeReadout.textContent = `${currentTime.toFixed(2)} s`;
  ui.thetaReadout.textContent = `${activeState.theta.toFixed(2)} rad`;
  ui.positionReadout.textContent = `(${activeState.x.toFixed(2)}, ${activeState.y.toFixed(2)})`;
  ui.omegaReadout.textContent = `omega0 = ${params.omega0.toFixed(2)} rad/s`;
  ui.velocityVectorOutput.textContent = `v = (${params.vx0.toFixed(2)}, ${params.vy0.toFixed(2)})`;
  ui.radiusOutput.textContent = `r = ${params.radius.toFixed(2)}`;
  ui.plotsPanel.classList.toggle("plots-hidden", !plotsVisible);

  drawMotion(params, sampleCache, activeState);
  if (plotsVisible) {
    const thetaValues = sampleCache.map((sample) => sample.theta);
    const thetaBounds = {
      min: Math.min(...thetaValues, 0),
      max: Math.max(...thetaValues, 0),
    };
    const radiusBounds = { min: -params.radius, max: params.radius };
    drawPlot(canvases.x, sampleCache, activeState, "x", "#0f7b6c", "x", radiusBounds);
    drawPlot(canvases.y, sampleCache, activeState, "y", "#c56728", "y", radiusBounds);
    drawPlot(canvases.theta, sampleCache, activeState, "theta", "#315f92", "theta", thetaBounds);
  } else {
    clearPlotCanvases();
  }
}

function stopPlayback() {
  if (animationFrame) {
    cancelAnimationFrame(animationFrame);
    animationFrame = null;
  }
  ui.play.textContent = "Play";
  lastFrameTime = 0;
}

function step(timestamp) {
  const params = getParams();
  if (!params) {
    stopPlayback();
    return;
  }
  if (!lastFrameTime) lastFrameTime = timestamp;
  const elapsed = (timestamp - lastFrameTime) / 1000;
  lastFrameTime = timestamp;
  currentTime += elapsed;
  if (currentTime >= params.duration) {
    currentTime = params.duration;
    render();
    stopPlayback();
    return;
  }
  render();
  animationFrame = requestAnimationFrame(step);
}

function togglePlayback() {
  if (animationFrame) {
    stopPlayback();
    return;
  }
  const { params, errors } = getValidation();
  if (!params) {
    showStatus(errors);
    plotsVisible = false;
    render();
    return;
  }
  hideStatus();
  if (currentTime >= params.duration) currentTime = 0;
  plotsVisible = true;
  ui.play.textContent = "Pause";
  animationFrame = requestAnimationFrame(step);
}

Object.values(controls).forEach((control) => {
  control.addEventListener("input", () => {
    if (control === controls.time) currentTime = numberFrom(controls.time) ?? 0;
    if (control !== controls.time) hideStatus();
    render();
  });
});

ui.play.addEventListener("click", togglePlayback);
ui.reset.addEventListener("click", () => {
  stopPlayback();
  currentTime = 0;
  plotsVisible = false;
  render();
});

window.addEventListener("resize", render);
render();
