# SHATTERPOINT // PROTOCOL 09

A flagship, browser-native 3D Tactical Kinetic First-Person Shooter engineered in **React + TypeScript + Vite + Three.js (WebGL2) + Custom GLSL Shaders + Web Audio API** with **zero external art, mesh, or audio assets**. Every PBR texture, brutalist sector, modular weapon rig, biomech-crystalline enemy, multi-phase boss, spatial sound effect, and adaptive synthesizer track is generated 100% procedurally in code.

---

## Core Technical Highlights

- **Procedural PBR Material Pipeline (`ProceduralTextures.ts`)**: Generates 6 complete texture triplets (Albedo, Tangent-Space Normal, Roughness/Metalness) on offscreen canvases paired with `PMREMGenerator` `RoomEnvironment` IBL and calibrated `PCFSoftShadowMap` (`512px`–`4096px`).
- **Custom Post-Processing & Shaders (`PostProcessPipeline.ts`)**: `EffectComposer` with `ACESFilmicToneMapping`, selective `UnrealBloomPass`, custom GLSL Vignette / Film Grain / Chromatic Aberration, Chrono-Focus cyan time-dilation pulse, and NG+ Golden Neural Visor spectral grading.
- **Zero-GC Instanced Rendering Pools (`ObjectPools.ts`)**: Pre-allocated `InstancedMesh` pools for real-time crystal shattering, tempered glass & rebar concrete debris, ballistic casings, beam tracers, and surface-aware decals.
- **5-Weapon Modular Kinetic Arsenal (`WeaponSystem.ts`, `WeaponMeshBuilder.ts`)**: `K-9 Spectre`, `VX-47 Pulse Carbine`, `M88 Shardbreaker` (interruptible shell-by-shell reload), `Rail-Lance Mk.IV` (charge-pierce + 38° tactical rangefinder optic), and `Prism-Arc Launcher`, with diegetic ammo displays, `[V]` weapon inspection, and live 3D-attached Barrel, Optic, Magazine, and Elemental Core hardware.
- **Destruction-Aware Tactical AI & Multi-Phase Bosses (`NavigationGrid.ts`, `EnemyManager.ts`, `BossManager.ts`)**: 6 biomech-crystalline archetypes and 3 multi-phase bosses (`WARDEN-ALPHA`, `MIRROR-TWIN // VANGUARD-6`, and 3-phase arena-morphing `ARCHITECT-0`) using dynamic A* navigation that recalculates cover and flanking lanes as glass shatters and rebar concrete collapses.
- **6-Sector Story Campaign, RPG Matrix & Endgame (`CampaignManager.ts`, `ProgressionSystem.ts`, `BountyAndEndless.ts`)**: Playable drop-elevator descent across 6 vertical subterranean sectors (`-120m` to `-1,600m`), 6 hidden encrypted Data Cores, Sector 04 moral choice, 3 distinct endings (`SHATTER`, `OVERRIDE`, `BLACKOUT`), 18-node Skill Tree (`Lv 1 → 25`), live 3D Weapon Forge (`MK.I → MK.X`), Tactical Mutator Bounties, and Endless Proving Grounds (`Sector 00`).
- **3D HRTF Spatial Audio & Adaptive Synth Soundtrack (`AudioEngine.ts`, `MusicEngine.ts`)**: Procedural gunfire/shatter DSP routed through a 1.45s brutalist hall impulse convolution reverb and Web Audio `PannerNode` HRTF, plus a 10-theme, 4-layer (`AMBIENT`, `TENSION`, `COMBAT`, `APEX OVERDRIVE`) look-ahead step sequencer with Chrono-Focus low-pass filtering.
- **Pro FPS Input Remapping & Automated 10s Benchmark (`InputManager.ts`, `ProfilerOverlay.tsx`)**: Full keyboard and mouse (`Mouse0`–`Mouse4`) remapping with automatic conflict-swapping, Hold/Toggle ADS & Crouch, customizable crosshairs, live 3D Title Showcase Diorama (`MenuDiorama.ts`), and an automated 10-second WebGL2 stress benchmark reporting Avg FPS, 1% Low FPS, Min/Max ms, Peak Draw Calls, and Peak Triangles.

---

## Directory Architecture

