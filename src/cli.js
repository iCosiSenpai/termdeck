import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { execFileSync } from "node:child_process";
import { getTheme, loadThemes, packageMetadata, pickRandomTheme } from "./catalog.js";
import { defaultOutput, targets } from "./exporters.js";
import { writeThemeExport } from "./export-package.js";
import { capabilityLabels, terminalCapabilities } from "./capabilities.js";
import { applyGhostty, detectGhostty, ghosttyIcon, installGhosttyThemes, publishedGhosttyThemes, readState, reloadGhostty, resolvePaths, uninstallGhostty, uninstallGhosttyThemes, validateGhosttyConfig } from "./ghostty.js";
import { getProfile, profiles } from "./profiles.js";
import { installForTerminal, installTargets, installers, isExclusive, syncInstalledTerminals, uninstallFromTerminal } from "./terminals.js";
import {
  DEFAULT_BLOCKS,
  GREETING_BLOCKS,
  GREETING_BLOCK_NAMES,
  installGreeting,
  readGreetingConfig,
  renderGreeting,
  resolveBlocks,
  uninstallGreeting,
  writeGreetingScript,
} from "./greeting.js";
import { openDashboard } from "./dashboard.js";
import { checkUpdates, refreshCommand, runUpgrade } from "./updates.js";
import { createPalette, detectDepth } from "./ui/ansi.js";

const palette = createPalette(detectDepth({ stream: process.stdout }));

/**
 * Command output uses the reader's own ANSI colours instead of fixed hexes, so
 * it blends with whatever terminal theme is active. Styling disappears entirely
 * when stdout is redirected or NO_COLOR is set.
 */
const style = (code) => (palette.colored ? `\u001b[${code}m` : "");
const c = {
  reset: style(0),
  bold: style(1),
  dim: style(2),
  green: style(32),
  yellow: style(33),
  cyan: style(36),
  red: style(31),
};

/** Colour blocks must show the theme's exact colours, or a shade when they cannot. */
const swatch = (hex, width = 3) => palette.swatch(hex, width);

function help() {
  console.log(`${c.bold}Termdeck v${packageMetadata.version}${c.reset} — cinematic themes and terminal profiles

Usage:
  termdeck                         Open the interactive control center
  termdeck list
  termdeck preview [theme]
  termdeck apply <theme> [--profile cozy|focus|glass|presentation] [--font NAME] [--icon]
  termdeck cycle [--profile NAME]
  termdeck random [--profile NAME]
  termdeck export <theme> --target ${targets.join("|")} [--profile NAME] [--output PATH]
  termdeck capabilities
  termdeck profiles
  termdeck status
  termdeck install <theme> --target ghostty|iterm2|kitty|alacritty [--profile NAME]
  termdeck install --all --target ghostty|iterm2
  termdeck sync
  termdeck greeting [install|uninstall] [--blocks a,b,c]
  termdeck update [--yes]
  termdeck version
  termdeck doctor
  termdeck uninstall

Examples:
  termdeck apply tokyo-midnight --profile glass
  termdeck apply resonant-rover --profile cozy --font "JetBrainsMono Nerd Font"
  termdeck apply ember-forge --icon        # paint the macOS dock icon to match
  termdeck sync                            # bring every terminal you installed into up to date
  termdeck greeting                        # see what a new terminal would show, and pick its blocks
  termdeck install --all --target ghostty   # the whole catalog in Ghostty's own theme list
  termdeck export nordic-aurora --target kitty --profile glass`);
}

function parseOptions(args) {
  const positional = [];
  const options = {};
  for (let i = 0; i < args.length; i += 1) {
    if (!args[i].startsWith("--")) {
      positional.push(args[i]);
      continue;
    }
    const [rawKey, inline] = args[i].slice(2).split("=", 2);
    if (inline !== undefined) options[rawKey] = inline;
    else if (args[i + 1] && !args[i + 1].startsWith("--")) options[rawKey] = args[++i];
    else options[rawKey] = true;
  }
  return { positional, options };
}

