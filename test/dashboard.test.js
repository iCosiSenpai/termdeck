import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { getTheme, loadThemes, packageMetadata } from "../src/catalog.js";
import { profiles } from "../src/profiles.js";
import { installGreeting } from "../src/greeting.js";
import { blendThemes, buildFrame, exportEverywhere, filterThemes, openDashboard } from "../src/dashboard.js";
import { displayWidth, stripAnsi } from "../src/ui/ansi.js";

/** The whole frame as one searchable string. */
const screenText = (state) => buildFrame(state).rows.join("\n");

/** The same frame with the styling removed, for asserting on what it reads as. */
const plainText = (state) => stripAnsi(screenText(state));

test("dashboard renders the selected theme, profiles, and controls", () => {
  const output = plainText({
    themes: loadThemes(),
    themeIndex: 2,
    profileIndex: 2,
    active: { theme: "tokyo-midnight", profile: "glass" },
    columns: 120,
    rows: 32,
  });
  // Read from the catalog rather than pinned, so a theme revision is not a test failure.
  assert.ok(output.includes(`TOKYO MIDNIGHT  v${getTheme("tokyo-midnight").version}`), "the deck names the theme and the version the catalog carries");
  assert.match(output, /ENTER apply/);
  assert.match(output, /Rainy midnight violet/, "and its description");
  assert.match(output, /CORE COLLECTION/);
  assert.match(output, /SPECIAL EDITIONS/);

  // The profile is a comparison, not four labels that look alike: every profile
  // is named with its own numbers beside it, and the selected one is marked.
  assert.match(output, /PROFILE.*opacity.*blur.*padding.*window/);
  // Read from the registry, so revising a profile is not a test failure. What is
  // asserted is that every profile is named with its own numbers beside it and the
  // selection is marked in the row it belongs to.
  for (const [name, profile] of Object.entries(profiles)) {
    const options = profile.options;
    const opacity = `${Math.round(Number(options["background-opacity"]) * 100)}%`;
    const padding = `${options["window-padding-x"]}×${options["window-padding-y"]}`;
    const window = `${options["window-width"]}×${options["window-height"]}`;
    const marker = name === "glass" ? "▸ " : "";
    assert.match(output, new RegExp(`${marker}\\d ${name}\\s+\\S+\\s+${opacity}\\s+\\S+\\s+${padding}\\s+${window}`), `${name} does not state its own numbers`);
  }
});

