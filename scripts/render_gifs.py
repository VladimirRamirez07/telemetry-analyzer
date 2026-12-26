#!/usr/bin/env python3
"""
Render README gallery GIFs for telemetry-analyzer.

This reimplements the analyzer (the same mulberry32 RNG, workload generator, EWMA
smoothing, rate integration and hysteresis saturation detection as the TypeScript
engine) and draws the views in the UI's visual language: a live rate monitor with
saturation windows, a threshold sweep, the cumulative integral, and a smoothing
pass. Frames are assembled into GIFs with ffmpeg.
"""
import math
import os
import shutil
import subprocess

import cairocffi as cairo

MASK = 0xFFFFFFFF


class Random:
    def __init__(self, seed=1):
        self.state = (seed & MASK) or 0x9E3779B9

    def next(self):
        self.state = (self.state + 0x6D2B79F5) & MASK
        t = self.state
        t = ((t ^ (t >> 15)) * (t | 1)) & MASK
        t ^= (t + ((t ^ (t >> 7)) * (t | 61)) & MASK) & MASK
        t &= MASK
        return ((t ^ (t >> 14)) & MASK) / 4294967296

    def range(self, lo, hi):
        return lo + (hi - lo) * self.next()

    def normal(self, mean=0.0, sd=1.0):
        u1 = max(self.next(), 1e-12)
        u2 = self.next()
        return mean + sd * math.sqrt(-2 * math.log(u1)) * math.cos(2 * math.pi * u2)


# --- Engine (mirrors src/core) --------------------------------------------
DURATION = 600
STEP = 2


def random_bursts(count, duration, rng, mag, width):
    return [
        {"at": rng.range(0, duration), "magnitude": rng.range(*mag), "width": rng.range(*width)}
        for _ in range(count)
    ]


def generate(seed, baseline=80, diurnal=40, noise=10, nbursts=3):
    rng = Random(seed)
    bursts = random_bursts(nbursts, DURATION, rng, (baseline * 1.5, baseline * 4),
                           (DURATION / 60, DURATION / 20))
    series = []
    n = DURATION // STEP
    for i in range(n + 1):
        t = i * STEP
        v = baseline + diurnal * math.sin(2 * math.pi * t / DURATION)
        for b in bursts:
            v += b["magnitude"] * math.exp(-((t - b["at"]) ** 2) / (2 * b["width"] ** 2))
        v += rng.normal(0, noise)
        series.append((t, max(0.0, v)))
    return series


def ewma(series, alpha):
    out = [series[0]]
    s = series[0][1]
    for i in range(1, len(series)):
        s = alpha * series[i][1] + (1 - alpha) * s
        out.append((series[i][0], s))
    return out


def cumulative(series):
    out = [(series[0][0], 0.0)]
    run = 0.0
    for i in range(1, len(series)):
        run += 0.5 * (series[i - 1][1] + series[i][1]) * (series[i][0] - series[i - 1][0])
        out.append((series[i][0], run))
    return out


def detect(series, threshold, clear, min_dur):
    def cross(t0, v0, t1, v1, lvl):
        return t0 + (lvl - v0) / (v1 - v0) * (t1 - t0)

    windows = []
    in_win = series[0][1] >= threshold
    start = series[0][0] if in_win else 0.0
    for i in range(len(series) - 1):
        t, v = series[i]
        tn, vn = series[i + 1]
        if not in_win:
            if v < threshold <= vn:
                in_win = True
                start = cross(t, v, tn, vn, threshold)
        elif v >= clear > vn:
            end = cross(t, v, tn, vn, clear)
            windows.append((start, end))
            in_win = False
    if in_win:
        windows.append((start, series[-1][0]))
    result = []
    for (a, b) in windows:
        if b - a < min_dur:
            continue
        peak = max((v for (t, v) in series if a <= t <= b), default=threshold)
        result.append((a, b, peak))
    return result


