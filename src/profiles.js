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
 */
export const profiles = {
  cozy: {
    label: "Balanced translucency for everyday work",
    options: {
      "background-opacity": "0.94",
      "background-blur": "18",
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
    label: "Maximum contrast with distraction-free chrome",
    options: {
      "background-opacity": "1",
      "background-blur": "false",
      "window-width": "96",
      "window-height": "28",
      "window-padding-x": "16",
      "window-padding-y": "14",
      "window-padding-balance": "true",
      "unfocused-split-opacity": "0.62",
      "cursor-style": "bar",
      "cursor-style-blink": "false",
      "macos-titlebar-style": "hidden",
    },
  },
  glass: {
    label: "Frosted macOS glass and visible artwork",
    options: {
      "background-opacity": "0.86",
      "background-blur": "32",
      "background-opacity-cells": "true",
      "window-width": "104",
      "window-height": "32",
      "window-padding-x": "16",
      "window-padding-y": "14",
      "window-padding-balance": "true",
      "unfocused-split-opacity": "0.68",
      "cursor-style": "block_hollow",
      "cursor-style-blink": "false",
      "macos-titlebar-style": "transparent",
    },
  },
  presentation: {
    label: "Solid contrast and generous spacing for sharing",
    options: {
      "background-opacity": "1",
      "background-blur": "false",
      "window-width": "120",
      "window-height": "36",
      "window-padding-x": "22",
      "window-padding-y": "18",
      "window-padding-balance": "true",
      "unfocused-split-opacity": "0.82",
      "cursor-style": "block",
      "cursor-style-blink": "true",
      "macos-titlebar-style": "tabs",
    },
  },
};

export function getProfile(name = "cozy") {
  const profile = profiles[name];
  if (!profile) throw new Error(`Unknown profile "${name}". Choose: ${Object.keys(profiles).join(", ")}.`);
  return profile;
}
