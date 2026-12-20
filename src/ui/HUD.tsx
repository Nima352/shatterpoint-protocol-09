import React from 'react';
import type {
  CrosshairColorId,
  GraphicsSettings,
  HUDTelemetry,
  StyleRank,
  WeaponId,
} from '../types/game';
import { formatInputCode, type ActionId, type KeybindMap } from '../game/InputManager';
import { CommsOverlay } from './CommsOverlay';

interface HUDProps {
  hud: HUDTelemetry;
  keybinds: KeybindMap;
  settings: GraphicsSettings;
  onPause: () => void;
  onOpenTerminal: () => void;
  onToggleMute: () => void;
  onSwitchWeapon: (id: WeaponId) => void;
  onRequestLock: () => void;
}

const CROSSHAIR_COLOR_HEX: Record<CrosshairColorId, string> = {
  WHITE: '#E4E6EB',
  CYAN: '#00F0FF',
  CRIMSON: '#FF1E42',
  GOLD: '#FFB800',
};

const SLOT_ACTION_IDS: Record<number, ActionId> = {
  1: 'WEAPON_1',
  2: 'WEAPON_2',
  3: 'WEAPON_3',
  4: 'WEAPON_4',
  5: 'WEAPON_5',
};

const STYLE_RANK_COLORS: Record<StyleRank, string> = {
  D: '#E4E6EB',
  C: '#CBD5E1',
  B: '#00F0FF',
  A: '#00F0FF',
  S: '#FFB800',
  SS: '#FFB800',
  APEX: '#FF1E42',
};

const COMPASS_CARDINALS: Array<{ deg: number; label: string; major: boolean }> = [
  { deg: 0, label: 'N', major: true },
  { deg: 45, label: 'NE', major: false },
  { deg: 90, label: 'E', major: true },
  { deg: 135, label: 'SE', major: false },
  { deg: 180, label: 'S', major: true },
  { deg: 225, label: 'SW', major: false },
  { deg: 270, label: 'W', major: true },
  { deg: 315, label: 'NW', major: false },
];

function wrapAngleDeg(deg: number): number {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (d < -180) d += 360;
  return d;
}

const WeaponSilhouetteSVG: React.FC<{ weaponId: WeaponId }> = ({ weaponId }) => {
  switch (weaponId) {
    case 'k9_spectre':
      return (
        <svg width="76" height="32" viewBox="0 0 78 34" fill="none" aria-hidden="true">
          <path d="M6 7H62V15H30L24 31H13L18 16H6V7Z" fill="#E4E6EB" fillOpacity="0.92" />
          <rect x="40" y="16" width="18" height="4" fill="#00F0FF" />
          <rect x="62" y="9" width="8" height="4" fill="#9CA3AF" />
        </svg>
      );
    case 'vx47_carbine':
      return (
        <svg width="102" height="32" viewBox="0 0 104 34" fill="none" aria-hidden="true">
          <path
            d="M4 11H24L28 8H74V11H98V16H76L72 20H54L50 31H42L45 20H32L27 31H18L22 19H4V11Z"
            fill="#E4E6EB"
            fillOpacity="0.92"
          />
          <rect x="38" y="3" width="16" height="5" stroke="#00F0FF" strokeWidth="1.5" />
          <rect x="58" y="13" width="18" height="2" fill="#FF1E42" />
        </svg>
      );
    case 'm88_shardbreaker':
      return (
        <svg width="106" height="32" viewBox="0 0 108 34" fill="none" aria-hidden="true">
          <path
            d="M4 11H24L29 9H102V14H74V19H50L44 19H30L23 30H14L19 19H4V11Z"
            fill="#E4E6EB"
            fillOpacity="0.92"
          />
          <rect x="54" y="15" width="22" height="6" fill="#FFB800" />
          <rect x="34" y="12" width="4" height="5" fill="#FF1E42" />
          <rect x="40" y="12" width="4" height="5" fill="#FF1E42" />
          <rect x="46" y="12" width="4" height="5" fill="#FF1E42" />
        </svg>
      );
    case 'rail_lance':
      return (
        <svg width="114" height="32" viewBox="0 0 116 34" fill="none" aria-hidden="true">
          <path
            d="M4 11H26L30 9H52V11H112V14H52V17H112V20H48L43 29H35L38 20H28L22 30H14L18 19H4V11Z"
            fill="#E4E6EB"
            fillOpacity="0.92"
          />
          <rect x="32" y="3" width="24" height="5" fill="#9CA3AF" />
          <rect x="58" y="11" width="5" height="9" fill="#00F0FF" />
          <rect x="72" y="11" width="5" height="9" fill="#00F0FF" />
          <rect x="86" y="11" width="5" height="9" fill="#00F0FF" />
          <rect x="100" y="11" width="5" height="9" fill="#00F0FF" />
        </svg>
      );
    case 'prism_launcher':
      return (
        <svg width="102" height="32" viewBox="0 0 104 34" fill="none" aria-hidden="true">
          <path
            d="M4 11H24L29 8H74V10H98V18H74V21H64L62 30H55L56 21H32L25 30H16L20 19H4V11Z"
            fill="#E4E6EB"
            fillOpacity="0.92"
          />
          <circle cx="48" cy="17" r="8" fill="#1b1f27" stroke="#FFB800" strokeWidth="1.6" />
          <circle cx="48" cy="13" r="2" fill="#FF1E42" />
          <circle cx="52" cy="17" r="2" fill="#FF1E42" />
          <circle cx="48" cy="21" r="2" fill="#FF1E42" />
          <circle cx="44" cy="17" r="2" fill="#FF1E42" />
        </svg>
      );
  }
};

