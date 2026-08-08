import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { getTheme } from "../src/catalog.js";
import { START_MARKER } from "../src/ghostty.js";
import {
  detectTerminal,
  installedName,
  installForTerminal,
  installTargets,
  installers,
  isExclusive,
  readManifest,
  syncInstalledTerminals,
  uninstallFromTerminal,
} from "../src/terminals.js";

const theme = getTheme("tokyo-midnight");
/** Every terminal is present, so a test is about installing rather than detecting. */
const present = () => ({ installed: true, where: "/Applications/Pretend.app", reason: null });

function sandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "termdeck-install-"));
  return {
    root,
    env: { HOME: root, XDG_CONFIG_HOME: path.join(root, ".config"), TERMDECK_HOME: path.join(root, "termdeck") },
    remove: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

test("each terminal is looked for where it actually lives", () => {
  const found = detectTerminal("iterm2", { platform: "darwin", env: {}, exists: (p) => p === "/Applications/iTerm.app" });
  assert.deepEqual(found, { installed: true, where: "/Applications/iTerm.app", reason: null });

  const onPath = detectTerminal("kitty", {
    platform: "linux",
    env: { PATH: "/somewhere" },
    exists: () => false,
    run: (command, args, options) => {
      assert.equal(command, "/usr/bin/env");
      assert.deepEqual(args, ["which", "kitty"]);
      assert.equal(options.env.PATH, "/somewhere", "the caller's PATH decides what is findable");
      return "/usr/bin/kitty\n";
    },
  });
  assert.equal(onPath.where, "/usr/bin/kitty");

  const absent = detectTerminal("kitty", { platform: "linux", env: {}, exists: () => false, run: () => { throw new Error("not found"); } });
  assert.equal(absent.installed, false);
  assert.match(absent.reason, /Kitty was not found/);

  // iTerm2 and Apple's own terminal are macOS-only; saying so beats searching.
  const wrongPlatform = detectTerminal("iterm2", { platform: "linux", env: {}, exists: () => assert.fail("nothing to look for") });
  assert.equal(wrongPlatform.installed, false);
  assert.match(wrongPlatform.reason, /does not run on linux/);

  assert.throws(() => detectTerminal("nedit", {}), /Unknown target "nedit"/);
});

test("a terminal that is not here is told, not guessed at", () => {
  const { env, remove } = sandbox();
  assert.throws(
    () => installForTerminal({ theme, target: "kitty", env, platform: "linux", detect: () => ({ installed: false, where: null, reason: "Kitty was not found on this machine" }) }),
    /Kitty was not found on this machine\. Nothing was written — export it instead with "termdeck export tokyo-midnight --target kitty"/,
  );
  assert.equal(fs.existsSync(path.join(env.XDG_CONFIG_HOME, "kitty")), false, "no configuration directory is created for an absent application");
  remove();
});

test("a Dynamic Profile lands where iTerm2 watches for one, and nothing else does", () => {
  const { root, env, remove } = sandbox();
  const result = installForTerminal({ theme, target: "iterm2", profileName: "glass", env, platform: "darwin", detect: present });

  const watched = path.join(root, "Library", "Application Support", "iTerm2", "DynamicProfiles");
  assert.equal(result.output, path.join(watched, "termdeck-tokyo-midnight.json"));
  const profile = JSON.parse(fs.readFileSync(result.output, "utf8"));
  assert.equal(profile.Profiles[0].Name, "Termdeck — Tokyo Midnight");
  assert.ok(profile.Profiles[0]["Background Image Location"], "the artwork is referenced");
  assert.ok(fs.existsSync(result.wallpaperFile), "and it is there");
  assert.equal(result.wiring, null, "iTerm2 needs nothing added to a file the reader owns");

  // iTerm2 reads every entry in this directory as a Dynamic Profile. An assets
  // directory beside the profiles made it report an error for the directory and
  // one more for each file inside it, so the artwork lives under Termdeck's home.
  assert.deepEqual(fs.readdirSync(watched), ["termdeck-tokyo-midnight.json"], "only profiles, and no directory to misread");
  assert.equal(result.wallpaperFile, path.join(root, "termdeck", "installs", "iterm2", "tokyo-midnight.png"));
  assert.match(profile.Profiles[0]["Background Image Location"], /^\//, "referenced absolutely, since it is no longer beside the profile");

  // One terminal's artwork is not another's to remove.
  const alsoInstalled = installForTerminal({ theme, target: "kitty", env, platform: "darwin", detect: present });
  assert.notEqual(alsoInstalled.wallpaperFile, result.wallpaperFile, "each terminal keeps its own copy");
  uninstallFromTerminal({ target: "kitty", env });
  assert.ok(fs.existsSync(result.wallpaperFile), "so uninstalling one leaves the other's image alone");
  remove();
});

test("no terminal is handed an image in a directory it parses as configuration", () => {
  for (const target of installTargets) {
    const { env, remove } = sandbox();
    const platform = installers[target].platforms[0];
    const result = installForTerminal({ theme, target, env, platform, detect: present });
    if (!result.wallpaperFile) {
      remove();
      continue;
    }

    const configDirectory = installers[target].directory(env, platform);
    assert.notEqual(path.dirname(result.wallpaperFile), configDirectory, `${target} puts its artwork in the wrong place`);
    for (const entry of fs.readdirSync(configDirectory, { withFileTypes: true })) {
      assert.ok(entry.isFile(), `${target} would parse the directory ${entry.name} as configuration`);
    }
    remove();
  }
});

test("Kitty gets the one line it needs, inside a block Termdeck can take back", () => {
  const { env, remove } = sandbox();
  const conf = path.join(env.XDG_CONFIG_HOME, "kitty", "kitty.conf");
  fs.mkdirSync(path.dirname(conf), { recursive: true });
  fs.writeFileSync(conf, "font_size 13\n# my own line\n");

  const result = installForTerminal({ theme, target: "kitty", env, platform: "linux", detect: present });
  const written = fs.readFileSync(conf, "utf8");

  assert.match(written, /font_size 13/, "what the reader wrote is kept");
  assert.match(written, /# my own line/);
  assert.match(written, new RegExp(`^include ${installedName(theme, "kitty")}$`, "m"), "and the include is relative, as Kitty resolves it");
  assert.ok(written.includes(START_MARKER), "inside a marked block");
  assert.ok(result.wiring.backupFile && fs.existsSync(result.wiring.backupFile), "with a backup taken first");

  // Installing a second theme replaces the block instead of stacking includes,
  // and takes the first theme's files with it: a wired terminal reads one file,
  // so the other would sit in the reader's directory unreferenced.
  const second = installForTerminal({ theme: getTheme("ember-forge"), target: "kitty", env, platform: "linux", detect: present });
  const again = fs.readFileSync(conf, "utf8");
  assert.equal(again.match(/^include /gm).length, 1, "one include, not one per install");
  assert.match(again, /termdeck-ember-forge\.conf/);
  assert.deepEqual(second.superseded, [result.output, result.wallpaperFile].filter(Boolean), "the theme it replaced is reported");
  assert.equal(fs.existsSync(result.output), false, "and left nothing behind");
  assert.deepEqual(Object.keys(readManifest(env).kitty.themes), ["ember-forge"], "the receipt knows only what is there");
  remove();
});

test("a terminal with a theme picker keeps every theme installed into it", () => {
  const { env, remove } = sandbox();
  const first = installForTerminal({ theme, target: "iterm2", env, platform: "darwin", detect: present });
  const second = installForTerminal({ theme: getTheme("ember-forge"), target: "iterm2", env, platform: "darwin", detect: present });

  assert.deepEqual(second.superseded, [], "nothing is replaced: choosing among them is the point");
  assert.ok(fs.existsSync(first.output), "the first theme is still there to pick");
  assert.ok(fs.existsSync(second.output));
  assert.deepEqual(Object.keys(readManifest(env).iterm2.themes).sort(), ["ember-forge", "tokyo-midnight"]);

  const taken = uninstallFromTerminal({ target: "iterm2", env });
  assert.equal(taken.removed.length, 4, "and uninstalling takes back both profiles and both images");
  remove();
});

test("uninstalling takes back exactly what the receipt says", () => {
  const { env, remove } = sandbox();
  const conf = path.join(env.XDG_CONFIG_HOME, "kitty", "kitty.conf");
  fs.mkdirSync(path.dirname(conf), { recursive: true });
  fs.writeFileSync(conf, "font_size 13\n");
  const mine = path.join(env.XDG_CONFIG_HOME, "kitty", "my-own.conf");
  fs.writeFileSync(mine, "# not Termdeck's\n");

  const installed = installForTerminal({ theme, target: "kitty", env, platform: "linux", detect: present });
  const receipt = readManifest(env).kitty;
  assert.deepEqual(receipt.themes["tokyo-midnight"].files, [installed.output, installed.wallpaperFile].filter(Boolean));
  assert.equal(receipt.themes["tokyo-midnight"].profile, "cozy");

  const files = receipt.themes["tokyo-midnight"].files;
  const taken = uninstallFromTerminal({ target: "kitty", env });
  assert.deepEqual(taken.removed, files);
  for (const file of files) assert.equal(fs.existsSync(file), false);
  assert.ok(fs.existsSync(mine), "a file the reader put there is not Termdeck's to remove");
  assert.equal(fs.readFileSync(conf, "utf8").includes(START_MARKER), false, "and the include goes with it");
  assert.match(fs.readFileSync(conf, "utf8"), /font_size 13/, "leaving what was there before");

  assert.deepEqual(readManifest(env).kitty, undefined, "the receipt is torn up");
  assert.deepEqual(uninstallFromTerminal({ target: "kitty", env }).removed, [], "and asking twice is not an error");
  remove();
});

test("a configuration file Termdeck created is not left behind empty", () => {
  const { env, remove } = sandbox();
  const conf = path.join(env.XDG_CONFIG_HOME, "kitty", "kitty.conf");

  // Nothing configured kitty before Termdeck did.
  const first = installForTerminal({ theme, target: "kitty", env, platform: "linux", detect: present });
  assert.ok(fs.existsSync(conf), "so Termdeck writes the file itself");
  assert.equal(first.wiring.backupFile, null, "with nothing to back up");
  assert.equal(readManifest(env).kitty.createdWiring, true, "and records that it did");

  // Installing a second theme finds the file already there, which does not make
  // it the reader's.
  installForTerminal({ theme: getTheme("ember-forge"), target: "kitty", env, platform: "linux", detect: present });
  assert.equal(readManifest(env).kitty.createdWiring, true, "still Termdeck's");

  const taken = uninstallFromTerminal({ target: "kitty", env });
  assert.equal(taken.wiring.removed, true);
  assert.equal(fs.existsSync(conf), false, "the reader who had no kitty.conf has none after");
  assert.equal(taken.wiring.backupFile, null, "and no backup of Termdeck's own block");
  assert.deepEqual(fs.readdirSync(path.dirname(conf)), [], "nothing at all is left in the directory");
  remove();
});

test("a configuration file the reader owns keeps everything but the block", () => {
  const { env, remove } = sandbox();
  const conf = path.join(env.XDG_CONFIG_HOME, "kitty", "kitty.conf");
  fs.mkdirSync(path.dirname(conf), { recursive: true });
  fs.writeFileSync(conf, "font_size 13\n");

  installForTerminal({ theme, target: "kitty", env, platform: "linux", detect: present });
  assert.equal(readManifest(env).kitty.createdWiring, false, "this file was never Termdeck's");

  const taken = uninstallFromTerminal({ target: "kitty", env });
  assert.equal(taken.wiring.removed, false);
  assert.equal(fs.readFileSync(conf, "utf8"), "font_size 13\n", "restored to exactly what it was");
  assert.ok(fs.existsSync(taken.wiring.backupFile), "and backed up before being touched");
  remove();
});

test("every installable target declares where it goes and what it needs", () => {
  assert.deepEqual(installTargets, ["iterm2", "kitty", "alacritty"]);
  assert.ok(!installTargets.includes("ghostty"), "termdeck apply is Ghostty's installer, and does far more than copy a file");

  for (const target of installTargets) {
    const installer = installers[target];
    assert.ok(installer.platforms.length > 0, `${target} runs nowhere`);
    assert.ok((installer.bundles?.length || 0) + (installer.binaries?.length || 0) > 0, `${target} cannot be detected`);
    assert.match(installer.directory({ HOME: "/home/x" }, installer.platforms[0]), /^\//, `${target} has no destination`);
    assert.ok(installer.next, `${target} does not say what to do next`);
    assert.match(installedName(theme, target), /^termdeck[-.]/, `${target} writes an unidentifiable file`);
  }
});

test("Alacritty is imported, or refused when TOML will not allow a second table", () => {
  const { env, remove } = sandbox();
  const conf = path.join(env.XDG_CONFIG_HOME, "alacritty", "alacritty.toml");

  // A configuration with no [general] of its own can be amended safely.
  fs.mkdirSync(path.dirname(conf), { recursive: true });
  fs.writeFileSync(conf, "[font]\nsize = 13\n");
  const result = installForTerminal({ theme, target: "alacritty", env, platform: "linux", detect: present });

  assert.equal(path.basename(result.output), "termdeck.toml", "a fixed name, so the import never has to change");
  const written = fs.readFileSync(conf, "utf8");
  assert.match(written, /\[font\]/, "what the reader wrote is kept");
  assert.match(written, new RegExp(`^import = \\["${result.output.replaceAll("/", "\\/")}"\\]$`, "m"));
  assert.equal(written.match(/^\[general\]$/gm).length, 1, "exactly one [general]");
  assert.equal(fs.existsSync(path.join(path.dirname(conf), "assets")), false, "Alacritty has no wallpaper to place");

  // Installing again is idempotent rather than additive.
  installForTerminal({ theme: getTheme("ember-forge"), target: "alacritty", env, platform: "linux", detect: present });
  const again = fs.readFileSync(conf, "utf8");
  assert.equal(again.match(/^\[general\]$/gm).length, 1, "still exactly one");
  assert.equal(again.match(/^import = /gm).length, 1);
  assert.match(fs.readFileSync(result.output, "utf8"), /Ember Forge/, "and the imported file is the new theme");

  remove();
});

test("a reader who already declares [general] is handed the line instead of losing their file", () => {
  const { env, remove } = sandbox();
  const conf = path.join(env.XDG_CONFIG_HOME, "alacritty", "alacritty.toml");
  fs.mkdirSync(path.dirname(conf), { recursive: true });
  const mine = "[general]\nlive_config_reload = true\n";
  fs.writeFileSync(conf, mine);

  assert.throws(
    () => installForTerminal({ theme, target: "alacritty", env, platform: "linux", detect: present }),
    /TOML does not allow a second one[\s\S]*import = \["/,
  );
  assert.equal(fs.readFileSync(conf, "utf8"), mine, "their configuration is untouched");

  // The theme file is still written, because the instruction handed over points
  // at it — and recorded, because an unrecorded file is one uninstall cannot take
  // back.
  const written = path.join(env.XDG_CONFIG_HOME, "alacritty", "termdeck.toml");
  assert.ok(fs.existsSync(written), "the file the reader is told to import exists");
  assert.deepEqual(readManifest(env).alacritty.themes["tokyo-midnight"].files, [written]);
  assert.deepEqual(uninstallFromTerminal({ target: "alacritty", env }).removed, [written], "and can be taken back");

  // Their own import is equally a reason to stop.
  fs.writeFileSync(conf, 'import = ["other.toml"]\n');
  assert.throws(() => installForTerminal({ theme, target: "alacritty", env, platform: "linux", detect: present }), /already declares/);
  remove();
});

test("a terminal that reads one file has nothing to do with the whole catalog", () => {
  assert.equal(isExclusive("kitty"), true, "an include points at one file");
  assert.equal(isExclusive("alacritty"), true, "so does an import");
  assert.equal(isExclusive("iterm2"), false, "a Dynamic Profiles directory holds as many as you like");
});


test("sync re-installs exactly what the receipt records, and nothing else", () => {
  const { env, remove } = sandbox();
  installForTerminal({ theme, target: "iterm2", profileName: "glass", env, platform: "darwin", detect: present });
  installForTerminal({ theme: getTheme("ember-forge"), target: "iterm2", profileName: "glass", env, platform: "darwin", detect: present });

  const before = readManifest(env).iterm2.themes["tokyo-midnight"].installedAt;
  const asked = [];
  const results = syncInstalledTerminals({
    env,
    platform: "darwin",
    detect: present,
    themeFor: getTheme,
    install: (request) => {
      asked.push(`${request.target}:${request.theme.slug}:${request.profileName}`);
      return installForTerminal({ ...request, detect: present });
    },
  });

  assert.deepEqual(asked.sort(), ["iterm2:ember-forge:glass", "iterm2:tokyo-midnight:glass"], "every recorded theme, with the profile it was installed under");
  assert.ok(results.every((item) => item.ok));
  assert.notEqual(readManifest(env).iterm2.themes["tokyo-midnight"].installedAt, before, "and each was genuinely written again");

  // A target nobody installed into is not a target sync touches.
  assert.equal(results.some((item) => item.target === "kitty"), false);
  remove();
});

test("sync reports a theme it can no longer install instead of skipping it quietly", () => {
  const { env, remove } = sandbox();
  installForTerminal({ theme, target: "kitty", env, platform: "linux", detect: present });

  const results = syncInstalledTerminals({
    env,
    platform: "linux",
    detect: present,
    themeFor: () => { throw new Error('Unknown theme "tokyo-midnight"'); },
  });

  assert.equal(results.length, 1);
  assert.equal(results[0].ok, false);
  assert.match(results[0].reason, /Unknown theme/);
  assert.equal(results[0].target, "kitty");
  remove();
});

test("sync has nothing to do when nothing was installed", () => {
  const { env, remove } = sandbox();
  assert.deepEqual(syncInstalledTerminals({ env, platform: "darwin", detect: present, themeFor: getTheme }), []);
  remove();
});