# --- Rendering -------------------------------------------------------------
BG = (10 / 255, 12 / 255, 18 / 255)
TEXT = (232 / 255, 235 / 255, 244 / 255)
MUTED = (154 / 255, 163 / 255, 184 / 255)
FAINT = (100 / 255, 110 / 255, 134 / 255)
INDIGO = (124 / 255, 147 / 255, 255 / 255)
TEAL = (52 / 255, 211 / 255, 180 / 255)
AMBER = (242 / 255, 180 / 255, 91 / 255)
RED = (255 / 255, 107 / 255, 107 / 255)

W = 860


def assemble(frames_dir, gif_path, fps):
    palette = os.path.join(frames_dir, "palette.png")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps),
                    "-i", os.path.join(frames_dir, "f%04d.png"),
                    "-vf", "palettegen=max_colors=128", palette], check=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps),
                    "-i", os.path.join(frames_dir, "f%04d.png"), "-i", palette,
                    "-lavfi", "paletteuse=dither=bayer:bayer_scale=3", gif_path], check=True)
    shutil.rmtree(frames_dir)
    return os.path.getsize(gif_path) // 1024


def header(ctx, title, subtitle):
    ctx.select_font_face("DejaVu Sans", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
    ctx.set_font_size(19)
    ctx.set_source_rgb(*TEXT)
    ctx.move_to(24, 34)
    ctx.show_text(title)
    if subtitle:
        ctx.select_font_face("DejaVu Sans Mono", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
        ctx.set_font_size(12)
        ext = ctx.text_extents(subtitle)
        ctx.set_source_rgb(*MUTED)
        ctx.move_to(W - 24 - ext[2], 32)
        ctx.show_text(subtitle)


def draw_rate(ctx, H, raw, smoothed, threshold, windows, reveal_t, title, subtitle):
    padL, padR, padT, padB = 46, 16, 56, 28
    plotW, plotH = W - padL - padR, H - padT - padB
    ctx.set_source_rgb(*BG)
    ctx.rectangle(0, 0, W, H)
    ctx.fill()
    header(ctx, title, subtitle)

    t0, t1 = raw[0][0], raw[-1][0]
    peak_v = max(v for _, v in raw)
    ymax = (max(peak_v, threshold) if threshold is not None else peak_v) * 1.08
    px = lambda t: padL + (t - t0) / (t1 - t0) * plotW
    py = lambda v: padT + (1 - v / ymax) * plotH

    for (a, b, _peak) in windows:
        ctx.set_source_rgba(*RED, 0.14)
        ctx.rectangle(px(a), padT, px(min(b, reveal_t)) - px(a), plotH)
        ctx.fill()

    ctx.select_font_face("DejaVu Sans Mono", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
    ctx.set_font_size(10)
    ctx.set_line_width(1)
    for i in range(5):
        v = ymax * i / 4
        y = py(v)
        ctx.set_source_rgba(1, 1, 1, 0.05)
        ctx.move_to(padL, y)
        ctx.line_to(padL + plotW, y)
        ctx.stroke()
        ctx.set_source_rgba(*MUTED, 0.7)
        s = f"{v:.0f}"
        ext = ctx.text_extents(s)
        ctx.move_to(padL - 6 - ext[2], y + 3)
        ctx.show_text(s)

    if threshold is not None:
        ctx.set_source_rgba(*RED, 0.7)
        ctx.set_dash([5, 4])
        ctx.move_to(padL, py(threshold))
        ctx.line_to(padL + plotW, py(threshold))
        ctx.stroke()
        ctx.set_dash([])

    def stroke(series, color, width):
        ctx.set_source_rgba(*color)
        ctx.set_line_width(width)
        ctx.new_path()
        started = False
        for (t, v) in series:
            if t > reveal_t:
                break
            (ctx.move_to if not started else ctx.line_to)(px(t), py(v))
            started = True
        ctx.stroke()

    stroke(raw, (*INDIGO, 0.45), 1)
    if smoothed is not None:
        stroke(smoothed, (*TEAL, 1.0), 1.8)

    for (a, b, peak) in windows:
        if b <= reveal_t:
            ctx.set_source_rgb(*AMBER)
            ctx.arc(px((a + b) / 2), py(peak), 3, 0, 2 * math.pi)
            ctx.fill()

    ctx.set_source_rgba(*MUTED, 0.7)
    ctx.set_font_size(10)
    for i in range(6):
        t = t0 + (t1 - t0) * i / 5
        s = f"{t:.0f}s"
        ext = ctx.text_extents(s)
        ctx.move_to(px(t) - ext[2] / 2, padT + plotH + 10)
        ctx.show_text(s)


def render_monitor(outdir):
    H = 340
    raw = generate(20260101)
    smoothed = ewma(raw, 1 / 5)
    threshold = 180
    windows = detect(smoothed, threshold, threshold * 0.9, STEP * 3)
    frames_dir = os.path.join(outdir, "_f_mon")
    os.makedirs(frames_dir, exist_ok=True)
    surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H)
    ctx = cairo.Context(surface)
    fi = 0
    t0, t1 = raw[0][0], raw[-1][0]
    steps = 60
    for s in range(1, steps + 1):
        rt = t0 + (t1 - t0) * s / steps
        over = sum(1 for (a, b, _p) in windows if b <= rt)
        draw_rate(ctx, H, raw, smoothed, threshold, windows, rt,
                  "Live rate monitor", f"t={rt:.0f}s   saturations={over}")
        surface.write_to_png(os.path.join(frames_dir, f"f{fi:04d}.png"))
        fi += 1
    for _ in range(18):
        draw_rate(ctx, H, raw, smoothed, threshold, windows, t1,
                  "Live rate monitor", f"t={t1:.0f}s   saturations={len(windows)}")
        surface.write_to_png(os.path.join(frames_dir, f"f{fi:04d}.png"))
        fi += 1
    kb = assemble(frames_dir, os.path.join(outdir, "monitor.gif"), 18)
    print(f"  monitor.gif ({kb} KB)")


def render_threshold(outdir):
    H = 340
    raw = generate(20260101)
    smoothed = ewma(raw, 1 / 5)
    t1 = raw[-1][0]
    levels = ([300 - i * 8 for i in range(28)] + [300 - (27 - i) * 8 for i in range(28)])
    frames_dir = os.path.join(outdir, "_f_thr")
    os.makedirs(frames_dir, exist_ok=True)
    surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H)
    ctx = cairo.Context(surface)
    fi = 0
    for thr in levels:
        windows = detect(smoothed, thr, thr * 0.9, STEP * 3)
        time_over = sum(b - a for (a, b, _p) in windows)
        draw_rate(ctx, H, raw, smoothed, thr, windows, t1,
                  "Threshold sweep", f"threshold={thr:.0f}   windows={len(windows)}   over={time_over:.0f}s")
        surface.write_to_png(os.path.join(frames_dir, f"f{fi:04d}.png"))
        fi += 1
    kb = assemble(frames_dir, os.path.join(outdir, "threshold.gif"), 14)
    print(f"  threshold.gif ({kb} KB)")


def render_cumulative(outdir):
    H = 300
    raw = generate(20260101)
    cum = cumulative(raw)
    padL, padR, padT, padB = 60, 16, 50, 28
    plotW, plotH = W - padL - padR, H - padT - padB
    t0, t1 = cum[0][0], cum[-1][0]
    ymax = cum[-1][1] * 1.08
    px = lambda t: padL + (t - t0) / (t1 - t0) * plotW
    py = lambda v: padT + (1 - v / ymax) * plotH

    def compact(x):
        if abs(x) >= 1e6:
            return f"{x / 1e6:.2f}M"
        if abs(x) >= 1e3:
            return f"{x / 1e3:.1f}k"
        return f"{x:.0f}"

    frames_dir = os.path.join(outdir, "_f_cum")
    os.makedirs(frames_dir, exist_ok=True)
    surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H)
    ctx = cairo.Context(surface)
    fi = 0
    steps = 60

    def frame(rt):
        ctx.set_source_rgb(*BG)
        ctx.rectangle(0, 0, W, H)
        ctx.fill()
        running = next((v for (t, v) in cum if t >= rt), cum[-1][1])
        header(ctx, "Cumulative total", f"integral so far = {compact(running)}")
        ctx.select_font_face("DejaVu Sans Mono", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
        ctx.set_font_size(10)
        for i in range(4):
            v = ymax * i / 3
            y = py(v)
            ctx.set_source_rgba(1, 1, 1, 0.05)
            ctx.move_to(padL, y)
            ctx.line_to(padL + plotW, y)
            ctx.stroke()
            ctx.set_source_rgba(*MUTED, 0.7)
            s = compact(v)
            ext = ctx.text_extents(s)
            ctx.move_to(padL - 6 - ext[2], y + 3)
            ctx.show_text(s)
        # area + line up to rt
        pts = [(t, v) for (t, v) in cum if t <= rt]
        if len(pts) >= 2:
            ctx.new_path()
            ctx.move_to(px(pts[0][0]), py(0))
            for (t, v) in pts:
                ctx.line_to(px(t), py(v))
            ctx.line_to(px(pts[-1][0]), py(0))
            ctx.close_path()
            ctx.set_source_rgba(*TEAL, 0.14)
            ctx.fill()
            ctx.set_source_rgba(*TEAL, 1.0)
            ctx.set_line_width(1.9)
            ctx.new_path()
            for i, (t, v) in enumerate(pts):
                (ctx.move_to if i == 0 else ctx.line_to)(px(t), py(v))
            ctx.stroke()
            ctx.set_source_rgb(*AMBER)
            ctx.arc(px(pts[-1][0]), py(pts[-1][1]), 3, 0, 2 * math.pi)
            ctx.fill()
        ctx.set_source_rgba(*MUTED, 0.7)
        for i in range(6):
            t = t0 + (t1 - t0) * i / 5
            s = f"{t:.0f}s"
            ext = ctx.text_extents(s)
            ctx.move_to(px(t) - ext[2] / 2, padT + plotH + 10)
            ctx.show_text(s)

    for s in range(1, steps + 1):
        frame(t0 + (t1 - t0) * s / steps)
        surface.write_to_png(os.path.join(frames_dir, f"f{fi:04d}.png"))
        fi += 1
    for _ in range(18):
        frame(t1)
        surface.write_to_png(os.path.join(frames_dir, f"f{fi:04d}.png"))
        fi += 1
    kb = assemble(frames_dir, os.path.join(outdir, "cumulative.gif"), 18)
    print(f"  cumulative.gif ({kb} KB)")


def render_smoothing(outdir):
    H = 320
    raw = generate(20260101, noise=22)
    t1 = raw[-1][0]
    alphas = [1 / (1 + k) for k in range(0, 24)]
    frames_dir = os.path.join(outdir, "_f_sm")
    os.makedirs(frames_dir, exist_ok=True)
    surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H)
    ctx = cairo.Context(surface)
    fi = 0

    def frame(alpha):
        smoothed = ewma(raw, alpha)
        draw_rate(ctx, H, raw, smoothed, None, [], t1,
                  "Smoothing (EWMA)", f"alpha={alpha:.3f}")

    for a in alphas:
        frame(a)
        surface.write_to_png(os.path.join(frames_dir, f"f{fi:04d}.png"))
        fi += 1
    for _ in range(16):
        frame(alphas[-1])
        surface.write_to_png(os.path.join(frames_dir, f"f{fi:04d}.png"))
        fi += 1
    kb = assemble(frames_dir, os.path.join(outdir, "smoothing.gif"), 10)
    print(f"  smoothing.gif ({kb} KB)")


def main():
    outdir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "docs"))
    os.makedirs(outdir, exist_ok=True)
    print("Rendering gallery GIFs:")
    render_monitor(outdir)
    render_threshold(outdir)
    render_cumulative(outdir)
    render_smoothing(outdir)
    print("Done.")


if __name__ == "__main__":
    main()
