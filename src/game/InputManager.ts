export type ActionId =
  | 'MOVE_FORWARD'
  | 'MOVE_BACK'
  | 'MOVE_LEFT'
  | 'MOVE_RIGHT'
  | 'SPRINT'
  | 'CROUCH_SLIDE'
  | 'JUMP'
  | 'FIRE'
  | 'ADS'
  | 'RELOAD'
  | 'CHRONO_FOCUS'
  | 'INTERACT'
  | 'INSPECT_WEAPON'
  | 'WEAPON_1'
  | 'WEAPON_2'
  | 'WEAPON_3'
  | 'WEAPON_4'
  | 'WEAPON_5'
  | 'TACTICAL_TERMINAL'
  | 'TOGGLE_PROFILER';

export type KeybindMap = Record<ActionId, string>;

export interface ActionMetadata {
  id: ActionId;
  label: string;
  category: 'MOVEMENT' | 'COMBAT' | 'ARSENAL' | 'SYSTEM';
  defaultCode: string;
}

export const ACTION_METADATA_LIST: ActionMetadata[] = [
  { id: 'MOVE_FORWARD', label: 'Move Forward', category: 'MOVEMENT', defaultCode: 'KeyW' },
  { id: 'MOVE_BACK', label: 'Move Backward', category: 'MOVEMENT', defaultCode: 'KeyS' },
  { id: 'MOVE_LEFT', label: 'Strafe Left', category: 'MOVEMENT', defaultCode: 'KeyA' },
  { id: 'MOVE_RIGHT', label: 'Strafe Right', category: 'MOVEMENT', defaultCode: 'KeyD' },
  { id: 'SPRINT', label: 'Sprint / Air Dash', category: 'MOVEMENT', defaultCode: 'ShiftLeft' },
  { id: 'CROUCH_SLIDE', label: 'Crouch / Breach Slide / Slam', category: 'MOVEMENT', defaultCode: 'KeyC' },
  { id: 'JUMP', label: 'Jump / Wall-Run / Vault', category: 'MOVEMENT', defaultCode: 'Space' },

  { id: 'FIRE', label: 'Fire / Rail-Lance Charge', category: 'COMBAT', defaultCode: 'Mouse0' },
  { id: 'ADS', label: 'Aim Down Sights (ADS)', category: 'COMBAT', defaultCode: 'Mouse2' },
  { id: 'RELOAD', label: 'Tactical Reload / Redeploy', category: 'COMBAT', defaultCode: 'KeyR' },
  { id: 'CHRONO_FOCUS', label: 'Chrono-Focus (Slow-Mo)', category: 'COMBAT', defaultCode: 'KeyQ' },
  { id: 'INTERACT', label: 'Interact / Decrypt / Console', category: 'COMBAT', defaultCode: 'KeyE' },
  { id: 'INSPECT_WEAPON', label: 'Inspect Forged Weapon', category: 'COMBAT', defaultCode: 'KeyV' },

  { id: 'WEAPON_1', label: 'Slot 1 — K-9 Spectre', category: 'ARSENAL', defaultCode: 'Digit1' },
  { id: 'WEAPON_2', label: 'Slot 2 — VX-47 Pulse Carbine', category: 'ARSENAL', defaultCode: 'Digit2' },
  { id: 'WEAPON_3', label: 'Slot 3 — M88 Shard-Breaker', category: 'ARSENAL', defaultCode: 'Digit3' },
  { id: 'WEAPON_4', label: 'Slot 4 — Rail-Lance MK.IV', category: 'ARSENAL', defaultCode: 'Digit4' },
  { id: 'WEAPON_5', label: 'Slot 5 — Prism-Arc Launcher', category: 'ARSENAL', defaultCode: 'Digit5' },

  { id: 'TACTICAL_TERMINAL', label: 'Tactical Terminal (Skills / Forge)', category: 'SYSTEM', defaultCode: 'Tab' },
  { id: 'TOGGLE_PROFILER', label: 'Engineering Profiler & Benchmark', category: 'SYSTEM', defaultCode: 'F3' },
];

export const ACTION_IDS: ActionId[] = ACTION_METADATA_LIST.map((a) => a.id);

export function createDefaultKeybinds(): KeybindMap {
  const map = {} as KeybindMap;
  for (const item of ACTION_METADATA_LIST) {
    map[item.id] = item.defaultCode;
  }
  return map;
}

