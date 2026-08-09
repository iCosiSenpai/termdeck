import assert from "node:assert/strict";
import test from "node:test";
import { getTheme, loadThemes } from "../src/catalog.js";
import { exportTheme, ghostty, targets } from "../src/exporters.js";
import { profiles } from "../src/profiles.js";

const theme = getTheme("nordic-aurora");

test("every target exports a non-empty theme", () => {
  for (const target of targets) {
    const output = exportTheme(theme, target);
    assert.ok(output.length > 200, `${target} output is unexpectedly small`);
  }
});

test("Ghostty output includes all palette slots", () => {
  const output = exportTheme(theme, "ghostty");
  for (let index = 0; index < 16; index += 1) assert.match(output, new RegExp(`palette = ${index}=`));
  assert.match(output, /background-image = /);
  assert.match(output, /window-padding-x = 14/);
  assert.doesNotMatch(output, /^font-size\s*=/m);
});

test("the Ghostty theme colours every surface Ghostty exposes, not just the sixteen", () => {
  // Left unset, each of these keeps a Ghostty default that looks the same under
  // every theme in the deck.
  const surfaces = [
    ["cursor-text", (item) => item.background],
    ["split-divider-color", (item) => item.palette[8]],
    ["search-foreground", (item) => item.background],
    ["search-background", (item) => item.palette[3]],
    ["search-selected-foreground", (item) => item.background],
    ["search-selected-background", (item) => item.cursor],
  ];

  for (const item of loadThemes()) {
    const output = ghostty(item, { full: false });
    for (const [option, expected] of surfaces) {
      assert.match(
        output,
        new RegExp(`^${option} = ${expected(item)}$`, "mi"),
        `${item.slug} does not colour ${option}`,
      );
    }
    // Every value Ghostty will read as a colour has to be one.
    for (const line of output.split("\n")) {
      const value = line.match(/^(?:\w[\w-]*color|background|foreground|cursor-text|search-\w+|selection-\w+) = (.+)$/)?.[1];
      if (value) assert.match(value, /^#[0-9a-f]{6}$/i, `${item.slug}: ${line}`);
    }
  }

  // The search highlight has to stay readable: dark text on a light highlight.
  const luminance = (hex) => [1, 3, 5].reduce((total, index, channel) => total + Number.parseInt(hex.slice(index, index + 2), 16) * [0.299, 0.587, 0.114][channel], 0);
  for (const item of loadThemes()) {
    assert.ok(luminance(item.palette[3]) > luminance(item.background) + 60, `${item.slug}: search highlight is not lighter than its text`);
    assert.ok(luminance(item.cursor) > luminance(item.background) + 60, `${item.slug}: selected match is not lighter than its text`);
  }
});

test("iTerm output is a full Dynamic Profile", () => {
  const output = exportTheme(theme, "iterm2");
  const dynamicProfile = JSON.parse(output);
  assert.equal(dynamicProfile.Profiles.length, 1);
  assert.equal(dynamicProfile.Profiles[0].Name, "Termdeck — Nordic Aurora");
  assert.ok(dynamicProfile.Profiles[0]["Background Image Location"]);
  assert.ok(dynamicProfile.Profiles[0]["Ansi 15 Color"]);
});

test("full exporters include wallpaper and terminal effects", () => {
  const options = { profileName: "glass", wallpaperPath: "/tmp/nordic-aurora.png" };
  const kitty = exportTheme(theme, "kitty", options);
  assert.match(kitty, /background_image \/tmp\/nordic-aurora\.png/);
  assert.match(kitty, new RegExp(`background_blur ${profiles.glass.options["background-blur"]}`));

});

test("Alacritty exports its complete native subset without fake wallpaper support", () => {
  const output = exportTheme(theme, "alacritty", { profileName: "glass" });
  assert.match(output, new RegExp(`opacity = ${profiles.glass.options["background-opacity"]}`));
  assert.match(output, /blur = true/);
  assert.match(output, /\[window\.padding\]/);
  assert.doesNotMatch(output, /background_image/);
});


test("every target opens a window the deck fits in, in that terminal's own dialect", () => {
  // The option names were verified against the real applications: Ghostty 1.3.1,
  // Kitty 0.48.2, Alacritty 0.17.0, iTerm2 3.6.11. Each pair below produced exactly
  // 30 rows by 100 columns when probed with stty. None of the four honours the
  // XTWINOPS resize sequence, which is why this is configuration and not a request.
  for (const [profileName, profile] of Object.entries(profiles)) {
    const columns = Number(profile.options["window-width"]);
    const lines = Number(profile.options["window-height"]);
    assert.ok(columns >= 88 && lines >= 26, `the ${profileName} profile opens too small for the full layout`);

    const options = { profileName, wallpaperPath: "/tmp/art.png" };
    assert.match(exportTheme(theme, "ghostty", options), new RegExp(`^window-width = ${columns}$`, "m"));
    assert.match(exportTheme(theme, "ghostty", options), new RegExp(`^window-height = ${lines}$`, "m"));

    const kitty = exportTheme(theme, "kitty", options);
    assert.match(kitty, new RegExp(`^initial_window_width ${columns}c$`, "m"), "Kitty measures in cells with a c suffix");
    assert.match(kitty, new RegExp(`^initial_window_height ${lines}c$`, "m"));
    assert.match(kitty, /^remember_window_size no$/m, "without this Kitty reuses the last size and ignores the initial one");

    const alacritty = exportTheme(theme, "alacritty", options);
    assert.match(alacritty, new RegExp(`\\[window\\.dimensions\\]\\ncolumns = ${columns}\\nlines = ${lines}`));

    const profileJson = JSON.parse(exportTheme(theme, "iterm2", options)).Profiles[0];
    assert.equal(profileJson.Columns, columns);
    assert.equal(profileJson.Rows, lines);
  }
});

test("a window size emitted once is a window size Ghostty reads once", () => {
  // The Ghostty exporter writes the profile's options verbatim, so naming these
  // explicitly as well produced each key twice.
  const config = exportTheme(theme, "ghostty", { profileName: "glass" });
  assert.equal(config.match(/^window-width = /gm).length, 1);
  assert.equal(config.match(/^window-height = /gm).length, 1);
});
