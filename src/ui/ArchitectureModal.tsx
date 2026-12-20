import React from 'react';
import type { EngineArchitectureSpecs } from '../game/GameEngine';
import type { BenchmarkReport } from '../types/game';

interface ArchitectureModalProps {
  specs: EngineArchitectureSpecs;
  lastBenchmark: BenchmarkReport | null;
  onRunBenchmark: () => void;
  onClose: () => void;
}

const ENGINE_MODULES = [
  {
    code: '01',
    title: 'PROCEDURAL PBR PIPELINE',
    detail:
      '6 canvas-generated texture triplets (Albedo, Tangent Normal, Roughness/Metalness), PMREM RoomEnvironment IBL, PCFSoftShadowMap (512–4096px) with calibrated bias (-0.0005 / 0.025).',
  },
  {
    code: '02',
    title: 'POST-PROCESSING & SHADERS',
    detail:
      'EffectComposer with ACES Filmic Tone Mapping, UnrealBloomPass selective emissives, custom GLSL Vignette/Film Grain/Chromatic Aberration, Chrono-Focus cyan dilation, and NG+ Golden Visor.',
  },
  {
    code: '03',
    title: 'ZERO-GC INSTANCED POOLS',
    detail:
      'Pre-allocated InstancedMesh pools for crystal shatter shards, glass & concrete debris, ballistic brass/shotgun casings, tracers, and surface-aware decals with scratch vector reuse.',
  },
  {
    code: '04',
    title: 'WEB AUDIO 3D HRTF & ADAPTIVE SYNTH',
    detail:
      'Procedural gunfire/shatter DSP, 1.45s brutalist hall impulse convolution reverb, PannerNode HRTF 3D enemy/boss audio, and 10-theme 4-layer beat-synced look-ahead synth sequencer.',
  },
  {
    code: '05',
    title: 'DESTRUCTION-AWARE TACTICAL AI',
    detail:
      '6 biomech-crystalline archetypes + 3 multi-phase bosses navigating an A* grid that dynamically recalculates cover and flanking paths as glass shatters and concrete pillars collapse.',
  },
  {
    code: '06',
    title: '6-SECTOR CAMPAIGN & RPG FORGE',
    detail:
      'Zero external files: 6 distinct vertical sectors (-1,600m descent), 18-node skill matrix, 5 modular weapons with 3D-attached barrel/optic/mag/core hardware, and 3 narrative endings.',
  },
];