export function sanitizeKeybinds(raw: unknown): KeybindMap {
  const defaults = createDefaultKeybinds();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;
  for (const id of ACTION_IDS) {
    const val = obj[id];
    if (typeof val === 'string' && val.trim().length > 0 && val.length <= 24) {
      defaults[id] = val.trim();
    }
  }
  return defaults;
}

export function mouseButtonToCode(button: number): string {
  const clamped = Math.max(0, Math.min(4, Math.floor(button)));
  return `Mouse${clamped}`;
}

export function formatInputCode(code: string): string {
  if (!code) return '---';
  if (code === 'Mouse0') return 'LMB';
  if (code === 'Mouse1') return 'MMB';
  if (code === 'Mouse2') return 'RMB';
  if (code === 'Mouse3') return 'M4';
  if (code === 'Mouse4') return 'M5';
  if (code === 'Space') return 'SPACE';
  if (code === 'Tab') return 'TAB';
  if (code === 'Escape') return 'ESC';
  if (code === 'Enter') return 'ENTER';
  if (code === 'Backspace') return 'BKSP';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'SHIFT';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'CTRL';
  if (code === 'AltLeft' || code === 'AltRight') return 'ALT';
  if (code === 'ArrowUp') return 'UP';
  if (code === 'ArrowDown') return 'DOWN';
  if (code === 'ArrowLeft') return 'LEFT';
  if (code === 'ArrowRight') return 'RIGHT';
  if (code.startsWith('Key') && code.length === 4) return code.slice(3).toUpperCase();
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
  if (code.startsWith('Numpad')) return `NUM${code.slice(6).toUpperCase()}`;
  return code.toUpperCase();
}

export function rebindActionInMap(
  current: KeybindMap,
  action: ActionId,
  newCode: string
): KeybindMap {
  const next: KeybindMap = { ...current };
  const previousCode = current[action];
  if (previousCode === newCode) return next;

  // Cleanly swap any conflicting action to the previous binding so no action becomes unbound
  for (const otherId of ACTION_IDS) {
    if (otherId !== action && next[otherId] === newCode) {
      next[otherId] = previousCode;
      break;
    }
  }
  next[action] = newCode;
  return next;
}

export class InputManager {
  private bindings: KeybindMap;
  private codeToActions = new Map<string, ActionId[]>();
  private heldCodes = new Set<string>();
  private justPressedActions = new Set<ActionId>();
  private justReleasedActions = new Set<ActionId>();

  // Toggle modes (ADS & Crouch/Slide)
  private adsMode: 'hold' | 'toggle' = 'hold';
  private crouchMode: 'hold' | 'toggle' = 'hold';
  private adsToggled = false;
  private crouchToggled = false;

  // Secondary ergonomic fallbacks that only apply when the user kept default bindings
  // (e.g. ControlLeft for crouch, KeyF for Chrono-Focus, Arrow keys for movement)
  private secondaryAllowed = true;

  constructor(initialBindings?: Partial<KeybindMap>) {
    this.bindings = sanitizeKeybinds(initialBindings);
    this.rebuildIndex();
  }

  public setBindings(next: KeybindMap): void {
    this.bindings = sanitizeKeybinds(next);
    this.rebuildIndex();
  }

  public getBindings(): KeybindMap {
    return { ...this.bindings };
  }

  public setToggleModes(adsMode: 'hold' | 'toggle', crouchMode: 'hold' | 'toggle'): void {
    if (this.adsMode !== adsMode) {
      this.adsMode = adsMode;
      this.adsToggled = false;
    }
    if (this.crouchMode !== crouchMode) {
      this.crouchMode = crouchMode;
      this.crouchToggled = false;
    }
  }

  public rebind(action: ActionId, newCode: string): KeybindMap {
    this.bindings = rebindActionInMap(this.bindings, action, newCode);
    this.rebuildIndex();
    return this.getBindings();
  }

  public resetToDefaults(): KeybindMap {
    this.bindings = createDefaultKeybinds();
    this.rebuildIndex();
    return this.getBindings();
  }

  public getActionCode(action: ActionId): string {
    return this.bindings[action];
  }

  public getActionDisplayKey(action: ActionId): string {
    return formatInputCode(this.bindings[action]);
  }

  public isCodeBoundTo(code: string, action: ActionId): boolean {
    if (this.bindings[action] === code) return true;
    if (!this.secondaryAllowed) return false;
    return this.matchesErgonomicAlias(code, action);
  }

