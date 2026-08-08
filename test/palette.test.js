import assert from "node:assert/strict";
import test from "node:test";
import { loadThemes } from "../src/catalog.js";
import { contrastRatio, deltaE, paletteDistance, rgbToLab } from "../src/colour.js";

const themes = loadThemes();
const pairs = [];
for (let i = 0; i < themes.length; i += 1) {
  for (let j = i + 1; j < themes.length; j += 1) pairs.push([themes[i], themes[j]]);
}

/**
 * Floors, not aspirations: each one sits just under what the deck currently
 * reaches, so a theme edit that walks two themes back together fails here instead
 * of shipping.
 *
 * The numbers were chosen against a corpus rather than invented. Measured across
 * the 383 dark themes Ghostty ships, the distance between two palettes has a
 * median of 21.1 — but that corpus contains extremes, and among themes anyone
 * would name, Nord and Catppuccin Mocha measure 11.3 while Nord and Dracula
 * measure 14.1. Nobody confuses any of those, which is the useful lesson: what
 * separates themes to the eye is the background, the accent, and the character of
 * the palette, more than the average distance between sixteen slots.
 */
const FLOOR = {
  palette: 5.5,
  background: 3,
  accent: 14,
  withinTheme: 7.5,
  slotContrast: 4.5,
  textContrast: 7,
};

test("no two themes wear the same background", () => {
  // Two backgrounds within about 2.3 are the same colour as far as anyone can
  // see. Before this floor existed, cyber-circuit and carbon-mono sat 1.3 apart.
  for (const [a, b] of pairs) {
    const apart = deltaE(a.background, b.background);
    assert.ok(apart >= FLOOR.background, `${a.slug} and ${b.slug} share a background: only ${apart.toFixed(1)} apart`);
  }

  // And they are spread across the range a dark theme can occupy, rather than
  // stacked in the same two points of lightness.
  const lightness = themes.map((theme) => rgbToLab(theme.background)[0]).sort((x, y) => x - y);
  assert.ok(lightness.at(-1) - lightness[0] >= 10, "every background sits at the same lightness");
});

test("no two themes signal with the same accent", () => {
  // The cursor colour is the most looked-at colour in a terminal, and the one a
  // reader names a theme by.
  for (const [a, b] of pairs) {
    const apart = deltaE(a.cursor, b.cursor);
    assert.ok(apart >= FLOOR.accent, `${a.slug} and ${b.slug} signal alike: accents only ${apart.toFixed(1)} apart`);
  }
});

test("no two palettes are the same palette", () => {
  for (const [a, b] of pairs) {
    const apart = paletteDistance(a.palette, b.palette);
    assert.ok(apart >= FLOOR.palette, `${a.slug} and ${b.slug} carry the same palette: ${apart.toFixed(1)} apart`);
  }
});

test("a theme's own colours can be told apart from each other", () => {
  // A palette whose red and green read as the same grey is not a palette,
  // however far it sits from the other seven. carbon-mono had six colours 5.9
  // apart, which is what this floor exists to catch.
  for (const theme of themes) {
    const chromatic = [1, 2, 3, 4, 5, 6];
    for (let a = 0; a < chromatic.length; a += 1) {
      for (let b = a + 1; b < chromatic.length; b += 1) {
        const apart = deltaE(theme.palette[chromatic[a]], theme.palette[chromatic[b]]);
        assert.ok(apart >= FLOOR.withinTheme, `${theme.slug}: slots ${chromatic[a]} and ${chromatic[b]} are ${apart.toFixed(1)} apart`);
      }
      const fromWhite = deltaE(theme.palette[chromatic[a]], theme.palette[7]);
      assert.ok(fromWhite >= FLOOR.withinTheme, `${theme.slug}: slot ${chromatic[a]} is ${fromWhite.toFixed(1)} from its own white`);
    }
  }
});

test("every colour a theme prints is readable on its own background", () => {
  for (const theme of themes) {
    const text = contrastRatio(theme.foreground, theme.background);
    assert.ok(text >= FLOOR.textContrast, `${theme.slug}: body text is ${text.toFixed(2)}:1, below AAA`);

    for (const slot of [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15]) {
      const ratio = contrastRatio(theme.palette[slot], theme.background);
      assert.ok(ratio >= FLOOR.slotContrast, `${theme.slug}: slot ${slot} is ${ratio.toFixed(2)}:1, below WCAG AA`);
    }

    const accent = contrastRatio(theme.cursor, theme.background);
    assert.ok(accent >= FLOOR.slotContrast, `${theme.slug}: the accent is ${accent.toFixed(2)}:1 on its own background`);

    // Selected text has to survive the selection behind it.
    const selected = contrastRatio(theme.selectionForeground || theme.foreground, theme.selectionBackground);
    assert.ok(selected >= FLOOR.slotContrast, `${theme.slug}: selected text is ${selected.toFixed(2)}:1`);
  }
});

test("slot 0 and slot 8 stay structural rather than becoming colours", () => {
  // The terminal's black sits just above the background and the border tone just
  // above that. A theme that paints them like the rest of the palette loses the
  // one pair of tones every exporter uses for dividers and dim text.
  for (const theme of themes) {
    const backgroundLightness = rgbToLab(theme.background)[0];
    const black = rgbToLab(theme.palette[0])[0];
    const border = rgbToLab(theme.palette[8])[0];
    assert.ok(black > backgroundLightness, `${theme.slug}: slot 0 is no lighter than the background`);
    assert.ok(border > black, `${theme.slug}: slot 8 is no lighter than slot 0`);
    assert.ok(border - backgroundLightness <= 46, `${theme.slug}: slot 8 has left the background's family`);
  }
});