export const ArchitectureModal: React.FC<ArchitectureModalProps> = ({
  specs,
  lastBenchmark,
  onRunBenchmark,
  onClose,
}) => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Engine Architecture and Specifications"
      data-ui-modal="true"
      data-testid="architecture-modal"
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#07080C]/88"
    >
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto bg-[#0c0f17] border border-white/20 text-[#E4E6EB]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-white/15">
          <div>
            <div className="font-mono-tech text-[10px] tracking-[0.24em] text-[#00F0FF]">
              [SYS] ZERO-EXTERNAL-ASSET WEBGL2 ENGINE BRIEF
            </div>
            <h2 className="font-display font-bold text-2xl tracking-[0.1em] mt-0.5">
              ENGINE ARCHITECTURE &amp; SPECS
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="btn-arch-run-benchmark"
              onClick={onRunBenchmark}
              className="px-4 py-2 bg-[#FF1E42] hover:bg-[#ff3858] text-[#07080C] font-mono-tech text-xs font-bold tracking-[0.14em] cursor-pointer whitespace-nowrap"
            >
              RUN 10S BENCHMARK
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 border border-white/25 hover:border-[#00F0FF] hover:text-[#00F0FF] font-mono-tech text-xs cursor-pointer"
            >
              CLOSE [ESC]
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* Live Hardware & Runtime Telemetry Row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="border border-white/15 bg-[#10141f] p-3.5">
              <div className="font-mono-tech text-[10px] tracking-[0.16em] text-[#E4E6EB]/55">
                DETECTED GPU ADAPTER
              </div>
              <div className="font-mono-tech text-xs text-[#00F0FF] mt-1.5 break-words">
                {specs.gpuRenderer}
              </div>
              <div className="font-mono-tech text-[10px] text-[#E4E6EB]/50 mt-1">
                ANISO {specs.maxAnisotropy}X · MAX TEX {specs.maxTextureSize}PX
              </div>
            </div>

            <div className="border border-white/15 bg-[#10141f] p-3.5">
              <div className="font-mono-tech text-[10px] tracking-[0.16em] text-[#E4E6EB]/55">
                ACTIVE RENDER CONFIG
              </div>
              <div className="font-mono-tech text-xs text-[#FFB800] mt-1.5">
                {specs.qualityPreset} · {specs.resolutionScale >= 1.4 ? 'NATIVE DPR' : `${specs.resolutionScale.toFixed(2)}X RES`}
              </div>
              <div className="font-mono-tech text-[10px] text-[#E4E6EB]/50 mt-1">
                SHADOWS {specs.shadowResolution}PX · SHARD CAP {specs.maxShardsBudget}
              </div>
            </div>

            <div className="border border-white/15 bg-[#10141f] p-3.5">
              <div className="font-mono-tech text-[10px] tracking-[0.16em] text-[#E4E6EB]/55">
                AUDIO DSP &amp; SYNTH ENGINE
              </div>
              <div className="font-mono-tech text-xs text-[#E4E6EB] mt-1.5 truncate">
                {specs.activeMusicTheme}
              </div>
              <div className="font-mono-tech text-[10px] text-[#00F0FF] mt-1">
                LAYER {specs.activeMusicLayer} / 3 · 10-THEME STEP SEQUENCER
              </div>
            </div>
          </div>

          {/* Instanced Pool Budget Strip */}
          <div className="border border-white/12 bg-[#0a0d14] p-3.5">
            <div className="font-mono-tech text-[10px] tracking-[0.18em] text-[#E4E6EB]/60 mb-2">
              PRE-ALLOCATED ZERO-GC INSTANCED POOLS
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 font-mono-tech text-xs tabular-nums">
              <div className="border border-white/10 px-2.5 py-2 bg-[#10141f]">
                <div className="text-[9px] text-[#E4E6EB]/55">SHARDS</div>
                <div className="text-[#FF1E42] font-bold">{specs.poolCapacities.crystalShards}</div>
              </div>
              <div className="border border-white/10 px-2.5 py-2 bg-[#10141f]">
                <div className="text-[9px] text-[#E4E6EB]/55">GLASS / DEBRIS</div>
                <div className="text-[#00F0FF] font-bold">{specs.poolCapacities.glassAndDebris}</div>
              </div>
              <div className="border border-white/10 px-2.5 py-2 bg-[#10141f]">
                <div className="text-[9px] text-[#E4E6EB]/55">CASINGS</div>
                <div className="text-[#FFB800] font-bold">{specs.poolCapacities.casings}</div>
              </div>
              <div className="border border-white/10 px-2.5 py-2 bg-[#10141f]">
                <div className="text-[9px] text-[#E4E6EB]/55">TRACERS</div>
                <div className="text-[#E4E6EB] font-bold">{specs.poolCapacities.tracers}</div>
              </div>
              <div className="border border-white/10 px-2.5 py-2 bg-[#10141f]">
                <div className="text-[9px] text-[#E4E6EB]/55">DECALS</div>
                <div className="text-[#E4E6EB] font-bold">{specs.poolCapacities.decals}</div>
              </div>
            </div>
          </div>

          {/* Last Benchmark Summary if available */}
          {lastBenchmark && (
            <div className="border border-[#00F0FF]/45 bg-[#00F0FF]/8 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="font-mono-tech text-xs font-bold tracking-[0.16em] text-[#00F0FF]">
                  LATEST BENCHMARK REPORT · {lastBenchmark.preset}
                </span>
                <span className="font-mono-tech text-[10px] text-[#E4E6EB]/65">
                  {lastBenchmark.durationSec}S · {lastBenchmark.totalFrames} FRAMES
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono-tech text-xs tabular-nums">
                <div>
                  <div className="text-[9px] text-[#E4E6EB]/60">AVG FPS</div>
                  <div className="text-base font-bold text-[#E4E6EB]">{lastBenchmark.avgFps}</div>
                </div>
                <div>
                  <div className="text-[9px] text-[#E4E6EB]/60">1% LOW FPS</div>
                  <div className="text-base font-bold text-[#FFB800]">
                    {lastBenchmark.onePercentLowFps}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] text-[#E4E6EB]/60">MIN / MAX MS</div>
                  <div className="text-sm font-semibold text-[#E4E6EB]">
                    {lastBenchmark.minFrameMs} / {lastBenchmark.maxFrameMs}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] text-[#E4E6EB]/60">PEAK DRAWS</div>
                  <div className="text-sm font-semibold text-[#00F0FF]">
                    {lastBenchmark.peakDrawCalls}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] text-[#E4E6EB]/60">PEAK TRIS</div>
                  <div className="text-sm font-semibold text-[#E4E6EB]">
                    {lastBenchmark.peakTriangles.toLocaleString()}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Core Architectural Systems Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {ENGINE_MODULES.map((mod) => (
              <div key={mod.code} className="border border-white/12 bg-[#10141f]/75 p-4">
                <div className="flex items-center gap-2 mb-1.5">
                  <span className="font-mono-tech text-[10px] font-bold text-[#FF1E42]">
                    {mod.code}
                  </span>
                  <h3 className="font-display font-bold text-xs tracking-[0.14em] text-[#E4E6EB]">
                    {mod.title}
                  </h3>
                </div>
                <p className="font-mono-tech text-[11px] leading-relaxed text-[#E4E6EB]/70">
                  {mod.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
