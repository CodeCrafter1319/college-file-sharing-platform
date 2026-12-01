import React, { useEffect, useMemo, useRef } from "react";

/**
 * Generates a smooth quadratic-midpoint SVG path string from sampled (x, y) points.
 */
function buildSmoothPath(points) {
  if (points.length < 2) return "";
  let d = `M ${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[i + 1];
    const mx = ((x1 + x2) / 2).toFixed(1);
    const my = ((y1 + y2) / 2).toFixed(1);
    d += ` Q ${x1.toFixed(1)} ${y1.toFixed(1)} ${mx} ${my}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
  return d;
}

/**
 * Builds a filled wave body path plus N closely spaced contour lines following its curvature.
 */
function buildWaveLayer({
  xStart = -240,
  xEnd = 1680,
  step = 48,
  bottomY = 1020,
  contourCount = 26,
  baseSpacing = 4.2,
  spacingGrowth = 0.22,
  curveFn,
}) {
  const crestPoints = [];
  for (let x = xStart; x <= xEnd; x += step) {
    crestPoints.push([x, curveFn(x)]);
  }

  const crestLine = buildSmoothPath(crestPoints);
  const fillPath = `${crestLine} L ${xEnd} ${bottomY} L ${xStart} ${bottomY} Z`;

  const contours = [];
  let accumulatedOffset = 0;
  for (let i = 0; i < contourCount; i++) {
    const progress = i / Math.max(1, contourCount - 1);
    const pts = crestPoints.map(([x, y]) => {
      // Subtle organic pinch/swell along x so contour spacing feels fluid
      const organic = 1 + 0.14 * Math.sin(x * 0.0042 + i * 0.18);
      return [x, y + accumulatedOffset * organic];
    });
    const opacity = 0.115 * Math.pow(1 - progress, 1.35) + 0.012;
    contours.push({
      d: buildSmoothPath(pts),
      opacity: Number(opacity.toFixed(4)),
    });
    accumulatedOffset += baseSpacing + i * spacingGrowth;
  }

  return { fillPath, contours };
}

/**
 * Reusable animated SVG wave background matching FileShare's matte-black & silver contour aesthetic.
 */
