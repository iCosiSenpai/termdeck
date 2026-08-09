import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { loadThemes } from "../src/catalog.js";
import { START_MARKER } from "../src/ghostty.js";
import {
  DEFAULT_BLOCKS,
  GREETING_BLOCKS,
  GREETING_BLOCK_NAMES,
  greetingScript,
  installGreeting,
  readGreetingConfig,
  renderGreeting,
  resolveBlocks,
  shellProfile,
  THEME_SIGNATURES,
  uninstallGreeting,
} from "../src/greeting.js";

function sandbox(shell = "/bin/zsh") {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "termdeck-greeting-"));
  return {
    root,
    env: { HOME: root, SHELL: shell, TERMDECK_HOME: path.join(root, ".config", "termdeck") },
    remove: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

test("the greeting is painted in ANSI indices, never in hex", () => {
  // This is what makes one greeting serve every theme: indices 0-15 are exactly
  // what a theme repaints, so changing theme regenerates nothing. A hex colour
  // here would freeze the greeting to whichever theme was active when it was
  // written, and would need a file per theme.
  const script = greetingScript(GREETING_BLOCK_NAMES);
  assert.equal(/#[0-9a-fA-F]{6}/.test(script), false, "a hex colour would tie the greeting to one theme");
  assert.equal(/\\033\[38;2;/.test(script), false, "and so would a truecolour escape");

  for (const sequence of script.matchAll(/\\033\[([0-9;]+)m/g)) {
    for (const code of sequence[1].split(";")) {
      const value = Number(code);
      const isReset = value === 0 || value === 1;
      const isIndexedForeground = value >= 30 && value <= 37;
      const isIndexedBackground = value >= 40 && value <= 47;
      const isBrightForeground = value >= 90 && value <= 97;
      const isBrightBackground = value >= 100 && value <= 107;
      assert.ok(
        isReset || isIndexedForeground || isIndexedBackground || isBrightForeground || isBrightBackground,
        `${value} is outside the sixteen colours a theme owns`,
      );
    }
  }
});

test("a shell that is not interactive, or not a terminal, is left in silence", () => {
  const { root, remove } = sandbox();
  const file = path.join(root, "greeting.sh");
  fs.writeFileSync(file, greetingScript());

  // Guarded on both counts: piping the output of an interactive shell must not
  // put a banner into the pipe, and a script that sources this must print nothing.
  const piped = execFileSync("/bin/sh", ["-c", `. ${file}`], { encoding: "utf8" });
  assert.equal(piped, "", "sourced by a non-interactive shell with a redirected stdout");
  assert.match(greetingScript(), /if \[ -t 1 \]; then/);
  assert.match(greetingScript(), /case "\$-" in/);

  // And it must succeed while printing nothing. A short-circuited && left its own
  // failure as the exit status, so a new shell began with $? set to 1 and a prompt
  // that reports the last status showed an error that never happened.
  const status = execFileSync("/bin/sh", ["-c", `. ${file} >/dev/null 2>&1; echo $?`], { encoding: "utf8" });
  assert.equal(status.trim(), "0", "printing nothing is not a failure");
  remove();
});

test("sourcing the greeting leaves nothing behind in the shell", () => {
  const { root, remove } = sandbox();
  const file = path.join(root, "greeting.sh");
  fs.writeFileSync(file, greetingScript(GREETING_BLOCK_NAMES));

  // The body is a subshell, so no variable it sets can reach the reader's shell.
  const leaked = execFileSync("/bin/sh", ["-c", `. ${file} >/dev/null 2>&1; set | grep -c '^_td_' || true`], { encoding: "utf8" });
  assert.equal(leaked.trim(), "0");
  assert.match(greetingScript(), /^ {6}\($/m, "the body is parenthesised");
  remove();
});

test("blocks are chosen by name, kept in reading order, and refused when unknown", () => {
  assert.deepEqual(resolveBlocks(["clock", "signature"]), ["signature", "clock"], "the greeting reads the same however the blocks were listed");
  assert.deepEqual(resolveBlocks([]), DEFAULT_BLOCKS, "an empty choice is the default one");
  assert.deepEqual(resolveBlocks(null), DEFAULT_BLOCKS);
  assert.throws(() => resolveBlocks(["mark", "banana"]), /Unknown greeting block "banana"\. Choose: signature, mark, palette, system, git, clock\./);

  assert.equal(DEFAULT_BLOCKS.includes("git"), false, "git costs a subprocess in every directory, so it is opt-in");
  for (const name of GREETING_BLOCK_NAMES) {
    assert.ok(GREETING_BLOCKS[name].label, `${name} has no label to choose it by`);
    assert.ok(GREETING_BLOCKS[name].detail, `${name} does not say what it costs or shows`);
    assert.ok(["art", "info"].includes(GREETING_BLOCKS[name].group), `${name} belongs to no group`);
  }
});

test("one blank line separates groups, not every block", () => {
  const together = renderGreeting({ blocks: ["system", "clock"] });
  const lines = together.split("\n").slice(1, -2);
  assert.equal(lines.filter((line) => line.trim() === "").length, 0, "two information rows belong together");

  const apart = renderGreeting({ blocks: ["mark", "system"] });
  assert.ok(apart.includes("\n\n"), "art gets room around it");
});

test("the preview runs the script the shell will run", () => {
  // Not a drawing of it: the same source, with only the guards lifted, so a
  // preview cannot promise something a new terminal will not show.
  let asked = null;
  renderGreeting({
    blocks: ["mark"],
    run: (command, args) => {
      asked = { command, source: args[1] };
      return "";
    },
  });
  assert.equal(asked.command, "/bin/sh");
  assert.ok(asked.source.includes(GREETING_BLOCKS.mark.shell), "the block's own shell, verbatim");
  assert.equal(asked.source.includes("[ -t 1 ]"), false, "with the guards lifted, since a preview has asked to see it");
});

test("installing adds one line to the startup file and keeps what was there", () => {
  const { root, env, remove } = sandbox();
  const rc = path.join(root, ".zshrc");
  fs.writeFileSync(rc, "# mine\nalias ll=\"ls -la\"\n");

  const result = installGreeting({ blocks: ["mark", "clock"], env });
  assert.equal(result.shell, "zsh");
  assert.equal(result.profile, rc);
  assert.ok(fs.existsSync(result.script));
  assert.deepEqual(readGreetingConfig(env), { blocks: ["mark", "clock"], theme: null }, "the choice is recorded, so it can be regenerated");

  const written = fs.readFileSync(rc, "utf8");
  assert.match(written, /# mine/, "what the reader wrote is kept");
  assert.match(written, /alias ll="ls -la"/);
  assert.ok(written.includes(START_MARKER), "inside a marked block");
  assert.match(written, new RegExp(`\\[ -f "${result.script}" \\] && \\. "${result.script}"`), "guarded, so a startup file carried elsewhere does nothing");
  assert.ok(result.backupFile && fs.existsSync(result.backupFile), "with a backup taken first");

  // Installing again replaces the block instead of stacking a second source line.
  installGreeting({ blocks: ["palette"], env });
  const again = fs.readFileSync(rc, "utf8");
  assert.equal(again.match(/^\[ -f /gm).length, 1, "one line, not one per install");
  assert.deepEqual(readGreetingConfig(env), { blocks: ["palette"], theme: null });
  remove();
});

test("uninstalling takes back the script, the record, and the line", () => {
  const { root, env, remove } = sandbox();
  const rc = path.join(root, ".zshrc");
  fs.writeFileSync(rc, "export EDITOR=vim\n");
  const installed = installGreeting({ env });

  const taken = uninstallGreeting({ env });
  assert.deepEqual(taken.removed.sort(), [installed.config, installed.script].sort());
  assert.equal(fs.existsSync(installed.script), false);
  assert.equal(taken.profile.file, rc);
  assert.equal(fs.readFileSync(rc, "utf8"), "export EDITOR=vim\n", "restored to exactly what it was");
  assert.ok(fs.existsSync(taken.profile.backupFile));

  assert.deepEqual(uninstallGreeting({ env }).removed, [], "and asking twice is not an error");
  remove();
});

test("a shell whose startup file speaks another language is refused by name", () => {
  const { env, remove } = sandbox("/opt/homebrew/bin/fish");
  assert.throws(() => shellProfile(env), /fish reads a different language[\s\S]*config\.fish by hand/);
  assert.throws(() => installGreeting({ env }), /fish reads a different language/);

  const unknown = sandbox("/usr/bin/ksh");
  assert.throws(() => shellProfile(unknown.env), /does not know where ksh reads its startup file/);

  // The generated script is still Termdeck's to remove, whatever the shell is.
  const { env: fishEnv, remove: removeFish } = sandbox("/opt/homebrew/bin/fish");
  assert.deepEqual(uninstallGreeting({ env: fishEnv }), { removed: [], profile: null });
  removeFish();
  unknown.remove();
  remove();
});


test("every theme signs its greeting differently", () => {
  const themes = loadThemes();
  assert.deepEqual(
    Object.keys(THEME_SIGNATURES).sort(),
    themes.map((theme) => theme.slug).sort(),
    "a theme without a signature would fall back to a generic one nobody chose",
  );

  const seen = new Map();
  for (const theme of themes) {
    const rendered = renderGreeting({ blocks: ["signature"], theme });
    assert.ok(rendered.includes(theme.name.toUpperCase()), `${theme.slug} does not name itself`);
    assert.ok(rendered.includes(THEME_SIGNATURES[theme.slug].art), `${theme.slug} does not draw its own line`);
    assert.ok(rendered.includes(THEME_SIGNATURES[theme.slug].motto), `${theme.slug} does not carry its own phrase`);

    const art = THEME_SIGNATURES[theme.slug].art;
    assert.equal(seen.has(art), false, `${theme.slug} draws the same line as ${seen.get(art)}`);
    seen.set(art, theme.slug);
  }
});

test("a signature is drawn in glyphs and indices, never in a theme's hex", () => {
  const themes = loadThemes();
  for (const theme of themes) {
    const script = greetingScript(["signature"], theme);
    // The colour still has to come from an index, or the greeting would need
    // rewriting every time the applied theme changed rather than only when the
    // signature does.
    assert.equal(script.includes(theme.cursor), false, `${theme.slug} baked its accent into the script`);
    assert.equal(/#[0-9a-fA-F]{6}/.test(script), false, `${theme.slug} baked a hex colour in`);
    assert.match(script, /\\033\[9[0-7]m/, "and it paints with a bright ANSI index");

    // Box drawing, block elements, and geometric shapes only — U+2500 to U+25FF.
    // A signature that needs a font nobody has is a row of replacement characters.
    for (const glyph of THEME_SIGNATURES[theme.slug].art) {
      const code = glyph.codePointAt(0);
      assert.ok(code >= 0x2500 && code <= 0x25ff, `${theme.slug} draws with U+${code.toString(16).toUpperCase()}, outside what a terminal font carries`);
    }
  }
});

test("a theme with no signature of its own still gets one", () => {
  const rendered = renderGreeting({ blocks: ["signature"], theme: { slug: "not-in-the-deck", name: "Somewhere Else" } });
  assert.match(rendered, /SOMEWHERE ELSE/, "it is named");
  assert.match(rendered, /a terminal worth looking at/, "and given the fallback phrase");

  // And with no theme at all it neither throws nor prints an empty line.
  assert.match(renderGreeting({ blocks: ["signature"] }), /TERMDECK/);
});


test("a theme name with an apostrophe still leaves a script a shell can source", () => {
  // The signature is the one block that interpolates anything, and a greeting.sh
  // that no shell can parse is sourced by every new interactive shell.
  const theme = { slug: "not-in-the-deck", name: "Kuro's Rover" };
  const { root, remove } = sandbox();
  const file = path.join(root, "greeting.sh");
  fs.writeFileSync(file, greetingScript(["signature"], theme));

  // sh -n parses without running: the check that matters here.
  execFileSync("/bin/sh", ["-n", file]);
  assert.match(renderGreeting({ blocks: ["signature"], theme }), /KURO'S ROVER/, "and the name survives whole");
  remove();
});
