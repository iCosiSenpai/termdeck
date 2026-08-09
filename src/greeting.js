import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { END_MARKER, removeManagedBlock, replaceManagedBlock, resolvePaths, START_MARKER, takeBackup } from "./ghostty.js";

/**
 * The greeting a terminal shows when it opens.
 *
 * Two decisions shape everything here.
 *
 * It is generated POSIX shell, never a `termdeck` invocation. Measured on the
 * machine this was written for, starting Node costs 147ms and sourcing a shell
 * script costs 0.82ms — and this runs on every window, tab, and split. A greeting
 * that makes a terminal feel slow has defeated itself.
 *
 * It paints with ANSI colour indices and never with hex. Indices 0-15 are exactly
 * what a theme repaints, so one greeting wears whichever theme is active, in
 * whichever terminal, and changing theme regenerates nothing. That is what makes
 * it universal rather than one greeting per theme.
 */

/** Sourced into a live shell, so the body runs in a subshell and can leak nothing. */
const HEADER = `# Termdeck greeting — generated, do not edit by hand.
# Regenerate with "termdeck greeting install"; remove with "termdeck greeting uninstall".
#
# Painted in ANSI colour indices rather than hex, so it wears whichever theme is
# active without being regenerated. The parentheses make the body a subshell:
# sourced into an interactive shell, it cannot leave a variable behind.`;

/**
 * Each block is one POSIX shell fragment. Only the signature interpolates
 * anything — a theme's name, its glyphs, and its phrase — and it quotes all three,
 * because a theme called "Kuro's Rover" would otherwise leave a greeting.sh that
 * no shell can source.
 */
/**
 * The one block that is the theme's rather than the deck's.
 *
 * Colour still comes from an ANSI index, so the greeting keeps wearing whichever
 * theme is applied without being rewritten. What changes per theme is the shape:
 * a line of glyphs in that theme's own character and the phrase its description
 * promises, so opening a terminal in Ember Forge does not look like opening one in
 * Nordic Aurora. Every glyph used is a block element or box drawing character,
 * which every terminal font carries.
 *
 * `slot` is the bright ANSI colour nearest that theme's accent, since an accent is
 * a hex value and this file is not allowed to know one.
 */
export const THEME_SIGNATURES = {
  "nordic-aurora": { slot: 14, art: "▁▂▃▅▇▅▃▂▁▂▃▅▇▅▃▂▁", motto: "polar night · glacial cyan · aurora green" },
  "cyber-circuit": { slot: 14, art: "─┬──┴──┬──┴──┬──┴──┬─", motto: "electric cyan on black glass" },
  "tokyo-midnight": { slot: 13, art: "▁▃█▅▁▇▃█▁▅▃▇█▃▁▅▃▁", motto: "rain · neon · asphalt" },
  "velvet-dusk": { slot: 13, art: "░▒▓█▓▒░░▒▓█▓▒░", motto: "plum dusk · rose · candlelight" },
  "ember-forge": { slot: 11, art: "▲△▲△▲△▲△▲△▲△▲", motto: "charcoal · molten orange · tempered steel" },
  "carbon-mono": { slot: 10, art: "▏▎▍▌▋▊▉█▉▊▋▌▍▎▏", motto: "graphite · and one mint signal" },
  "resonant-rover": { slot: 11, art: "▁▁▃▁▁▃▁▁▃▁▁▃▁▁", motto: "moonlit resonance · quiet gold" },
  "chrome-moon": { slot: 11, art: "───────╴█╶───────", motto: "lunar chrome · bittersweet neon" },
};

const DEFAULT_SIGNATURE = { slot: 14, art: "▁▂▃▅▇▅▃▂▁", motto: "a terminal worth looking at" };

/**
 * A value as a POSIX single-quoted argument. A theme is free to be called
 * "Kuro's Rover", and a bare apostrophe would close the quote and leave a
 * greeting.sh that every new interactive shell fails to source.
 */
