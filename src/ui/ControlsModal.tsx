import React from 'react';
import { formatInputCode, type KeybindMap } from '../game/InputManager';

interface ControlsModalProps {
  keybinds: KeybindMap;
  onOpenRebindSettings?: () => void;
  onClose: () => void;
}

export const ControlsModal: React.FC<ControlsModalProps> = ({
  keybinds,
  onOpenRebindSettings,
  onClose,
}) => {
  const moveKeys = `${formatInputCode(keybinds.MOVE_FORWARD)} ${formatInputCode(
    keybinds.MOVE_LEFT
  )} ${formatInputCode(keybinds.MOVE_BACK)} ${formatInputCode(keybinds.MOVE_RIGHT)}`;

  const CONTROL_ROWS: Array<{ keys: string; action: string; detail: string }> = [
    {
      keys: moveKeys,
      action: 'Tactical Movement',
      detail: 'Crisp ground acceleration & air control',
    },
    {
      keys: formatInputCode(keybinds.SPRINT),
      action: 'Sprint / Air Dash (K4)',
      detail: 'Tactical sprint; tap mid-air with Vector Air-Dash unlocked',
    },
    {
      keys: formatInputCode(keybinds.CROUCH_SLIDE),
      action: 'Breach Slide / Kinetic Slam (K6)',
      detail: 'Sprint-slide to breach glass; hold mid-air to slam shockwave',
    },
    {
      keys: formatInputCode(keybinds.JUMP),
      action: 'Jump / Wall-Run / Vault',
      detail: 'Jump alongside striped walls to run & kick; vault waist cover',
    },
    {
      keys: formatInputCode(keybinds.FIRE),
      action: 'Fire / Hold Rail Charge',
      detail: 'Fire active weapon; hold & release for Rail-Lance piercing shot',
    },
    {
      keys: formatInputCode(keybinds.ADS),
      action: 'Aim Down Sights (ADS)',
      detail: 'Iron sights, holo/thermal optic, or 38° Rail-Lance rangefinder',
    },
    {
      keys: formatInputCode(keybinds.RELOAD),
      action: 'Tactical Reload',
      detail: 'Interruptible shell-by-shell on M88; mag/drum swap on others',
    },
    {
      keys: `${formatInputCode(keybinds.WEAPON_1)}–${formatInputCode(keybinds.WEAPON_5)} / WHEEL`,
      action: '5-Weapon Kinetic Arsenal',
      detail: 'K-9 · VX-47 · M88 Shotgun · Rail-Lance · Prism-Arc Launcher',
    },
    {
      keys: formatInputCode(keybinds.INSPECT_WEAPON),
      action: 'Inspect Weapon',
      detail: 'Tilt & rotate forged weapon attachments through light shafts',
    },
    {
      keys: formatInputCode(keybinds.CHRONO_FOCUS),
      action: 'Chrono-Focus (Slow-Mo)',
      detail: 'Dilates world physics & emits Repulse Wave when C6 unlocked',
    },
    {
      keys: formatInputCode(keybinds.TACTICAL_TERMINAL),
      action: 'Tactical Terminal',
      detail: '18-node Neural Skill Matrix, Live 3D Weapon Forge & Save Dossier',
    },
    {
      keys: formatInputCode(keybinds.INTERACT),
      action: 'Interact / Combat Console',
      detail: 'Decrypt Data Cores, activate lifts, or select Bounty Contracts',
    },
    {
      keys: `${formatInputCode(keybinds.TOGGLE_PROFILER)} / ESC`,
      action: 'Profiler & Pause',
      detail: 'Toggle live telemetry & 10s Benchmark or pause simulation',
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Controls Briefing"
      data-ui-modal="true"
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#07080C]/85"
    >
      <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto bg-[#0c0f17] border border-white/20 text-[#E4E6EB]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/15">
          <div>
            <h2 className="font-display font-bold text-xl tracking-[0.12em]">
              CONTROLS BRIEFING
            </h2>
            <p className="font-mono-tech text-[11px] text-[#E4E6EB]/60 mt-0.5">
              LIVE ACTIVE KEYBINDINGS · PROTOCOL 09 COMBAT MANUAL
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Controls Briefing"
            className="px-3 py-1.5 border border-white/25 hover:border-[#FF1E42] hover:text-[#FF1E42] font-mono-tech text-xs cursor-pointer"
          >
            CLOSE
          </button>
        </div>

        <div className="divide-y divide-white/10 px-6 py-2">
          {CONTROL_ROWS.map((row) => (
            <div
              key={row.action}
              className="py-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
            >
              <div className="sm:col-span-3 font-mono-tech text-xs font-bold text-[#00F0FF]">
                {row.keys}
              </div>
              <div className="sm:col-span-4 font-display font-semibold text-sm text-[#E4E6EB]">
                {row.action}
              </div>
              <div className="sm:col-span-5 text-xs text-[#E4E6EB]/65">{row.detail}</div>
            </div>
          ))}
        </div>

        <div className="px-6 py-4 border-t border-white/15 flex items-center justify-between gap-3">
          {onOpenRebindSettings ? (
            <button
              type="button"
              onClick={onOpenRebindSettings}
              className="px-4 py-2 border border-[#00F0FF]/65 text-[#00F0FF] hover:bg-[#00F0FF] hover:text-[#07080C] font-mono-tech text-xs font-bold tracking-[0.14em] cursor-pointer"
            >
              REMAP KEYBINDS
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2.5 bg-[#E4E6EB] hover:bg-[#00F0FF] text-[#07080C] font-display font-bold text-xs tracking-[0.16em] cursor-pointer"
          >
            UNDERSTOOD
          </button>
        </div>
      </div>
    </div>
  );
};