export default function WaveBackground({ className = "" }) {
  const backWaveRef = useRef(null);
  const midWaveRef = useRef(null);
  const frontWaveRef = useRef(null);
  const topWaveRef = useRef(null);

  const layers = useMemo(() => {
    // 1. Back / upper-right sweeping wave
    const back = buildWaveLayer({
      contourCount: 28,
      baseSpacing: 4.0,
      spacingGrowth: 0.24,
      curveFn: (x) =>
        765 -
        Math.max(0, (x - 320) * 0.22) -
        52 * Math.sin((x - 180) * 0.0042) +
        24 * Math.cos(x * 0.0075),
    });

    // 2. Middle overlapping S-curve wave across bottom & lower-right
    const mid = buildWaveLayer({
      contourCount: 30,
      baseSpacing: 3.8,
      spacingGrowth: 0.22,
      curveFn: (x) =>
        755 -
        68 * Math.sin((x - 520) * 0.0046) -
        36 * Math.cos((x - 980) * 0.0055) -
        Math.max(0, (x - 860) * 0.09),
    });

    // 3. Foreground low sweeping wave across the bottom
    const front = buildWaveLayer({
      contourCount: 24,
      baseSpacing: 4.2,
      spacingGrowth: 0.25,
      curveFn: (x) =>
        835 +
        42 * Math.sin(x * 0.0048 + 0.7) -
        22 * Math.cos(x * 0.0078),
    });

    // 4. Ultra-subtle top-right dark fold
    const top = buildWaveLayer({
      xStart: 280,
      xEnd: 1680,
      bottomY: -80,
      contourCount: 10,
      baseSpacing: -4.2,
      spacingGrowth: -0.25,
      curveFn: (x) =>
        38 +
        38 * Math.sin((x - 420) * 0.0042) -
        14 * Math.cos(x * 0.0065),
    });

    return { back, mid, front, top };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let rafId = null;
    let startTime = null;
    let pausedElapsed = 0;

    const applyTransforms = (tSeconds) => {
      if (backWaveRef.current) {
        const dx = 42 * Math.sin(tSeconds * 0.14);
        const dy = 11 * Math.cos(tSeconds * 0.11);
        backWaveRef.current.setAttribute(
          "transform",
          `translate(${dx.toFixed(2)}, ${dy.toFixed(2)})`
        );
      }
      if (midWaveRef.current) {
        const dx = -54 * Math.sin(tSeconds * 0.18 + 1.1);
        const dy = 14 * Math.sin(tSeconds * 0.14 + 0.4);
        midWaveRef.current.setAttribute(
          "transform",
          `translate(${dx.toFixed(2)}, ${dy.toFixed(2)})`
        );
      }
      if (frontWaveRef.current) {
        const dx = 64 * Math.sin(tSeconds * 0.22 + 2.3);
        const dy = 10 * Math.cos(tSeconds * 0.17 + 1.4);
        frontWaveRef.current.setAttribute(
          "transform",
          `translate(${dx.toFixed(2)}, ${dy.toFixed(2)})`
        );
      }
      if (topWaveRef.current) {
        const dx = -28 * Math.sin(tSeconds * 0.12 + 0.7);
        const dy = 6 * Math.cos(tSeconds * 0.09);
        topWaveRef.current.setAttribute(
          "transform",
          `translate(${dx.toFixed(2)}, ${dy.toFixed(2)})`
        );
      }
    };

    const tick = (now) => {
      if (startTime === null) {
        startTime = now - pausedElapsed;
      }
      const elapsedMs = now - startTime;
      pausedElapsed = elapsedMs;
      applyTransforms(elapsedMs / 1000);
      rafId = window.requestAnimationFrame(tick);
    };

    const start = () => {
      if (motionQuery.matches || document.hidden || rafId !== null) return;
      startTime = null;
      rafId = window.requestAnimationFrame(tick);
    };

    const stop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stop();
      } else {
        start();
      }
    };

    const handleMotionChange = () => {
      if (motionQuery.matches) {
        stop();
        applyTransforms(0);
      } else {
        start();
      }
    };

    start();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    motionQuery.addEventListener("change", handleMotionChange);

    return () => {
      stop();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      motionQuery.removeEventListener("change", handleMotionChange);
    };
  }, []);

  return (
    <div className={`fs-wave-background ${className}`.trim()} aria-hidden="true">
      <svg
        className="fs-wave-background-svg"
        viewBox="0 0 1440 900"
        preserveAspectRatio="none"
        fill="none"
      >
        <defs>
          <linearGradient id="fs-wave-fill-back" x1="0.5" y1="0" x2="0.5" y2="1">
            <stop offset="0%" stopColor="#161619" stopOpacity="0.92" />
            <stop offset="45%" stopColor="#0E0E10" stopOpacity="0.96" />
            <stop offset="100%" stopColor="#070708" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="fs-wave-fill-mid" x1="0.5" y1="0" x2="0.5" y2="1">
            <stop offset="0%" stopColor="#1A1A1E" stopOpacity="0.94" />
            <stop offset="42%" stopColor="#101013" stopOpacity="0.97" />
            <stop offset="100%" stopColor="#070708" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="fs-wave-fill-front" x1="0.5" y1="0" x2="0.5" y2="1">
            <stop offset="0%" stopColor="#141417" stopOpacity="0.95" />
            <stop offset="50%" stopColor="#0B0B0D" stopOpacity="0.98" />
            <stop offset="100%" stopColor="#060607" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="fs-wave-fill-top" x1="0.5" y1="1" x2="0.5" y2="0">
            <stop offset="0%" stopColor="#141417" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#080809" stopOpacity="0" />
          </linearGradient>

          {/* Soft horizontal fade so contour lines blend smoothly at viewport edges */}
          <linearGradient id="fs-contour-fade" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#A6ABB6" stopOpacity="0.35" />
            <stop offset="22%" stopColor="#B8BDC7" stopOpacity="0.85" />
            <stop offset="72%" stopColor="#C4C9D2" stopOpacity="1" />
            <stop offset="100%" stopColor="#9EA4B0" stopOpacity="0.55" />
          </linearGradient>
        </defs>

        {/* Top-right subtle fold */}
        <g ref={topWaveRef}>
          <path d={layers.top.fillPath} fill="url(#fs-wave-fill-top)" />
          {layers.top.contours.map((c, idx) => (
            <path
              key={`top-${idx}`}
              d={c.d}
              stroke="url(#fs-contour-fade)"
              strokeWidth="0.75"
              strokeOpacity={c.opacity * 0.45}
            />
          ))}
        </g>

        {/* Back / upper-right wave */}
        <g ref={backWaveRef}>
          <path d={layers.back.fillPath} fill="url(#fs-wave-fill-back)" />
          {layers.back.contours.map((c, idx) => (
            <path
              key={`back-${idx}`}
              d={c.d}
              stroke="url(#fs-contour-fade)"
              strokeWidth="0.8"
              strokeOpacity={c.opacity}
            />
          ))}
        </g>

        {/* Middle overlapping wave */}
        <g ref={midWaveRef}>
          <path d={layers.mid.fillPath} fill="url(#fs-wave-fill-mid)" />
          {layers.mid.contours.map((c, idx) => (
            <path
              key={`mid-${idx}`}
              d={c.d}
              stroke="url(#fs-contour-fade)"
              strokeWidth="0.8"
              strokeOpacity={c.opacity * 1.1}
            />
          ))}
        </g>

        {/* Foreground lower wave */}
        <g ref={frontWaveRef}>
          <path d={layers.front.fillPath} fill="url(#fs-wave-fill-front)" />
          {layers.front.contours.map((c, idx) => (
            <path
              key={`front-${idx}`}
              d={c.d}
              stroke="url(#fs-contour-fade)"
              strokeWidth="0.8"
              strokeOpacity={c.opacity * 0.9}
            />
          ))}
        </g>
      </svg>
    </div>
  );
}
