import React, { useEffect, useState } from 'react';
import type {
  CrosshairColorId,
  CrosshairPreset,
  GraphicsSettings,
  QualityPreset,
  ToggleHoldMode,
} from '../types/game';
import { applyPresetToSettings } from '../game/rules';
import {
  ACTION_METADATA_LIST,
  formatInputCode,
  mouseButtonToCode,
  type ActionId,
  type KeybindMap,
} from '../game/InputManager';

export type SettingsTabId = 'video' | 'audio' | 'controls' | 'gameplay';

interface SettingsModalProps {
  settings: GraphicsSettings;
  keybinds: KeybindMap;
  initialTab?: SettingsTabId;
  sandboxOverride?: boolean;
  onToggleSandboxOverride?: () => void;
  goldenVisorUnlocked?: boolean;
  goldenVisorEnabled?: boolean;
  onToggleGoldenVisor?: (enabled: boolean) => void;
  onChange: (next: GraphicsSettings) => void;
  onRebindAction: (action: ActionId, code: string) => void;
  onResetKeybinds: () => void;
  onKeybindCaptureChange?: (capturing: boolean) => void;
  onClose: () => void;
}

const PRESETS: QualityPreset[] = ['LOW', 'HIGH', 'ULTRA', 'OVERDRIVE_RTX'];
const SHADOW_SIZES: Array<512 | 1024 | 2048 | 4096> = [512, 1024, 2048, 4096];
const RES_SCALES: Array<{ value: 0.75 | 1.0 | 1.5; label: string }> = [
  { value: 0.75, label: '0.75X' },
  { value: 1.0, label: '1.0X' },
  { value: 1.5, label: 'NATIVE DPR' },
];
const CROSSHAIR_PRESETS: Array<{ id: CrosshairPreset; label: string }> = [
  { id: 'DYNAMIC', label: 'DYNAMIC' },
  { id: 'STATIC_DOT', label: 'STATIC DOT' },
  { id: 'MINIMAL_BRACKET', label: 'MINIMAL BRACKET' },
];
const CROSSHAIR_COLORS: Array<{ id: CrosshairColorId; label: string; hex: string }> = [
  { id: 'WHITE', label: 'WHITE', hex: '#E4E6EB' },
  { id: 'CYAN', label: 'CYAN', hex: '#00F0FF' },
  { id: 'CRIMSON', label: 'CRIMSON', hex: '#FF1E42' },
  { id: 'GOLD', label: 'GOLD', hex: '#FFB800' },
];

