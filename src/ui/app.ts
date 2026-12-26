/**
 * Interactive view for the telemetry analyzer. A synthetic workload is generated
 * from the controls, then shown as a rate chart (raw signal, smoothed overlay,
 * threshold line and highlighted saturation windows) and a cumulative-total chart,
 * with the key statistics and the detected windows listed alongside.
 */
import { Random } from "../math/random";
import { Series } from "../core/types";
import { generateWorkload, randomBursts } from "../core/generator";
import { cumulative, integrate, averageRate } from "../core/accumulate";
import { ewma, medianFilter, movingAverage } from "../core/smoothing";
import { max as seriesMax, percentile } from "../core/stats";
import { detectSaturation, SaturationWindow } from "../core/saturation";

const DURATION = 600;
const STEP = 2;

const TEAL = "#34d3b4";
const AMBER = "#f2b45b";

interface Controls {
  baseline: number;
  diurnal: number;
  noise: number;
  bursts: number;
  threshold: number;
  smoothing: "none" | "moving" | "ewma" | "median";
  strength: number;
}

export function mountApp(root: HTMLElement): void {
  root.innerHTML = SHELL;

  const el = <T extends HTMLElement>(id: string) => root.querySelector<T>(id)!;
  const baseline = el<HTMLInputElement>("#baseline");
  const diurnal = el<HTMLInputElement>("#diurnal");
  const noise = el<HTMLInputElement>("#noise");
  const bursts = el<HTMLInputElement>("#bursts");
  const threshold = el<HTMLInputElement>("#threshold");
  const smoothing = el<HTMLSelectElement>("#smoothing");
  const strength = el<HTMLInputElement>("#strength");
  const regen = el<HTMLButtonElement>("#regen");

  const rateCanvas = el<HTMLCanvasElement>("#rate");
  const cumCanvas = el<HTMLCanvasElement>("#cum");
  const metrics = el<HTMLDivElement>("#metrics");
  const windowsBox = el<HTMLDivElement>("#windows");

  const rctx = setupCanvas(rateCanvas, 820, 320);
  const cctx = setupCanvas(cumCanvas, 820, 220);

  let seed = 20260101;

  function read(): Controls {
    return {
      baseline: Number(baseline.value),
      diurnal: Number(diurnal.value),
      noise: Number(noise.value),
      bursts: Number(bursts.value),
      threshold: Number(threshold.value),
      smoothing: smoothing.value as Controls["smoothing"],
      strength: Number(strength.value),
    };
  }

  function buildSeries(c: Controls): Series {
    const rng = new Random(seed);
    const burstList = randomBursts(c.bursts, DURATION, rng, [c.baseline * 1.5, c.baseline * 4]);
    return generateWorkload(
      {
        duration: DURATION,
        step: STEP,
        baseline: c.baseline,
        diurnalAmplitude: c.diurnal,
        diurnalPeriod: DURATION,
        noise: c.noise,
        bursts: burstList,
      },
      rng,
    );
  }

  function smooth(series: Series, c: Controls): Series {
    const k = Math.max(1, Math.round(c.strength));
    switch (c.smoothing) {
      case "moving":
        return movingAverage(series, 2 * k + 1);
      case "median":
        return medianFilter(series, 2 * k + 1);
      case "ewma":
        return ewma(series, 1 / (k + 1));
      default:
        return series;
    }
  }

  function render(): void {
    const c = read();
    syncLabels(c);
    const raw = buildSeries(c);
    const smoothed = smooth(raw, c);
    const analysed = c.smoothing === "none" ? raw : smoothed;
    const windows = detectSaturation(analysed, {
      threshold: c.threshold,
      clearThreshold: c.threshold * 0.9,
      minDuration: STEP * 3,
    });

    drawRate(rctx, raw, smoothed, c, windows);
    drawCumulative(cctx, cumulative(raw));
    renderMetrics(metrics, raw, analysed, windows);
    renderWindows(windowsBox, windows);
  }

  function syncLabels(c: Controls): void {
    el("#baseline-val").textContent = String(c.baseline);
    el("#diurnal-val").textContent = String(c.diurnal);
    el("#noise-val").textContent = String(c.noise);
    el("#bursts-val").textContent = String(c.bursts);
    el("#threshold-val").textContent = String(c.threshold);
    el("#strength-val").textContent = c.smoothing === "none" ? "n/a" : String(c.strength);
  }

  for (const input of [baseline, diurnal, noise, bursts, threshold, strength]) {
    input.addEventListener("input", render);
  }
  smoothing.addEventListener("change", render);
  regen.addEventListener("click", () => {
    seed = Math.floor(Math.random() * 1_000_000_000);
    render();
  });

  render();
}