function preview(theme) {
  console.log(`\n${c.bold}${theme.name}${c.reset}  ${c.dim}${theme.slug}${c.reset}`);
  console.log(theme.description);
  console.log(`\n  ${theme.palette.map((color) => swatch(color)).join("")}  ${theme.palette.join(" ")}`);
  console.log(`  ${swatch(theme.background, 8)} background  ${swatch(theme.foreground, 8)} foreground  ${swatch(theme.cursor, 8)} cursor\n`);
}

function optionValue(options, key, fallback) {
  return typeof options[key] === "string" ? options[key] : fallback;
}

function flag(options, key) {
  return options[key] === true || /^(1|y|yes|true)$/i.test(String(options[key] ?? ""));
}

/** A `--thing` / `--no-thing` pair, falling back to what was chosen last time. */
function toggle(options, key, fallback) {
  if (options[key] !== undefined) return flag(options, key);
  if (options[`no-${key}`] !== undefined) return false;
  return fallback;
}

/** Everything the check found, stated before anything is asked or executed. */
function reportUpdates(result) {
  if (result.app?.available) {
    console.log(`${c.yellow}◆${c.reset} Termdeck ${c.bold}${result.app.current} → ${result.app.latest}${c.reset} ${c.dim}(installed with ${result.installation.label})${c.reset}`);
    console.log(`  ${c.dim}${result.app.url}${c.reset}`);
  } else if (result.app) {
    console.log(`${c.green}✓${c.reset} Termdeck v${result.current} is the latest release.`);
  } else {
    console.log(`${c.yellow}!${c.reset} Release check skipped: ${result.reason}`);
  }
  for (const theme of result.themes) {
    console.log(`${c.yellow}◆${c.reset} ${c.bold}${theme.name} ${theme.from} → ${theme.to}${c.reset} ${c.dim}(re-applies with the ${theme.profile} profile)${c.reset}`);
  }
  if (result.themes.length === 0) console.log(`${c.green}✓${c.reset} No theme refresh is pending.`);
  if (result.plan) console.log(`\n${c.dim}Will run: ${result.plan.display}${c.reset}`);
  else if (result.app?.available) console.log(`\n${c.dim}This installation updates manually: ${result.installation.manual}${c.reset}`);
}

async function confirm(question) {
  if (!process.stdin.isTTY) {
    throw new Error("Confirmation needs an interactive terminal. Re-run with --yes to update unattended.");
  }
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^(y|yes)$/i.test((await prompt.question(`${question} ${c.dim}[y/N]${c.reset} `)).trim());
  } finally {
    prompt.close();
  }
}

/**
 * Performs a confirmed update. The application upgrade runs first, because it is
 * what brings new theme definitions; the theme is then re-applied through the
 * freshly installed launcher instead of this process, whose own files the
 * upgrade may have just replaced.
 */
function performUpdate(result) {
  if (result.plan) {
    console.log(`${c.cyan}…${c.reset} ${result.plan.display}\n`);
    runUpgrade({ plan: result.plan });
    console.log(`\n${c.green}✓${c.reset} Termdeck ${result.app.latest} installed.`);
    for (const theme of result.themes) {
      const refresh = refreshCommand(theme);
      try {
        execFileSync(refresh.command, refresh.args, { stdio: "inherit" });
      } catch {
        console.log(`${c.yellow}!${c.reset} Refresh ${theme.name} yourself with: ${c.bold}${refresh.display}${c.reset}`);
      }
    }
    console.log(`${c.dim}Relaunch termdeck to open the new release.${c.reset}`);
    return;
  }
  for (const theme of result.themes) {
    apply(theme.slug, theme.font ? { profile: theme.profile, font: theme.font } : { profile: theme.profile });
  }
  if (result.app?.available) {
    console.log(`${c.yellow}!${c.reset} Update Termdeck yourself with: ${c.bold}${result.installation.manual}${c.reset}`);
  }
}

async function update(options) {
  const result = await checkUpdates({ force: true });
  reportUpdates(result);
  if (!result.available) return;
  if (!flag(options, "yes")) {
    const question = result.plan ? "\nRun the upgrade now?" : "\nApply these updates now?";
    if (!(await confirm(question))) {
      console.log("Nothing was changed.");
      return;
    }
  }
  performUpdate(result);
}

/** Opens the deck with the update check attached, and honours what it answered. */
async function openDeck() {
  const outcome = await openDashboard({
    checkForUpdates: ({ signal, state }) => checkUpdates({ signal, state }),
  });
  if (outcome?.update) performUpdate(outcome.update);
}

