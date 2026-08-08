import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { getTheme, loadThemes } from "../src/catalog.js";
import { applyGhostty, detectGhostty, END_MARKER, ghosttyIcon, ghosttyThemeDir, ghosttyThemeName, installGhosttyThemes, reloadGhostty, replaceManagedBlock, START_MARKER, uninstallGhostty, uninstallGhosttyThemes, validateGhosttyConfig } from "../src/ghostty.js";
import { ghostty } from "../src/exporters.js";
import { getProfile } from "../src/profiles.js";

test("managed block preserves user configuration and is idempotent", () => {
  const original = "font-size = 13\n# user setting\n";
  const first = replaceManagedBlock(original, `${START_MARKER}\ntheme = one\n${END_MARKER}`);
  const second = replaceManagedBlock(first, `${START_MARKER}\ntheme = two\n${END_MARKER}`);
  assert.match(second, /font-size = 13/);
  assert.doesNotMatch(second, /theme = one/);
  assert.equal(second.match(new RegExp(START_MARKER.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")).length, 1);
});

test("apply writes a managed config and uninstall restores user lines", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "termdeck-test-"));
  const config = path.join(root, "ghostty", "config");
  const env = { ...process.env, HOME: root, TERMDECK_HOME: path.join(root, "termdeck"), TERMDECK_GHOSTTY_CONFIG: config };
  fs.mkdirSync(path.dirname(config), { recursive: true });
  fs.writeFileSync(config, "copy-on-select = clipboard\n");

  const result = applyGhostty({
    theme: getTheme("resonant-rover"),
    profile: getProfile("glass"),
    profileName: "glass",
    font: "Test Mono",
    env,
  });
  const applied = fs.readFileSync(config, "utf8");
  assert.match(applied, /copy-on-select = clipboard/);
  assert.match(applied, /background-image = /);
  assert.ok(applied.includes(`Resonant Rover v${getTheme("resonant-rover").version}`));
  assert.match(applied, /font-family = Test Mono/);
  assert.doesNotMatch(applied, /^font-size\s*=/m);
  assert.ok(fs.existsSync(result.wallpaperFile));
  assert.equal(JSON.parse(fs.readFileSync(result.state, "utf8")).themeVersion, getTheme("resonant-rover").version);

  const removed = uninstallGhostty(env);
  assert.equal(removed.changed, true);
  assert.equal(fs.readFileSync(config, "utf8"), "copy-on-select = clipboard\n");
  fs.rmSync(root, { recursive: true, force: true });
});

test("reload uses Ghostty's macOS scripting action without synthesizing keystrokes", () => {
  let invocation;
  const result = reloadGhostty({
    platform: "darwin",
    run: (command, args) => {
      invocation = { command, args };
      return "reloaded\n";
    },
  });
  assert.equal(result.reloaded, true);
  assert.equal(invocation.command, "/usr/bin/osascript");
  assert.ok(invocation.args.includes('perform action "reload_config" on targetTerminal'));
  assert.ok(invocation.args.every((value) => !value.includes("keystroke")));
});

test("reload degrades safely outside macOS", () => {
  const result = reloadGhostty({ platform: "linux", run: () => assert.fail("runner must not be called") });
  assert.equal(result.reloaded, false);
  assert.match(result.reason, /macOS/);
});