function quote(value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`;
}

function signatureShell(theme) {
  const signature = (theme && THEME_SIGNATURES[theme.slug]) || DEFAULT_SIGNATURE;
  const name = (theme?.name || "Termdeck").toUpperCase();
  const bright = 90 + (signature.slot - 8);
  return `  printf '  \\033[${bright}m%s\\033[0m\\n' ${quote(signature.art)}
  printf '  \\033[1m%s\\033[0m  \\033[90m%s\\033[0m\\n' ${quote(name)} ${quote(signature.motto)}`;
}

export const GREETING_BLOCKS = {
  signature: {
    group: "art",
    label: "The theme's own signature",
    detail: "A line in the selected theme's character, and the phrase it promises",
    shell: signatureShell,
  },
  mark: {
    group: "art",
    label: "The Termdeck mark",
    detail: "Three lines, drawn in the theme's bright accent",
    shell: `  printf '\\033[90m  ╭────╮\\033[0m\\n'
  printf '\\033[90m ╭┤\\033[0m \\033[1;95m❯\\033[96m▮\\033[0m \\033[90m│\\033[0m  \\033[1mTERM\\033[0;1;96mDECK\\033[0m\\n'
  printf '\\033[90m ╰┴────╯\\033[0m\\n'`,
  },
  palette: {
    group: "art",
    label: "The sixteen colours",
    detail: "The active theme's whole palette, as a strip",
    shell: `  printf ' '
  for _td_c in 0 1 2 3 4 5 6 7; do printf '\\033[4%sm   \\033[0m' "$_td_c"; done
  printf '\\n '
  for _td_c in 0 1 2 3 4 5 6 7; do printf '\\033[10%sm   \\033[0m' "$_td_c"; done
  printf '\\n'`,
  },
  system: {
    group: "info",
    label: "Machine and uptime",
    detail: "Who and where you are, and how long the machine has been up",
    shell: `  _td_who="\${USER:-$(id -un 2>/dev/null)}"
  _td_host="$(hostname -s 2>/dev/null || uname -n 2>/dev/null)"
  _td_os="$(uname -sr 2>/dev/null)"
  _td_up="$(uptime 2>/dev/null | sed -e 's/.*up //' -e 's/,.*//' -e 's/^ *//')"
  printf '  \\033[96m%s\\033[90m@\\033[96m%s\\033[0m  \\033[90m%s\\033[0m' "$_td_who" "$_td_host" "$_td_os"
  [ -n "$_td_up" ] && printf '  \\033[90mup %s\\033[0m' "$_td_up"
  printf '\\n'`,
  },
  git: {
    group: "info",
    label: "Git branch, in a repository",
    detail: "Prints nothing outside a repository. Costs one git call.",
    shell: `  if command -v git >/dev/null 2>&1 && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    _td_branch="$(git rev-parse --abbrev-ref HEAD 2>/dev/null)"
    _td_dirty=''
    git diff --quiet --ignore-submodules HEAD >/dev/null 2>&1 || _td_dirty=' \\033[93m✚\\033[0m'
    [ -n "$_td_branch" ] && printf '  \\033[90m \\033[92m%s\\033[0m%b\\n' "$_td_branch" "$_td_dirty"
  fi`,
  },
  clock: {
    group: "info",
    label: "Time of day and date",
    detail: "A greeting that changes with the hour",
    shell: `  _td_hour="$(date +%H 2>/dev/null)"
  case "$_td_hour" in
    0*|1[01]) _td_part='Good morning' ;;
    1[2-7]) _td_part='Good afternoon' ;;
    *) _td_part='Good evening' ;;
  esac
  printf '  \\033[90m%s · %s\\033[0m\\n' "$_td_part" "$(date '+%A, %e %B' 2>/dev/null | tr -s ' ')"`,
  },
};

export const GREETING_BLOCK_NAMES = Object.keys(GREETING_BLOCKS);

/** Everything but git, which costs a subprocess in every repository directory. */
export const DEFAULT_BLOCKS = ["signature", "palette", "system", "clock"];

export function resolveBlocks(requested) {
  if (!requested || requested.length === 0) return [...DEFAULT_BLOCKS];
  const unknown = requested.filter((name) => !GREETING_BLOCKS[name]);
  if (unknown.length > 0) {
    throw new Error(`Unknown greeting block${unknown.length === 1 ? "" : "s"} "${unknown.join(", ")}". Choose: ${GREETING_BLOCK_NAMES.join(", ")}.`);
  }
  // Kept in registry order, so the greeting reads the same however the blocks
  // were listed on the command line.
  return GREETING_BLOCK_NAMES.filter((name) => requested.includes(name));
}

/**
 * The whole script. A greeting belongs to an interactive terminal: a shell that
 * is piping output somewhere, or has no terminal at all, gets nothing, so scp,
 * cron, and `ssh host command` are left alone.
 */
function greetingBody(blocks, theme) {
  const chosen = resolveBlocks(blocks);
  // Art gets room around it; the one-line information rows belong together, so a
  // blank line separates groups rather than every block.
  const body = chosen
    .map((name, index) => {
      const previous = chosen[index - 1];
      const sameRun = previous && GREETING_BLOCKS[previous].group === "info" && GREETING_BLOCKS[name].group === "info";
      const separator = index === 0 || sameRun ? "" : "  printf '\\n'\n";
      const { shell } = GREETING_BLOCKS[name];
      return `${separator}${typeof shell === "function" ? shell(theme) : shell}`;
    })
    .join("\n");
  return `  printf '\\n'\n${body}\n  printf '\\n'`;
}

export function greetingScript(blocks = DEFAULT_BLOCKS, theme = null) {
  return `${HEADER}
