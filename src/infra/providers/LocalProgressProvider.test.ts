// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_GAMEPLAY_SETTINGS, GAMEPLAY_PRESETS } from '@/config/gameplayPresets';
import { localProgressProvider } from './LocalProgressProvider';

describe('saved flight settings', () => {
  afterEach(() => localStorage.removeItem('wf_ui_settings'));

  it('completes feedback-only settings while preserving the choice and item order', async () => {
    const feedback = { showFeedback: false, pauseOnContextMessages: true };
    localStorage.setItem('wf_ui_settings', JSON.stringify({gameplaySettings: feedback, itemOrder:'random'}));
    const settings = await localProgressProvider.getUISettings();
    expect(settings.gameplaySettings).toEqual({ ...DEFAULT_GAMEPLAY_SETTINGS, ...feedback, flightIntensity: {} });
    expect(settings.itemOrder).toBe('random');
  });

  it.each(Object.values(GAMEPLAY_PRESETS))('uses the specific defaults for $preset', async preset => {
    localStorage.setItem('wf_ui_settings', JSON.stringify({gameplaySettings:{preset:preset.preset}}));
    const { gameplaySettings } = await localProgressProvider.getUISettings();
    expect(gameplaySettings).toEqual({ ...DEFAULT_GAMEPLAY_SETTINGS, ...preset, flightIntensity: {} });
  });

  it('keeps zeroes and valid overrides but rejects invalid fields and unknown presets', async () => {
    localStorage.setItem('wf_ui_settings', JSON.stringify({gameplaySettings:{
      preset:'old', objectSpeed:0, spawnRate:42, animationIntensity:0, maxCorrect:0,
      maxDistractors:null, showCorrectCollect:'false',
    }}));
    const { gameplaySettings } = await localProgressProvider.getUISettings();
    expect(gameplaySettings).toEqual({
      ...DEFAULT_GAMEPLAY_SETTINGS, objectSpeed:0, spawnRate:42, animationIntensity:0,
      flightIntensity: {},
    });
  });
});