test("Ghostty is looked for as an app bundle and then on PATH", () => {
  const bundle = "/Applications/Ghostty.app";

  const installed = detectGhostty({
    platform: "darwin",
    env: {},
    exists: (candidate) => candidate === bundle,
    run: () => assert.fail("PATH must not be consulted once the bundle is found"),
  });
  assert.deepEqual(installed, { installed: true, where: bundle });

  const relocated = detectGhostty({
    platform: "darwin",
    env: { TERMDECK_GHOSTTY_APP: "/Volumes/Apps/Ghostty.app" },
    exists: (candidate) => candidate === "/Volumes/Apps/Ghostty.app",
    run: () => assert.fail("an override that exists is enough"),
  });
  assert.equal(relocated.where, "/Volumes/Apps/Ghostty.app", "an unusual installation is still recognised");

  const onPath = detectGhostty({
    platform: "linux",
    env: {},
    exists: () => false,
    run: () => "/usr/local/bin/ghostty\n",
  });
  assert.deepEqual(onPath, { installed: true, where: "/usr/local/bin/ghostty" });

  const absent = detectGhostty({
    platform: "linux",
    env: {},
    exists: () => false,
    run: () => { throw new Error("which exited 1"); },
  });
  assert.deepEqual(absent, { installed: false, where: null }, "a missing binary is an answer, not a crash");

  const empty = detectGhostty({ platform: "darwin", env: {}, exists: () => false, run: () => "\n" });
  assert.equal(empty.installed, false, "blank output does not count as found");
});


test("Ghostty is asked whether the configuration it was given is readable", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "termdeck-validate-"));
  const file = path.join(root, "config");
  fs.writeFileSync(file, "background = #0b0c18\n");
  const calls = [];

  const passing = validateGhosttyConfig({
    file,
    ghostty: { installed: true, where: "/Applications/Ghostty.app" },
    run: (command, args) => { calls.push({ command, args }); return ""; },
  });
  assert.deepEqual(passing, { checked: true, valid: true, problems: [] });
  assert.deepEqual(calls, [{
    command: "/Applications/Ghostty.app/Contents/MacOS/ghostty",
    args: ["+validate-config", `--config-file=${file}`],
  }], "the executable inside the bundle is the one that answers");

  const bare = validateGhosttyConfig({
    file,
    ghostty: { installed: true, where: "/usr/local/bin/ghostty" },
    run: (command) => { assert.equal(command, "/usr/local/bin/ghostty", "a bare binary is called directly"); return ""; },
  });
  assert.equal(bare.valid, true);

  const rejected = validateGhosttyConfig({
    file,
    ghostty: { installed: true, where: "/usr/local/bin/ghostty" },
    run: () => {
      // Ghostty exits non-zero and prints one diagnostic per problem.
      const error = new Error("Command failed");
      error.stdout = `${file}:7:not-a-field: unknown field\n`;
      error.stderr = "";
      throw error;
    },
  });
  assert.equal(rejected.valid, false);
  assert.deepEqual(rejected.problems, [`${file}:7:not-a-field: unknown field`]);

  const silent = validateGhosttyConfig({
    file,
    ghostty: { installed: true, where: "/usr/local/bin/ghostty" },
    run: () => { throw new Error("Command failed"); },
  });
  assert.match(silent.problems[0], /without saying why/, "a refusal with no output is still a refusal");

  const noGhostty = validateGhosttyConfig({ file, ghostty: { installed: false, where: null }, run: () => assert.fail("nothing to ask") });
  assert.deepEqual(noGhostty, { checked: false, valid: true, problems: [] }, "no Ghostty is not the same as a pass");

  const noFile = validateGhosttyConfig({
    file: path.join(root, "absent"),
    ghostty: { installed: true, where: "/usr/local/bin/ghostty" },
    run: () => assert.fail("nothing to ask about"),
  });
  assert.equal(noFile.checked, false, "Ghostty rejects a missing file, so it is never asked about one");

  fs.rmSync(root, { recursive: true, force: true });
});