```text
src/
├── engine/
│   ├── AudioEngine.ts          # 3D HRTF spatializer, hall convolution reverb & procedural SFX DSP
│   ├── MusicEngine.ts          # 10-theme, 4-layer beat-synced adaptive procedural synth sequencer
│   ├── ObjectPools.ts          # Zero-GC InstancedMesh shard, glass, casing, tracer & decal pools
│   ├── PostProcessPipeline.ts  # ACES Filmic, UnrealBloomPass, Chrono-Focus & Golden Visor shaders
│   └── ProceduralTextures.ts   # Procedural Albedo / Normal / Roughness PBR canvas generators
├── game/
│   ├── ai/                     # Destruction-aware A* NavigationGrid, 6 Enemy Archetypes & Squad AI
│   ├── bosses/                 # BaseBoss, BossManager, Warden-Alpha, Mirror-Twin & Architect-0
│   ├── campaign/               # 6-Sector manifests, procedural SectorBuilder & CampaignManager
│   ├── endgame/                # Bounty Contract mutators & Endless Protocol wave/boss escalation
│   ├── rpg/                    # 18-node SkillTreeData, ProgressionSystem & versioned SaveManager
│   ├── DestructionSystem.ts    # Tempered glass, multi-stage rebar concrete & chain-reaction Cryo Tanks
│   ├── GameEngine.ts           # Main WebGL2 loop, physics, ballistics, benchmark & state orchestrator
│   ├── InputManager.ts         # Centralized 20-action Keyboard + Mouse0-4 remapping & toggle modes
│   ├── MenuDiorama.ts          # Live 3D Title Showcase Diorama with forged weapon pedestal
│   ├── PlayerController.ts     # Kinetic FPS movement: Sprint, Air-Dash, Breach Slide, Wall-Run & Vault
│   ├── WeaponMeshBuilder.ts    # Procedural 3D weapon viewmodels + live forged attachment geometry
│   └── WeaponSystem.ts         # Ballistics, recoil, reload FSM, inspect & diegetic ammo readouts
├── types/                      # Strict TypeScript definitions (game, progression, campaign, boss)
└── ui/                         # Swiss-Brutalist HUD, MainMenu, TacticalTerminal, Settings, Profiler & Modals
```

---

## Graphics Presets & Default Controls

| Quality Preset | Resolution Scale | Shadow Map | Max Active Shards | Post-Processing |
| :--- | :--- | :--- | :--- | :--- |
| `LOW` | `0.75x` | Off / `512px` | `120` | Minimal |
| `HIGH` | `1.00x` | `1024px` | `260` | Bloom + Vignette |
| `ULTRA` | `1.00x` | `2048px` | `420` | Bloom + Grain / CA + Volumetrics |
| `OVERDRIVE_RTX` | `Native DPR` | `4096px` | `640` | Full Selective Bloom + Volumetrics |

| Action | Default Binding | Notes |
| :--- | :--- | :--- |
| Move | `W A S D` | Fully remappable in Settings → Controls & Keybinds |
| Sprint / Air Dash | `L-SHIFT` | Mid-air tap triggers Vector Air-Dash (Skill K4) |
| Crouch / Breach Slide | `C` / `L-CTRL` | Hold or Toggle; sprint-slide shatters tempered glass |
| Jump / Wall-Run / Vault | `SPACE` | Jump alongside striped brutalist walls to wall-run |
| Fire / Rail Charge | `LMB (Mouse0)` | Hold & release for piercing Rail-Lance shot |
| Aim Down Sights | `RMB (Mouse2)` | Hold or Toggle; adjustable ADS sensitivity multiplier |
| Reload / Inspect | `R` / `V` | Shell-by-shell on M88; `V` inspects forged 3D attachments |
| Kinetic Arsenal | `1`–`5` / `Wheel` | Switch across all 5 procedural weapons |
| Chrono-Focus | `Q` | Dilates physics & audio low-pass; Repulse Wave (Skill C6) |
| Interact / Terminal | `E` / `TAB` | Decrypt Data Cores, trigger lifts, open Forge & Skill Tree |
| Engineering Profiler | `F3` | Live FPS sparkline, draw calls, Music DSP & 10s Benchmark |

---

## Quick Start

```bash
npm install
npm run dev
```

Run automated core logic & persistence unit tests:

```bash
npx tsx --test src/game/core.test.ts
```

Verify TypeScript lint & production bundle:

```bash
npm run lint
npm run build
```

---

## Deployment (Vercel & GitHub Pages)

The project uses `base: './'` and splits Three.js into a dedicated `three-vendor` chunk in `vite.config.ts` so static bundles resolve cleanly from both root domains and subpath hosts.

- **Vercel**: Connect the repository, keep Framework Preset as **Vite**, Build Command `npm run build`, Output Directory `dist`.
- **GitHub Pages**: Run `npm run build` and publish the `dist/` directory via GitHub Actions (`actions/upload-pages-artifact` + `actions/deploy-pages`) or `gh-pages -d dist`.