function setupCanvas(canvas: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  canvas.style.aspectRatio = `${w} / ${h}`;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(dpr, dpr);
  (ctx as unknown as { _w: number; _h: number })._w = w;
  (ctx as unknown as { _w: number; _h: number })._h = h;
  return ctx;
}

function dims(ctx: CanvasRenderingContext2D): { w: number; h: number } {
  const c = ctx as unknown as { _w: number; _h: number };
  return { w: c._w, h: c._h };
}

function drawRate(
  ctx: CanvasRenderingContext2D,
  raw: Series,
  smoothed: Series,
  c: Controls,
  windows: SaturationWindow[],
): void {
  const { w, h } = dims(ctx);
  const padL = 46;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  ctx.clearRect(0, 0, w, h);

  const t0 = raw[0].t;
  const t1 = raw[raw.length - 1].t;
  const yMax = Math.max(seriesMax(raw), c.threshold) * 1.08;
  const px = (t: number) => padL + ((t - t0) / (t1 - t0)) * plotW;
  const py = (v: number) => padT + (1 - v / yMax) * plotH;

  // Saturation bands.
  for (const win of windows) {
    ctx.fillStyle = "rgba(255,107,107,0.14)";
    ctx.fillRect(px(win.start), padT, px(win.end) - px(win.start), plotH);
  }

  // Gridlines + y labels.
  ctx.font = "10px ui-monospace, monospace";
  ctx.textBaseline = "middle";
  ctx.textAlign = "right";
  for (let i = 0; i <= 4; i += 1) {
    const v = (yMax * i) / 4;
    const y = py(v);
    ctx.strokeStyle = "rgba(255,255,255,0.05)";
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + plotW, y);
    ctx.stroke();
    ctx.fillStyle = "rgba(154,163,184,0.7)";
    ctx.fillText(v.toFixed(0), padL - 6, y);
  }

  // Threshold line.
  ctx.strokeStyle = "rgba(255,107,107,0.7)";
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(padL, py(c.threshold));
  ctx.lineTo(padL + plotW, py(c.threshold));
  ctx.stroke();
  ctx.setLineDash([]);

  // Raw series (faint).
  strokeSeries(ctx, raw, px, py, "rgba(124,147,255,0.45)", 1);
  // Smoothed overlay.
  if (c.smoothing !== "none") strokeSeries(ctx, smoothed, px, py, TEAL, 1.8);

  // Peak markers for each window.
  for (const win of windows) {
    const mid = (win.start + win.end) / 2;
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.arc(px(mid), py(win.peak), 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // x labels.
  ctx.fillStyle = "rgba(154,163,184,0.7)";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (let i = 0; i <= 5; i += 1) {
    const t = t0 + ((t1 - t0) * i) / 5;
    ctx.fillText(`${t.toFixed(0)}s`, px(t), padT + plotH + 8);
  }
}

function drawCumulative(ctx: CanvasRenderingContext2D, cum: Series): void {
  const { w, h } = dims(ctx);
  const padL = 56;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  ctx.clearRect(0, 0, w, h);
  const t0 = cum[0].t;
  const t1 = cum[cum.length - 1].t;
  const yMax = cum[cum.length - 1].value * 1.08 || 1;
  const px = (t: number) => padL + ((t - t0) / (t1 - t0)) * plotW;
  const py = (v: number) => padT + (1 - v / yMax) * plotH;

  ctx.font = "10px ui-monospace, monospace";
  ctx.textBaseline = "middle";
  ctx.textAlign = "right";
  for (let i = 0; i <= 3; i += 1) {
    const v = (yMax * i) / 3;
    const y = py(v);
    ctx.strokeStyle = "rgba(255,255,255,0.05)";
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + plotW, y);
    ctx.stroke();
    ctx.fillStyle = "rgba(154,163,184,0.7)";
    ctx.fillText(compact(v), padL - 6, y);
  }

  // Filled area under the cumulative curve.
  ctx.beginPath();
  ctx.moveTo(px(t0), py(0));
  for (const s of cum) ctx.lineTo(px(s.t), py(s.value));
  ctx.lineTo(px(t1), py(0));
  ctx.closePath();
  ctx.fillStyle = "rgba(52,211,180,0.14)";
  ctx.fill();
  strokeSeries(ctx, cum, px, py, TEAL, 1.8);

  ctx.fillStyle = "rgba(154,163,184,0.7)";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (let i = 0; i <= 5; i += 1) {
    const t = t0 + ((t1 - t0) * i) / 5;
    ctx.fillText(`${t.toFixed(0)}s`, px(t), padT + plotH + 8);
  }
}