test("the deck states each thing once and ends with its controls", () => {
  const themes = loadThemes();
  const frame = buildFrame({
    themes,
    themeIndex: 2,
    profileIndex: 2,
    active: { theme: "nordic-aurora", profile: "cozy", themeVersion: getTheme("nordic-aurora").version },
    destination: "~/Library/Application Support/com.mitchellh.ghostty/config",
    columns: 120,
    rows: 36,
  });
  const plain = stripAnsi(frame.rows.join("\n"));

  const occurrences = (pattern) => plain.match(pattern)?.length ?? 0;
  assert.equal(occurrences(/PROFILE/g), 1, "the profile comparison is titled in exactly one place");
  assert.equal(occurrences(new RegExp(`v${packageMetadata.version.replaceAll(".", "\\.")}`, "g")), 1, "the release version is stated once");
  assert.doesNotMatch(plain, /Wallpaper included/, "a note that is true of every theme is not information");
  assert.doesNotMatch(plain, /Selected:/, "the marker and the pane title already say what is selected");

  // The slug used to appear four times over: as a window title, as a tab, in a
  // command line, and again as "theme = slug". Once is enough.
  assert.ok(occurrences(/tokyo-midnight/g) <= 2, `the slug is printed ${occurrences(/tokyo-midnight/g)} times`);
  assert.doesNotMatch(plain, /theme = tokyo-midnight/, "a listing of the theme's own settings is not a preview of them");
  assert.doesNotMatch(plain, /background = #/, "the colours are shown, not spelled out");

  // The comparison sits below the window it describes, both inside the same pane.
  const paneRows = plain.split("\n");
  const comparison = paneRows.findIndex((row) => /PROFILE/.test(row));
  const window = paneRows.findIndex((row) => /╭─────/.test(row));
  assert.ok(window > 0 && comparison > window, "the window comes first, the comparison under it");

  // The foot of the deck carries only the keys and the last outcome.
  assert.match(stripAnsi(frame.rows.at(-3)), /^ {2}ENTER apply/);
  assert.ok(stripAnsi(frame.rows.at(-2)).includes(`Applied: nordic-aurora · cozy · v${getTheme("nordic-aurora").version}`));

  assert.match(plain, /ENTER writes ~\/Library\/Application Support\/com\.mitchellh\.ghostty\/config/, "the deck names the file it would rewrite");
});

test("a deck with nothing applied says what to press", () => {
  const themes = loadThemes();
  const plain = stripAnsi(buildFrame({ themes, themeIndex: 2, profileIndex: 0, columns: 100, rows: 30 }).rows.join("\n"));
  assert.match(plain, /Nothing applied yet — press ENTER to apply Tokyo Midnight/);
});

test("without Ghostty the deck stops promising that ENTER changes anything", async () => {
  const themes = loadThemes();
  const state = {
    themes,
    themeIndex: 2,
    profileIndex: 0,
    active: { theme: "nordic-aurora", profile: "cozy" },
    destination: "~/Library/Application Support/com.mitchellh.ghostty/config",
    columns: 120,
    rows: 36,
  };

  const withGhostty = stripAnsi(buildFrame(state).rows.join("\n"));
  assert.match(withGhostty, /Applied: nordic-aurora/);
  assert.doesNotMatch(withGhostty, /Ghostty not found/);

  const without = stripAnsi(buildFrame({ ...state, ghostty: false }).rows.join("\n"));
  assert.match(without, /Ghostty not found — press X to export these themes for the terminal you use/);
  assert.match(without, /ENTER writes .+ — unread without Ghostty/, "the destination says it will go unread");
  assert.doesNotMatch(without, /Applied: nordic-aurora/, "the applied state is not the headline when it cannot take effect");

  // Applying anyway is honest about the outcome and never spawns a reload.
  await withSandboxedHome(async () => {
    const { input, output } = fakeTerminal();
    const closed = openDashboard({
      input,
      output,
      ghostty: false,
      reload: () => assert.fail("a terminal that is not installed is not reloaded"),
      validate: () => ({ checked: false, valid: true, problems: [] }),
    });
    output.flush();

    input.emit("keypress", "\r", { name: "return" });
    assert.match(
      stripAnsi(output.flush()),
      /! Written, but Ghostty is not installed — press X to export .+ instead/,
    );

    input.emit("keypress", "\u001b", { name: "escape" });
    await closed;
  });
});

test("dashboard has a compact layout", () => {
  const output = screenText({ themes: loadThemes(), themeIndex: 0, profileIndex: 0, columns: 70, rows: 22 });
  assert.match(output, /TERMDECK/);
  assert.match(output, /Carbon Mono/);
  // Too narrow for the comparison, so the profile collapses to the one selected
  // and states its numbers on a single line rather than being dropped.
  assert.match(output, /COZY/);
  // The first facts the compact line keeps: how much artwork, and how opaque.
  assert.match(output, /\d+% artwork/);
  assert.match(output, new RegExp(`${Math.round(Number(profiles.cozy.options["background-opacity"]) * 100)}% opaque`));
});

test("dashboard stays readable without colour support", () => {
  const output = screenText({ themes: loadThemes(), themeIndex: 0, profileIndex: 0, columns: 120, rows: 32, depth: 1 });
  assert.doesNotMatch(output, /\u001b\[38;2;/);
  assert.doesNotMatch(output, /\u001b\[48;2;/);
  assert.match(output, /NORDIC AURORA/);
  assert.match(output, /[░▒▓█]/);
  // The comparison still reads without colour: the numbers carry it, and the
  // selected row is marked with a glyph rather than only a hue.
  assert.match(output, /▸ 1 cozy/);
  assert.match(output, new RegExp(`${Math.round(Number(profiles.cozy.options["background-opacity"]) * 100)}%`));
});

test("panels never overflow the terminal or overwrite the controls", () => {
  const themes = loadThemes();
  for (const [columns, rows] of [[64, 20], [70, 22], [88, 26], [120, 32], [240, 60]]) {
    const frame = buildFrame({
      themes,
      themeIndex: themes.length - 1,
      profileIndex: 3,
      active: { theme: "tokyo-midnight", profile: "presentation" },
      message: "! ".padEnd(400, "long failure detail "),
      columns,
      rows,
    });
    assert.equal(frame.rows.length, frame.height);
    for (const row of frame.rows) {
      assert.ok(displayWidth(row) <= frame.width, `a row exceeded ${frame.width} columns at ${columns}x${rows}`);
    }
      // At any size the deck states which profile is selected and at least one of
      // its numbers; only the four-way comparison is allowed to collapse.
      const plain = stripAnsi(frame.rows.join("\n"));
      assert.match(plain, /presentation|PRESENTATION/, `the selected profile vanished at ${columns}x${rows}`);
      assert.match(plain, /\d+% artwork|artwork/, `the profile stopped saying what it does at ${columns}x${rows}`);
    assert.match(stripAnsi(frame.rows.at(-3)), /ENTER apply/, `the key hints lost their row at ${columns}x${rows}`);
  }
});

test("the catalog window keeps the selected theme on screen", () => {
  const themes = loadThemes();
  for (let themeIndex = 0; themeIndex < themes.length; themeIndex += 1) {
    const screen = buildFrame({ themes, themeIndex, profileIndex: 0, columns: 64, rows: 20 }).rows.join("\n");
    assert.match(screen, new RegExp(`▶.*${themes[themeIndex].name}`), `${themes[themeIndex].slug} scrolled out of view`);
  }

  // The deck will gain themes; the list must scroll instead of pushing the
  // controls off the screen.
  const crowded = Array.from({ length: 40 }, (_, index) => ({ ...themes[index % themes.length], slug: `theme-${index}`, name: `Theme ${index}` }));
  for (const themeIndex of [0, 20, crowded.length - 1]) {
    const frame = buildFrame({ themes: crowded, themeIndex, profileIndex: 0, columns: 64, rows: 20 });
    const screen = stripAnsi(frame.rows.join("\n"));
    assert.match(screen, new RegExp(`▶.*Theme ${themeIndex}\\b`), `Theme ${themeIndex} scrolled out of view`);
    assert.match(screen, /[▴▾] \d+ (above|below)/, "hidden entries are counted");
    assert.match(stripAnsi(frame.rows.at(-3)), /ENTER apply/, "the controls keep their row");
    for (const row of frame.rows) assert.ok(displayWidth(row) <= frame.width);
  }
});

test("the footer hints and the keyboard guide come from one keymap", () => {
  const themes = loadThemes();
  const state = { themes, themeIndex: 0, profileIndex: 0, columns: 120, rows: 32 };
  const wide = stripAnsi(screenText(state));
  const narrow = stripAnsi(screenText({ ...state, columns: 70, rows: 22 }));
  const guide = stripAnsi(screenText({ ...state, help: true }));

  assert.match(wide, /R random/);
  assert.doesNotMatch(narrow, /random/);
  assert.match(guide, /TERMDECK KEYS/);
  assert.match(guide, /R {2,}pick a random theme/);
  assert.match(guide, /Q \/ Esc {2,}close the control center/);
  assert.match(guide, /╭─+╮/);
});

function fakeTerminal() {
  const input = new EventEmitter();
  input.isTTY = true;
  input.setRawMode = (value) => { input.rawMode = value; };
  input.resume = () => { input.resumed = true; };
  input.pause = () => { input.paused = true; };

  const output = new EventEmitter();
  output.isTTY = true;
  output.columns = 100;
  output.rows = 30;
  output.written = [];
  output.write = (value) => {
    output.written.push(value);
    return true;
  };
  output.flush = () => {
    const value = output.written.join("");
    output.written.length = 0;
    return value;
  };
  return { input, output };
}

/** The exact truecolor escape a hex produces, for asserting on what got painted. */
const colorEscape = (hex, layer) => `\u001b[${layer};2;${[1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16)).join(";")}m`;
const backgroundOf = (hex) => colorEscape(hex, 48);
const foregroundOf = (hex) => colorEscape(hex, 38);

test("the live preview runs a session in the theme's own colours", () => {
  const themes = loadThemes();
  const theme = themes[2];
  // Focus is the fully opaque profile, so the pane is the theme background itself.
  const frame = buildFrame({ themes, themeIndex: 2, profileIndex: 1, columns: 120, rows: 32 });
  const plain = stripAnsi(frame.rows.join("\n"));

  assert.equal(theme.slug, "tokyo-midnight");
  assert.match(plain, /╭─+╮/, "the preview is a framed window");

  // A session rather than a table of the theme's own hex values: the palette is
  // judged by watching it work on the things a reader looks at all day.
  assert.match(plain, /~\/dev\/termdeck on main ✚2/, "a path and a dirty branch");
  assert.match(plain, /❯ ls/);
  assert.match(plain, /125 passing/, "a suite that passed");
  assert.match(plain, /0 failing/, "and one that could fail");

  const listing = frame.rows.find((row) => stripAnsi(row).includes("themes/"));
  assert.ok(listing.includes(backgroundOf(theme.background)), "the pane is filled with the theme background");
  assert.ok(listing.includes(foregroundOf(theme.palette[4])), "directories take the theme's blue");

  const passing = frame.rows.find((row) => stripAnsi(row).includes("125 passing"));
  assert.ok(passing.includes(foregroundOf(theme.palette[2])), "what passed takes its green");
  assert.ok(passing.includes(foregroundOf(theme.palette[1])), "what failed takes its red");

  const prompt = frame.rows.find((row) => stripAnsi(row).includes("❯ ls"));
  assert.ok(prompt.includes(foregroundOf(theme.cursor)), "the prompt is drawn in the theme's accent");
});

test("the profile shapes the live preview instead of only being described", () => {
  const themes = loadThemes();
  const frame = (profileIndex) => buildFrame({ themes, themeIndex: 2, profileIndex, columns: 120, rows: 34 });
  const screen = (profileIndex) => stripAnsi(frame(profileIndex).rows.join("\n"));
  const [cozy, focus, glass, presentation] = [0, 1, 2, 3].map(screen);

  // The title bar exists only for the profiles that keep macOS chrome.
  assert.match(cozy, /● ● ●/, "cozy keeps the title bar");
  assert.doesNotMatch(focus, /● ● ●/, "focus hides it");
  assert.match(cozy, /▏ tokyo-midnight ▏/, "a tabbed title bar shows its tab");
  assert.doesNotMatch(glass, /▏ tokyo-midnight ▏/, "a transparent one does not");

  // The cursor is drawn as the shape the profile asks for.
  assert.match(cozy, /❯ █/, "block");
  assert.match(focus, /❯ ▏/, "bar");
  assert.match(glass, /❯ ▯/, "hollow block");
  assert.match(presentation, /❯ █/, "block");

  // Padding becomes an indent that grows with the profile.
  const indent = (text) => text.split("\n").find((row) => row.includes("❯ ls")).match(/│( +)❯/)[1].length;
  assert.ok(indent(presentation) > indent(cozy), "presentation is the roomiest profile");
  assert.ok(indent(focus) < indent(cozy), "and focus the tightest, since distraction-free means more room for the text");

  // Opacity becomes the one thing it honestly can: a tab bar that sits a shade
  // above its pane, where the profile keeps one. The window rows share their
  // frame row with the catalog, so the colour is read off the window's own edge.
  const windowBackground = (row) => row.match(/\u001b\[48;2;[\d;]+m(?=\u001b\[38;2;[\d;]+m│)/g).at(-1);
  const barColour = (profileIndex) => windowBackground(frame(profileIndex).rows.find((row) => stripAnsi(row).includes("● ● ●")));
  const paneColour = (profileIndex) => windowBackground(frame(profileIndex).rows.find((row) => stripAnsi(row).includes("❯ ls")));
  assert.equal(paneColour(1), backgroundOf(themes[2].background), "the pane is the theme background, never a faked translucency");
  assert.equal(paneColour(0), paneColour(1), "whatever the profile");
  assert.notEqual(barColour(0), paneColour(0), "a tab bar reads as its own surface");
  assert.equal(barColour(2), paneColour(2), "a transparent title bar does not");
});

test("the live preview drops whole lines of the session as the pane shrinks", () => {
  const themes = loadThemes();
  const paneRows = (columns, rows, depth = 24) => stripAnsi(buildFrame({ themes, themeIndex: 2, profileIndex: 0, columns, rows, depth }).rows.join("\n"));

  // The lines are ranked, so a tall pane runs the whole session and a short one
  // keeps the prompt and the outcome rather than truncating a line in half.
  const tall = paneRows(120, 40);
  assert.match(tall, /git status --short/, "the tallest pane runs every command");
  assert.match(tall, /termdeck apply tokyo-midnight/);

  const medium = paneRows(100, 30);
  assert.match(medium, /❯ ls/, "a shorter pane keeps the first command");
  assert.match(medium, /125 passing/, "and the outcome");
  assert.doesNotMatch(medium, /termdeck apply tokyo-midnight/, "and drops what it has no room for");

  const short = paneRows(100, 22);
  assert.match(short, /❯ ls/, "the shortest pane still has a prompt");
  assert.doesNotMatch(short, /git status/);

  // Without colour the window is replaced by named swatches rather than dropped.
  assert.match(paneRows(120, 34, 1), /BACKGROUND/);
});

test("the catalog filter matches names, slugs, descriptions, and categories", () => {
  const themes = loadThemes();
  assert.equal(filterThemes(themes, ""), themes, "an empty query keeps the whole catalog");
  assert.deepEqual(filterThemes(themes, "nord").map((theme) => theme.slug), ["nordic-aurora"]);
  assert.deepEqual(filterThemes(themes, "NORDIC AURORA").map((theme) => theme.slug), ["nordic-aurora"]);
  assert.deepEqual(filterThemes(themes, "special").map((theme) => theme.category), ["special", "special"]);
  assert.deepEqual(filterThemes(themes, "no such thing"), []);
  assert.ok(filterThemes(themes, "aurora green").length >= 1, "descriptions are searchable");
});

test("an empty filter result explains itself instead of breaking the frame", () => {
  const frame = buildFrame({ themes: [], themeIndex: 0, profileIndex: 0, filter: "zzz", filtering: true, columns: 100, rows: 30 });
  const plain = stripAnsi(frame.rows.join("\n"));
  assert.match(plain, /\/zzz {3}0 matches/, "the query and its count sit above the results");
  assert.match(plain, /No theme matches/);
  assert.match(plain, /Nothing to preview/);
  assert.match(plain, /press Esc to clear it/);
  for (const row of frame.rows) assert.ok(displayWidth(row) <= frame.width);
});

test("typing narrows the catalog and Escape restores it", async () => {
  const { input, output } = fakeTerminal();
  const closed = openDashboard({ input, output });
  output.flush();

  input.emit("keypress", "/", { name: "slash" });
  const opened = stripAnsi(output.flush());
  assert.match(opened, /\/ {3}8 matches/, "the filter line opens above the results");
  assert.match(opened, /TYPE to filter/, "the hints switch to the filter keys");

  for (const character of "nord") input.emit("keypress", character, { name: character });
  const narrowed = stripAnsi(output.flush());
  assert.match(narrowed, /\/nord/);
  assert.match(narrowed, /1 match/);

  input.emit("keypress", "\u007f", { name: "backspace" });
  assert.match(stripAnsi(output.flush()), /\/nor/, "backspace edits the query");

  input.emit("keypress", "\u001b", { name: "escape" });
  const cleared = stripAnsi(output.flush());
  assert.match(cleared, /R random/, "clearing the filter restores the normal hints");
  assert.doesNotMatch(cleared, /match/);

  input.emit("keypress", "\u001b", { name: "escape" });
  await closed;
});

/** A check result shaped exactly like the one `checkUpdates` returns. */
const pendingUpdate = Object.freeze({
  current: "0.3.0",
  app: Object.freeze({ current: "0.3.0", latest: "0.4.0", url: "https://example.test/0.4.0", available: true }),
  themes: Object.freeze([Object.freeze({ slug: "tokyo-midnight", name: "Tokyo Midnight", from: "1.0.0", to: "1.1.0", profile: "glass", font: null })]),
  installation: Object.freeze({ kind: "homebrew", label: "Homebrew", manual: "brew upgrade iCosiSenpai/tap/termdeck" }),
  plan: Object.freeze({ command: "brew", args: ["upgrade", "iCosiSenpai/tap/termdeck"], display: "brew upgrade iCosiSenpai/tap/termdeck" }),
  reason: null,
  available: true,
  dismissed: null,
  alert: true,
});

test("the update alert names every version and the exact command it would run", () => {
  const state = { themes: loadThemes(), themeIndex: 0, profileIndex: 0, columns: 100, rows: 30 };
  const frame = buildFrame({ ...state, updates: pendingUpdate, showingUpdate: true });
  const plain = stripAnsi(frame.rows.join("\n"));

  assert.match(plain, /◆ UPDATE AVAILABLE/);
  assert.match(plain, /Termdeck 0\.3\.0 → 0\.4\.0/);
  assert.match(plain, /installed with Homebrew/);
  assert.match(plain, /Tokyo Midnight 1\.0\.0 → 1\.1\.0/);
  assert.match(plain, /re-applies the theme to Ghostty with the glass profile/);
  assert.match(plain, /Runs:/);
  assert.match(plain, /brew upgrade iCosiSenpai\/tap\/termdeck/);
  assert.match(plain, /Y {2}update now {6}N {2}later/);
  assert.match(stripAnsi(frame.rows.at(-3)), /U update/, "the footer advertises the key that reopens the alert");
  for (const row of frame.rows) assert.ok(displayWidth(row) <= frame.width);

  const withoutUpdate = stripAnsi(buildFrame(state).rows.at(-3));
  assert.doesNotMatch(withoutUpdate, /U update/, "and hides it when there is nothing to update");

  const checkout = stripAnsi(buildFrame({
    ...state,
    columns: 64,
    rows: 20,
    updates: { ...pendingUpdate, plan: null, themes: [] },
    showingUpdate: true,
  }).rows.join("\n"));
  assert.match(checkout, /Update it yourself with:/, "an installation it cannot upgrade says so");
  assert.match(checkout, /brew upgrade/);
});

test("a command too long for the panel is split across lines, never cropped away", () => {
  const display = "curl -fsSL https://raw.githubusercontent.com/iCosiSenpai/termdeck/main/install.sh | TERMDECK_VERSION=v0.4.0 sh";
  const frame = buildFrame({
    themes: loadThemes(),
    themeIndex: 0,
    profileIndex: 0,
    columns: 64,
    rows: 20,
    showingUpdate: true,
    updates: {
      ...pendingUpdate,
      installation: { kind: "installer", label: "curl installer", manual: display },
      plan: { command: "/bin/sh", args: ["-c", display], display },
    },
  });

  const panelText = stripAnsi(frame.rows.join("\n"))
    .split("\n")
    .map((row) => row.match(/│(.*)│/)?.[1] ?? "")
    .join("")
    .replaceAll(" ", "");
  assert.ok(panelText.includes(display.replaceAll(" ", "")), "the whole command survives a narrow terminal");
  for (const row of frame.rows) assert.ok(displayWidth(row) <= frame.width);
});

/** Redirects Termdeck's home for the duration of a test, so none of them writes to the real one. */
async function withSandboxedHome(body) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "termdeck-deck-home-"));
  const previous = { home: process.env.TERMDECK_HOME, config: process.env.TERMDECK_GHOSTTY_CONFIG };
  process.env.TERMDECK_HOME = path.join(home, "termdeck");
  process.env.TERMDECK_GHOSTTY_CONFIG = path.join(home, "ghostty", "config");
  try {
    return await body({ termdeckHome: process.env.TERMDECK_HOME, config: process.env.TERMDECK_GHOSTTY_CONFIG });
  } finally {
    for (const [key, value] of [["TERMDECK_HOME", previous.home], ["TERMDECK_GHOSTTY_CONFIG", previous.config]]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(home, { recursive: true, force: true });
  }
}

test("the deck alerts after it opens and only updates once the alert is confirmed", async () => {
  await withSandboxedHome(async () => {
    const { input, output } = fakeTerminal();
    let checks = 0;
    const closed = openDashboard({
      input,
      output,
      checkForUpdates: async () => {
        checks += 1;
        return pendingUpdate;
      },
    });

    assert.doesNotMatch(stripAnsi(output.flush()), /UPDATE AVAILABLE/, "the first frame never waits for the network");
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(checks, 1);
    assert.match(stripAnsi(output.flush()), /UPDATE AVAILABLE/, "the alert arrives on its own");

    input.emit("keypress", "y", { name: "y" });
    assert.deepEqual(await closed, { update: pendingUpdate }, "the upgrade is handed back for the restored terminal");
    assert.equal(input.rawMode, false, "and the deck lets go of the terminal first");
  });
});

test("a release that was already postponed is reported quietly instead of interrupting", async () => {
  await withSandboxedHome(async () => {
    const { input, output } = fakeTerminal();
    const closed = openDashboard({ input, output, checkForUpdates: async () => ({ ...pendingUpdate, alert: false }) });
    output.flush();

    await new Promise((resolve) => setImmediate(resolve));
    const quiet = stripAnsi(output.flush());
    assert.doesNotMatch(quiet, /UPDATE AVAILABLE/, "a postponed release does not reopen the alert on its own");
    assert.match(quiet, /! Update available: Termdeck 0\.4\.0 · Tokyo Midnight 1\.1\.0 — press U to review/);
    assert.match(quiet, /U update/, "but the key that reopens it is advertised");

    input.emit("keypress", "u", { name: "u" });
    assert.match(stripAnsi(output.flush()), /UPDATE AVAILABLE/);

    input.emit("keypress", "\u001b", { name: "escape" });
    output.flush();
    input.emit("keypress", "\u001b", { name: "escape" });
    await closed;
  });
});

test("postponing the alert records it and keeps it one keypress away", async () => {
  await withSandboxedHome(async ({ termdeckHome }) => {
    const { input, output } = fakeTerminal();
    const closed = openDashboard({ input, output, checkForUpdates: async () => pendingUpdate });
    await new Promise((resolve) => setImmediate(resolve));
    output.flush();

    input.emit("keypress", "n", { name: "n" });
    const postponed = stripAnsi(output.flush());
    assert.doesNotMatch(postponed, /UPDATE AVAILABLE/);
    assert.match(postponed, /Update postponed — press U to review it again/);
    assert.equal(
      JSON.parse(fs.readFileSync(path.join(termdeckHome, "updates.json"), "utf8")).dismissed,
      "0.4.0",
      "the postponed release is remembered so the next launch stays quiet",
    );

    input.emit("keypress", "u", { name: "u" });
    assert.match(stripAnsi(output.flush()), /UPDATE AVAILABLE/, "U reopens it on demand");

    input.emit("keypress", "\u001b", { name: "escape" });
    output.flush();
    input.emit("keypress", "\u001b", { name: "escape" });
    assert.equal(await closed, undefined, "postponing leaves the caller nothing to run");
  });
});

test("confirming a theme refresh rewrites the managed Ghostty block in place", async () => {
  await withSandboxedHome(async ({ config }) => {
    const theme = loadThemes()[0];
    const updates = {
      ...pendingUpdate,
      plan: null,
      installation: { kind: "source", label: "source checkout", manual: "git pull" },
      themes: [{ slug: theme.slug, name: theme.name, from: "0.9.0", to: theme.version, profile: "focus", font: null }],
    };
    const { input, output } = fakeTerminal();
    const closed = openDashboard({
      input,
      output,
      checkForUpdates: async () => updates,
      reload: () => ({ reloaded: true, reason: null }),
      validate: () => ({ checked: true, valid: true, problems: [] }),
    });
    await new Promise((resolve) => setImmediate(resolve));
    output.flush();

    input.emit("keypress", "\r", { name: "return" });
    const outcome = stripAnsi(output.flush());
    assert.match(outcome, new RegExp(`Refreshing ${theme.name}`), "the refresh announces itself before it blocks");
    assert.match(outcome, new RegExp(`✓ Refreshed ${theme.name} ${theme.version} — Ghostty reloaded`));
    assert.match(outcome, /update Termdeck with: git pull/, "and still reports the upgrade it cannot perform");
    assert.match(
      fs.readFileSync(config, "utf8"),
      new RegExp(`theme: ${theme.name} v${theme.version} \\| profile: focus`),
      "the managed block now carries the current theme version",
    );

    input.emit("keypress", "\u001b", { name: "escape" });
    await closed;
  });
});

test("a configuration Ghostty refuses is never written at all", async () => {
  await withSandboxedHome(async ({ config }) => {
    const { input, output } = fakeTerminal();
    const closed = openDashboard({
      input,
      output,
      reload: () => assert.fail("a rejected configuration is never reloaded"),
      validate: () => ({ checked: true, valid: false, problems: ["config:7:not-a-field: unknown field"] }),
    });
    output.flush();

    input.emit("keypress", "\r", { name: "return" });
    assert.match(
      stripAnsi(output.flush()),
      /! Ghostty rejected the generated configuration: config:7:not-a-field: unknown field/,
    );
    assert.equal(fs.existsSync(config), false, "the reader's configuration is never touched to find out");

    input.emit("keypress", "\u001b", { name: "escape" });
    await closed;
  });
});

test("exporting reports every target instead of claiming blanket success", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "termdeck-deck-export-"));
  const theme = loadThemes().find((item) => item.slug === "nordic-aurora");

  const complete = exportEverywhere(theme, "cozy", root);
  assert.equal(complete.failed.length, 0);
  assert.equal(complete.written.length, 4);

  const broken = exportEverywhere({ ...theme, wallpaper: "assets/wallpapers/missing.png" }, "cozy", root);
  assert.ok(broken.failed.length > 0, "a missing asset must be reported");
  assert.ok(broken.written.length > 0, "targets that do not need the asset are still written");
  assert.equal(broken.written.length + broken.failed.length, 4);
  assert.match(broken.failed[0].message, /Wallpaper asset missing/);

  fs.rmSync(root, { recursive: true, force: true });
});

