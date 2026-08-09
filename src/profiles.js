/**
 * A working profile is expressed in Ghostty's vocabulary; every other exporter
 * translates it. The window size is part of it because a theme nobody can see is
 * no theme: terminals open at whatever the window manager last remembered, often
 * an 80x25 rectangle that leaves the deck in its compact layout and the artwork
 * cropped to nothing. Every size here clears the 88x26 the full layout wants.
 *
 * Verified against the real applications: none of the four honours the XTWINOPS
 * resize sequence (CSI 8 ; rows ; cols t), so the size has to be configuration
 * rather than something the running program asks for.
 *
 * `artwork` scales the theme's own wallpaper opacity and is the loudest difference
 * between the four. It sits outside `options` because everything in there is
 * emitted verbatim as a Ghostty setting, and this one has to be multiplied by a
 * value the theme owns before it becomes one.
 *
 * The four used to differ mostly in numbers nobody can see: focus and presentation
 * were both fully opaque with no blur, cozy and glass were eight points of opacity
 * apart, and all four showed exactly the same amount of wallpaper. A profile
 * called "visible artwork" and a profile called "solid contrast" produced the same
 * picture.
 */
export const profiles = {
  cozy: {
    label: "Balanced translucency for everyday work",
    artwork: 1,
    options: {
      "background-opacity": "0.92",
      "background-blur": "20",
      "window-width": "100",
      "window-height": "30",
      "window-padding-x": "14",
      "window-padding-y": "12",
      "window-padding-balance": "true",
      "unfocused-split-opacity": "0.76",
      "cursor-style": "block",
      "cursor-style-blink": "false",
      "macos-titlebar-style": "tabs",
    },
  },
  focus: {
    // Distraction-free means more room for what you are reading, so this is the
    // tightest padding of the four rather than — as it was — roomier than cozy.
    label: "Maximum contrast, the artwork almost gone, no chrome",
    artwork: 0.25,
    options: {
      "background-opacity": "1",
      "background-blur": "false",
      "window-width": "96",
      "window-height": "28",
      "window-padding-x": "8",
      "window-padding-y": "6",
      "window-padding-balance": "true",
      "unfocused-split-opacity": "0.55",
      "cursor-style": "bar",
      "cursor-style-blink": "false",
      "macos-titlebar-style": "hidden",
    },
  },
  glass: {
    label: "Frosted glass with the artwork at full strength",
    artwork: 2.4,
    options: {
      "background-opacity": "0.72",
      "background-blur": "48",
      "background-opacity-cells": "true",
      "window-width": "108",
      "window-height": "34",
      "window-padding-x": "20",
      "window-padding-y": "18",
      "window-padding-balance": "true",
      "unfocused-split-opacity": "0.68",
      "cursor-style": "block_hollow",
      "cursor-style-blink": "false",
      "macos-titlebar-style": "transparent",
    },
  },
  presentation: {
    // Nothing behind the text at all: a wallpaper is the first thing to go when
    // the window is on somebody else's screen.
    label: "Solid, generous, and no artwork behind the text",
    artwork: 0,
    options: {
      "background-opacity": "1",
      "background-blur": "false",
      "window-width": "120",
      "window-height": "36",
      "window-padding-x": "28",
      "window-padding-y": "24",
      "window-padding-balance": "true",
      "unfocused-split-opacity": "0.9",
      "cursor-style": "block",
      "cursor-style-blink": "true",
      "macos-titlebar-style": "tabs",
    },
  },
};

/**
 * How much of the theme's wallpaper a profile lets through, as the number the
 * terminal is actually given. The theme sets the base; the profile scales it.
 */
export function artworkOpacity(theme, profile) {
  const base = Number(theme?.wallpaperOpacity ?? 0.18);
  const scale = profile?.artwork ?? 1;
  return Math.min(1, Math.max(0, Number((base * scale).toFixed(3))));
}

export function getProfile(name = "cozy") {
  const profile = profiles[name];
  if (!profile) throw new Error(`Unknown profile "${name}". Choose: ${Object.keys(profiles).join(", ")}.`);
  return profile;
}