/**
 * Rewrites the greeting so its signature is the theme now applied. The colours
 * never need this — they are ANSI indices and follow the terminal — but the
 * signature is drawn per theme, and a greeting still saluting the theme before
 * last is worse than none.
 *
 * Silent when no greeting is installed, which is the common case.
 */
function restateGreeting(theme) {
  const installed = readGreetingConfig();
  if (!installed) return null;
  // Only the signature is drawn per theme. Rewriting a greeting that has no
  // signature block produces a byte-identical file, so saying it was re-signed
  // would be a claim about nothing.
  const signs = (installed.blocks || []).includes("signature");
  const written = writeGreetingScript({ blocks: installed.blocks, theme });
  return { ...written, signs };
}

function apply(themeSlug, options) {
  if (!themeSlug) throw new Error("A theme is required. Run \"termdeck list\" first.");
  const theme = getTheme(themeSlug);
  const profileName = optionValue(options, "profile", "cozy");
  const profile = getProfile(profileName);
  const ghostty = detectGhostty();

  // The dock icon is remembered, so re-applying a theme keeps whichever answer
  // was given last rather than quietly reverting to the official icon.
  const icon = toggle(options, "icon", Boolean(readState()?.icon));

  // applyGhostty refuses before it touches the reader's file, so a rejection
  // arrives as an error with Ghostty's own diagnostic and nothing to undo.
  const result = applyGhostty({
    theme,
    profile,
    profileName,
    font: optionValue(options, "font", null),
    icon,
    validate: ghostty.installed ? ({ file }) => validateGhosttyConfig({ file, ghostty }) : null,
  });

  console.log(`${c.green}✓${c.reset} Applied ${c.bold}${theme.name}${c.reset} with the ${profileName} profile.`);
  console.log(`${c.dim}${result.config}${c.reset}`);
  if (result.backupFile) console.log(`${c.dim}Backup: ${result.backupFile}${c.reset}`);
  if (result.icon) {
    const painted = ghosttyIcon(theme);
    console.log(`${c.green}✓${c.reset} Dock icon painted ${swatch(painted.ghost)} ${c.dim}${painted.ghost} on ${painted.frame}${c.reset}`);
  } else if (icon) {
    console.log(`${c.yellow}!${c.reset} The Ghostty dock icon is a macOS feature; nothing was written for it here.`);
  }

  // Writing a configuration no installed terminal reads is not a success worth
  // reporting quietly. Say so, and point at the way these themes reach the
  // terminal that is actually running.
  if (!ghostty.installed) {
    console.log(`${c.yellow}!${c.reset} Ghostty is not installed, so nothing reads this file yet.`);
    console.log(`${c.dim}  Using another terminal? ${c.reset}termdeck export ${theme.slug} --target NAME${c.dim} — see termdeck capabilities${c.reset}`);
    return;
  }

  console.log(`${c.green}✓${c.reset} Ghostty accepted what Termdeck wrote.`);

  // The rest of the file belongs to the reader. If it has problems of its own,
  // that is worth saying and is never a reason to undo a good change.
  const merged = validateGhosttyConfig({ file: result.config, ghostty });
  if (!merged.valid) {
    console.log(`${c.yellow}!${c.reset} Your configuration has problems outside the managed block:`);
    for (const problem of merged.problems) console.log(`${c.dim}  ${problem}${c.reset}`);
  }

  try {
    const greeting = restateGreeting(theme);
    if (greeting?.signs) console.log(`${c.green}✓${c.reset} Greeting now signs itself ${c.bold}${theme.name}${c.reset}.`);
  } catch (error) {
    // The configuration is written and accepted by now. A greeting that could not
    // be rewritten is worth saying, and not worth exiting before the reload.
    console.log(`${c.yellow}!${c.reset} The greeting was left as it was: ${error.message}`);
  }

  const reload = reloadGhostty();
  if (reload.reloaded) console.log(`${c.green}✓${c.reset} Ghostty configuration reloaded.`);
  else console.log(`${c.yellow}Reload Ghostty with ⌘⇧, (${reload.reason}). Opacity/titlebar changes can require a full restart.${c.reset}`);
}