#
# An "if" rather than "&&": a short-circuited && leaves its own failure as the
# exit status, so a shell that printed nothing would start with $? set to 1 and a
# prompt like Starship would show an error that never happened. An if whose
# condition is false, and a case that matches nothing, both return 0.
if [ -t 1 ]; then
  case "$-" in
    *i*)
      (
${greetingBody(blocks, theme)}
      )
      ;;
  esac
fi
`;
}

export function greetingPaths(env = process.env) {
  const paths = resolvePaths(env);
  return {
    script: path.join(paths.termdeckHome, "greeting.sh"),
    config: path.join(paths.termdeckHome, "greeting.json"),
  };
}

export function readGreetingConfig(env = process.env) {
  const { config } = greetingPaths(env);
  if (!fs.existsSync(config)) return null;
  try {
    return JSON.parse(fs.readFileSync(config, "utf8"));
  } catch {
    return null;
  }
}

export function writeGreetingScript({ blocks = DEFAULT_BLOCKS, theme = null, env = process.env } = {}) {
  const chosen = resolveBlocks(blocks);
  const { script, config } = greetingPaths(env);
  fs.mkdirSync(path.dirname(script), { recursive: true });
  fs.writeFileSync(script, greetingScript(chosen, theme));
  // The theme is recorded so that `termdeck greeting` can draw the signature the
  // installed script carries when nothing has been applied to Ghostty yet.
  fs.writeFileSync(config, `${JSON.stringify({ blocks: chosen, theme: theme?.slug ?? null }, null, 2)}\n`);
  return { script, config, blocks: chosen, theme: theme?.slug ?? null };
}

/**
 * Renders the greeting by running the very script the shell will run, rather than
 * drawing an imitation of it in JavaScript. A preview that cannot diverge from
 * what the reader will see is worth a subprocess.
 */
export function renderGreeting({ blocks = DEFAULT_BLOCKS, theme = null, run = execFileSync, cwd = process.cwd() } = {}) {
  // The same body the installed script runs, without the guards a preview has
  // already answered: composed from the same function rather than cut out of the
  // generated file with a regular expression that the file could outgrow.
  const source = `(\n${greetingBody(blocks, theme)}\n)`;
  return run("/bin/sh", ["-c", source], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}


/**
 * Which startup file to add the one line to. Only the shells whose startup files
 * read POSIX are offered: the greeting is POSIX shell, and fish would need a
 * translation rather than a copy, so it is refused by name instead of being
 * handed something that cannot run.
 */
/**
 * Rewrites an installed greeting so its signature is the theme now applied.
 *
 * Colours never need this — they are ANSI indices and follow the terminal — but the
 * signature is drawn per theme, and a greeting still saluting the theme before last
 * is worse than none. Returns null when no greeting is installed, and reports
 * whether the rewrite could have changed anything: a block set with no signature in
 * it regenerates byte for byte, so claiming it was re-signed would be a claim about
 * nothing.
 */
export function resignGreeting(theme, env = process.env) {
  const installed = readGreetingConfig(env);
  if (!installed) return null;
  const signs = (installed.blocks || []).includes("signature");
  return { ...writeGreetingScript({ blocks: installed.blocks, theme, env }), signs };
}

export function shellProfile(env = process.env) {
  const shell = path.basename(env.SHELL || "");
  const home = env.HOME || "";
  if (shell === "zsh") return { shell, file: path.join(home, ".zshrc") };
  if (shell === "bash") return { shell, file: path.join(home, ".bashrc") };
  if (shell === "fish") {
    throw new Error("The greeting is POSIX shell, and fish reads a different language. Nothing was written — run \"termdeck greeting\" to see it, and add the equivalent to config.fish by hand.");
  }
  throw new Error(`Termdeck does not know where ${shell || "this shell"} reads its startup file. Nothing was written — run "termdeck greeting" to see it, and source the script from your own startup file.`);
}

/**
 * Writes the script and adds the single line that sources it, inside a marked
 * block with a backup taken first — the same arrangement every other file
 * Termdeck edits gets.
 *
 * The line is guarded by a file test, so a startup file carried to a machine
 * without Termdeck does nothing there instead of failing on every new shell.
 */
export function installGreeting({ blocks = DEFAULT_BLOCKS, theme = null, env = process.env } = {}) {
  const profile = shellProfile(env);
  const written = writeGreetingScript({ blocks, theme, env });

  const existing = fs.existsSync(profile.file) ? fs.readFileSync(profile.file, "utf8") : "";
  const backupFile = removeManagedBlock(existing).trim() === "" ? null : takeBackup(profile.file);
  const block = [
    START_MARKER,
    `[ -f "${written.script}" ] && . "${written.script}"`,
    END_MARKER,
  ].join("\n");

  fs.mkdirSync(path.dirname(profile.file), { recursive: true });
  fs.writeFileSync(profile.file, replaceManagedBlock(existing, block));

  return { ...written, shell: profile.shell, profile: profile.file, backupFile, createdProfile: existing === "" };
}

export function uninstallGreeting({ env = process.env } = {}) {
  const { script, config } = greetingPaths(env);
  const removed = [];
  for (const file of [script, config]) {
    if (fs.existsSync(file)) {
      fs.rmSync(file, { force: true });
      removed.push(file);
    }
  }

  let profile = null;
  // A startup file is the reader's, so an unknown shell is no reason to fail a
  // removal: the generated script is gone either way.
  try {
    const found = shellProfile(env);
    if (fs.existsSync(found.file)) {
      const content = fs.readFileSync(found.file, "utf8");
      if (content.includes(START_MARKER)) {
        const backupFile = takeBackup(found.file);
        fs.writeFileSync(found.file, removeManagedBlock(content));
        profile = { file: found.file, backupFile };
      }
    }
  } catch {
    profile = null;
  }

  return { removed, profile };
}


/**
 * Repaints the greeting's colour indices as explicit colours from a given theme.
 *
 * The greeting itself must stay indexed — that is what lets one script serve every
 * theme. But a preview inside the Control Center is showing a theme the terminal
 * is not currently wearing, and an indexed escape would render in the colours of
 * whatever theme is applied instead of the one being browsed. Translating for the
 * preview keeps both true: the script stays universal, and the preview shows the
 * selection.
 */
export function repaintForTheme(text, theme, palette) {
  const colour = (index, background) => {
    const hex = theme.palette[index];
    return background ? palette.bg(hex) : palette.fg(hex);
  };

  return text.replace(/\u001b\[([0-9;]+)m/g, (whole, codes) => {
    const translated = codes.split(";").map((code) => {
      const value = Number(code);
      if (value >= 30 && value <= 37) return colour(value - 30, false);
      if (value >= 90 && value <= 97) return colour(value - 90 + 8, false);
      if (value >= 40 && value <= 47) return colour(value - 40, true);
      if (value >= 100 && value <= 107) return colour(value - 100 + 8, true);
      if (value === 0) return `${palette.reset}${palette.bg(theme.background)}${palette.fg(theme.foreground)}`;
      if (value === 1) return palette.bold;
      return null;
    });
    // An escape Termdeck did not write is left exactly as it was found.
    return translated.some((piece) => piece === null) ? whole : translated.join("");
  });
}
