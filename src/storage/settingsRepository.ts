import { dbGet, dbPut } from './indexeddb';

export const SETTINGS_SCHEMA_VERSION = 1;
const SETTINGS_KEY = 'settings:global';

export type GameFont = '宋体' | '黑体' | '楷体' | '微软雅黑';
export type GameTheme = 'light' | 'dark';

export interface SettingsProfile {
  schemaVersion: typeof SETTINGS_SCHEMA_VERSION;
  display: {
    fullscreen: boolean;
    gameFont: GameFont;
    gameFontScale: number;
    systemFontScale: number;
    theme: GameTheme;
  };
  audio: {
    bgmEnabled: boolean;
    bgmVolume: number;
    uiSoundEnabled: boolean;
    uiSoundVolume: number;
  };
  selection: {
    activeProviderId: string;
    activePresetId: string;
  };
  updatedAt: number;
}

type SettingsRecord = { key: string; value: unknown };

export function defaultSettingsProfile(): SettingsProfile {
  return {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    display: {
      fullscreen: false,
      gameFont: '微软雅黑',
      gameFontScale: 100,
      systemFontScale: 100,
      theme: 'dark',
    },
    audio: {
      bgmEnabled: true,
      bgmVolume: 60,
      uiSoundEnabled: true,
      uiSoundVolume: 50,
    },
    selection: { activeProviderId: 'p1', activePresetId: 'ps1' },
    updatedAt: 0,
  };
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function bounded(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
}

function text(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

export function normalizeSettingsProfile(input: unknown): SettingsProfile {
  const fallback = defaultSettingsProfile();
  const root = record(input);
  const display = record(root.display);
  const audio = record(root.audio);
  const selection = record(root.selection);
  const gameFont = display.gameFont;
  const theme = display.theme;
  const allowedFonts: GameFont[] = ['宋体', '黑体', '楷体', '微软雅黑'];

  return {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    display: {
      fullscreen: typeof display.fullscreen === 'boolean' ? display.fullscreen : fallback.display.fullscreen,
      gameFont: allowedFonts.includes(gameFont as GameFont) ? gameFont as GameFont : fallback.display.gameFont,
      gameFontScale: bounded(display.gameFontScale, fallback.display.gameFontScale, 80, 160),
      systemFontScale: bounded(display.systemFontScale, fallback.display.systemFontScale, 80, 140),
      theme: theme === 'light' || theme === 'dark' ? theme : fallback.display.theme,
    },
    audio: {
      bgmEnabled: typeof audio.bgmEnabled === 'boolean' ? audio.bgmEnabled : fallback.audio.bgmEnabled,
      bgmVolume: bounded(audio.bgmVolume, fallback.audio.bgmVolume, 0, 100),
      uiSoundEnabled: typeof audio.uiSoundEnabled === 'boolean' ? audio.uiSoundEnabled : fallback.audio.uiSoundEnabled,
      uiSoundVolume: bounded(audio.uiSoundVolume, fallback.audio.uiSoundVolume, 0, 100),
    },
    selection: {
      activeProviderId: text(selection.activeProviderId, fallback.selection.activeProviderId),
      activePresetId: text(selection.activePresetId, fallback.selection.activePresetId),
    },
    updatedAt: bounded(root.updatedAt, 0, 0, Number.MAX_SAFE_INTEGER),
  };
}

export async function loadSettings(): Promise<SettingsProfile> {
  const stored = await dbGet<SettingsRecord>('meta', SETTINGS_KEY);
  return normalizeSettingsProfile(stored?.value);
}

export async function saveSettings(value: SettingsProfile): Promise<SettingsProfile> {
  const normalized = normalizeSettingsProfile({ ...value, updatedAt: Date.now() });
  await dbPut('meta', { key: SETTINGS_KEY, value: normalized });
  return normalized;
}

// 普通设置导出只包含偏好与引用；API Key 归 apiConfigs 专用数据域管理。
export function exportPublicSettings(value: SettingsProfile): string {
  return JSON.stringify(normalizeSettingsProfile(value));
}