  private matchesErgonomicAlias(code: string, action: ActionId): boolean {
    // Only offer convenience alias if that key isn't explicitly rebound to another action
    if (this.codeToActions.has(code)) return false;
    switch (action) {
      case 'MOVE_FORWARD':
        return code === 'ArrowUp';
      case 'MOVE_BACK':
        return code === 'ArrowDown';
      case 'MOVE_LEFT':
        return code === 'ArrowLeft';
      case 'MOVE_RIGHT':
        return code === 'ArrowRight';
      case 'SPRINT':
        return this.bindings.SPRINT === 'ShiftLeft' && code === 'ShiftRight';
      case 'CROUCH_SLIDE':
        return (
          this.bindings.CROUCH_SLIDE === 'KeyC' &&
          (code === 'ControlLeft' || code === 'ControlRight')
        );
      case 'CHRONO_FOCUS':
        return this.bindings.CHRONO_FOCUS === 'KeyQ' && (code === 'KeyF' || code === 'AltRight');
      default:
        return false;
    }
  }

  private rebuildIndex(): void {
    this.codeToActions.clear();
    for (const id of ACTION_IDS) {
      const code = this.bindings[id];
      const list = this.codeToActions.get(code);
      if (list) {
        list.push(id);
      } else {
        this.codeToActions.set(code, [id]);
      }
    }
  }

  private resolveActionsForCode(code: string): ActionId[] {
    const direct = this.codeToActions.get(code);
    if (direct && direct.length > 0) return direct;
    if (!this.secondaryAllowed) return [];
    // Ergonomic alias lookup
    const out: ActionId[] = [];
    for (const id of ACTION_IDS) {
      if (this.matchesErgonomicAlias(code, id)) {
        out.push(id);
      }
    }
    return out;
  }

  public handleCodeDown(code: string, isRepeat = false): ActionId[] {
    const wasHeld = this.heldCodes.has(code);
    this.heldCodes.add(code);
    const actions = this.resolveActionsForCode(code);
    if (!wasHeld && !isRepeat) {
      for (const act of actions) {
        this.justPressedActions.add(act);
        if (act === 'ADS' && this.adsMode === 'toggle') {
          this.adsToggled = !this.adsToggled;
        }
        if (act === 'CROUCH_SLIDE' && this.crouchMode === 'toggle') {
          this.crouchToggled = !this.crouchToggled;
        }
      }
    }
    return actions;
  }

  public handleCodeUp(code: string): ActionId[] {
    const wasHeld = this.heldCodes.has(code);
    this.heldCodes.delete(code);
    const actions = this.resolveActionsForCode(code);
    if (wasHeld) {
      for (const act of actions) {
        this.justReleasedActions.add(act);
      }
    }
    return actions;
  }

  public isActionHeld(action: ActionId): boolean {
    if (action === 'ADS' && this.adsMode === 'toggle') {
      return this.adsToggled;
    }
    if (action === 'CROUCH_SLIDE' && this.crouchMode === 'toggle') {
      return this.crouchToggled;
    }
    if (this.heldCodes.has(this.bindings[action])) return true;
    if (this.secondaryAllowed) {
      for (const code of this.heldCodes) {
        if (this.matchesErgonomicAlias(code, action)) return true;
      }
    }
    return false;
  }

  public consumeJustPressed(action: ActionId): boolean {
    if (this.justPressedActions.has(action)) {
      this.justPressedActions.delete(action);
      return true;
    }
    return false;
  }

  public consumeJustReleased(action: ActionId): boolean {
    if (this.justReleasedActions.has(action)) {
      this.justReleasedActions.delete(action);
      return true;
    }
    return false;
  }

  public cancelToggleStates(): void {
    this.adsToggled = false;
    this.crouchToggled = false;
  }

  public clearAll(): void {
    this.heldCodes.clear();
    this.justPressedActions.clear();
    this.justReleasedActions.clear();
    this.adsToggled = false;
    this.crouchToggled = false;
  }
}

/**
 * Formats an interact prompt dynamically using the player's active INTERACT binding.
 * Replaces any leading `[E]` marker with `[<ACTIVE_KEY>]`.
 */
export function formatDynamicPrompt(rawPrompt: string | null, interactKey: string): string | null {
  if (!rawPrompt) return null;
  return rawPrompt.replace(/^\[E\]/, `[${interactKey}]`);
}