export const HUD: React.FC<HUDProps> = ({
  hud,
  keybinds,
  settings,
  onPause,
  onOpenTerminal,
  onToggleMute,
  onSwitchWeapon,
  onRequestLock,
}) => {
  const crosshairGap = Math.round(6 + hud.crosshairSpread * 520);
  const crosshairOpacity = Math.max(0, 1 - hud.adsProgress * 1.15);
  const crosshairColor = CROSSHAIR_COLOR_HEX[settings.crosshairColor] ?? '#E4E6EB';
  const lowAmmo = hud.ammo <= Math.max(1, Math.ceil(hud.magSize * 0.25));
  const chronoPct = Math.min(
    100,
    Math.round((hud.chronoEnergy / Math.max(1, hud.chronoMaxEnergy)) * 100)
  );
  const xpPct =
    hud.operativeXpToNext > 0
      ? Math.min(100, Math.round((hud.operativeXp / hud.operativeXpToNext) * 100))
      : 100;
  const shieldPct = Math.max(0, Math.min(100, Math.round((hud.shield / Math.max(1, hud.maxShield)) * 100)));
  const healthPct = Math.max(0, Math.min(100, Math.round((hud.health / Math.max(1, hud.maxHealth)) * 100)));
  const lowHealth = healthPct <= 30;
  const railOpticActive = hud.weaponId === 'rail_lance' && hud.adsProgress > 0.65;
  const chargePct = Math.round(hud.railCharge * 100);
  const pierceReady = hud.railCharge >= 0.75;

  const kTerminal = formatInputCode(keybinds.TACTICAL_TERMINAL);
  const kChrono = formatInputCode(keybinds.CHRONO_FOCUS);
  const kSprint = formatInputCode(keybinds.SPRINT);

  // Player heading in degrees (0 = North / -Z, 90 = East / +X, 180 = South / +Z, 270 = West / -X)
  const headingDeg = (((-hud.playerYaw * 180) / Math.PI) % 360 + 360) % 360;
  const compassHalfSpanDeg = 75;
  const rankColor = STYLE_RANK_COLORS[hud.styleRank];
  const dmgArcDeg =
    hud.damageIndicatorAngle !== null ? (hud.damageIndicatorAngle * 180) / Math.PI : 0;

  // Hide tactical combat HUD during real-time 3D Ending Cinematic epilogue
  if (hud.campaign.endingCinematic?.active) {
    return null;
  }

  // Dedicated clean overlay when Automated 10s Engine Benchmark is running
  if (hud.benchmarkRunning) {
    const pct = Math.round(hud.benchmarkProgress * 100);
    return (
      <div className="fixed inset-0 z-20 pointer-events-none select-none">
        <div
          data-testid="benchmark-running-banner"
          className="fixed top-6 left-1/2 -translate-x-1/2 bg-[#07080C]/92 border border-[#FF1E42] px-6 py-2.5 text-center font-mono-tech tabular-nums"
        >
          <div className="text-xs font-bold tracking-[0.2em] text-[#FF1E42]">
            AUTOMATED ENGINE BENCHMARK // {pct}%
          </div>
          <div className="w-64 h-1 bg-white/15 mt-1.5 mx-auto">
            <div className="h-full bg-[#00F0FF]" style={{ width: `${pct}%` }} />
          </div>
          <div className="text-[10px] tracking-[0.16em] text-[#E4E6EB]/70 mt-1">
            WEBGL2 STRESS FLY-THROUGH · PRESS [ESC] TO ABORT
          </div>
        </div>
      </div>
    );
  }

  const campaign = hud.campaign;
  const isStorySector = campaign.sectorId > 0;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Subtle Golden Neural Visor Corner Frame (Ending B Unlock) */}
      {hud.goldenVisorEnabled && (
        <div
          data-testid="golden-visor-frame"
          className="fixed inset-0 pointer-events-none border border-[#FFB800]/35"
          style={{
            boxShadow: 'inset 0 0 42px rgba(255, 184, 0, 0.14)',
          }}
        />
      )}

      {/* Subtle Chrono-Focus Border Frame */}
      {hud.chronoActive && (
        <div
          className="fixed inset-0 pointer-events-none border-2 border-[#00F0FF]/50 transition-opacity duration-150"
          style={{
            boxShadow: 'inset 0 0 60px rgba(0, 240, 255, 0.22)',
          }}
        />
      )}

      {/* Sector 05 Void Chrono-Rewind Cyan Glitch Flash */}
      {campaign.chronoRewindFlash > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none border-2 border-[#00F0FF]"
          style={{
            opacity: Math.min(1, campaign.chronoRewindFlash),
            background: `radial-gradient(circle at center, rgba(0,240,255,0.06) 35%, rgba(0,240,255,${(campaign.chronoRewindFlash * 0.42).toFixed(2)}) 100%)`,
          }}
        />
      )}

      {/* Sector 04 Moral Choice Screen Flash */}
      {campaign.choiceFlashAlpha > 0.02 && campaign.choiceFlashColor !== 'none' && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            opacity: Math.min(1, campaign.choiceFlashAlpha),
            background:
              campaign.choiceFlashColor === 'gold'
                ? 'radial-gradient(circle at center, rgba(255,184,0,0.08) 35%, rgba(255,184,0,0.4) 100%)'
                : 'radial-gradient(circle at center, rgba(0,240,255,0.08) 35%, rgba(0,240,255,0.4) 100%)',
          }}
        />
      )}

      {/* Shield-Break Cyan Edge Flash */}
      {hud.shieldBrokenFlash > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none border-2 border-[#00F0FF]"
          style={{
            opacity: Math.min(1, hud.shieldBrokenFlash),
            boxShadow: `inset 0 0 72px rgba(0, 240, 255, ${(hud.shieldBrokenFlash * 0.45).toFixed(2)})`,
          }}
        />
      )}

      {/* Phase 4 Level-Up Gold Screen-Edge Pulse */}
      {hud.levelUpFlash > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none border-2 border-[#FFB800]"
          style={{
            opacity: Math.min(1, hud.levelUpFlash),
            boxShadow: `inset 0 0 80px rgba(255, 184, 0, ${(hud.levelUpFlash * 0.45).toFixed(2)})`,
          }}
        />
      )}

      {/* Low-Health Crimson Peripheral Edge Vignette (<30% Core Health) */}
      {lowHealth && (
        <div
          className="fixed inset-0 pointer-events-none animate-pulse"
          style={{
            background:
              'radial-gradient(circle at center, rgba(255,30,66,0) 56%, rgba(255,30,66,0.28) 100%)',
          }}
        />
      )}

      {/* RAIL-LANCE MK.IV SWISS-BRUTALIST TRANSLUCENT TACTICAL RANGEFINDER OPTIC (ADS) */}
      {railOpticActive && (
        <div
          data-testid="rail-ads-optic"
          className="fixed inset-0 pointer-events-none flex items-center justify-center"
          style={{
            background:
              'radial-gradient(circle at center, rgba(0,240,255,0.03) 0%, rgba(7,8,12,0.18) 44%, rgba(7,8,12,0.82) 76%, rgba(7,8,12,0.96) 100%)',
          }}
        >
          <div className="relative w-[560px] h-[360px] max-w-[82vw] max-h-[68vh] border border-[#00F0FF]/35">
            <div className="absolute -top-px -left-px w-6 h-6 border-t-2 border-l-2 border-[#00F0FF]" />
            <div className="absolute -top-px -right-px w-6 h-6 border-t-2 border-r-2 border-[#00F0FF]" />
            <div className="absolute -bottom-px -left-px w-6 h-6 border-b-2 border-l-2 border-[#00F0FF]" />
            <div className="absolute -bottom-px -right-px w-6 h-6 border-b-2 border-r-2 border-[#00F0FF]" />

            <div className="absolute left-0 right-0 top-1/2 h-px bg-[#00F0FF]/35" />
            <div className="absolute top-0 bottom-0 left-1/2 w-px bg-[#00F0FF]/35" />
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 border border-[#FF1E42] rotate-45" />
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1 h-1 bg-[#00F0FF]" />

            <div className="absolute top-2.5 left-3.5 font-mono-tech text-[11px] tracking-[0.16em] text-[#00F0FF] flex items-center gap-3">
              <span>RAIL-LANCE MK.IV // 38°</span>
              <span className="text-[#E4E6EB]">
                RANGE {hud.adsRangeMeters !== null ? `${hud.adsRangeMeters.toFixed(1)}M` : '---.-M'}
              </span>
            </div>

            <div className="absolute bottom-2.5 right-3.5 flex items-center gap-3 font-mono-tech text-[11px]">
              <span className={pierceReady ? 'text-[#00F0FF] font-bold' : 'text-[#E4E6EB]/75'}>
                {pierceReady ? 'PIERCE READY' : 'CHARGE'} {chargePct}%
              </span>
              <div className="w-28 h-1.5 bg-white/15">
                <div
                  className="h-full"
                  style={{
                    width: `${chargePct}%`,
                    backgroundColor: pierceReady ? '#00F0FF' : '#FFB800',
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TOP-CENTER: 1px Architectural Threat Compass + Wave Strip */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
        <div
          data-testid="hud-compass"
          className="relative w-[340px] max-w-[62vw] h-7 bg-[#07080C]/82 border-b border-white/25 overflow-hidden"
        >
          {/* Center hairline carrot */}
          <div className="absolute left-1/2 top-0 -translate-x-1/2 w-px h-2 bg-[#00F0FF]" />
          <div className="absolute left-1/2 bottom-0 -translate-x-1/2 w-1.5 h-[2px] bg-[#E4E6EB]" />

          {/* Cardinal ticks */}
          {COMPASS_CARDINALS.map((c) => {
            const diff = wrapAngleDeg(c.deg - headingDeg);
            if (Math.abs(diff) > compassHalfSpanDeg) return null;
            const leftPct = 50 + (diff / compassHalfSpanDeg) * 50;
            return (
              <span
                key={c.label}
                style={{ left: `${leftPct.toFixed(1)}%` }}
                className={`absolute top-1.5 -translate-x-1/2 font-mono-tech leading-none ${
                  c.major
                    ? 'text-[10px] font-bold text-[#E4E6EB]/85'
                    : 'text-[9px] text-[#E4E6EB]/45'
                }`}
              >
                {c.label}
              </span>
            );
          })}

          {/* Active Enemy Threat Blips */}
          {hud.compassBlips.map((blip) => {
            const deg = (blip.relAngleRad * 180) / Math.PI;
            const clamped = Math.max(-compassHalfSpanDeg, Math.min(compassHalfSpanDeg, deg));
            const leftPct = 50 + (clamped / compassHalfSpanDeg) * 50;
            return blip.isBoss ? (
              <span
                key={blip.id}
                style={{ left: `${leftPct.toFixed(1)}%` }}
                className="absolute bottom-1 -translate-x-1/2 w-2.5 h-2.5 bg-[#FFB800] border border-[#07080C] rotate-45"
              />
            ) : (
              <span
                key={blip.id}
                style={{ left: `${leftPct.toFixed(1)}%` }}
                className="absolute bottom-0.5 -translate-x-1/2 w-[3px] h-2.5 bg-[#FF1E42]"
              />
            );
          })}
        </div>

        {/* Phase 5 Story Campaign Objective Strip */}
        {isStorySector && (
          <div
            data-testid="hud-campaign-objective"
            className="bg-[#07080C]/88 border border-white/15 px-3.5 py-1.5 flex flex-col items-center gap-0.5 max-w-[520px] text-center"
          >
            <div className="flex items-center gap-2 font-mono-tech text-[10px] tracking-[0.18em]">
              <span className="text-[#00F0FF] font-bold">
                {campaign.sectorCode} // {campaign.sectorName}
              </span>
              <span className="text-white/30">|</span>
              <span className="text-[#FFB800]">
                {campaign.elevatorActive
                  ? `DEPTH ${campaign.elevatorDepthMeters}M`
                  : `ZONE 0${campaign.zoneIndex}/0${campaign.zoneTotal}`}
              </span>
              {campaign.holdoutTimerSec > 0 && (
                <>
                  <span className="text-white/30">|</span>
                  <span className="text-[#FF1E42] font-bold">
                    HOLDOUT {campaign.holdoutTimerSec}S
                  </span>
                </>
              )}
            </div>
            <div className="font-mono-tech text-[11px] font-bold tracking-[0.14em] text-[#E4E6EB]">
              {campaign.elevatorStatusText ?? campaign.objectiveTitle}
            </div>
          </div>
        )}

        {/* Phase 6 Multi-Phase Apex Boss Integrity Bar + Stagger Hairline + Telegraph Callout */}
        {campaign.bossBar && campaign.bossBar.active && (
          <div className="flex flex-col items-center gap-1.5 w-[540px] max-w-[88vw]">
            <div
              data-testid="hud-boss-bar"
              className="w-full bg-[#07080C]/92 border px-4 py-2"
              style={{
                borderColor: campaign.bossBar.isStaggered
                  ? '#FFB800'
                  : campaign.bossBar.accent === 'gold'
                    ? 'rgba(255,184,0,0.72)'
                    : campaign.bossBar.accent === 'cyan'
                      ? 'rgba(0,240,255,0.7)'
                      : 'rgba(255,30,66,0.72)',
              }}
            >
              <div className="flex items-center justify-between gap-2 font-mono-tech">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-bold tracking-[0.16em] text-[#E4E6EB] whitespace-nowrap">
                    {campaign.bossBar.codeName}
                  </span>
                  <span className="text-[9px] tracking-[0.16em] text-[#FFB800] shrink-0">
                    LV {String(campaign.bossBar.level).padStart(2, '0')}
                  </span>
                  {campaign.bossBar.invulnerable && (
                    <span className="px-1.5 py-0.5 text-[8px] font-bold tracking-[0.16em] bg-[#00F0FF]/20 border border-[#00F0FF] text-[#00F0FF] shrink-0">
                      SHIELDED
                    </span>
                  )}
                </div>
                <span className="text-[9px] font-bold tracking-[0.16em] text-[#E4E6EB] shrink-0 uppercase">
                  PHASE {campaign.bossBar.phase}/{campaign.bossBar.totalPhases}
                </span>
              </div>
              <div className="mt-0.5 flex items-center justify-between gap-3 font-mono-tech text-[9px] tracking-[0.14em] uppercase">
                <span className="text-[#E4E6EB]/55 truncate">{campaign.bossBar.subtitle}</span>
                <span className="text-[#E4E6EB]/85 shrink-0">{campaign.bossBar.phaseName}</span>
              </div>

              {/* Optional Boss Containment Shield Hairline */}
              {campaign.bossBar.maxShield > 0 && (
                <div className="mt-1.5 h-[3px] w-full bg-white/12">
                  <div
                    className="h-full bg-[#00F0FF] transition-[width] duration-75"
                    style={{
                      width: `${Math.round((campaign.bossBar.shield / Math.max(1, campaign.bossBar.maxShield)) * 100)}%`,
                    }}
                  />
                </div>
              )}

              {/* Segmented Multi-Phase Integrity Bar */}
              <div className="relative mt-1.5 h-[7px] w-full bg-white/15 overflow-hidden">
                <div
                  className="h-full transition-[width] duration-75"
                  style={{
                    width: `${Math.round((campaign.bossBar.hp / Math.max(1, campaign.bossBar.maxHp)) * 100)}%`,
                    backgroundColor: campaign.bossBar.isStaggered
                      ? '#FFB800'
                      : campaign.bossBar.accent === 'gold'
                        ? '#FFB800'
                        : campaign.bossBar.accent === 'cyan'
                          ? '#00F0FF'
                          : '#FF1E42',
                  }}
                />
                {campaign.bossBar.totalPhases === 2 && (
                  <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-[2px] bg-[#07080C]" />
                )}
                {campaign.bossBar.totalPhases === 3 && (
                  <>
                    <div className="pointer-events-none absolute top-0 bottom-0 left-1/3 w-[2px] bg-[#07080C]" />
                    <div className="pointer-events-none absolute top-0 bottom-0 left-2/3 w-[2px] bg-[#07080C]" />
                  </>
                )}
              </div>

              {/* Razor-Sharp Amber Stagger Gauge Directly Beneath HP */}
              <div className="mt-1 flex items-center gap-2 font-mono-tech">
                <div
                  data-testid="hud-boss-stagger"
                  className="flex-1 h-[3px] bg-white/10 overflow-hidden"
                >
                  <div
                    className="h-full transition-[width] duration-75"
                    style={{
                      width: `${Math.min(100, Math.max(0, Math.round(campaign.bossBar.stagger)))}%`,
                      backgroundColor: campaign.bossBar.isStaggered ? '#FFFFFF' : '#FFB800',
                    }}
                  />
                </div>
                <span
                  className={`text-[9px] tracking-[0.14em] shrink-0 tabular-nums ${
                    campaign.bossBar.isStaggered
                      ? 'text-[#FFB800] font-bold animate-pulse'
                      : 'text-[#E4E6EB]/55'
                  }`}
                >
                  {campaign.bossBar.isStaggered
                    ? 'STAGGERED // 2.0X DMG'
                    : `STAGGER ${Math.round(campaign.bossBar.stagger)}% · ${campaign.bossBar.hp}/${campaign.bossBar.maxHp}`}
                </span>
              </div>
            </div>

            {/* Crisp Boss Telegraph Warning Callout */}
            {campaign.bossBar.telegraphWarning && (
              <div
                data-testid="hud-boss-telegraph"
                className="px-3.5 py-1 bg-[#07080C]/92 border font-mono-tech text-[10px] font-bold tracking-[0.2em] uppercase animate-pulse"
                style={{
                  borderColor:
                    campaign.bossBar.telegraphAccent === 'gold'
                      ? '#FFB800'
                      : campaign.bossBar.telegraphAccent === 'cyan'
                        ? '#00F0FF'
                        : '#FF1E42',
                  color:
                    campaign.bossBar.telegraphAccent === 'gold'
                      ? '#FFB800'
                      : campaign.bossBar.telegraphAccent === 'cyan'
                        ? '#00F0FF'
                        : '#FF1E42',
                }}
              >
                ▲ {campaign.bossBar.telegraphWarning}
              </div>
            )}
          </div>
        )}

        {/* Active Wave Status Bar (Sector 00 Combat Simulation & Endless Protocol) */}
        {hud.waveActive && !isStorySector && (
          <div
            data-testid="hud-wave-status"
            className="bg-[#07080C]/88 border border-white/15 px-3 py-1 flex items-center gap-3 font-mono-tech text-[10px] tracking-[0.14em]"
          >
            <span className={hud.endlessModeActive ? 'text-[#FFB800] font-bold' : 'text-[#FF1E42] font-bold'}>
              {hud.endlessModeActive ? 'ENDLESS ' : ''}WAVE {String(hud.waveNumber).padStart(2, '0')} // {hud.waveName}
            </span>
            <span className="text-white/30">|</span>
            {hud.waveIntermissionSec > 0 ? (
              <span className="text-[#00F0FF] font-semibold">
                REARMING · NEXT WAVE {hud.waveIntermissionSec.toFixed(1)}S
              </span>
            ) : (
              <span className="text-[#E4E6EB]">
                HOSTILES{' '}
                <strong className="text-[#FFB800]">
                  {hud.waveEnemiesRemaining}/{hud.waveEnemiesTotal}
                </strong>
              </span>
            )}
            {hud.endlessModeActive && (
              <>
                <span className="text-white/30">|</span>
                <span className="text-[#00F0FF]">
                  NEXT APEX W{String(hud.nextEndlessBossWave).padStart(2, '0')}
                </span>
              </>
            )}
          </div>
        )}

        {/* Active Bounty Contract & Tactical Mutator Strip */}
        {(hud.bountyActive || hud.activeMutators.length > 0) && (
          <div
            data-testid="hud-active-mutators"
            className="bg-[#07080C]/88 border border-[#FFB800]/50 px-3 py-0.5 flex items-center gap-2 font-mono-tech text-[9px] tracking-[0.16em] text-[#FFB800] uppercase"
          >
            <span className="font-bold">
              {hud.bountyActive ? 'BOUNTY' : 'MUTATORS'} {hud.bountyRewardMultiplier.toFixed(2)}X
            </span>
            {hud.activeMutators.map((mId) => (
              <span key={mId} className="text-[#E4E6EB]/85 border-l border-white/20 pl-2">
                {mId.replace('_', ' ')}
              </span>
            ))}
          </div>
        )}

        {/* Phase 5 Sector Complete Reward Toast */}
        {campaign.sectorCompleteBanner && (
          <div
            data-testid="hud-sector-complete"
            className="mt-1 bg-[#07080C]/94 border-y-2 border-[#00F0FF] px-8 py-2 text-center"
          >
            <div className="font-display font-bold text-base tracking-[0.2em] text-[#00F0FF] whitespace-nowrap">
              {campaign.sectorCompleteBanner.sectorCode} SECURED // {campaign.sectorCompleteBanner.sectorName}
            </div>
            <div className="font-mono-tech text-[10px] tracking-[0.16em] text-[#FFB800] mt-0.5 whitespace-nowrap">
              +{campaign.sectorCompleteBanner.shardsAwarded} SHARDS · +
              {campaign.sectorCompleteBanner.xpAwarded} XP
              {campaign.sectorCompleteBanner.coresAwarded > 0
                ? ` · +${campaign.sectorCompleteBanner.coresAwarded} PRISM CORE`
                : ''}{' '}
              · PROCEED TO EXTRACTION LIFT
            </div>
          </div>
        )}

        {/* Phase 4 Non-Blocking Gold Level-Up Telemetry Banner */}
        {hud.levelUpBanner && (
          <div
            data-testid="hud-levelup-banner"
            className="mt-1 bg-[#07080C]/94 border-y-2 border-[#FFB800] px-8 py-2 text-center"
          >
            <div className="font-display font-bold text-base tracking-[0.22em] text-[#FFB800] whitespace-nowrap">
              LEVEL UP // OPERATIVE LV {String(hud.levelUpBanner.newLevel).padStart(2, '0')}
            </div>
            <div className="font-mono-tech text-[10px] tracking-[0.18em] text-[#E4E6EB] mt-0.5 whitespace-nowrap">
              +{hud.levelUpBanner.skillPointsGranted} SP · +{hud.levelUpBanner.shieldBonus} SHIELD · +
              {hud.levelUpBanner.healthBonus} HEALTH · PRESS [{kTerminal}] TO ALLOCATE
            </div>
          </div>
        )}

        {/* Wave Announcement Banner inside top-center stack (zero overlap guarantee) */}
        {hud.waveBannerText && (
          <div
            data-testid="hud-wave-banner"
            className="mt-1 bg-[#07080C]/92 border-y border-[#FF1E42]/80 px-8 py-2 text-center"
          >
            <div className="font-display font-bold text-lg tracking-[0.2em] text-[#E4E6EB] whitespace-nowrap">
              {hud.waveBannerText}
            </div>
            {hud.waveBannerSubtext && (
              <div className="font-mono-tech text-[11px] tracking-[0.18em] text-[#00F0FF] mt-0.5 whitespace-nowrap">
                {hud.waveBannerSubtext}
              </div>
            )}
          </div>
        )}

        {/* Subtle Pointer Lock Notice positioned cleanly below compass / banner */}
        {!hud.pointerLocked && !hud.waveBannerText && !hud.levelUpBanner && !campaign.bossBar && (
          <div className="pointer-events-auto">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onRequestLock();
              }}
              className="px-3.5 py-1 bg-[#07080C]/88 border border-white/25 hover:border-[#00F0FF] font-mono-tech text-[10px] tracking-[0.16em] text-[#E4E6EB] cursor-pointer"
            >
              CLICK VIEWPORT TO LOCK MOUSE AIM
            </button>
          </div>
        )}
      </div>

      {/* TOP-LEFT: Score, Level/XP, Shards, Prism Cores & Unspent SP Alert */}
      <div className="fixed top-5 left-6 flex flex-col gap-2">
        <div className="bg-[#07080C]/86 border border-white/15 px-4 py-2.5 flex flex-col gap-2 min-w-[260px]">
          <div className="flex items-baseline justify-between gap-4">
            <div>
              <div className="font-mono-tech text-[10px] tracking-[0.2em] text-[#E4E6EB]/65 flex items-center gap-2">
                <span>
                  {isStorySector
                    ? 'CAMPAIGN SCORE'
                    : hud.drill.active
                      ? 'KINETIC DRILL SCORE'
                      : hud.waveActive
                        ? 'COMBAT TELEMETRY'
                        : 'ATRIUM SCORE'}
                </span>
                {hud.sandboxOverride && (
                  <span className="px-1 py-px text-[8px] border border-[#FFB800] text-[#FFB800]">
                    SANDBOX
                  </span>
                )}
              </div>
              <div
                data-testid="hud-score"
                className="font-mono-tech font-bold text-3xl leading-none text-[#E4E6EB] mt-0.5"
              >
                {Math.round(hud.score).toLocaleString()}
              </div>
            </div>

            <div className="border-l border-white/20 pl-3.5 text-right">
              <div
                data-testid="hud-level"
                className="font-mono-tech text-[10px] font-bold tracking-[0.18em] text-[#FFB800]"
              >
                LV {String(hud.operativeLevel).padStart(2, '0')}
              </div>
              <div className="font-mono-tech text-[10px] text-[#00F0FF] mt-0.5">
                {hud.operativeXpToNext > 0
                  ? `${hud.operativeXp}/${hud.operativeXpToNext} XP`
                  : 'MAX RANK'}
              </div>
              <div className="w-20 h-[2px] bg-white/15 mt-1 ml-auto">
                <div className="h-full bg-[#FFB800]" style={{ width: `${xpPct}%` }} />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-1.5 border-t border-white/10 font-mono-tech text-xs text-[#E4E6EB]/85">
            {isStorySector ? (
              <span>
                HOSTILES{' '}
                <strong className="text-[#FF1E42]">
                  {hud.waveEnemiesRemaining}
                </strong>
              </span>
            ) : hud.waveActive ? (
              <span>
                HOSTILES{' '}
                <strong className="text-[#FF1E42]">
                  {hud.waveEnemiesRemaining}/{hud.waveEnemiesTotal}
                </strong>
              </span>
            ) : (
              <span>
                CONSTRUCTS{' '}
                <strong className="text-[#00F0FF]">
                  {hud.targetsRemaining}/{hud.targetsTotal}
                </strong>
              </span>
            )}
            <span aria-hidden="true">/</span>
            <span
              data-testid="hud-shards"
              className="inline-flex items-center gap-1.5 text-[#FFB800]"
              title="Resonance Shards"
            >
              <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                <polygon
                  points="6,0.5 11,6 6,11.5 1,6"
                  fill="#FFB800"
                  stroke="#07080C"
                  strokeWidth="1"
                />
              </svg>
              <span>{hud.resonanceShards}</span>
            </span>
            <span
              data-testid="hud-prism-cores"
              className="inline-flex items-center gap-1 text-[#00F0FF]"
              title="Prism Cores"
            >
              <svg width="11" height="11" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <polygon
                  points="7,0.8 13,5 11,12.8 3,12.8 1,5"
                  stroke="#00F0FF"
                  strokeWidth="1.2"
                  fill="#00F0FF"
                  fillOpacity="0.22"
                />
                <polygon points="7,3.2 10,7 7,10.5 4,7" fill="#FFB800" />
              </svg>
              <span>{hud.prismCores}</span>
            </span>
            {hud.drill.active && (
              <>
                <span aria-hidden="true">/</span>
                <span className="text-[#FF1E42] font-bold">
                  DRILL {hud.drill.timeRemaining.toFixed(1)}S
                </span>
              </>
            )}
          </div>
        </div>

        {/* Clickable Pulsing Unspent Skill Point Notification */}
        {hud.unspentSkillPoints > 0 && (
          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-unspent-sp-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenTerminal();
            }}
            className="pointer-events-auto self-start px-3 py-1 bg-[#07080C]/92 border border-[#FFB800] text-[#FFB800] hover:bg-[#FFB800] hover:text-[#07080C] font-mono-tech text-[10px] font-bold tracking-[0.16em] cursor-pointer transition-colors"
          >
            [{kTerminal}] SKILL POINTS AVAILABLE ({hud.unspentSkillPoints})
          </button>
        )}

        {/* Phase 5 Live Radio Comms Transmission Strip */}
        <CommsOverlay comms={campaign.activeComms} />

        {/* Phase 7 Minimalist 3.5s Adaptive Music Track Toast */}
        {hud.musicTrackToast && (
          <div
            data-testid="music-track-toast"
            className="self-start bg-[#07080C]/88 border-l-2 border-[#00F0FF] px-3 py-1.5 font-mono-tech"
          >
            <div className="text-[10px] tracking-[0.16em] text-[#00F0FF] font-bold">
              ♪ TRACK // {hud.musicTrackToast.title}
            </div>
            <div className="text-[9px] tracking-[0.12em] text-[#E4E6EB]/55">
              {hud.musicTrackToast.subtitle}
            </div>
          </div>
        )}
      </div>

      {/* RIGHT-EDGE: Swiss-Brutalist Style Rank Badge (D -> APEX) & Tactical Feed (anchored cleanly clear of F3 Profiler) */}
      <div className="fixed right-6 bottom-36 flex flex-col items-end gap-1.5">
        <div
          data-testid="hud-style-rank"
          className="bg-[#07080C]/86 border border-white/15 px-3.5 py-2.5 min-w-[138px] text-right"
          style={{ borderRightColor: rankColor, borderRightWidth: '3px' }}
        >
          <div className="font-mono-tech text-[9px] tracking-[0.2em] text-[#E4E6EB]/60">
            STYLE RANK
          </div>
          <div className="flex items-baseline justify-end gap-2 mt-0.5">
            <span
              className="font-display font-bold text-4xl leading-none tracking-[0.06em]"
              style={{ color: rankColor }}
            >
              {hud.styleRank}
            </span>
            <span className="font-mono-tech text-[11px] font-semibold text-[#FFB800]">
              {hud.shardDropMultiplier.toFixed(1)}X
            </span>
          </div>
          <div className="mt-2 w-full h-[2px] bg-white/15">
            <div
              className="h-full transition-[width] duration-75"
              style={{
                width: `${Math.round(hud.styleRankProgress * 100)}%`,
                backgroundColor: rankColor,
              }}
            />
          </div>
        </div>

        {settings.telemetryFeedEnabled && hud.styleFeed.length > 0 && (
          <div className="flex flex-col items-end gap-1 max-w-[230px]">
            {hud.styleFeed.slice(0, 3).map((ev) => (
              <div
                key={ev.id}
                className={`bg-[#07080C]/86 px-2.5 py-0.5 border border-white/15 font-mono-tech text-[10px] font-semibold tracking-[0.12em] whitespace-nowrap ${
                  ev.color === 'crimson'
                    ? 'text-[#FF1E42]'
                    : ev.color === 'cyan'
                      ? 'text-[#00F0FF]'
                      : ev.color === 'gold'
                        ? 'text-[#FFB800]'
                        : 'text-[#E4E6EB]'
                }`}
              >
                {ev.label}
                {ev.points > 0 ? ` +${ev.points}` : ''}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* TOP-RIGHT: Compact Utility Controls (Terminal, Mute [M] & Pause [ESC]) */}
      <div className="fixed top-5 right-6 flex items-center gap-2 pointer-events-auto">
        <button
          type="button"
          tabIndex={-1}
          data-testid="hud-terminal-btn"
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenTerminal();
          }}
          aria-label="Open Tactical Terminal"
          className={`h-9 px-3 bg-[#07080C]/85 hover:bg-[#151924] border font-mono-tech text-[11px] flex items-center gap-2 cursor-pointer ${
            hud.unspentSkillPoints > 0
              ? 'border-[#FFB800] text-[#FFB800]'
              : 'border-white/20 text-[#E4E6EB] hover:border-[#00F0FF]'
          }`}
        >
          <span>{kTerminal}</span>
          <span className="text-[10px] tracking-[0.12em]">TERMINAL</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          aria-label={hud.muted ? 'Unmute Audio' : 'Mute Audio'}
          className="h-9 px-3 bg-[#07080C]/85 hover:bg-[#151924] border border-white/20 text-[#E4E6EB] font-mono-tech text-[11px] flex items-center gap-2 cursor-pointer"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M2 6H5L9 2.5V13.5L5 10H2V6Z" fill="#E4E6EB" />
            {hud.muted ? (
              <path d="M11.5 5.5L15 9M15 5.5L11.5 9" stroke="#FF1E42" strokeWidth="1.6" />
            ) : (
              <path
                d="M11.5 5.2C12.8 6.4 12.8 9.6 11.5 10.8"
                stroke="#00F0FF"
                strokeWidth="1.5"
              />
            )}
          </svg>
          <span>M</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onPause();
          }}
          aria-label="Pause Game"
          className="h-9 px-3 bg-[#07080C]/85 hover:bg-[#151924] border border-white/20 text-[#E4E6EB] font-mono-tech text-[11px] flex items-center gap-2 cursor-pointer"
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <rect x="2" y="1.5" width="3" height="9" fill="#E4E6EB" />
            <rect x="7" y="1.5" width="3" height="9" fill="#E4E6EB" />
          </svg>
          <span>ESC</span>
        </button>
      </div>

      {/* CENTER: Weapon-Specific Dynamic Crosshair, 3D Directional Damage Arc & Hitmarker */}
      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
        {/* 3D Directional Damage Indicator Arc */}
        {hud.damageIndicatorAlpha > 0.02 && hud.damageIndicatorAngle !== null && (
          <svg
            width="136"
            height="136"
            viewBox="0 0 136 136"
            fill="none"
            className="absolute -left-[68px] -top-[68px]"
            style={{
              opacity: Math.min(1, hud.damageIndicatorAlpha),
              transform: `rotate(${dmgArcDeg.toFixed(1)}deg)`,
            }}
            aria-hidden="true"
          >
            <path
              d="M36 18 A 58 58 0 0 1 100 18"
              stroke="#FF1E42"
              strokeWidth="3.5"
              strokeLinecap="butt"
            />
            <polygon points="68,4 73,13 63,13" fill="#FF1E42" />
          </svg>
        )}

        {!railOpticActive && (
          <div style={{ opacity: crosshairOpacity }}>
            {settings.crosshairPreset === 'STATIC_DOT' ? (
              <div
                className="w-[4px] h-[4px] ring-1 ring-black/90 -translate-x-1/2 -translate-y-1/2 absolute left-0 top-0"
                style={{ backgroundColor: crosshairColor }}
              />
            ) : settings.crosshairPreset === 'MINIMAL_BRACKET' ? (
              <svg
                width="44"
                height="44"
                viewBox="0 0 44 44"
                fill="none"
                className="absolute -left-[22px] -top-[22px]"
                aria-hidden="true"
              >
                <path
                  d="M12 16 V28 M32 16 V28"
                  stroke={crosshairColor}
                  strokeWidth="1.6"
                />
                <circle cx="22" cy="22" r="1.8" fill={crosshairColor} />
              </svg>
            ) : (
              <>
                {hud.crosshairStyle === 'classic' && (
                  <>
                    <div
                      className="w-[3px] h-[3px] ring-1 ring-black/80 -translate-x-1/2 -translate-y-1/2 absolute left-0 top-0"
                      style={{ backgroundColor: crosshairColor }}
                    />
                    <div
                      className="w-[2px] h-2.5 shadow-[0_0_2px_rgba(0,0,0,0.95)] absolute -left-[1px]"
                      style={{ bottom: `${crosshairGap}px`, backgroundColor: crosshairColor }}
                    />
                    <div
                      className="w-[2px] h-2.5 shadow-[0_0_2px_rgba(0,0,0,0.95)] absolute -left-[1px]"
                      style={{ top: `${crosshairGap}px`, backgroundColor: crosshairColor }}
                    />
                    <div
                      className="h-[2px] w-2.5 shadow-[0_0_2px_rgba(0,0,0,0.95)] absolute -top-[1px]"
                      style={{ right: `${crosshairGap}px`, backgroundColor: crosshairColor }}
                    />
                    <div
                      className="h-[2px] w-2.5 shadow-[0_0_2px_rgba(0,0,0,0.95)] absolute -top-[1px]"
                      style={{ left: `${crosshairGap}px`, backgroundColor: crosshairColor }}
                    />
                  </>
                )}

                {hud.crosshairStyle === 'shotgun' && (
                  <svg
                    width="84"
                    height="84"
                    viewBox="0 0 84 84"
                    fill="none"
                    className="absolute -left-[42px] -top-[42px]"
                    aria-hidden="true"
                  >
                    <circle
                      cx="42"
                      cy="42"
                      r={Math.min(36, Math.max(16, 14 + hud.crosshairSpread * 310))}
                      stroke={settings.crosshairColor === 'WHITE' ? '#FFB800' : crosshairColor}
                      strokeWidth="1.8"
                      strokeDasharray="12 6"
                    />
                    <circle cx="42" cy="42" r="2" fill={crosshairColor} />
                  </svg>
                )}

                {hud.crosshairStyle === 'rail' && (
                  <svg
                    width="72"
                    height="72"
                    viewBox="0 0 72 72"
                    fill="none"
                    className="absolute -left-[36px] -top-[36px]"
                    aria-hidden="true"
                  >
                    <path
                      d={`M${16 + hud.railCharge * 10} 26 V46 M${56 - hud.railCharge * 10} 26 V46`}
                      stroke={pierceReady ? '#00F0FF' : crosshairColor}
                      strokeWidth="1.6"
                    />
                    <line x1="28" y1="36" x2="44" y2="36" stroke="#00F0FF" strokeWidth="1" />
                    <circle cx="36" cy="36" r="2" fill={pierceReady ? '#00F0FF' : '#FF1E42'} />
                  </svg>
                )}

                {hud.crosshairStyle === 'launcher' && (
                  <svg
                    width="64"
                    height="76"
                    viewBox="0 0 64 76"
                    fill="none"
                    className="absolute -left-[32px] -top-[32px]"
                    aria-hidden="true"
                  >
                    <path d="M16 32 H26 M38 32 H48" stroke={crosshairColor} strokeWidth="1.8" />
                    <circle cx="32" cy="32" r="2.2" fill="#FF1E42" />
                    <line x1="22" y1="44" x2="42" y2="44" stroke="#FFB800" strokeWidth="1.5" />
                    <line
                      x1="25"
                      y1="54"
                      x2="39"
                      y2="54"
                      stroke="#FFB800"
                      strokeWidth="1.2"
                      strokeOpacity="0.8"
                    />
                    <line
                      x1="28"
                      y1="64"
                      x2="36"
                      y2="64"
                      stroke="#FF1E42"
                      strokeWidth="1.2"
                      strokeOpacity="0.7"
                    />
                  </svg>
                )}
              </>
            )}
          </div>
        )}

        {/* Rail-Lance Hip-Fire Charge Gauge below reticle */}
        {hud.weaponId === 'rail_lance' && hud.railCharge > 0.02 && !railOpticActive && (
          <div className="absolute left-1/2 top-9 -translate-x-1/2 flex flex-col items-center gap-1 bg-[#07080C]/85 px-2.5 py-1 border border-white/15">
            <span
              className={`font-mono-tech text-[10px] tracking-[0.16em] ${
                pierceReady ? 'text-[#00F0FF]' : 'text-[#FFB800]'
              }`}
            >
              {pierceReady ? 'PIERCE READY' : 'CHARGING'} {chargePct}%
            </span>
            <div className="w-24 h-[3px] bg-white/15">
              <div
                className="h-full"
                style={{
                  width: `${chargePct}%`,
                  backgroundColor: pierceReady ? '#00F0FF' : '#FFB800',
                }}
              />
            </div>
          </div>
        )}

        {/* Hitmarker X / Shield-Blocked Chevron */}
        {hud.hitmarkerType !== 'none' && (
          <svg
            width="28"
            height="28"
            viewBox="0 0 28 28"
            fill="none"
            className="absolute -left-[14px] -top-[14px]"
            aria-hidden="true"
          >
            {hud.hitmarkerType === 'blocked' ? (
              <polygon
                points="14,3 23,8 21,19 14,25 7,19 5,8"
                stroke="#94A3B8"
                strokeWidth="1.8"
                fill="rgba(148,163,184,0.12)"
              />
            ) : (
              <path
                d="M5 5L11 11M23 5L17 11M5 23L11 17M23 23L17 17"
                stroke={
                  hud.hitmarkerType === 'crit' || hud.hitmarkerType === 'shatter'
                    ? '#FF1E42'
                    : '#E4E6EB'
                }
                strokeWidth={hud.hitmarkerType === 'shatter' ? '2.5' : '1.8'}
              />
            )}
          </svg>
        )}

        {/* Reload Progress Indicator */}
        {hud.isReloading && (
          <div className="absolute left-1/2 top-9 -translate-x-1/2 flex flex-col items-center gap-1 bg-[#07080C]/85 px-2.5 py-1 border border-white/15">
            <span className="font-mono-tech text-[10px] tracking-[0.2em] text-[#FFB800]">
              {hud.weaponId === 'm88_shardbreaker' ? 'LOADING SHELL' : 'RELOADING'}
            </span>
            <div className="w-24 h-[3px] bg-white/15">
              <div
                className="h-full bg-[#FFB800]"
                style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* CONTEXTUAL [E] INTERACT PROMPT */}
      {hud.interactPrompt && (
        <div className="fixed left-1/2 bottom-28 -translate-x-1/2 bg-[#07080C]/92 border border-[#00F0FF]/80 px-4 py-2 font-mono-tech text-xs tracking-[0.14em] text-[#E4E6EB]">
          {hud.interactPrompt}
        </div>
      )}

      {/* BOTTOM-LEFT: Kinetic Shield, Core Health, Chrono-Focus & Movement Telemetry */}
      <div className="fixed bottom-6 left-6 w-72 bg-[#07080C]/86 border border-white/15 px-4 py-3 space-y-2.5">
        {/* Kinetic Shield & Core Health Bars */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between font-mono-tech text-[10px]">
            <span className="tracking-[0.16em] text-[#00F0FF]">KINETIC SHIELD</span>
            <span data-testid="hud-shield" className="text-[#00F0FF] font-bold">
              {Math.ceil(hud.shield)}
            </span>
          </div>
          <div className="w-full h-[3px] bg-white/12">
            <div
              className="h-full bg-[#00F0FF] transition-[width] duration-75"
              style={{ width: `${shieldPct}%` }}
            />
          </div>

          <div className="flex items-center justify-between font-mono-tech text-[10px] pt-0.5">
            <span
              className={`tracking-[0.16em] ${
                lowHealth ? 'text-[#FF1E42] font-bold' : 'text-[#E4E6EB]/85'
              }`}
            >
              CORE HEALTH
            </span>
            <span
              data-testid="hud-health"
              className={`font-bold ${lowHealth ? 'text-[#FF1E42]' : 'text-[#E4E6EB]'}`}
            >
              {Math.ceil(hud.health)}
            </span>
          </div>
          <div className="w-full h-[4px] bg-white/12">
            <div
              className="h-full transition-[width] duration-75"
              style={{
                width: `${healthPct}%`,
                backgroundColor: lowHealth ? '#FF1E42' : '#E4E6EB',
              }}
            />
          </div>
        </div>

        {/* Chrono-Focus Bar */}
        <div className="pt-2 border-t border-white/10">
          <div className="flex items-center justify-between mb-1 font-mono-tech text-[10px]">
            <span
              className={
                hud.chronoActive
                  ? 'text-[#00F0FF] font-bold tracking-[0.16em]'
                  : 'text-[#E4E6EB]/75 tracking-[0.16em]'
              }
            >
              CHRONO-FOCUS [{kChrono}]
            </span>
            <span className="text-[#00F0FF] font-semibold">{chronoPct}%</span>
          </div>

          <div className="w-full h-[3px] bg-white/12">
            <div
              className="h-full transition-[width] duration-75"
              style={{
                width: `${chronoPct}%`,
                backgroundColor: hud.chronoActive ? '#00F0FF' : '#00b8cc',
              }}
            />
          </div>

          <div className="mt-1.5 flex items-center justify-between font-mono-tech text-[10px] text-[#E4E6EB]/70">
            <span
              className={
                hud.movementMode === 'wallrun' || hud.movementMode === 'slide'
                  ? 'text-[#00F0FF] font-semibold'
                  : ''
              }
            >
              {hud.movementMode.toUpperCase()}
            </span>
            <span>{hud.speedMps.toFixed(1)} M/S</span>
          </div>

          {hud.airDashUnlocked && (
            <div className="mt-1.5 flex items-center justify-between gap-2 font-mono-tech text-[9px] tracking-[0.14em]">
              <span
                className={hud.airDashCooldownRatio <= 0.01 ? 'text-[#00F0FF]' : 'text-white/45'}
              >
                AIR DASH [{kSprint}]
              </span>
              <div className="flex-1 h-[2px] bg-white/12">
                <div
                  className="h-full bg-[#00F0FF]"
                  style={{ width: `${Math.round((1 - hud.airDashCooldownRatio) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {hud.overdriveCascadeActive && (
            <div className="mt-1.5 px-2 py-0.5 border border-[#FFB800]/70 bg-[#FFB800]/12 font-mono-tech text-[9px] font-bold tracking-[0.18em] text-[#FFB800] text-center">
              OVERDRIVE CASCADE ACTIVE
            </div>
          )}

          {hud.neuralOverloadActive && (
            <div className="mt-1 px-2 py-0.5 border border-[#FFB800]/60 bg-[#FFB800]/10 font-mono-tech text-[9px] font-bold tracking-[0.14em] text-[#FFB800] text-center">
              NEURAL OVERLOAD (+15% DMG / -10% SHD)
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM-RIGHT: 5-Slot Kinetic Arsenal Strip, Active Weapon Silhouette & Ammo Readout */}
      <div className="fixed bottom-6 right-6 flex flex-col items-end gap-2">
        <div className="flex items-center gap-1.5 pointer-events-auto">
          {hud.arsenalSlots.map((slot) => {
            const active = hud.weaponId === slot.id;
            const slotKeyAction = SLOT_ACTION_IDS[slot.slot];
            const slotKeyLabel = slotKeyAction ? formatInputCode(keybinds[slotKeyAction]) : String(slot.slot);
            return (
              <button
                key={slot.id}
                type="button"
                tabIndex={-1}
                disabled={!slot.unlocked}
                data-testid={`weapon-slot-${slot.slot}`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  if (slot.unlocked) onSwitchWeapon(slot.id);
                }}
                className={`px-2 py-1 font-mono-tech text-[10px] border transition-colors ${
                  !slot.unlocked
                    ? 'bg-[#07080C]/55 border-white/10 text-[#E4E6EB]/30 cursor-not-allowed'
                    : active
                      ? 'bg-[#07080C]/92 text-[#E4E6EB] font-bold cursor-pointer'
                      : 'bg-[#07080C]/70 border-white/15 text-[#E4E6EB]/65 hover:text-[#E4E6EB] cursor-pointer'
                }`}
                style={
                  active && slot.unlocked
                    ? { borderColor: slot.accentColor, color: slot.accentColor }
                    : undefined
                }
              >
                [{slotKeyLabel}] {slot.shortName}{' '}
                <span className="text-[9px] opacity-75">
                  {slot.unlocked ? slot.romanLevel : 'LOCK'}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-end gap-5 bg-[#07080C]/84 border border-white/15 px-5 py-3">
          <div className="flex flex-col items-start gap-1">
            <WeaponSilhouetteSVG weaponId={hud.weaponId} />
            <div className="font-mono-tech text-[10px] tracking-[0.14em] text-[#E4E6EB]/75 flex items-center gap-2">
              <span>{hud.weaponName}</span>
              <span className="text-[#FFB800] font-bold">{hud.activeWeaponMark}</span>
              <span className="text-[#E4E6EB]/45">· {hud.weaponRole}</span>
            </div>
          </div>

          <div className="flex items-baseline gap-1.5 border-l border-white/15 pl-4">
            <span
              data-testid="hud-ammo"
              className={`font-mono-tech font-bold text-4xl leading-none ${
                lowAmmo ? 'text-[#FF1E42]' : 'text-[#E4E6EB]'
              }`}
            >
              {String(hud.ammo).padStart(2, '0')}
            </span>
            <span className="font-mono-tech text-sm text-[#E4E6EB]/55">/ {hud.reserve}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