function strokeSeries(
  ctx: CanvasRenderingContext2D,
  s: Series,
  px: (t: number) => number,
  py: (v: number) => number,
  color: string,
  width: number,
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  s.forEach((p, i) => {
    const x = px(p.t);
    const y = py(p.value);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

function renderMetrics(
  box: HTMLDivElement,
  raw: Series,
  analysed: Series,
  windows: SaturationWindow[],
): void {
  const total = integrate(raw);
  const avg = averageRate(raw);
  const peak = seriesMax(analysed);
  const p95 = percentile(analysed, 95);
  const timeOver = windows.reduce((s, w) => s + w.duration, 0);
  box.innerHTML = `
    ${metric("Total", compact(total), "accent")}
    ${metric("Avg rate", avg.toFixed(1))}
    ${metric("Peak", peak.toFixed(1))}
    ${metric("p95", p95.toFixed(1))}
    ${metric("Saturation", String(windows.length), windows.length ? "warn" : "")}
    ${metric("Time over", `${timeOver.toFixed(0)}s`, windows.length ? "warn" : "")}
  `;
}

function metric(name: string, num: string, cls = ""): string {
  return `<div class="metric"><div class="name">${name}</div><div class="num ${cls}">${num}</div></div>`;
}

function renderWindows(box: HTMLDivElement, windows: SaturationWindow[]): void {
  if (windows.length === 0) {
    box.innerHTML = '<div class="empty-note">No sustained saturation above the threshold.</div>';
    return;
  }
  box.innerHTML = windows
    .map(
      (w) => `
      <div class="window-row">
        <span class="range">${w.start.toFixed(0)}s &ndash; ${w.end.toFixed(0)}s</span>
        <span class="detail">${w.duration.toFixed(0)}s &middot; peak ${w.peak.toFixed(0)} &middot; area ${compact(w.areaOverThreshold)}</span>
      </div>`,
    )
    .join("");
}

function compact(x: number): string {
  if (Math.abs(x) >= 1e6) return (x / 1e6).toFixed(2) + "M";
  if (Math.abs(x) >= 1e3) return (x / 1e3).toFixed(1) + "k";
  return x.toFixed(0);
}

const SHELL = `
  <header class="masthead">
    <div><h1>Telemetry Analyzer <span>&mdash; throughput over time</span></h1></div>
    <p>Generate a workload, integrate the rate into a total, smooth the noise, and catch the windows where it saturates.</p>
  </header>
  <div class="layout">
    <section class="stage">
      <div class="card">
        <h2>Rate</h2>
        <div class="canvas-frame"><canvas id="rate"></canvas></div>
        <div class="legend">
          <span class="key"><span class="chip" style="background:rgba(124,147,255,0.6)"></span>raw rate</span>
          <span class="key"><span class="chip" style="background:#34d3b4"></span>smoothed</span>
          <span class="key"><span class="chip" style="background:#ff6b6b"></span>threshold</span>
          <span class="key"><span class="chip band" style="background:rgba(255,107,107,0.2)"></span>saturation window</span>
        </div>
      </div>
      <div class="card">
        <h2>Cumulative total (integral of the rate)</h2>
        <div class="canvas-frame"><canvas id="cum"></canvas></div>
      </div>
      <div class="card">
        <h2>Statistics</h2>
        <div class="metrics" id="metrics"></div>
      </div>
      <div class="card">
        <h2>Saturation windows</h2>
        <div class="windows" id="windows"></div>
      </div>
    </section>
    <aside class="panel">
      <div class="card">
        <h2>Workload</h2>
        <div class="control"><label>Baseline <span class="value" id="baseline-val"></span></label><input type="range" id="baseline" min="20" max="200" step="10" value="80" /></div>
        <div class="control"><label>Diurnal swing <span class="value" id="diurnal-val"></span></label><input type="range" id="diurnal" min="0" max="120" step="10" value="40" /></div>
        <div class="control"><label>Noise <span class="value" id="noise-val"></span></label><input type="range" id="noise" min="0" max="40" step="2" value="10" /></div>
        <div class="control"><label>Bursts <span class="value" id="bursts-val"></span></label><input type="range" id="bursts" min="0" max="8" step="1" value="3" /></div>
        <button class="btn" id="regen" style="margin-top:16px;">Regenerate</button>
      </div>
      <div class="card">
        <h2>Analysis</h2>
        <div class="control"><label>Threshold <span class="value" id="threshold-val"></span></label><input type="range" id="threshold" min="50" max="320" step="10" value="180" /></div>
        <div class="control">
          <label>Smoothing</label>
          <select id="smoothing">
            <option value="none">None (raw)</option>
            <option value="moving">Moving average</option>
            <option value="ewma" selected>EWMA</option>
            <option value="median">Median filter</option>
          </select>
        </div>
        <div class="control"><label>Strength <span class="value" id="strength-val"></span></label><input type="range" id="strength" min="1" max="15" step="1" value="4" /></div>
      </div>
    </aside>
  </div>
`;
