import React, { useState } from 'react';
import type { ProfilerStats } from '../types/game';

interface ProfilerOverlayProps {
  stats: ProfilerStats;
  onRunBenchmark?: () => void;
  onCancelBenchmark?: () => void;
}

const LAYER_LABELS = ['AMBIENT', 'TENSION', 'COMBAT', 'APEX'];

export const ProfilerOverlay: React.FC<ProfilerOverlayProps> = ({
  stats,
  onRunBenchmark,
  onCancelBenchmark,
}) => {
  const [copied, setCopied] = useState(false);
  const maxFps = Math.max(60, ...stats.fpsHistory, 120);
  const w = 180;
  const h = 34;

  const polylinePoints = stats.fpsHistory
    .map((val, idx) => {
      const x = (idx / Math.max(1, stats.fpsHistory.length - 1)) * w;
      const y = h - (Math.min(val, maxFps) / maxFps) * (h - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const handleCopyReport = () => {
    const r = stats.lastBenchmarkReport;
    if (!r) return;
    const text = [
      `SHATTERPOINT // PROTOCOL 09 — ENGINE BENCHMARK`,
      `Preset: ${r.preset} (${r.resolutionScale >= 1.4 ? 'Native DPR' : `${r.resolutionScale.toFixed(2)}x`})`,
      `GPU: ${r.gpuRenderer}`,
      `Avg FPS: ${r.avgFps} | 1% Low FPS: ${r.onePercentLowFps}`,
      `Frame Time Min/Max: ${r.minFrameMs}ms / ${r.maxFrameMs}ms (${r.totalFrames} frames in ${r.durationSec}s)`,
      `Peak Draw Calls: ${r.peakDrawCalls} | Peak Triangles: ${r.peakTriangles.toLocaleString()}`,
    ].join('\n');
    navigator.clipboard?.writeText(text).catch(() => {
      // Clipboard may be unavailable in restricted contexts
    });
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <aside
      data-testid="profiler-overlay"
      aria-label="Engineering Profiler"
      className="fixed top-20 right-6 z-30 w-72 bg-[#07080C]/94 border border-white/25 p-3 font-mono-tech text-[11px] text-[#E4E6EB] pointer-events-none tabular-nums"
    >
      <div className="flex items-center justify-between border-b border-white/15 pb-1.5 mb-2">
        <span className="text-[#00F0FF] font-bold tracking-[0.14em]">PROFILER [F3]</span>
        <span className="text-[#FFB800]">
          {stats.qualityTier} · {stats.resolutionScale >= 1.4 ? 'DPR' : `${stats.resolutionScale.toFixed(2)}X`}
        </span>
      </div>

      {/* FPS Headline + Sparkline */}
      <div className="flex items-baseline justify-between mb-1.5">
        <span className="text-lg font-bold text-[#E4E6EB]">{stats.fps} FPS</span>
        <span className="text-[#E4E6EB]/70">{stats.frameTimeMs.toFixed(1)} MS</span>
      </div>

      <svg
        width={w}
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-9 bg-[#0e121c] border border-white/10 mb-2"
        aria-hidden="true"
      >
        <line
          x1="0"
          y1={h * 0.5}
          x2={w}
          y2={h * 0.5}
          stroke="rgba(255,255,255,0.12)"
          strokeDasharray="2 2"
        />
        {stats.fpsHistory.length > 1 && (
          <polyline fill="none" stroke="#00F0FF" strokeWidth="1.5" points={polylinePoints} />
        )}
      </svg>

      <div className="space-y-1 text-[10px]">
        <div className="flex justify-between">
          <span className="text-[#E4E6EB]/60">DRAW CALLS / TRIS</span>
          <span>
            {stats.drawCalls} / {stats.triangles.toLocaleString()}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#E4E6EB]/60">SHARDS / DEBRIS</span>
          <span>
            <span className="text-[#FF1E42]">{stats.activeShards}</span> /{' '}
            <span className="text-[#00F0FF]">{stats.activeDebrisAndGlass}</span>
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#E4E6EB]/60">CASINGS / DECALS</span>
          <span>
            {stats.activeCasings} / {stats.activeDecals}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#E4E6EB]/60">DESTROYED PROPS</span>
          <span className="text-[#FFB800]">
            {stats.destroyedProps} / {stats.totalDestructibles}
          </span>
        </div>
        <div className="pt-1.5 mt-1.5 border-t border-white/10 space-y-1">
          <div className="flex justify-between">
            <span className="text-[#E4E6EB]/60">ENEMIES / BOLTS / AI</span>
            <span>
              <span className="text-[#FF1E42] font-semibold">{stats.activeEnemies}</span> /{' '}
              <span className="text-[#FFB800]">{stats.activeEnemyProjectiles}</span> /{' '}
              <span className="text-[#00F0FF]">{stats.aiUpdateMs.toFixed(1)}ms</span>
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#E4E6EB]/60">SECTOR / ZONE</span>
            <span className="text-[#00F0FF]">
              {stats.activeSectorCode} · {stats.activeZoneProgress}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#E4E6EB]/60">APEX BOSS</span>
            <span
              className={
                stats.activeBossId ? 'text-[#FF1E42] font-semibold' : 'text-[#E4E6EB]/45'
              }
            >
              {stats.activeBossId
                ? `${stats.activeBossId.replace('_', '-')} ${stats.activeBossPhase ?? 'P1'}`
                : 'NONE'}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#E4E6EB]/60 shrink-0">MUSIC DSP</span>
            <span className="text-[#00F0FF] truncate text-right">
              {stats.activeMusicTheme} · L{stats.activeMusicLayer} (
              {LAYER_LABELS[stats.activeMusicLayer] ?? 'AMB'})
            </span>
          </div>
        </div>

        {/* Automated 10-Second Engine Benchmark Controls & Report */}
        {(onRunBenchmark || onCancelBenchmark) && (
          <div className="pt-2 mt-2 border-t border-white/15 pointer-events-auto">
            {stats.benchmarkRunning ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-[#FF1E42] font-bold">BENCHMARK RUNNING</span>
                  <span className="text-[#00F0FF]">
                    {Math.round(stats.benchmarkProgress * 100)}%
                  </span>
                </div>
                <div className="w-full h-1 bg-white/15">
                  <div
                    className="h-full bg-[#FF1E42] transition-all duration-100"
                    style={{ width: `${Math.round(stats.benchmarkProgress * 100)}%` }}
                  />
                </div>
                {onCancelBenchmark && (
                  <button
                    type="button"
                    onClick={onCancelBenchmark}
                    className="w-full py-1 border border-[#FF1E42]/60 text-[#FF1E42] hover:bg-[#FF1E42] hover:text-[#07080C] text-[10px] font-bold tracking-[0.12em] cursor-pointer"
                  >
                    ABORT [ESC]
                  </button>
                )}
              </div>
            ) : (
              onRunBenchmark && (
                <button
                  type="button"
                  data-testid="btn-profiler-benchmark"
                  onClick={onRunBenchmark}
                  className="w-full py-1.5 bg-[#121726] hover:bg-[#FF1E42] border border-[#FF1E42]/65 text-[#E4E6EB] hover:text-[#07080C] text-[10px] font-bold tracking-[0.14em] transition-colors cursor-pointer"
                >
                  RUN 10S BENCHMARK
                </button>
              )
            )}

            {stats.lastBenchmarkReport && !stats.benchmarkRunning && (
              <div
                data-testid="benchmark-report-card"
                className="mt-2 p-2 border border-[#00F0FF]/45 bg-[#0b101a] space-y-1 text-[9px]"
              >
                <div className="flex justify-between text-[#00F0FF] font-bold">
                  <span>BENCHMARK RESULT</span>
                  <span>{stats.lastBenchmarkReport.preset}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#E4E6EB]/60">AVG / 1% LOW</span>
                  <span>
                    <strong className="text-[#E4E6EB]">{stats.lastBenchmarkReport.avgFps}</strong> /{' '}
                    <strong className="text-[#FFB800]">
                      {stats.lastBenchmarkReport.onePercentLowFps}
                    </strong>{' '}
                    FPS
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#E4E6EB]/60">MIN / MAX MS</span>
                  <span>
                    {stats.lastBenchmarkReport.minFrameMs} / {stats.lastBenchmarkReport.maxFrameMs}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#E4E6EB]/60">PEAK DRAW / TRIS</span>
                  <span>
                    {stats.lastBenchmarkReport.peakDrawCalls} /{' '}
                    {stats.lastBenchmarkReport.peakTriangles.toLocaleString()}
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="btn-copy-benchmark"
                  onClick={handleCopyReport}
                  className="w-full mt-1 py-1 border border-white/20 hover:border-[#00F0FF] text-[#E4E6EB] hover:text-[#00F0FF] text-[9px] tracking-[0.14em] cursor-pointer"
                >
                  {copied ? 'REPORT COPIED' : 'COPY BENCHMARK REPORT'}
                </button>
              </div>
            )}
          </div>
        )}

        <div className="pt-1.5 mt-1.5 border-t border-white/10 text-[9px] text-[#E4E6EB]/55 truncate">
          GPU: {stats.gpuRenderer}
        </div>
      </div>
    </aside>
  );
};