function doctor() {
  const paths = resolvePaths();
  const ghostty = detectGhostty();
  const checks = [
    ["Node.js 20+", Number(process.versions.node.split(".")[0]) >= 20, process.version],
    ["Ghostty", ghostty.installed, ghostty.where || "not found — themes still export to other terminals"],
    ["Config directory", fs.existsSync(path.dirname(paths.config)), path.dirname(paths.config)],
    ["Writable home", (() => { try { fs.accessSync(path.dirname(paths.termdeckHome), fs.constants.W_OK); return true; } catch { return false; } })(), paths.termdeckHome],
  ];
  for (const [label, ok, detail] of checks) console.log(`${ok ? `${c.green}✓` : `${c.yellow}!`}${c.reset} ${label.padEnd(18)} ${c.dim}${detail}${c.reset}`);
  console.log(`\nGhostty config: ${paths.config}`);
}

export async function run(argv) {
  const [command, ...rest] = argv;
  if (!command) {
    if (process.stdin.isTTY && process.stdout.isTTY) await openDeck();
    else help();
    return;
  }
  const { positional, options } = parseOptions(rest);
  switch (command) {
    case "help":
    case "--help":
    case "-h": help(); break;
    case "dashboard": await openDeck(); break;
    case "list":
      console.log(`${c.bold}Theme deck${c.reset}\n`);
      for (const category of ["core", "special"]) {
        console.log(`${category === "special" ? "\n◆ Special Editions" : "Core Collection"}`);
        for (const theme of loadThemes().filter((item) => item.category === category)) console.log(`  ${theme.palette.slice(8, 12).map((color) => swatch(color, 2)).join("")}  ${c.bold}${theme.slug.padEnd(20)}${c.reset} v${theme.version}  ${theme.description}`);
      }
      break;
    case "preview":
      if (positional[0]) preview(getTheme(positional[0]));
      else loadThemes().forEach(preview);
      break;
    case "profiles":
      for (const [name, profile] of Object.entries(profiles)) console.log(`  ${c.bold}${name.padEnd(14)}${c.reset} ${profile.label}`);
      break;
    case "capabilities":
      console.log(`${c.bold}Terminal capability matrix${c.reset}\n`);
      for (const target of targets) {
        const item = terminalCapabilities[target];
        const features = ["wallpaper", "opacity", "blur", "padding", "cursor", "decorations", "panes"]
          .map((feature) => `${item[feature] ? `${c.green}✓` : `${c.dim}—`}${c.reset} ${feature}`)
          .join("  ");
        console.log(`${c.bold}${item.name.padEnd(16)}${c.reset} ${capabilityLabels[item.level]} · ${item.format}\n  ${features}`);
        if (item.note) console.log(`  ${c.dim}${item.note}${c.reset}`);
      }
      break;
    case "apply": apply(positional[0], options); break;
    case "cycle": {
      const themes = loadThemes();
      const current = readState()?.theme;
      const index = themes.findIndex((theme) => theme.slug === current);
      apply(themes[(index + 1) % themes.length].slug, options);
      break;
    }
    case "random": {
      apply(pickRandomTheme(loadThemes(), readState()?.theme).slug, options);
      break;
    }
    case "export": {
      const theme = getTheme(positional[0]);
      const target = optionValue(options, "target", null);
      if (!target) throw new Error(`--target is required. Choose: ${targets.join(", ")}.`);
      if (!targets.includes(target)) throw new Error(`Unknown target "${target}". Choose: ${targets.join(", ")}.`);
      const output = path.resolve(optionValue(options, "output", defaultOutput(theme, target)));
      const profileName = optionValue(options, "profile", "cozy");
      const result = writeThemeExport({ theme, target, output, profileName });
      console.log(`${c.green}✓${c.reset} Exported ${theme.name} for ${terminalCapabilities[target].name} (${capabilityLabels[terminalCapabilities[target].level]}): ${result.output}`);
      console.log(`${c.dim}${result.wallpaperFile ? `Wallpaper: ${result.wallpaperFile} · ` : ""}profile: ${profileName}${c.reset}`);
      break;
    }
    case "status": {
      const state = readState();
      if (!state) console.log("No Termdeck theme is currently managed.");
      else console.log(`${c.bold}${state.theme}@${state.themeVersion || "unknown"}${c.reset} · ${state.profile}${state.icon ? " · themed dock icon" : ""}\n${c.dim}${state.config}\nApplied ${state.appliedAt}${c.reset}`);
      break;
    }
    case "install": {
      const target = optionValue(options, "target", null);
      if (!target) throw new Error(`--target is required. Choose: ghostty, ${installTargets.join(", ")}.`);
      const everything = flag(options, "all");
      const profileName = optionValue(options, "profile", "cozy");

      // Ghostty is applied, not installed — installing into it means publishing to
      // the theme list it already has, so its own picker can reach the catalog.
      if (target === "ghostty") {
        const themes = everything ? loadThemes() : [getTheme(positional[0])];
        const result = installGhosttyThemes({ themes });
        console.log(`${c.green}✓${c.reset} Published ${c.bold}${result.installed.length}${c.reset} ${result.installed.length === 1 ? "theme" : "themes"} to Ghostty's own theme list.`);
        console.log(`${c.dim}${result.directory}${c.reset}`);
        console.log(`\nGhostty lists them with ${c.bold}ghostty +list-themes${c.reset}, and one can be chosen by hand:`);
        console.log(`  ${c.bold}theme = ${result.installed[0].name}${c.reset}`);
        console.log(`${c.dim}Or as a pair that follows the system: theme = light:<one>,dark:<another>${c.reset}`);
        console.log(`${c.dim}Activate one with: termdeck apply ${result.installed[0].slug}${c.reset}`);
        break;
      }

      if (everything && isExclusive(target)) {
        throw new Error(`${terminalCapabilities[target].name} reads one theme file, so --all has nothing to mean there. Install the one you want.`);
      }

      const chosen = everything ? loadThemes() : [getTheme(positional[0])];
      for (const theme of chosen) {
        const result = installForTerminal({ theme, target, profileName });
        console.log(`${c.green}✓${c.reset} Installed ${c.bold}${theme.name}${c.reset} for ${terminalCapabilities[target].name} with the ${profileName} profile.`);
        console.log(`${c.dim}${result.output}${c.reset}`);
        if (result.wallpaperFile) console.log(`${c.dim}${result.wallpaperFile}${c.reset}`);
        for (const file of result.superseded) console.log(`${c.dim}Replaced: ${file}${c.reset}`);
        if (result.wiring) {
          console.log(`${c.green}✓${c.reset} Added the managed line to ${c.dim}${result.wiring.file}${c.reset}`);
          if (result.wiring.backupFile) console.log(`${c.dim}Backup: ${result.wiring.backupFile}${c.reset}`);
        }
        if (chosen.length === 1) console.log(result.next);
      }
      if (chosen.length > 1) console.log(`\n${installers[target].next}`);

      const item = terminalCapabilities[target];
      const missing = ["wallpaper", "opacity", "blur", "padding", "cursor"].filter((feature) => !item[feature]);
      if (missing.length > 0) {
        console.log(`${c.dim}${item.name} has no ${missing.join(", ")}: this theme carries what it can — see termdeck capabilities.${c.reset}`);
      }
      // Translucency exists to let the artwork through. Asked of a terminal with no
      // artwork, it lets the desktop through instead — which reads as a murky window
      // rather than a theme, and is what a reader hunting for the wallpaper has found.
      // Both solid profiles are named, because they differ in more than opacity:
      // focus also strips the window decorations, which on Alacritty leaves no close
      // button at all.
      const translucent = getProfile(profileName).options["background-opacity"] !== "1";
      if (!item.wallpaper && item.opacity && translucent) {
        console.log(`${c.dim}The ${profileName} profile asks for translucency, and with no artwork behind it that shows your desktop. ${c.reset}${c.bold}--profile presentation${c.reset}${c.dim} is solid, and ${c.reset}${c.bold}--profile focus${c.reset}${c.dim} is solid without window decorations.${c.reset}`);
      }
      if (!isExclusive(target)) {
        console.log(`${c.yellow}!${c.reset} Nothing changes until you pick it in ${c.bold}${item.name}${c.reset}. Installing makes a theme available; choosing it is yours.`);
      }
      console.log(`${c.dim}Take it back with: termdeck uninstall --target ${target}${c.reset}`);
      break;
    }
    case "sync": {
      const state = readState();
      let touched = 0;

      // Ghostty first, because it is the one Termdeck activates rather than offers,
      // and re-applying it is how a changed profile reaches the window in front of
      // the reader.
      if (state?.theme) {
        apply(state.theme, { profile: state.profile || "cozy" });
        touched += 1;
      }

      const published = publishedGhosttyThemes();
      if (published.length > 0) {
        const result = installGhosttyThemes({ themes: loadThemes() });
        console.log(`${c.green}✓${c.reset} Republished ${c.bold}${result.installed.length}${c.reset} themes to Ghostty's theme list.`);
        touched += 1;
      }

      const synced = syncInstalledTerminals({ themeFor: getTheme });
      const byTarget = new Map();
      for (const item of synced) {
        if (!byTarget.has(item.target)) byTarget.set(item.target, []);
        byTarget.get(item.target).push(item);
      }
      for (const [target, items] of byTarget) {
        const failed = items.filter((item) => !item.ok);
        const name = terminalCapabilities[target]?.name || target;
        if (failed.length === 0) {
          const themes = items.map((item) => item.slug).join(", ");
          console.log(`${c.green}✓${c.reset} ${c.bold}${name}${c.reset} ${c.dim}· ${items.length === 1 ? themes : `${items.length} themes`} · ${items[0].profileName} profile${c.reset}`);
        } else if (failed.length === items.length && failed.every((item) => /was not found on this machine/.test(item.reason))) {
          // The receipt outlives the application. Saying so once, with the way to
          // tear the receipt up, beats repeating it for every theme it recorded.
          console.log(`${c.yellow}!${c.reset} ${c.bold}${name}${c.reset} ${c.dim}is no longer installed — ${items.length} ${items.length === 1 ? "theme" : "themes"} still on its receipt${c.reset}`);
          console.log(`${c.dim}  Tear it up with: termdeck uninstall --target ${target}${c.reset}`);
        } else {
          for (const item of failed) console.log(`${c.red}✖${c.reset} ${name} · ${item.slug}: ${item.reason}`);
        }
        touched += 1;
      }

      // The greeting needs no reinstalling — it is painted in colour indices, so a
      // new theme reaches it without a rewrite — but a new version of Termdeck may
      // write a better script than the one on disk.
      const greeting = readGreetingConfig();
      if (greeting) {
        const signedBy = state?.theme ? getTheme(state.theme) : null;
        const written = writeGreetingScript({ blocks: greeting.blocks, theme: signedBy });
        console.log(`${c.green}✓${c.reset} ${c.bold}Greeting${c.reset} ${c.dim}· ${written.blocks.join(", ")}${c.reset}`);
        touched += 1;
      }

      if (touched === 0) {
        console.log("Termdeck has nothing installed yet. Apply a theme to Ghostty, or install one into another terminal.");
        break;
      }      console.log(`\n${c.dim}Every terminal Termdeck has written into now carries the current output. Windows already open keep the size they were given; new ones take the profile's.${c.reset}`);
      break;
    }
    case "greeting": {
      const action = positional[0] || "preview";
      const requested = optionValue(options, "blocks", null);
      const asked = requested ? requested.split(",").map((name) => name.trim()).filter(Boolean) : null;
      const installed = readGreetingConfig();
      const blocks = resolveBlocks(asked || installed?.blocks || DEFAULT_BLOCKS);
      const signature = optionValue(options, "theme", null) || readState()?.theme || installed?.theme;
      // A slug can outlive the theme it named — a catalog shrinks between versions —
      // and an unknown one is no reason to refuse to draw or to remove a greeting.
      let signedBy = null;
      if (signature) {
        try {
          signedBy = getTheme(signature);
        } catch {
          signedBy = null;
        }
      }

      if (action === "uninstall") {
        const taken = uninstallGreeting();
        if (taken.removed.length === 0 && !taken.profile) {
          console.log("Termdeck has no greeting installed.");
          break;
        }
        for (const file of taken.removed) console.log(`${c.green}✓${c.reset} Removed ${c.dim}${file}${c.reset}`);
        if (taken.profile) {
          console.log(`${c.green}✓${c.reset} Removed the managed block from ${c.dim}${taken.profile.file}${c.reset}`);
          if (taken.profile.backupFile) console.log(`${c.dim}Backup: ${taken.profile.backupFile}${c.reset}`);
        }
        console.log(`${c.dim}Open a new terminal to see it gone.${c.reset}`);
        break;
      }

      if (action !== "preview" && action !== "install") {
        throw new Error(`Unknown greeting action "${action}". Use "termdeck greeting", "termdeck greeting install", or "termdeck greeting uninstall".`);
      }

      // The preview runs the very script a shell would source, so what is printed
      // here is what will appear — not a drawing of it.
      process.stdout.write(renderGreeting({ blocks, theme: signedBy }));

      if (action === "install") {
        const result = installGreeting({ blocks, theme: signedBy });
        console.log(`${c.green}✓${c.reset} Greeting installed for ${c.bold}${result.shell}${c.reset} with ${c.bold}${result.blocks.length}${c.reset} ${result.blocks.length === 1 ? "block" : "blocks"}: ${c.dim}${result.blocks.join(", ")}${c.reset}`);
        console.log(`${c.dim}${result.script}${c.reset}`);
        console.log(`${c.green}✓${c.reset} Added the managed block to ${c.dim}${result.profile}${c.reset}`);
        if (result.backupFile) console.log(`${c.dim}Backup: ${result.backupFile}${c.reset}`);
        console.log(`\nOpen a new terminal to see it. ${c.dim}It reads the theme's ANSI colours, so it follows whichever theme is active without being regenerated.${c.reset}`);
        console.log(`${c.dim}Take it back with: termdeck greeting uninstall${c.reset}`);
        break;
      }

      console.log(`${c.bold}Blocks${c.reset} ${c.dim}· pick the ones you want${c.reset}`);
      for (const name of GREETING_BLOCK_NAMES) {
        const chosen = blocks.includes(name);
        const mark = chosen ? `${c.green}✓${c.reset}` : `${c.dim}·${c.reset}`;
        console.log(`  ${mark} ${c.bold}${name.padEnd(8)}${c.reset} ${GREETING_BLOCKS[name].label}`);
        console.log(`    ${c.dim}${GREETING_BLOCKS[name].detail}${c.reset}`);
      }
      console.log(`\n${c.dim}Preview another set: ${c.reset}termdeck greeting --blocks mark,palette,git`);
      console.log(`${c.dim}Install what you see: ${c.reset}termdeck greeting install --blocks ${blocks.join(",")}`);
      break;
    }
    case "update": await update(options); break;    case "version":
    case "--version":
    case "-v":
      console.log(`Termdeck v${packageMetadata.version}\nRelease: https://github.com/iCosiSenpai/termdeck/releases/tag/v${packageMetadata.version}\nRepository: https://github.com/iCosiSenpai/termdeck\nAuthor: https://github.com/iCosiSenpai`);
      break;
    case "doctor": doctor(); break;
    case "uninstall": {
      const target = optionValue(options, "target", null);
      if (target) {
        const taken = uninstallFromTerminal({ target });
        if (taken.removed.length === 0 && !taken.wiring) console.log(`Termdeck has nothing installed for ${terminalCapabilities[target]?.name || target}.`);
        else {
          for (const file of taken.removed) console.log(`${c.green}✓${c.reset} Removed ${c.dim}${file}${c.reset}`);
          if (taken.wiring) {
            console.log(taken.wiring.removed
              ? `${c.green}✓${c.reset} Removed ${c.dim}${taken.wiring.file}${c.reset}, which Termdeck had created`
              : `${c.green}✓${c.reset} Removed the managed include from ${c.dim}${taken.wiring.file}${c.reset}  ${c.dim}Backup: ${taken.wiring.backupFile}${c.reset}`);
          }
        }
        break;
      }
      const result = uninstallGhostty();
      console.log(result.changed ? `${c.green}✓${c.reset} Removed the managed block. Backup: ${result.backupFile}` : "Nothing to remove.");
      const themes = uninstallGhosttyThemes();
      if (themes.removed.length > 0) {
        console.log(`${c.green}✓${c.reset} Removed ${themes.removed.length} published themes from ${c.dim}${themes.directory}${c.reset}`);
      }
      break;
    }
    default: throw new Error(`Unknown command "${command}". Run "termdeck help".`);
  }
}
