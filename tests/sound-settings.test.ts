import { describe, expect, test } from 'bun:test';

const page = await Bun.file(new URL('../src/pages/index.astro', import.meta.url)).text();

describe('sound settings markup', () => {
  test('places the mixer inside a native dismissible popover controlled by an accessible gear button', () => {
    expect(page).toMatch(/<button\b[^>]*popovertarget="sound-settings"[^>]*aria-label="Configuración de sonido"[^>]*>/);
    expect(page).toMatch(/<div\b[^>]*id="sound-settings"[^>]*popover="auto"[^>]*aria-labelledby="sound-settings-title"[^>]*>/);
    const panel = page.match(/<div\b[^>]*id="sound-settings"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? '';
    expect(panel).toContain('id="sound-settings-title"');
    expect(panel).toContain('id="vol-music"');
    expect(panel).toContain('id="vol-voice"');
    expect(panel).toContain('id="vol-sfx"');
  });

  test('preserves the three independent sliders and their existing defaults', () => {
    for (const [id, value] of [['vol-music', '0.35'], ['vol-voice', '0.95'], ['vol-sfx', '0.80']]) {
      expect(page.match(new RegExp(`id="${id}"`, 'g'))).toHaveLength(1);
      expect(page).toMatch(new RegExp(`<input type="range" id="${id}" min="0" max="1" step="0.02" value="${value}"`));
    }
  });
});