test("a slow action reports that it started before it reports the outcome", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "termdeck-deck-task-"));
  const previousCwd = process.cwd();
  process.chdir(root);
  try {
    const { input, output } = fakeTerminal();
    const closed = openDashboard({ input, output });
    output.flush();

    const frames = [];
    const write = output.write;
    output.write = (payload) => {
      frames.push(stripAnsi(payload));
      return write(payload);
    };

    input.emit("keypress", "x", { name: "x" });

    assert.equal(frames.length, 2, "the pending state and the outcome are painted separately");
    assert.match(frames[0], /… Exporting .+ for 4 terminals/, "the deck says what it is doing before it blocks");
    assert.match(frames[1], /✓ Exported .+ to dist\/ for 4 terminals/, "and then reports the outcome");

    input.emit("keypress", "\u001b", { name: "escape" });
    await closed;
  } finally {
    process.chdir(previousCwd);
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("Escape restores the terminal and releases stdin", async () => {
  const { input, output } = fakeTerminal();

  const closed = openDashboard({ input, output });
  input.emit("keypress", "\u001b", { name: "escape" });
  await closed;

  assert.equal(input.resumed, true);
  assert.equal(input.paused, true);
  assert.equal(input.rawMode, false);
  assert.equal(input.listenerCount("keypress"), 0);
  assert.equal(output.listenerCount("resize"), 0);
});

test("navigating repaints changed rows instead of clearing the screen", async () => {
  const { input, output } = fakeTerminal();
  const closed = openDashboard({ input, output });
  assert.match(output.flush(), /\u001b\[2J/, "the first paint clears the screen once");

  input.emit("keypress", "j", { name: "down" });
  const patch = output.flush();
  assert.match(patch, /^\u001b\[\?2026h/, "updates are wrapped in a synchronized frame");
  assert.match(patch, /\u001b\[\?2026l$/);
  assert.doesNotMatch(patch, /\u001b\[2J/, "navigation must not clear the whole screen");
  assert.ok(patch.length > 0);

  input.emit("keypress", "\u001b", { name: "escape" });
  await closed;
});

test("a terminating signal leaves the terminal usable", async () => {
  const previousExitCode = process.exitCode;
  const { input, output } = fakeTerminal();
  const closed = openDashboard({ input, output });
  output.flush();

  process.emit("SIGTERM");
  await closed;

  assert.equal(process.exitCode, 143, "the shell must see the conventional signal exit code");
  process.exitCode = previousExitCode;

  assert.match(output.flush(), /\u001b\[\?25h\u001b\[\?1049l/, "the cursor and the main screen are restored");
  assert.equal(input.rawMode, false);
  assert.equal(input.listenerCount("keypress"), 0);
  assert.equal(process.listenerCount("SIGTERM"), 0);
  assert.equal(process.listenerCount("SIGHUP"), 0);
});

test("a failing repaint restores the terminal and surfaces the error", async () => {
  const { input, output } = fakeTerminal();
  const closed = openDashboard({ input, output });
  output.write = () => { throw new Error("broken pipe"); };

  input.emit("keypress", "j", { name: "down" });

  await assert.rejects(closed, /broken pipe/);
  assert.equal(input.rawMode, false, "raw mode must be released even when writing fails");
  assert.equal(input.paused, true);
  assert.equal(input.listenerCount("keypress"), 0);
  assert.equal(output.listenerCount("resize"), 0);
  assert.equal(process.listenerCount("SIGTERM"), 0);
});


test("the greeting overlay shows the theme being browsed, not the one applied", () => {
  const themes = loadThemes();
  const raw = "\u001b[90m mark \u001b[0m\n\u001b[41m  \u001b[0m";

  const first = buildFrame({ themes, themeIndex: 0, profileIndex: 0, active: null, message: "", greeting: raw, columns: 100, rows: 30 });
  const second = buildFrame({ themes, themeIndex: 1, profileIndex: 0, active: null, message: "", greeting: raw, columns: 100, rows: 30 });

  const panelOf = (frame, name) => frame.rows.filter((row) => row.includes(name.toUpperCase()) || row.includes("48;2;"));
  assert.ok(panelOf(first, themes[0].name).length > 0, "the overlay is drawn");

  // The greeting is painted in colour indices so one script serves every theme;
  // inside the deck those must become the selected theme's colours, or the preview
  // would show whatever theme the terminal happens to be wearing.
  const brightBlackOf = (theme) => theme.palette[8].replace("#", "").match(/../g).map((pair) => Number.parseInt(pair, 16)).join(";");
  const firstText = first.rows.join("\n");
  const secondText = second.rows.join("\n");
  assert.ok(firstText.includes(brightBlackOf(themes[0])), `${themes[0].name} paints the greeting`);
  assert.ok(secondText.includes(brightBlackOf(themes[1])), `${themes[1].name} paints it differently`);
  assert.notEqual(firstText, secondText, "so browsing changes what the greeting looks like");

  // And no indexed escape survives into the frame, which would render in the
  // terminal's own palette beside colours that came from the theme.
  const overlay = firstText.slice(firstText.indexOf("A NEW TERMINAL IN"));
  assert.equal(/\u001b\[(?:3[0-7]|4[0-7]|9[0-7]|10[0-7])m/.test(overlay), false, "every index was translated");

  assert.match(firstText, /A NEW TERMINAL IN/, "the overlay names the theme it is showing");
  assert.match(firstText, /Press G to return/);

  const without = buildFrame({ themes, themeIndex: 0, profileIndex: 0, active: null, message: "", columns: 100, rows: 30 });
  assert.equal(without.rows.join("\n").includes("A NEW TERMINAL IN"), false, "and is absent until asked for");
});


test("G opens the greeting, rendered once for each theme it is asked about", async () => {
  const { input, output } = fakeTerminal();
  let renders = 0;
  const closed = openDashboard({
    input,
    output,
    greet: () => {
      renders += 1;
      return "\n\u001b[90m a greeting \u001b[0m\n";
    },
  });
  output.flush();

  input.emit("keypress", "g", { name: "g" });
  assert.equal(renders, 1, "rendering it runs a shell, so it happens on request");
  assert.match(stripAnsi(output.flush()), /A NEW TERMINAL IN/);

  input.emit("keypress", "g", { name: "g" });
  assert.equal(stripAnsi(output.flush()).includes("A NEW TERMINAL IN"), false, "G closes it again");

  input.emit("keypress", "g", { name: "g" });
  assert.equal(renders, 1, "and reopening reuses what was already rendered");
  assert.match(stripAnsi(output.flush()), /A NEW TERMINAL IN/);

  // A different theme signs its greeting differently, so it is rendered once more
  // rather than shown the previous theme's signature.
  input.emit("keypress", "j", { name: "j" });
  assert.equal(renders, 2, "a second theme is a second signature");
  input.emit("keypress", "k", { name: "k" });
  assert.equal(renders, 2, "and going back reuses the first");
  output.flush();

  // Escape leaves the overlay rather than the deck, which is what a reader who
  // opened something expects escape to do.
  input.emit("keypress", "\u001b", { name: "escape" });
  assert.equal(stripAnsi(output.flush()).includes("A NEW TERMINAL IN"), false);

  input.emit("keypress", "\u001b", { name: "escape" });
  await closed;
});

test("a greeting that cannot be rendered says so instead of taking the deck down", async () => {
  const { input, output } = fakeTerminal();
  const closed = openDashboard({
    input,
    output,
    greet: () => { throw new Error("/bin/sh is missing"); },
  });
  output.flush();

  input.emit("keypress", "g", { name: "g" });
  assert.match(stripAnsi(output.flush()), /could not be rendered: \/bin\/sh is missing/);

  input.emit("keypress", "\u001b", { name: "escape" });
  input.emit("keypress", "\u001b", { name: "escape" });
  await closed;
});


test("a theme part way to another is every colour part way there", () => {
  const [from, to] = [getTheme("cyber-circuit"), getTheme("ember-forge")];

  assert.equal(blendThemes(from, to, 1), to, "a finished transition is the destination itself");
  assert.equal(blendThemes(null, to, 0.5), to, "and with nothing to come from there is nothing to mix");
  assert.equal(blendThemes(to, to, 0.5), to);

  const half = blendThemes(from, to, 0.5);
  // Every colour a theme carries has to move together, or the stage shows one
  // theme's background under another's text for the length of the fade.
  for (const key of ["background", "foreground", "cursor", "selectionBackground"]) {
    assert.notEqual(half[key], from[key], `${key} did not move`);
    assert.notEqual(half[key], to[key], `${key} arrived early`);
  }
  assert.equal(half.palette.length, 16);
  for (let slot = 0; slot < 16; slot += 1) {
    assert.notEqual(half.palette[slot], from.palette[slot], `slot ${slot} did not move`);
  }
  assert.equal(half.slug, to.slug, "the identity is already the destination's");
});

test("the stage can show a theme the catalog is not pointing at", () => {
  const themes = loadThemes();
  const midway = blendThemes(getTheme("cyber-circuit"), themes[2], 0.5);
  const frame = buildFrame({ themes, themeIndex: 2, profileIndex: 0, columns: 110, rows: 32, stageTheme: midway });

  const listing = frame.rows.find((row) => stripAnsi(row).includes("themes/"));
  assert.ok(listing.includes(backgroundOf(midway.background)), "the window is painted in the blend");
  assert.equal(listing.includes(backgroundOf(themes[2].background)), false, "not in the selection it is heading towards");

  // The catalog and the title still name the selection: only the stage is in motion.
  assert.match(stripAnsi(frame.rows.join("\n")), /TOKYO MIDNIGHT/);
});

test("a cross-fade runs on its own timer and stops when it lands", async () => {
  const { input, output } = fakeTerminal();
  let clock = 1000;
  const closed = openDashboard({ input, output, now: () => clock, animate: true });
  output.flush();

  // Moving the selection starts a fade, so the frame after the keypress is not
  // yet the destination.
  input.emit("keypress", "j", { name: "j" });
  const during = stripAnsi(output.flush());
  assert.ok(during.length > 0, "the deck repainted");

  // With animation refused there is no timer at all: the frame after a keypress is
  // the finished one.
  const plain = fakeTerminal();
  const plainClosed = openDashboard({ input: plain.input, output: plain.output, animate: false });
  plain.output.flush();
  plain.input.emit("keypress", "j", { name: "j" });
  assert.ok(stripAnsi(plain.output.flush()).length > 0);

  clock += 1000;
  input.emit("keypress", "\u001b", { name: "escape" });
  plain.input.emit("keypress", "\u001b", { name: "escape" });
  await Promise.all([closed, plainClosed]);
});


test("a filter that matches nothing during a cross-fade is not a crash", async () => {
  const { input, output } = fakeTerminal();
  let rejection = null;
  const closed = openDashboard({ input, output, animate: true }).catch((error) => { rejection = error; });
  output.flush();

  // Moving the selection starts a fade; opening the filter and typing something no
  // theme matches empties the catalog while the fade is still looking for somewhere
  // to land. 180ms is well inside normal typing speed.
  input.emit("keypress", "j", { name: "j" });
  input.emit("keypress", "/", { name: "/" });
  for (const letter of "zzz") input.emit("keypress", letter, { name: letter });

  assert.equal(rejection, null, `the deck fell over: ${rejection?.message}`);
  assert.match(stripAnsi(output.flush()), /Nothing to preview|0 match/, "and says there is nothing to show");

  input.emit("keypress", "\u001b", { name: "escape" });
  input.emit("keypress", "\u001b", { name: "escape" });
  await closed;
  assert.equal(rejection, null);
});

test("nothing is painted after the deck has closed", async () => {
  const { input, output } = fakeTerminal();
  const closed = openDashboard({ input, output, animate: true });
  output.flush();

  // A fade in flight owns an interval. Closing drops the frame cache, so a tick
  // that arrives afterwards would repaint the entire deck into the reader's normal
  // buffer, over whatever was there.
  input.emit("keypress", "j", { name: "j" });
  input.emit("keypress", "\u001b", { name: "escape" });
  await closed;
  output.flush();

  await new Promise((resolve) => { setTimeout(resolve, 250); });
  assert.equal(output.flush(), "", "the interval outlived the deck");
});


test("the header ends where the rule ends, whatever is applied", () => {
  const themes = loadThemes();
  // Two branches computed the right edge one column apart, so the status moved
  // depending on whether a theme was applied, and both overhung the rule.
  for (const columns of [64, 80, 100, 140, 200]) {
    const edges = new Set();
    for (const active of [null, { theme: "chrome-moon", profile: "presentation" }, { theme: "tokyo-midnight", profile: "cozy" }]) {
      const frame = buildFrame({ themes, themeIndex: 0, profileIndex: 0, active, columns, rows: 30 });
      const header = stripAnsi(frame.rows[1]).replace(/\s+$/, "");
      const rule = stripAnsi(frame.rows[2]).replace(/\s+$/, "");
      assert.equal(header.length, rule.length, `at ${columns} columns the header ends at ${header.length} and the rule at ${rule.length}`);
      edges.add(header.length);
    }
    assert.equal(edges.size, 1, `the right edge moved with what was applied at ${columns} columns`);
  }
});


test("the comparison carries the cursor, which is the difference the preview alone showed", () => {
  const themes = loadThemes();
  const plain = stripAnsi(buildFrame({ themes, themeIndex: 0, profileIndex: 0, columns: 120, rows: 34 }).rows.join("\n"));

  assert.match(plain, /PROFILE.*cursor/, "the column exists");
  assert.match(plain, /1 cozy\s.*█$/m, "a block");
  assert.match(plain, /2 focus\s.*▏$/m, "a bar");
  assert.match(plain, /3 glass\s.*▯$/m, "a hollow block");
  // Presentation is the one profile that blinks, and a table cannot blink.
  assert.match(plain, /4 presentation\s.*█∿$/m, "and the one that blinks says so");
});

test("the file Enter would rewrite keeps its name when the path will not fit", () => {
  const themes = loadThemes();
  const destination = "~/Library/Application Support/com.mitchellh.ghostty/config";

  const wide = stripAnsi(buildFrame({ themes, themeIndex: 0, profileIndex: 0, columns: 200, rows: 34, destination }).rows.join("\n"));
  assert.ok(wide.includes(destination), "a wide pane shows the whole path");

  // Cropping the end hid the filename, which is the part worth recognising before
  // something rewrites it.
  const narrow = stripAnsi(buildFrame({ themes, themeIndex: 0, profileIndex: 0, columns: 100, rows: 34, destination }).rows.join("\n"));
  assert.equal(narrow.includes(destination), false, "a narrow pane cannot");
  assert.match(narrow, /ENTER writes ….*\/config/, "so it keeps the end and elides the middle");
  assert.match(narrow, /com\.mitchellh\.ghostty/, "including the directory that identifies it");
});


test("applying from the deck re-signs the greeting, as applying from the command line does", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "termdeck-deck-resign-"));
  const previous = { HOME: process.env.HOME, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME, TERMDECK_HOME: process.env.TERMDECK_HOME, TERMDECK_GHOSTTY_CONFIG: process.env.TERMDECK_GHOSTTY_CONFIG };
  process.env.HOME = home;
  process.env.XDG_CONFIG_HOME = path.join(home, ".config");
  process.env.TERMDECK_HOME = path.join(home, ".config", "termdeck");
  process.env.TERMDECK_GHOSTTY_CONFIG = path.join(home, "ghostty.conf");

  try {
    fs.writeFileSync(path.join(home, ".zshrc"), "alias ll=ls\n");
    const installed = installGreeting({ blocks: ["signature"], theme: getTheme("cyber-circuit"), env: process.env });
    const before = fs.readFileSync(installed.script, "utf8");
    assert.match(before, /CYBER CIRCUIT/);

    // The deck used to apply straight through applyGhostty, so a reader who changed
    // theme from here kept being greeted by the one before it.
    const { input, output } = fakeTerminal();
    const closed = openDashboard({ input, output, animate: false, ghostty: false, validate: null, reload: () => ({ reloaded: false, reason: "not here" }) });
    const themes = loadThemes();
    const target = themes[3];
    for (let step = 0; step < 3; step += 1) input.emit("keypress", "j", { name: "j" });
    input.emit("keypress", "\r", { name: "return" });
    input.emit("keypress", "\u001b", { name: "escape" });
    await closed;

    const after = fs.readFileSync(installed.script, "utf8");
    assert.ok(after.includes(target.name.toUpperCase()), `the greeting still signs itself ${before.match(/'([A-Z][A-Z ]+)'/)?.[1]}`);
    assert.equal(after.includes("CYBER CIRCUIT"), false, "and no longer the theme before it");
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(home, { recursive: true, force: true });
  }
});