const TABS: Array<{ id: SettingsTabId; label: string }> = [
  { id: 'video', label: 'VIDEO' },
  { id: 'audio', label: 'AUDIO' },
  { id: 'controls', label: 'CONTROLS & KEYBINDS' },
  { id: 'gameplay', label: 'GAMEPLAY & SANDBOX' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  keybinds,
  initialTab = 'video',
  sandboxOverride = false,
  onToggleSandboxOverride,
  goldenVisorUnlocked = false,
  goldenVisorEnabled = false,
  onToggleGoldenVisor,
  onChange,
  onRebindAction,
  onResetKeybinds,
  onKeybindCaptureChange,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);
  const [capturingAction, setCapturingAction] = useState<ActionId | null>(null);

  useEffect(() => {
    onKeybindCaptureChange?.(capturingAction !== null);
    return () => {
      onKeybindCaptureChange?.(false);
    };
  }, [capturingAction, onKeybindCaptureChange]);

  useEffect(() => {
    if (!capturingAction) return;

    const handleCaptureKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setCapturingAction(null);
        return;
      }
      onRebindAction(capturingAction, e.code);
      setCapturingAction(null);
    };

    const handleCaptureMouse = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const code = mouseButtonToCode(e.button);
      onRebindAction(capturingAction, code);
      setCapturingAction(null);
    };

    const handleBlockContext = (e: MouseEvent) => {
      e.preventDefault();
    };

    window.addEventListener('keydown', handleCaptureKey, true);
    window.addEventListener('mousedown', handleCaptureMouse, true);
    window.addEventListener('contextmenu', handleBlockContext, true);
    return () => {
      window.removeEventListener('keydown', handleCaptureKey, true);
      window.removeEventListener('mousedown', handleCaptureMouse, true);
      window.removeEventListener('contextmenu', handleBlockContext, true);
    };
  }, [capturingAction, onRebindAction]);

  const updateField = <K extends keyof GraphicsSettings>(key: K, value: GraphicsSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  const renderModeToggle = (
    label: string,
    value: ToggleHoldMode,
    onSelect: (mode: ToggleHoldMode) => void
  ) => (
    <div className="flex items-center justify-between gap-2 border border-white/15 bg-[#121622] px-3 py-2">
      <span className="font-mono-tech text-[11px] text-[#E4E6EB]/85">{label}</span>
      <div className="flex items-center gap-1">
        {(['hold', 'toggle'] as ToggleHoldMode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => onSelect(m)}
            className={`px-2.5 py-1 font-mono-tech text-[10px] border cursor-pointer uppercase ${
              value === m
                ? 'bg-[#00F0FF] border-[#00F0FF] text-[#07080C] font-bold'
                : 'bg-[#0a0d14] border-white/15 text-[#E4E6EB]/65 hover:border-white/40'
            }`}
          >
            {m}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Engine Settings and Keybinds"
      data-ui-modal="true"
      data-testid="settings-modal"
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#07080C]/86"
    >
      <div className="w-full max-w-3xl max-h-[92vh] flex flex-col bg-[#0c0f17] border border-white/20 text-[#E4E6EB]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/15 shrink-0">
          <div>
            <h2 className="font-display font-bold text-xl tracking-[0.12em]">
              SETTINGS &amp; KEYBIND MATRIX
            </h2>
            <p className="font-mono-tech text-[10px] text-[#E4E6EB]/60 mt-0.5">
              INSTANT LIVE APPLY · PERSISTED TO LOCAL PROFILE
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="px-3 py-1.5 border border-white/25 hover:border-[#FF1E42] hover:text-[#FF1E42] font-mono-tech text-xs cursor-pointer"
          >
            CLOSE [ESC]
          </button>
        </div>

        {/* 4-Tab Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-white/15 bg-[#090c12] shrink-0">
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`settings-tab-${tab.id}`}
                onClick={() => {
                  setCapturingAction(null);
                  setActiveTab(tab.id);
                }}
                className={`px-3 py-3 font-mono-tech text-[11px] font-bold tracking-[0.12em] border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-[#FF1E42] bg-[#121726] text-[#E4E6EB]'
                    : 'border-transparent text-[#E4E6EB]/55 hover:text-[#E4E6EB]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Scrollable Tab Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          {/* ================= VIDEO TAB ================= */}
          {activeTab === 'video' && (
            <>
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="font-mono-tech text-xs tracking-[0.16em] text-[#E4E6EB]/80">
                    QUALITY PRESET
                  </label>
                  <span className="font-mono-tech text-xs text-[#00F0FF] tabular-nums">
                    SHARDS: {settings.maxShards} · DPR CAP: {settings.dprCap.toFixed(1)}X
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {PRESETS.map((preset) => {
                    const active = settings.preset === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => onChange(applyPresetToSettings(settings, preset))}
                        className={`px-3 py-2.5 font-mono-tech text-xs font-semibold tracking-[0.1em] border cursor-pointer transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#FF1E42] border-[#FF1E42] text-[#07080C]'
                            : 'bg-[#121622] border-white/15 text-[#E4E6EB]/80 hover:border-white/40'
                        }`}
                      >
                        {preset.replace('_', ' ')}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-white/10">
                <div>
                  <div className="flex items-center justify-between mb-2 font-mono-tech text-xs">
                    <label htmlFor="fov-slider" className="text-[#E4E6EB]/80">
                      FIELD OF VIEW
                    </label>
                    <span className="text-[#00F0FF] tabular-nums">{settings.fov}°</span>
                  </div>
                  <input
                    id="fov-slider"
                    type="range"
                    min={75}
                    max={110}
                    step={1}
                    value={settings.fov}
                    onChange={(e) => updateField('fov', Number(e.target.value))}
                    className="brutalist-slider"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2 font-mono-tech text-xs">
                    <span className="text-[#E4E6EB]/80">RESOLUTION SCALE</span>
                    <span className="text-[#00F0FF]">
                      {settings.resolutionScale >= 1.4
                        ? 'NATIVE DPR'
                        : `${settings.resolutionScale.toFixed(2)}X`}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {RES_SCALES.map((rs) => (
                      <button
                        key={rs.value}
                        type="button"
                        onClick={() => updateField('resolutionScale', rs.value)}
                        className={`py-1.5 font-mono-tech text-[11px] border cursor-pointer ${
                          Math.abs(settings.resolutionScale - rs.value) < 0.05
                            ? 'bg-[#00F0FF] border-[#00F0FF] text-[#07080C] font-bold'
                            : 'bg-[#121622] border-white/15 text-[#E4E6EB]/75 hover:border-white/40'
                        }`}
                      >
                        {rs.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-white/10">
                <div>
                  <div className="flex items-center justify-between mb-2 font-mono-tech text-xs">
                    <label htmlFor="bloom-slider" className="text-[#E4E6EB]/80">
                      BLOOM INTENSITY
                    </label>
                    <span className="text-[#00F0FF] tabular-nums">
                      {settings.bloomEnabled ? settings.bloomIntensity.toFixed(2) : 'OFF'}
                    </span>
                  </div>
                  <input
                    id="bloom-slider"
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={settings.bloomIntensity}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onChange({
                        ...settings,
                        bloomIntensity: val,
                        bloomEnabled: val > 0.01,
                      });
                    }}
                    className="brutalist-slider"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2 font-mono-tech text-xs">
                    <span className="text-[#E4E6EB]/80">SHADOW MAP RESOLUTION</span>
                    <span className="text-[#00F0FF] tabular-nums">{settings.shadowResolution}PX</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {SHADOW_SIZES.map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => updateField('shadowResolution', sz)}
                        className={`py-1.5 font-mono-tech text-[11px] border cursor-pointer ${
                          settings.shadowResolution === sz
                            ? 'bg-[#00F0FF] border-[#00F0FF] text-[#07080C] font-bold'
                            : 'bg-[#121622] border-white/15 text-[#E4E6EB]/75 hover:border-white/40'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => updateField('bloomEnabled', !settings.bloomEnabled)}
                  className={`px-3.5 py-2.5 border font-mono-tech text-xs flex items-center justify-between cursor-pointer ${
                    settings.bloomEnabled
                      ? 'border-[#00F0FF] bg-[#00F0FF]/10 text-[#E4E6EB]'
                      : 'border-white/15 bg-[#121622] text-[#E4E6EB]/60'
                  }`}
                >
                  <span>BLOOM</span>
                  <span>{settings.bloomEnabled ? 'ON' : 'OFF'}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateField('filmGrainAndChromatic', !settings.filmGrainAndChromatic)
                  }
                  className={`px-3.5 py-2.5 border font-mono-tech text-xs flex items-center justify-between cursor-pointer ${
                    settings.filmGrainAndChromatic
                      ? 'border-[#00F0FF] bg-[#00F0FF]/10 text-[#E4E6EB]'
                      : 'border-white/15 bg-[#121622] text-[#E4E6EB]/60'
                  }`}
                >
                  <span>GRAIN / CA</span>
                  <span>{settings.filmGrainAndChromatic ? 'ON' : 'OFF'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => updateField('volumetricShafts', !settings.volumetricShafts)}
                  className={`px-3.5 py-2.5 border font-mono-tech text-xs flex items-center justify-between cursor-pointer ${
                    settings.volumetricShafts
                      ? 'border-[#00F0FF] bg-[#00F0FF]/10 text-[#E4E6EB]'
                      : 'border-white/15 bg-[#121622] text-[#E4E6EB]/60'
                  }`}
                >
                  <span>VOLUMETRIC SHAFTS</span>
                  <span>{settings.volumetricShafts ? 'ON' : 'OFF'}</span>
                </button>
              </div>
            </>
          )}

          {/* ================= AUDIO TAB ================= */}
          {activeTab === 'audio' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                  <div className="flex items-center justify-between mb-2 font-mono-tech text-xs">
                    <label htmlFor="master-vol" className="text-[#E4E6EB]/80">
                      MASTER VOLUME
                    </label>
                    <span className="text-[#FFB800] tabular-nums">
                      {Math.round(settings.masterVolume * 100)}%
                    </span>
                  </div>
                  <input
                    id="master-vol"
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={settings.masterVolume}
                    onChange={(e) => updateField('masterVolume', Number(e.target.value))}
                    className="brutalist-slider"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2 font-mono-tech text-xs">
                    <label htmlFor="music-vol" className="text-[#E4E6EB]/80">
                      ADAPTIVE MUSIC VOLUME
                    </label>
                    <span className="text-[#00F0FF] tabular-nums">
                      {Math.round(settings.musicVolume * 100)}%
                    </span>
                  </div>
                  <input
                    id="music-vol"
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={settings.musicVolume}
                    onChange={(e) => updateField('musicVolume', Number(e.target.value))}
                    className="brutalist-slider"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2 font-mono-tech text-xs">
                    <label htmlFor="sfx-vol" className="text-[#E4E6EB]/80">
                      SFX &amp; BALLISTICS VOLUME
                    </label>
                    <span className="text-[#FFB800] tabular-nums">
                      {Math.round(settings.sfxVolume * 100)}%
                    </span>
                  </div>
                  <input
                    id="sfx-vol"
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={settings.sfxVolume}
                    onChange={(e) => updateField('sfxVolume', Number(e.target.value))}
                    className="brutalist-slider"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2 font-mono-tech text-xs">
                    <label htmlFor="amb-vol" className="text-[#E4E6EB]/80">
                      AMBIENT HALL VOLUME
                    </label>
                    <span className="text-[#FFB800] tabular-nums">
                      {Math.round(settings.ambientVolume * 100)}%
                    </span>
                  </div>
                  <input
                    id="amb-vol"
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={settings.ambientVolume}
                    onChange={(e) => updateField('ambientVolume', Number(e.target.value))}
                    className="brutalist-slider"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2 font-mono-tech text-xs">
                    <label htmlFor="comms-vol" className="text-[#E4E6EB]/80">
                      RADIO COMMS VOLUME
                    </label>
                    <span className="text-[#FFB800] tabular-nums">
                      {Math.round(settings.commsVolume * 100)}%
                    </span>
                  </div>
                  <input
                    id="comms-vol"
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={settings.commsVolume}
                    onChange={(e) => updateField('commsVolume', Number(e.target.value))}
                    className="brutalist-slider"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-white/10">
                <button
                  type="button"
                  data-testid="toggle-adaptive-music"
                  onClick={() => updateField('adaptiveMusicEnabled', !settings.adaptiveMusicEnabled)}
                  className={`px-4 py-3 border font-mono-tech text-xs flex items-center justify-between cursor-pointer ${
                    settings.adaptiveMusicEnabled
                      ? 'border-[#00F0FF] bg-[#00F0FF]/10 text-[#E4E6EB]'
                      : 'border-white/15 bg-[#121622] text-[#E4E6EB]/60'
                  }`}
                >
                  <span>ADAPTIVE SYNTH SOUNDTRACK</span>
                  <span className="font-bold">{settings.adaptiveMusicEnabled ? 'ON' : 'OFF'}</span>
                </button>

                <button
                  type="button"
                  data-testid="toggle-spatial-audio"
                  onClick={() => updateField('spatialAudioEnabled', !settings.spatialAudioEnabled)}
                  className={`px-4 py-3 border font-mono-tech text-xs flex items-center justify-between cursor-pointer ${
                    settings.spatialAudioEnabled
                      ? 'border-[#00F0FF] bg-[#00F0FF]/10 text-[#E4E6EB]'
                      : 'border-white/15 bg-[#121622] text-[#E4E6EB]/60'
                  }`}
                >
                  <span>3D HRTF + HALL CONVOLUTION REVERB</span>
                  <span className="font-bold">{settings.spatialAudioEnabled ? 'ON' : 'OFF'}</span>
                </button>
              </div>
            </>
          )}

          {/* ================= CONTROLS & KEYBINDS TAB ================= */}
          {activeTab === 'controls' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                <div>
                  <div className="flex items-center justify-between mb-2 font-mono-tech text-xs">
                    <label htmlFor="sens-slider" className="text-[#E4E6EB]/80">
                      MOUSE SENS
                    </label>
                    <span className="text-[#00F0FF] tabular-nums">
                      {settings.mouseSensitivity.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id="sens-slider"
                    type="range"
                    min={0.2}
                    max={3.0}
                    step={0.05}
                    value={settings.mouseSensitivity}
                    onChange={(e) => updateField('mouseSensitivity', Number(e.target.value))}
                    className="brutalist-slider"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2 font-mono-tech text-xs">
                    <label htmlFor="ads-sens-slider" className="text-[#E4E6EB]/80">
                      ADS SENS MULT
                    </label>
                    <span className="text-[#00F0FF] tabular-nums">
                      {settings.adsSensitivityMult.toFixed(2)}X
                    </span>
                  </div>
                  <input
                    id="ads-sens-slider"
                    type="range"
                    min={0.25}
                    max={1.25}
                    step={0.05}
                    value={settings.adsSensitivityMult}
                    onChange={(e) => updateField('adsSensitivityMult', Number(e.target.value))}
                    className="brutalist-slider"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2 font-mono-tech text-xs">
                    <label htmlFor="shake-slider" className="text-[#E4E6EB]/80">
                      SCREEN SHAKE
                    </label>
                    <span className="text-[#FFB800] tabular-nums">
                      {Math.round(settings.screenShakeIntensity * 100)}%
                    </span>
                  </div>
                  <input
                    id="shake-slider"
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={settings.screenShakeIntensity}
                    onChange={(e) => updateField('screenShakeIntensity', Number(e.target.value))}
                    className="brutalist-slider"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-3 border-t border-white/10">
                {renderModeToggle('ADS MODE', settings.adsMode, (m) => updateField('adsMode', m))}
                {renderModeToggle('CROUCH / SLIDE MODE', settings.crouchMode, (m) =>
                  updateField('crouchMode', m)
                )}

                <button
                  type="button"
                  onClick={() => updateField('invertY', !settings.invertY)}
                  className={`px-3 py-2 border font-mono-tech text-[11px] flex items-center justify-between cursor-pointer ${
                    settings.invertY
                      ? 'border-[#FF1E42] bg-[#FF1E42]/12 text-[#E4E6EB]'
                      : 'border-white/15 bg-[#121622] text-[#E4E6EB]/70'
                  }`}
                >
                  <span>INVERT MOUSE Y-AXIS</span>
                  <span className="font-bold">{settings.invertY ? 'INVERTED' : 'STANDARD'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => updateField('headbobEnabled', !settings.headbobEnabled)}
                  className={`px-3 py-2 border font-mono-tech text-[11px] flex items-center justify-between cursor-pointer ${
                    settings.headbobEnabled
                      ? 'border-[#00F0FF] bg-[#00F0FF]/10 text-[#E4E6EB]'
                      : 'border-white/15 bg-[#121622] text-[#E4E6EB]/70'
                  }`}
                >
                  <span>CAMERA HEADBOB</span>
                  <span className="font-bold">{settings.headbobEnabled ? 'ON' : 'OFF'}</span>
                </button>
              </div>

              {/* Interactive Keybind Table */}
              <div className="pt-4 border-t border-white/15">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <div className="font-mono-tech text-xs font-bold tracking-[0.14em] text-[#E4E6EB]">
                      INTERACTIVE KEYBINDING MATRIX (KEYBOARD &amp; MOUSE0–MOUSE4)
                    </div>
                    <div className="font-mono-tech text-[10px] text-[#E4E6EB]/55 mt-0.5">
                      CLICK ANY BIND TO REASSIGN · CONFLICTS AUTOMATICALLY SWAP
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="btn-reset-keybinds"
                    onClick={() => {
                      setCapturingAction(null);
                      onResetKeybinds();
                    }}
                    className="px-3 py-1.5 border border-white/25 hover:border-[#FFB800] hover:text-[#FFB800] font-mono-tech text-[10px] tracking-[0.14em] cursor-pointer"
                  >
                    RESET DEFAULTS
                  </button>
                </div>

                {capturingAction && (
                  <div
                    data-testid="keybind-capture-banner"
                    className="mb-3 px-4 py-2.5 border border-[#FF1E42] bg-[#FF1E42]/15 font-mono-tech text-xs text-[#E4E6EB] flex items-center justify-between"
                  >
                    <span>
                      LISTENING FOR <strong className="text-[#FF1E42]">{capturingAction}</strong> —
                      PRESS ANY KEY OR MOUSE BUTTON
                    </span>
                    <span className="text-[10px] text-[#E4E6EB]/75">ESC TO CANCEL</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {ACTION_METADATA_LIST.map((meta) => {
                    const isListening = capturingAction === meta.id;
                    const boundCode = keybinds[meta.id] ?? meta.defaultCode;
                    return (
                      <div
                        key={meta.id}
                        className={`flex items-center justify-between gap-2 px-3 py-2 border ${
                          isListening
                            ? 'border-[#FF1E42] bg-[#FF1E42]/15'
                            : 'border-white/10 bg-[#10141f]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-mono-tech text-[11px] text-[#E4E6EB] truncate">
                            {meta.label}
                          </div>
                          <div className="font-mono-tech text-[9px] text-[#E4E6EB]/45">
                            {meta.category}
                          </div>
                        </div>
                        <button
                          type="button"
                          data-testid={`rebind-${meta.id}`}
                          onClick={() =>
                            setCapturingAction(isListening ? null : meta.id)
                          }
                          className={`px-3 py-1 font-mono-tech text-[11px] font-bold border min-w-[84px] text-center cursor-pointer transition-colors ${
                            isListening
                              ? 'bg-[#FF1E42] border-[#FF1E42] text-[#07080C]'
                              : 'bg-[#080b10] border-white/25 hover:border-[#00F0FF] text-[#00F0FF]'
                          }`}
                        >
                          {isListening ? 'PRESS...' : formatInputCode(boundCode)}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* ================= GAMEPLAY & SANDBOX TAB ================= */}
          {activeTab === 'gameplay' && (
            <>
              {/* Crosshair Customization */}
              <div className="space-y-4">
                <div>
                  <div className="font-mono-tech text-xs tracking-[0.14em] text-[#E4E6EB]/80 mb-2">
                    CROSSHAIR PRESET
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {CROSSHAIR_PRESETS.map((cp) => (
                      <button
                        key={cp.id}
                        type="button"
                        data-testid={`crosshair-preset-${cp.id}`}
                        onClick={() => updateField('crosshairPreset', cp.id)}
                        className={`py-2.5 font-mono-tech text-xs border cursor-pointer ${
                          settings.crosshairPreset === cp.id
                            ? 'bg-[#00F0FF] border-[#00F0FF] text-[#07080C] font-bold'
                            : 'bg-[#121622] border-white/15 text-[#E4E6EB]/80 hover:border-white/40'
                        }`}
                      >
                        {cp.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="font-mono-tech text-xs tracking-[0.14em] text-[#E4E6EB]/80 mb-2">
                    CROSSHAIR COLOR
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {CROSSHAIR_COLORS.map((col) => (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => updateField('crosshairColor', col.id)}
                        className={`py-2 px-3 font-mono-tech text-xs border flex items-center justify-center gap-2 cursor-pointer ${
                          settings.crosshairColor === col.id
                            ? 'border-white bg-[#1a2030] text-white font-bold'
                            : 'border-white/15 bg-[#121622] text-[#E4E6EB]/75 hover:border-white/40'
                        }`}
                      >
                        <span
                          className="inline-block w-2.5 h-2.5"
                          style={{ backgroundColor: col.hex }}
                          aria-hidden="true"
                        />
                        <span>{col.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                  <button
                    type="button"
                    data-testid="toggle-damage-numbers"
                    onClick={() =>
                      updateField('damageNumbersEnabled', !settings.damageNumbersEnabled)
                    }
                    className={`px-3.5 py-2.5 border font-mono-tech text-xs flex items-center justify-between cursor-pointer ${
                      settings.damageNumbersEnabled
                        ? 'border-[#00F0FF] bg-[#00F0FF]/10 text-[#E4E6EB]'
                        : 'border-white/15 bg-[#121622] text-[#E4E6EB]/60'
                    }`}
                  >
                    <span>FLOATING DAMAGE NUMBERS</span>
                    <span className="font-bold">
                      {settings.damageNumbersEnabled ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="toggle-telemetry-feed"
                    onClick={() =>
                      updateField('telemetryFeedEnabled', !settings.telemetryFeedEnabled)
                    }
                    className={`px-3.5 py-2.5 border font-mono-tech text-xs flex items-center justify-between cursor-pointer ${
                      settings.telemetryFeedEnabled
                        ? 'border-[#00F0FF] bg-[#00F0FF]/10 text-[#E4E6EB]'
                        : 'border-white/15 bg-[#121622] text-[#E4E6EB]/60'
                    }`}
                  >
                    <span>COMBAT STYLE FEED</span>
                    <span className="font-bold">
                      {settings.telemetryFeedEnabled ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Phase 5 Ending B Reward: Golden Neural Visor Post-Process Shader */}
              {onToggleGoldenVisor && (
                <div className="pt-4 border-t border-white/10">
                  <div
                    className={`flex flex-wrap items-center justify-between gap-3 border p-3.5 ${
                      goldenVisorUnlocked || sandboxOverride
                        ? 'border-[#FFB800]/55 bg-[#FFB800]/10'
                        : 'border-white/12 bg-[#10141f]/70'
                    }`}
                  >
                    <div>
                      <div className="font-mono-tech text-xs font-bold tracking-[0.16em] text-[#FFB800]">
                        GOLDEN NEURAL VISOR SHADER (NG+ SOVEREIGN)
                      </div>
                      <p className="font-mono-tech text-[10px] text-[#E4E6EB]/70 mt-1">
                        {goldenVisorUnlocked || sandboxOverride
                          ? 'Applies brushed-gold spectral grading and sovereign optical framing across all sectors.'
                          : 'LOCKED — Complete Sector 06 Core Zero via Ending B (OVERRIDE PROTOCOL) or enable Sandbox Override.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="toggle-golden-visor"
                      disabled={!goldenVisorUnlocked && !sandboxOverride}
                      onClick={() => onToggleGoldenVisor(!goldenVisorEnabled)}
                      className={`px-4 py-2 font-mono-tech text-xs font-bold tracking-[0.16em] border whitespace-nowrap transition-colors ${
                        !goldenVisorUnlocked && !sandboxOverride
                          ? 'bg-[#0b0e16] border-white/10 text-white/30 cursor-not-allowed'
                          : goldenVisorEnabled
                            ? 'bg-[#FFB800] border-[#FFB800] text-[#07080C] cursor-pointer'
                            : 'bg-[#121622] border-white/25 text-[#E4E6EB] hover:border-[#FFB800] cursor-pointer'
                      }`}
                    >
                      {!goldenVisorUnlocked && !sandboxOverride
                        ? 'LOCKED'
                        : goldenVisorEnabled
                          ? 'VISOR ACTIVE'
                          : 'VISOR OFF'}
                    </button>
                  </div>
                </div>
              )}

              {/* Phase 4 Progression Sandbox Override */}
              {onToggleSandboxOverride && (
                <div className="pt-4 border-t border-white/10">
                  <div className="flex flex-wrap items-center justify-between gap-3 border border-[#FFB800]/35 bg-[#FFB800]/8 p-3.5">
                    <div>
                      <div className="font-mono-tech text-xs font-bold tracking-[0.16em] text-[#FFB800]">
                        SANDBOX OVERRIDE (ALL SECTORS, WEAPONS &amp; MAX RESOURCES)
                      </div>
                      <p className="font-mono-tech text-[10px] text-[#E4E6EB]/70 mt-1">
                        Unlocks all 6 Story Sectors, Lv 25, 36 SP, all 5 weapons, 25,000 Shards &amp;
                        20 Prism Cores for instant testing. Authentic save is preserved.
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="toggle-sandbox-override"
                      onClick={onToggleSandboxOverride}
                      className={`px-4 py-2 font-mono-tech text-xs font-bold tracking-[0.16em] border cursor-pointer whitespace-nowrap transition-colors ${
                        sandboxOverride
                          ? 'bg-[#FFB800] border-[#FFB800] text-[#07080C]'
                          : 'bg-[#121622] border-white/25 text-[#E4E6EB] hover:border-[#FFB800]'
                      }`}
                    >
                      {sandboxOverride ? 'SANDBOX ON' : 'SANDBOX OFF'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-white/15 flex items-center justify-between shrink-0">
          <span className="font-mono-tech text-[10px] text-[#E4E6EB]/45">
            SHATTERPOINT // PROTOCOL 09 · BUILD 1.0
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2 bg-[#E4E6EB] hover:bg-[#00F0FF] text-[#07080C] font-display font-bold text-xs tracking-[0.16em] cursor-pointer"
          >
            APPLY &amp; RETURN
          </button>
        </div>
      </div>
    </div>
  );
};
