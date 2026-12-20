import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import type { GraphicsSettings } from '../types/game';

const ShatterpointPostShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uChronoFactor: { value: 0 },
    uSpeedFactor: { value: 0 },
    uImpactPulse: { value: 0 },
    uGrainEnabled: { value: 1.0 },
    uVignetteStrength: { value: 0.32 },
    uGoldenVisor: { value: 0.0 },
    uEndingMode: { value: 0.0 }, // 0=normal, 1=SHATTER alpine daylight, 2=OVERRIDE gold, 3=BLACKOUT mono
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uChronoFactor;
    uniform float uSpeedFactor;
    uniform float uImpactPulse;
    uniform float uGrainEnabled;
    uniform float uVignetteStrength;
    uniform float uGoldenVisor;
    uniform float uEndingMode;

    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
    }

    vec3 acesFilm(vec3 x) {
      float a = 2.51;
      float b = 0.03;
      float c = 2.43;
      float d = 0.59;
      float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);

      // Subtle velocity/sprint radial pull at screen edges
      vec2 radialDir = dist > 0.0001 ? centered / dist : vec2(0.0);
      vec2 uv = vUv - radialDir * (uSpeedFactor * 0.014 * dist * dist);

      // Chromatic aberration intensifies sharply during Chrono-Focus or recoil pulse
      float caAmount = (0.0012 + uChronoFactor * 0.011 + uImpactPulse * 0.005) * uGrainEnabled;
      vec2 caOffset = centered * caAmount * (0.4 + dist * 1.4);

      float r = texture2D(tDiffuse, uv + caOffset).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv - caOffset).b;
      vec3 col = vec3(r, g, b);

      // Chrono-Focus subtle desaturation + crisp cyan rim grading
      if (uChronoFactor > 0.001) {
        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 desat = mix(col, vec3(luma) * vec3(0.86, 0.98, 1.12), uChronoFactor * 0.42);
        float edgeGlow = smoothstep(0.32, 0.78, dist) * uChronoFactor;
        col = desat + vec3(0.0, 0.42, 0.54) * edgeGlow * 0.35;
      }

      // Brief crimson recoil / critical impact edge pulse
      if (uImpactPulse > 0.001) {
        float edgePulse = smoothstep(0.28, 0.82, dist) * uImpactPulse;
        col += vec3(0.85, 0.08, 0.18) * edgePulse * 0.42;
      }

      // Phase 5: Golden Neural Visor (Ending B Unlock) luxury obsidian-gold grade
      if (uGoldenVisor > 0.5 && uEndingMode < 0.5) {
        float lumaG = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 goldGrade = mix(col * vec3(1.06, 0.98, 0.84), vec3(lumaG) * vec3(1.18, 0.94, 0.58), 0.24);
        float rimG = smoothstep(0.35, 0.85, dist);
        col = goldGrade + vec3(0.32, 0.21, 0.03) * rimG * 0.22;
      }

      // Phase 5: Ending Epilogue Real-Time Shader Grades
      if (uEndingMode > 0.5 && uEndingMode < 1.5) {
        // SHATTER: warm alpine daylight exposure lift
        col = mix(col, col * vec3(1.08, 1.04, 0.96) + vec3(0.04, 0.04, 0.05), 0.55);
      } else if (uEndingMode >= 1.5 && uEndingMode < 2.5) {
        // OVERRIDE: sovereign obsidian-gold brilliance
        float lumaO = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(col * vec3(1.15, 1.0, 0.72), vec3(lumaO) * vec3(1.32, 1.02, 0.48), 0.38);
      } else if (uEndingMode >= 2.5) {
        // BLACKOUT: stark high-contrast monochrome kill-switch aesthetic
        float lumaB = dot(col, vec3(0.299, 0.587, 0.114));
        float contrasted = smoothstep(0.06, 0.92, lumaB);
        col = mix(col, vec3(contrasted) * vec3(0.95, 0.98, 1.02), 0.88);
      }

      // Architectural vignette
      float vig = 1.0 - smoothstep(0.42, 0.96, dist) * (uVignetteStrength + uSpeedFactor * 0.14);
      col *= vig;

      // Subtle high-frequency analog film grain
      if (uGrainEnabled > 0.5) {
        float grain = (rand(vUv * vec2(1280.0, 720.0) + fract(uTime * 17.3)) - 0.5) * 0.022;
        col += grain;
      }

      // Subtle contrast polish (renderer already outputs linear -> ACES tone mapped)
      col = mix(col, acesFilm(col * 1.06), 0.18);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

export class PostProcessPipeline {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private renderPass: RenderPass;
  private bloomPass: UnrealBloomPass;
  private customPass: ShaderPass;
  private isSoftwareGl: boolean;
  private enabled = true;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    isSoftwareGl: boolean
  ) {
    this.renderer = renderer;
    this.isSoftwareGl = isSoftwareGl;
    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, width), Math.max(1, height)),
      0.62,
      0.42,
      0.84
    );
    this.composer.addPass(this.bloomPass);

    this.customPass = new ShaderPass(ShatterpointPostShader);
    this.customPass.renderToScreen = true;
    this.composer.addPass(this.customPass);
  }

  public applySettings(settings: GraphicsSettings): void {
    this.bloomPass.enabled = settings.bloomEnabled && settings.bloomIntensity > 0.01;
    this.bloomPass.strength = settings.bloomIntensity;
    this.bloomPass.radius = settings.preset === 'OVERDRIVE_RTX' ? 0.52 : 0.38;
    this.bloomPass.threshold = settings.preset === 'OVERDRIVE_RTX' ? 0.78 : 0.84;
    this.customPass.uniforms.uGrainEnabled.value = settings.filmGrainAndChromatic ? 1.0 : 0.0;
    this.enabled = settings.preset !== 'LOW' || settings.bloomEnabled || settings.filmGrainAndChromatic;
  }

  public updateUniforms(
    elapsedSec: number,
    chronoFactor: number,
    speedFactor: number,
    impactPulse: number
  ): void {
    this.customPass.uniforms.uTime.value = elapsedSec;
    this.customPass.uniforms.uChronoFactor.value = chronoFactor;
    this.customPass.uniforms.uSpeedFactor.value = speedFactor;
    this.customPass.uniforms.uImpactPulse.value = impactPulse;
  }

  public setVisualMode(goldenVisor: boolean, endingMode: 0 | 1 | 2 | 3): void {
    this.customPass.uniforms.uGoldenVisor.value = goldenVisor ? 1.0 : 0.0;
    this.customPass.uniforms.uEndingMode.value = endingMode;
  }

  public resize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.composer.setSize(w, h);
    this.bloomPass.resolution.set(w, h);
  }

  public render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    // On software WebGL (headless SwiftShader), render directly to keep frame pacing responsive
    if (this.isSoftwareGl || !this.enabled) {
      this.renderer.render(scene, camera);
      return;
    }
    this.composer.render();
  }

  public dispose(): void {
    this.bloomPass.dispose();
    this.composer.dispose();
  }
}