test("a configuration Ghostty refuses never reaches the reader's file", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "termdeck-preflight-"));
  const config = path.join(root, "ghostty", "config");
  const env = { ...process.env, HOME: root, TERMDECK_HOME: path.join(root, "termdeck"), TERMDECK_GHOSTTY_CONFIG: config };
  const theme = getTheme("nordic-aurora");
  const mine = "font-size = 13\n# my own line\n";
  fs.mkdirSync(path.dirname(config), { recursive: true });
  fs.writeFileSync(config, mine);

  const seen = [];
  assert.throws(
    () => applyGhostty({
      theme,
      profile: getProfile("cozy"),
      profileName: "cozy",
      env,
      validate: ({ file }) => {
        seen.push(fs.readFileSync(file, "utf8"));
        return { checked: true, valid: false, problems: ["preflight.conf:3:bad-field: unknown field"] };
      },
    }),
    /Ghostty rejected the generated configuration: preflight\.conf:3:bad-field: unknown field/,
  );

  assert.equal(fs.readFileSync(config, "utf8"), mine, "the reader's configuration is untouched");
  assert.equal(seen.length, 1, "the block is offered for checking exactly once");
  assert.match(seen[0], /^# >>> termdeck/, "and it is the managed block alone, not the merged file");
  assert.doesNotMatch(seen[0], /font-size = 13/, "so a mistake of the reader's can never be blamed on Termdeck");
  assert.equal(fs.existsSync(path.join(root, "termdeck", "preflight.conf")), false, "the scratch file does not linger");

  // The same block, accepted, is written.
  applyGhostty({ theme, profile: getProfile("cozy"), profileName: "cozy", env, validate: () => ({ checked: true, valid: true, problems: [] }) });
  const written = fs.readFileSync(config, "utf8");
  assert.match(written, /font-size = 13/, "alongside what the reader had");
  assert.match(written, /# >>> termdeck/);

  fs.rmSync(root, { recursive: true, force: true });
});



test("the catalog is published where Ghostty looks for the reader's own themes", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "termdeck-publish-"));
  const env = { ...process.env, HOME: root, XDG_CONFIG_HOME: path.join(root, "xdg") };
  const themes = loadThemes();

  // The XDG path, on every platform: Ghostty names this directory itself when a
  // theme cannot be found, macOS included.
  assert.equal(ghosttyThemeDir(env), path.join(root, "xdg", "ghostty", "themes"));
  assert.equal(ghosttyThemeDir({ HOME: root }), path.join(root, ".config", "ghostty", "themes"));

  const result = installGhosttyThemes({ env });
  assert.equal(result.installed.length, themes.length);
  for (const theme of themes) {
    const file = path.join(result.directory, `Termdeck ${theme.name}`);
    assert.ok(fs.existsSync(file), `${theme.slug} was not published`);
    assert.equal(fs.readFileSync(file, "utf8"), ghostty(theme, { full: false }), "the published theme is the applied theme");
  }
  // Ghostty ships hundreds of themes and searches this directory first, so the
  // prefix is what keeps Termdeck from shadowing one of them.
  assert.equal(ghosttyThemeName(themes[0]), `Termdeck ${themes[0].name}`);

  // Publishing again is a refresh, not a duplication.
  installGhosttyThemes({ env });
  assert.equal(fs.readdirSync(result.directory).length, themes.length);

  // Uninstalling takes back only what Termdeck put there.
  const mine = path.join(result.directory, "My Own Theme");
  fs.writeFileSync(mine, "background = #000000\n");
  const removed = uninstallGhosttyThemes(env);
  assert.equal(removed.removed.length, themes.length);
  assert.deepEqual(fs.readdirSync(result.directory), ["My Own Theme"], "the reader's own theme is left alone");

  assert.deepEqual(uninstallGhosttyThemes({ HOME: root, XDG_CONFIG_HOME: path.join(root, "absent") }).removed, [], "nothing to remove is not an error");

  fs.rmSync(root, { recursive: true, force: true });
});


