import assert from 'node:assert/strict';
import { defaultSettingsProfile, exportPublicSettings, normalizeSettingsProfile } from './settingsRepository';

const defaults = defaultSettingsProfile();
assert.equal(defaults.schemaVersion, 1);
assert.equal(defaults.display.gameFont, '微软雅黑');

const normalized = normalizeSettingsProfile({
  schemaVersion: 0,
  display: { gameFont: '不存在', gameFontScale: 999, systemFontScale: 20, theme: 'sepia' },
  audio: { bgmEnabled: false, bgmVolume: -2, uiSoundVolume: 120 },
  selection: { activeProviderId: '', activePresetId: 'custom-preset' },
  apiKey: 'must-not-leak',
});
assert.equal(normalized.schemaVersion, 1);
assert.equal(normalized.display.gameFont, '微软雅黑');
assert.equal(normalized.display.gameFontScale, 160);
assert.equal(normalized.display.systemFontScale, 80);
assert.equal(normalized.display.theme, 'dark');
assert.equal(normalized.audio.bgmEnabled, false);
assert.equal(normalized.audio.bgmVolume, 0);
assert.equal(normalized.audio.uiSoundVolume, 100);
assert.equal(normalized.selection.activeProviderId, 'p1');
assert.equal(normalized.selection.activePresetId, 'custom-preset');
assert.equal(exportPublicSettings(normalized).includes('must-not-leak'), false);
assert.equal(exportPublicSettings(normalized).includes('apiKey'), false);

console.log('settingsRepository tests passed');