test("the dock icon is painted from the theme, and only where macOS can show it", () => {
  const theme = getTheme("tokyo-midnight");

  const derived = ghosttyIcon(theme);
  assert.equal(derived.ghost, theme.cursor, "the ghost takes the accent, the colour that differs most between themes");
  assert.deepEqual(derived.screen, [theme.background, theme.selectionBackground], "the screen reads as a window running the theme");
  assert.equal(derived.frame, "aluminum", "Ghostty requires a frame to be named, so one always is");

  const declared = ghosttyIcon({ ...theme, icon: { frame: "beige", ghost: "#ff0000", screen: ["#111111", "#222222"] } });
  assert.deepEqual(declared, { frame: "beige", ghost: "#ff0000", screen: ["#111111", "#222222"] }, "a theme may paint its own");
  assert.equal(ghosttyIcon({ ...theme, icon: { frame: "gold-plated" } }).frame, "aluminum", "a frame Ghostty does not know is not passed on");
  assert.equal(ghosttyIcon({ ...theme, icon: { screen: new Array(80).fill("#000000") } }).screen.length, 64, "Ghostty takes sixty-four stops at most");

  const root = fs.mkdtempSync(path.join(os.tmpdir(), "termdeck-icon-"));
  const config = path.join(root, "ghostty", "config");
  const env = { ...process.env, HOME: root, TERMDECK_HOME: path.join(root, "termdeck"), TERMDECK_GHOSTTY_CONFIG: config };
  const applied = { theme, profile: getProfile("cozy"), profileName: "cozy", env };

  const painted = applyGhostty({ ...applied, icon: true, platform: "darwin" });
  assert.equal(painted.icon, true);
  const withIcon = fs.readFileSync(config, "utf8");
  assert.match(withIcon, /^macos-icon = custom-style$/m);
  assert.match(withIcon, /^macos-icon-frame = aluminum$/m);
  assert.match(withIcon, new RegExp(`^macos-icon-ghost-color = ${theme.cursor}$`, "m"));
  assert.match(withIcon, new RegExp(`^macos-icon-screen-color = ${theme.background},${theme.selectionBackground}$`, "m"));
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, "termdeck", "state.json"), "utf8")).icon, true, "the choice is remembered");

  const elsewhere = applyGhostty({ ...applied, icon: true, platform: "linux" });
  assert.equal(elsewhere.icon, false);
  assert.doesNotMatch(fs.readFileSync(config, "utf8"), /macos-icon/, "asking for it off macOS writes nothing rather than a no-op");

  applyGhostty({ ...applied, icon: false, platform: "darwin" });
  assert.doesNotMatch(fs.readFileSync(config, "utf8"), /macos-icon/, "and turning it off takes it back out");

  fs.rmSync(root, { recursive: true, force: true });
});


test("a managed block is rewritten where it sits, not moved to the end", () => {
  // A shell startup file is one place where position is not decoration: the Kiro
  // CLI's own block asks to stay last, and lifting Termdeck's past it on every
  // update would keep overruling the reader.
  const original = [
    "# mine, first",
    START_MARKER,
    "old contents",
    END_MARKER,
    "# mine, and it asks to stay last",
    "",
  ].join("\n");

  const rewritten = replaceManagedBlock(original, `${START_MARKER}\nnew contents\n${END_MARKER}`);
  assert.match(rewritten, /^# mine, first$/m);
  assert.match(rewritten, /^new contents$/m);
  assert.equal(rewritten.includes("old contents"), false);
  assert.ok(rewritten.trimEnd().endsWith("# mine, and it asks to stay last"), "what was last is still last");
  assert.equal(rewritten.match(new RegExp(START_MARKER.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")).length, 1, "one block, not two");
  assert.ok(rewritten.endsWith("\n"));

  // With no block present it still goes at the end, after what the reader wrote.
  const fresh = replaceManagedBlock("# only mine\n", `${START_MARKER}\nadded\n${END_MARKER}`);
  assert.match(fresh, /^# only mine\n\n/);
  assert.ok(fresh.trimEnd().endsWith(END_MARKER));

  // And an empty file gets the block alone, with no leading blank line.
  assert.equal(replaceManagedBlock("", `${START_MARKER}\nadded\n${END_MARKER}`), `${START_MARKER}\nadded\n${END_MARKER}\n`);
});
