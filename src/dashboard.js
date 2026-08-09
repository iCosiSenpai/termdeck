import readline from "node:readline";
import { loadThemes, packageMetadata, pickRandomTheme } from "./catalog.js";
import { defaultOutput, targets } from "./exporters.js";
import { writeThemeExport } from "./export-package.js";
import { applyGhostty, detectGhostty, readState, reloadGhostty, resolvePaths, validateGhosttyConfig } from "./ghostty.js";
import { artworkOpacity, getProfile, profiles } from "./profiles.js";
import { dismissUpdate } from "./updates.js";
import { createPalette, blend, crop, detectDepth, displayWidth, pad, stripAnsi } from "./ui/ansi.js";
import { composeRow, windowList } from "./ui/layout.js";
import { sessionGroups } from "./ui/session.js";
import { readGreetingConfig, renderGreeting, repaintForTheme, resignGreeting } from "./greeting.js";
import { createScreen } from "./ui/screen.js";

/**
 * Every binding, declared once. The footer renders the entries that carry a
 * `hint`; the keyboard guide renders the entries that carry a `guide`. Adding a
 * key in one place keeps both surfaces in agreement.
 *
 * The footer leads with the action, keeps navigation next, and leaves the power
 * keys to the guide on narrow terminals, so it never becomes a wall of hints.
 */
const bindings = [
  { hint: "ENTER", label: "apply", guide: "Enter", detail: "apply the selection to Ghostty", accent: true },
  { hint: "↑↓", label: "theme", guide: "↑ / ↓ or J / K", detail: "browse themes" },
  { hint: "←→", label: "profile", guide: "← / → or H / L", detail: "change terminal profile" },
  { guide: "1–4", detail: "select a profile directly" },
  { hint: "X", label: "export", guide: "X", detail: "export the theme for every terminal" },
  { hint: "/", label: "filter", guide: "/", detail: "filter the catalog by typing", wideOnly: true },
  { hint: "R", label: "random", guide: "R", detail: "pick a random theme", wideOnly: true },
  { hint: "G", label: "greeting", guide: "G", detail: "see the greeting in this theme", wideOnly: true },
  { hint: "U", label: "update", guide: "U", detail: "review the available update", whenUpdate: true },
  { hint: "?", label: "keys", guide: "?", detail: "open or close this guide" },
  { hint: "Q", label: "quit", guide: "Q / Esc", detail: "close the control center" },
];

/** While filtering, letters belong to the query, so the deck advertises less. */
const filterBindings = [
  { hint: "TYPE", label: "to filter" },
  { hint: "↑↓", label: "theme" },
  { hint: "←→", label: "profile" },
  { hint: "ENTER", label: "apply", accent: true },
  { hint: "ESC", label: "clear" },
];

/** Matches a query against everything a person might remember about a theme. */
export function filterThemes(themes, query) {
  const needle = String(query || "").trim().toLowerCase();
  if (!needle) return themes;
  return themes.filter((theme) => `${theme.name} ${theme.slug} ${theme.description} ${theme.category}`.toLowerCase().includes(needle));
}

/**
 * One row. The deck's own name in four rows of block art was the largest thing on
 * screen and the least useful: a reader who opened Termdeck knows what they
 * opened. What they do not know is what is currently applied, so that goes here.
 */
function header(palette, width, { active, ghostty }) {
  const { bold, dim, reset, white } = palette;
  const left = `${bold}${white}TERMDECK${reset}${dim}  v${packageMetadata.version}${reset}`;
  const right = active?.theme
    ? `${palette.mint}●${reset} ${dim}applied${reset}  ${white}${active.theme} · ${active.profile || "cozy"}${reset}`
    : ghostty
      ? `${dim}nothing applied${reset}`
      : `${dim}Ghostty not installed${reset}`;

  // One arithmetic for both cases, because two of them disagreed by a column and
  // the right edge landed in a different place depending on whether a theme was
  // applied. A segment of w columns ends on the last one when it starts at
  // width - w + 1.
  return composeRow(width, [
    { column: 1, value: left },
    { column: Math.max(1, width - displayWidth(stripAnsi(right)) + 1), value: right },
  ]);
}

/** What each profile actually sets, in the units the reader will see. */
function profileValues(profile, theme) {
  const options = profile.options;
  const blur = options["background-blur"];
  const shape = { block: "█", bar: "▏", underline: "▁", block_hollow: "▯" }[options["cursor-style"]] || "█";
  return {
    opacity: `${Math.round(Number(options["background-opacity"]) * 100)}%`,
    blur: blur === "false" || blur === false ? "—" : String(blur),
    padding: `${options["window-padding-x"]}×${options["window-padding-y"]}`,
    window: `${options["window-width"]}×${options["window-height"]}`,
    // Drawn rather than named, and marked when it blinks: the shape is the whole
    // difference, and it was the one difference the comparison did not carry.
    cursor: String(options["cursor-style-blink"]) === "true" ? `${shape}∿` : shape,
    // The loudest difference between the four, and the one they used to share: a
    // profile scales the theme's own wallpaper opacity, so glass shows the artwork
    // and presentation shows none of it.
    artwork: theme ? `${Math.round(artworkOpacity(theme, profile) * 100)}%` : "—",
  };
}

/**
 * The four profiles side by side, as a comparison rather than four labels that
 * look alike.
 *
 * A row reading "1 COZY 2 FOCUS 3 GLASS 4 PRESENTATION" tells a reader the names
 * of things they already know the names of, and nothing about how they differ —
 * which is the only question the selector exists to answer. This answers it once,
 * permanently, with the selected column standing out from the other three.
 */
function profileMatrix({ palette, profileIndex, width, compact, theme }) {
  const { bold, dim, muted, reset } = palette;
  const names = Object.keys(profiles);
  const selected = names[profileIndex];

  if (compact) {
    const values = profileValues(profiles[selected], theme);
    // Ordered by how much each one tells a reader about what they are about to see.
    const parts = [
      `${values.artwork} artwork`,
      `${values.opacity} opaque`,
      values.blur === "—" ? "no blur" : `blur ${values.blur}`,
      `${values.padding} pad`,
      `${values.window} window`,
      `${values.cursor} cursor`,
    ];
    // Whole facts are dropped from the end until the line fits, rather than one
    // being cut through the middle: "blur 2…" says less than not mentioning blur.
    const room = Math.max(10, width - selected.length - 4);
    const shown = [...parts];
    while (shown.length > 1 && displayWidth(shown.join(" · ")) > room) shown.pop();
    return [`${bold}${palette.mint}${selected.toUpperCase()}${reset}${dim}  ${crop(shown.join(" · "), room)}${reset}`];
  }

  const columns = [
    { head: "artwork", pick: (values) => values.artwork },
    { head: "opacity", pick: (values) => values.opacity },
    { head: "blur", pick: (values) => values.blur },
    { head: "padding", pick: (values) => values.padding },
    { head: "window", pick: (values) => values.window },
    { head: "cursor", pick: (values) => values.cursor },
  ];
  const nameWidth = Math.max(...names.map((name, index) => displayWidth(`${index + 1} ${name}`))) + 2;
  const columnWidth = Math.max(8, Math.floor((width - nameWidth - 2) / columns.length));
  const right = (value, style) => " ".repeat(Math.max(0, columnWidth - displayWidth(value))) + style + value + reset;

  return [
    `${muted}${pad("PROFILE", nameWidth + 2)}${columns.map((column) => right(column.head, muted)).join("")}${reset}`,
    ...names.map((name, index) => {
      const isSelected = name === selected;
      const values = profileValues(profiles[name], theme);
      const style = isSelected ? `${bold}${palette.mint}` : dim;
      // The label is assembled before it is styled, so the row reads as one
      // string with the escapes outside it — a terminal with no colour still
      // shows which profile is selected.
      const label = `${isSelected ? "▸" : " "} ${pad(`${index + 1} ${name}`, nameWidth)}`;
      return `${style}${label}${reset}${columns.map((column) => right(column.pick(values), style)).join("")}`;
    }),
  ];
}

function keyHints(palette, list, compact, hasUpdate = false) {
  const { bold, mint, muted, reset, white } = palette;
  const hints = list
    .filter((binding) => binding.hint && !(compact && binding.wideOnly) && !(binding.whenUpdate && !hasUpdate))
    .map((binding) => `${binding.accent ? mint : white}${bold}${binding.hint}${reset}${muted} ${binding.label}`);
  return `${hints.join("  ")}${reset}`;
}

/**
 * Three colours per theme, chosen because they are the ones that actually differ
 * across the catalog: the accent, then its green and magenta. The bright grey and
 * red slots look alike in every theme and told the reader nothing.
 */
function signature(theme, palette, narrow) {
  const cells = narrow ? [2, 2] : [3, 2, 2];
  return [theme.cursor, theme.palette[10], theme.palette[13]]
    .slice(0, cells.length)
    .map((color, index) => palette.swatch(color, cells[index]))
    .join("");
}

/** Columns `signature` occupies, so the name beside it can claim the rest. */
const signatureWidth = (narrow) => (narrow ? 4 : 7);

/**
 * The theme catalog, windowed to the rows it was given so it can never grow into
 * the footer as the deck gains themes. Each row is tinted by the theme it names,
 * and the selection is a chip painted in that theme's own background and accent,
 * so the list reads as a set of samples rather than a column of labels. While
 * filtering, the query and its match count sit directly above the results.
 */
function catalogPanel({ themes, themeIndex, active, palette, width, height, narrow, filter, filtering }) {
  const { bold, cyan, dim, gold, invert, mint, muted, reset, white } = palette;
  const query = filtering
    ? [`${cyan}/${white}${bold}${crop(filter, Math.max(4, width - 14))}${invert} ${reset}${dim}  ${themes.length} match${themes.length === 1 ? "" : "es"}${reset}`]
    : [];
  if (themes.length === 0) return [...query, `${gold}No theme matches${reset}`];
  const entries = [];
  for (const category of ["core", "special"]) {
    const members = themes.filter((item) => item.category === category);
    if (members.length === 0) continue;
    entries.push({ kind: "category", category });
    for (const theme of members) entries.push({ kind: "theme", theme, index: themes.indexOf(theme) });
  }

  const selected = entries.findIndex((entry) => entry.kind === "theme" && entry.index === themeIndex);
  const view = windowList(entries.length, Math.max(0, selected), height - query.length);
  const nameWidth = Math.max(6, width - 4 - signatureWidth(narrow));

  const rows = entries.slice(view.start, view.end).map((entry) => {
    if (entry.kind === "category") {
      const special = entry.category === "special";
      return `${special ? gold : muted}${bold}${special ? "◆ SPECIAL EDITIONS" : "CORE COLLECTION"}${reset}`;
    }
    const { theme } = entry;
    const current = entry.index === themeIndex;
    const activeMark = theme.slug === active?.theme ? `${mint}●${reset}` : " ";
    const marker = current ? `${cyan}▶${reset}` : " ";
    const label = pad(` ${theme.name}`, nameWidth);
    const name = current
      ? `${palette.colored ? `${palette.bg(theme.background)}${palette.fg(theme.cursor)}` : invert}${bold}${label}${reset}`
      : `${palette.colored ? palette.fg(theme.cursor) : muted}${label}${reset}`;
    return `${marker} ${activeMark} ${signature(theme, palette, narrow)}${name}`;
  });

  if (view.scrolls) {
    const hidden = [view.start > 0 ? `▴ ${view.start} above` : null, entries.length - view.end > 0 ? `▾ ${entries.length - view.end} below` : null];
    rows.push(`${dim}${hidden.filter(Boolean).join(" · ")}${reset}`);
  }
  return [...query, ...rows];
}

/** The window chrome and spacing a profile asks for, translated to a mock's scale. */
function profileChrome(profile, rows) {
  const options = profile.options;
  return {
    padX: Math.min(4, Math.max(1, Math.round(Number(options["window-padding-x"]) / 6))),
    padY: rows >= 11 ? (Number(options["window-padding-y"]) >= 18 ? 2 : 1) : 0,
    cursor: { block: "█", bar: "▏", underline: "▁", block_hollow: "▯" }[options["cursor-style"]] || "█",
    titlebar: rows >= 9 && options["macos-titlebar-style"] !== "hidden",
    tabs: options["macos-titlebar-style"] === "tabs",
  };
}

/**
 * A miniature terminal window painted in the theme's own colours and shaped by
 * the selected profile: the indent is its padding, the block is its cursor style,
 * and the title bar appears as a tab strip, as bare window buttons, or not at all,
 * exactly as the profile asks. Changing either selection changes this window, so
 * neither is judged from a description alone.
 *
 * Inside it runs a session rather than a list of the theme's own hex values. A
 * palette is judged by watching it work, and the numbers were already written
 * twice elsewhere on the screen.
 *
 * Opacity and blur are stated rather than faked: a terminal cannot be translucent
 * inside another terminal.
 */
function stageWindow({ theme, palette, profile, width, rows, blink = true }) {
  const chrome = profileChrome(profile, rows);
  const background = palette.bg(theme.background);
  const border = palette.fg(theme.palette[8]);
  const inner = Math.max(4, width - 4);
  const indent = " ".repeat(Math.min(chrome.padX, Math.max(0, inner - 8)));
  const raw = (value) => `${background}${border}│ ${pad(value, inner)}${border} │${palette.reset}`;

  const groups = sessionGroups({ theme, palette, cursor: chrome.cursor, showCursor: blink });

  // A tab bar is a surface of its own, so it sits a shade above the pane; a
  // transparent title bar keeps the pane's own colour behind its buttons.
  const barBackground = chrome.tabs ? palette.bg(blend(theme.background, theme.foreground, 0.1)) : background;
  const tab = chrome.tabs ? `${border}   ▏${palette.fg(theme.foreground)} ${theme.slug} ${border}▏` : "";
  const titleBar = chrome.titlebar
    ? [`${barBackground}${border}│ ${pad(`${palette.fg(theme.palette[1])}●${palette.fg(theme.palette[3])} ●${palette.fg(theme.palette[2])} ●${tab}`, inner)}${border} │${palette.reset}`]
    : [];
  const spacing = new Array(chrome.padY).fill(raw(""));
  const available = Math.max(0, rows - 2 - titleBar.length - spacing.length * 2);

  // Whole groups are admitted in rank order, and one too tall to fit is skipped
  // rather than ending the search — a later, shorter group can still use the space.
  // The survivors go back into the order they were written. A command whose output
  // had to be dropped is not shown at all.
  const ordered = groups.map((group, index) => ({ ...group, index })).sort((left, right) => left.rank - right.rank || left.index - right.index);
  const kept = [];
  let used = 0;
  for (const group of ordered) {
    if (used + group.lines.length > available) continue;
    kept.push(group);
    used += group.lines.length;
  }
  const body = kept
    .sort((left, right) => left.index - right.index)
    .flatMap((group) => group.lines)
    .map((value) => raw(`${indent}${value}`));
  while (body.length < available) body.push(raw(""));

  return [
    `${background}${border}╭${"─".repeat(Math.max(0, width - 2))}╮${palette.reset}`,
    ...titleBar,
    ...spacing,
    ...body,
    ...spacing,
    `${background}${border}╰${"─".repeat(Math.max(0, width - 2))}╯${palette.reset}`,
  ];
}

function swatchRows(theme, palette, compact) {
  const cell = compact ? 3 : 5;
  return [
    theme.palette.slice(0, 8).map((color) => palette.swatch(color, cell)).join(" "),
    theme.palette.slice(8).map((color) => palette.swatch(color, cell)).join(" "),
    `${palette.dim}BACKGROUND${palette.reset} ${palette.swatch(theme.background, 8)}  ${palette.dim}TEXT${palette.reset} ${palette.swatch(theme.foreground, 8)}  ${palette.dim}CURSOR${palette.reset} ${palette.swatch(theme.cursor, 8)}`,
  ];
}

/**
 * Shows the live window when the terminal can render it and the pane has room,
 * and falls back to plain swatches otherwise.
 */
/**
 * A theme part of the way between two themes, so moving through the catalog reads
 * as one surface changing colour rather than a screen being replaced. Every colour
 * a theme carries is mixed, so nothing on the stage lags behind the rest.
 *
 * At `amount` 0 this is `from`; at 1 it is `to`.
 */
export function blendThemes(from, to, amount) {
  if (!to || !from || from === to || amount >= 1) return to ?? null;
  const mix = (one, two) => blend(one, two, amount);
  return {
    ...to,
    background: mix(from.background, to.background),
    foreground: mix(from.foreground, to.foreground),
    cursor: mix(from.cursor, to.cursor),
    selectionBackground: mix(from.selectionBackground, to.selectionBackground),
    selectionForeground: mix(from.selectionForeground || from.foreground, to.selectionForeground || to.foreground),
    palette: to.palette.map((colour, index) => mix(from.palette[index], colour)),
  };
}

/**
 * A path narrowed from the middle. Cropping the end hides the filename, which is
 * the part a reader most needs to recognise before Enter rewrites it.
 */
function narrowPath(value, limit) {
  if (displayWidth(value) <= limit) return value;
  const parts = String(value).split("/");
  const tail = [];
  // Keep whole segments from the end, so what is shown is a real path fragment.
  for (let index = parts.length - 1; index > 0; index -= 1) {
    const candidate = ["…", ...tail, parts[index]].join("/");
    if (displayWidth(candidate) > limit) break;
    tail.unshift(parts[index]);
  }
  const narrowed = ["…", ...tail].join("/");
  return displayWidth(narrowed) <= limit ? narrowed : crop(value, limit);
}

/**
 * The right half of the deck, in reading order: what this theme is, what it looks
 * like, and how the four profiles differ.
 *
 * Each thing appears once. The slug used to be printed four times over — in the
 * window title, in its tab, in a command line, and again as `theme = slug` — and
 * the hex values were listed in the one place a reader could already see the
 * colours themselves.
 */
function stagePanel({ theme, palette, profile, profileIndex, width, height, compact, destination, ghostty = true, blink = true }) {
  const { bold, dim, gold, muted, reset } = palette;

  const title = [
    `${bold}${palette.fg(theme.cursor)}${crop(theme.name.toUpperCase(), width - 9)}${reset}  ${dim}v${theme.version}${reset}`,
    `${muted}${crop(theme.description, width)}${reset}`,
  ];
  if (theme.category === "special") {
    const holder = theme.provenance?.rightsHolder;
    title.push(`${gold}◆ SPECIAL EDITION${reset}${holder ? `  ${dim}${crop(`© ${holder}`, Math.max(8, width - 20))}${reset}` : ""}`);
  }

  const matrix = profileMatrix({ palette, profileIndex, width, compact, theme });
  const footer = [];
  if (destination) {
    footer.push(ghostty
      ? `${dim}ENTER writes ${narrowPath(destination, Math.max(12, width - 13))}${reset}`
      : `${gold}ENTER writes ${narrowPath(destination, Math.max(12, width - 39))}${reset}${dim} — unread without Ghostty${reset}`);
  }

  // The window takes whatever the title, the comparison, and the footer leave,
  // with a blank row between each block. Five rows is the smallest window worth
  // drawing — two borders and a prompt with one command under it — and below that
  // the named swatches say more than a frame around nothing.
  const spent = title.length + matrix.length + footer.length + 3;
  const budget = Math.max(0, height - spent);

  let stage = [];
  if (palette.depth >= 8 && width >= 30 && budget >= 5) stage = stageWindow({ theme, palette, profile, width: Math.min(width, 76), rows: Math.min(17, budget), blink });
  else if (budget >= 3) stage = swatchRows(theme, palette, compact);

  // Blocks stay together and any slack falls at the bottom. Pushing the comparison
  // to the last row held its position steady but opened a band of empty rows above
  // it on a short terminal, which reads as something failing to load.
  const rows = [...title, "", ...stage, "", ...matrix];
  if (footer.length > 0) rows.push("", ...footer);
  return rows;
}

function helpPanel(palette, width) {
  const { bold, cyan, dim, muted, panel, reset, white } = palette;
  const guides = bindings.filter((binding) => binding.guide);
  const keyWidth = Math.max(...guides.map((binding) => displayWidth(binding.guide)));
  const inner = Math.min(60, Math.max(32, width - 10));
  const edge = (left, right) => `${panel}${muted}${left}${"─".repeat(inner)}${right}${reset}`;
  const body = (value, style = white) => `${panel}${muted}│${style}${pad(value, inner)}${muted}│${reset}`;
  return [
    edge("╭", "╮"),
    body(" TERMDECK KEYS", `${cyan}${bold}`),
    body(""),
    ...guides.map((binding) => body(` ${pad(binding.guide, keyWidth)}   ${binding.detail}`)),
    body(""),
    body(" Press ? to return", dim),
    edge("╰", "╯"),
  ];
}

/**
 * The startup greeting, framed and shown in the colours of the theme being
 * browsed rather than the one the terminal is wearing.
 */
function greetingPanel(palette, width, theme, raw) {
  const { bold, dim, muted, reset } = palette;
  const inner = Math.min(64, Math.max(34, width - 10));
  const background = palette.bg(theme.background);
  const edge = (left, right) => `${muted}${left}${"─".repeat(inner)}${right}${reset}`;
  const body = (value, style = "") => `${muted}│${background}${style}${pad(crop(value, inner), inner)}${reset}${muted}│${reset}`;
  // Indexed escapes would render in the colours of the theme the terminal is
  // wearing, not the one being browsed. Repainting is what makes this a preview.
  const lines = repaintForTheme(raw, theme, palette).split("\n");
  const painted = (lines.length > 0 ? lines : ["(nothing to show)"]).map((line) => body(line));
  return [
    edge("╭", "╮"),
    body(` A NEW TERMINAL IN ${theme.name.toUpperCase()}`, `${bold}${palette.fg(theme.cursor)}`),
    ...painted,
    body(" Press G to return", dim),
    edge("╰", "╯"),
  ];
}

/**
 * Wraps a command across panel lines so a confirmation never hides what runs.
 * A token longer than the panel — a release URL — is split rather than cropped.
 */
function wrapText(value, limit) {
  const lines = [];
  let line = "";
  const flush = () => {
    if (line) lines.push(line);
    line = "";
  };
  for (const word of String(value).split(" ")) {
    let remaining = word;
    if (line && displayWidth(`${line} ${remaining}`) > limit) flush();
    while (displayWidth(remaining) > limit) {
      flush();
      lines.push(remaining.slice(0, limit));
      remaining = remaining.slice(limit);
    }
    line = line ? `${line} ${remaining}` : remaining;
  }
  flush();
  return lines;
}

/**
 * The update alert. It states every version it would change, spells out the
 * exact command it would run, and waits: nothing is installed or re-applied
 * until this panel is answered with Y.
 */
function updatePanel(palette, width, updates) {
  const { bold, dim, gold, mint, muted, panel, reset, white } = palette;
  const inner = Math.min(76, Math.max(36, width - 10));
  const edge = (left, right) => `${panel}${muted}${left}${"─".repeat(inner)}${right}${reset}`;
  const body = (value, style = white) => `${panel}${muted}│${style}${pad(value, inner)}${muted}│${reset}`;
  const rows = [edge("╭", "╮"), body(" ◆ UPDATE AVAILABLE", `${gold}${bold}`), body("")];

  if (updates.app?.available) {
    rows.push(body(` Termdeck ${updates.app.current} → ${updates.app.latest}`, `${white}${bold}`));
    rows.push(body(`   installed with ${updates.installation.label}`, dim));
  }
  for (const theme of updates.themes) {
    rows.push(body(` ${theme.name} ${theme.from} → ${theme.to}`, `${mint}${bold}`));
    rows.push(body(`   re-applies the theme to Ghostty with the ${theme.profile} profile`, dim));
  }

  const command = updates.plan?.display || (updates.app?.available ? updates.installation.manual : null);
  if (command) {
    rows.push(body(""));
    rows.push(body(updates.plan ? " Runs:" : " Update it yourself with:", muted));
    for (const line of wrapText(command, inner - 2)) rows.push(body(`  ${line}`, dim));
  }

  rows.push(body(""));
  rows.push(body(` ${updates.plan || updates.themes.length > 0 ? "Y  update now" : "Y  continue"}      N  later`, `${gold}${bold}`));
  rows.push(edge("╰", "╯"));
  return rows;
}

/**
 * One transient line. It reports the last action when there is one, and otherwise
 * answers the only question the rest of the deck cannot: what is actually applied
 * to Ghostty right now.
 */
function statusLine({ theme, active, message, ghostty = true, palette }) {
  const { cyan, dim, gold, mint, reset } = palette;
  if (message) {
    const tone = message.startsWith("✓") ? mint : message.startsWith("…") ? cyan : gold;
    return `${tone}${message}${reset}`;
  }
  if (!theme) return `${gold}Nothing matches that filter — press Esc to clear it${reset}`;
  // Nothing else on screen matters as much: without Ghostty, Enter writes a file
  // no terminal on this machine will read.
  if (!ghostty) return `${gold}Ghostty not found — press X to export these themes for the terminal you use${reset}`;
  if (!active) return `${gold}Nothing applied yet — press ENTER to apply ${theme.name}${reset}`;
  return `${dim}Applied: ${mint}${active.theme}${reset}${dim} · ${active.profile}${active.themeVersion ? ` · v${active.themeVersion}` : ""}${reset}`;
}

/**
 * Builds the whole screen as an array of rows, one per terminal line. Panels are
 * pure functions of the state, and the frame decides where they go, so a small
 * terminal drops content instead of drawing over the controls.
 */
export function buildFrame({ themes, themeIndex, profileIndex, active, message, help = false, updates = null, showingUpdate = false, greeting = null, filter = "", filtering = false, destination = null, ghostty = true, columns = 100, rows = 30, depth = 24, blink = true, stageTheme = null }) {
  const palette = createPalette(depth);
  const { dim, muted, reset } = palette;
  const width = Math.max(64, columns);
  const height = Math.max(20, rows);
  const compact = width < 88 || height < 26;
  // Horizontal decisions follow the width alone: a short but wide terminal has no
  // reason to squeeze the catalog.
  const narrow = width < 88;
  const theme = themes[themeIndex];
  const profileName = Object.keys(profiles)[profileIndex];
  const profile = profiles[profileName];

  const margin = 3;
  const gutter = 3;
  const leftWidth = narrow ? 24 : 30;
  const rightColumn = margin + leftWidth + gutter;
  const rightPanelWidth = Math.max(30, width - rightColumn - 2);

  // One row of header, one rule, one row of keys and one of status. Everything
  // between them is the body, which is where a reader is actually looking.
  const headerRow = 2;
  const ruleRow = 3;
  const bodyTop = 5;
  const keysRow = height - 2;
  const statusRow = height - 1;
  const bodyHeight = Math.max(1, keysRow - 1 - bodyTop);

  const frame = new Array(height).fill("");
  const set = (row, segments) => {
    if (row >= 1 && row <= height) frame[row - 1] = composeRow(width, segments);
  };

  const span = Math.max(20, width - 6);
  set(headerRow, [{ column: margin, value: header(palette, span, { active, ghostty }) }]);
  set(ruleRow, [{ column: margin, value: `${muted}${"─".repeat(span)}${reset}` }]);

  const catalogRows = catalogPanel({ themes, themeIndex, active, palette, width: leftWidth, height: bodyHeight, narrow, filter, filtering });
  const stageRows = theme
    ? stagePanel({ theme: stageTheme || theme, profile, profileIndex, palette, width: rightPanelWidth, height: bodyHeight, compact, destination, ghostty, blink })
    : [`${muted}Nothing to preview.${reset}`, "", `${dim}Refine the filter or press Esc to clear it.${reset}`];
  for (let index = 0; index < bodyHeight; index += 1) {
    const segments = [];
    if (catalogRows[index]) segments.push({ column: margin, value: catalogRows[index] });
    if (stageRows[index]) segments.push({ column: rightColumn, value: stageRows[index] });
    if (segments.length > 0) set(bodyTop + index, segments);
  }

  set(keysRow, [{ column: margin, value: keyHints(palette, filtering ? filterBindings : bindings, compact, Boolean(updates?.available)) }]);
  set(statusRow, [{ column: margin, value: crop(statusLine({ theme, active, message, ghostty, palette }), width - 6) }]);

  const modal = help
    ? helpPanel(palette, width)
    : showingUpdate && updates?.available
      ? updatePanel(palette, width, updates)
      : greeting
        ? greetingPanel(palette, width, theme, greeting)
        : null;
  if (modal) {
    const boxColumn = Math.max(1, Math.floor((width - displayWidth(modal[0])) / 2) + 1);
    const boxTop = Math.max(1, Math.floor((height - modal.length) / 2) + 1);
    modal.forEach((line, index) => { set(boxTop + index, [{ column: boxColumn, value: line }]); });
  }

  return { rows: frame, width, height };
}

/**
 * Writes every package it can and reports the targets that failed, so one
 * unwritable terminal cannot silently cancel the rest of the export.
 */
export function exportEverywhere(theme, profileName, cwd = process.cwd()) {
  const written = [];
  const failed = [];
  for (const target of targets) {
    try {
      written.push(writeThemeExport({ theme, target, output: defaultOutput(theme, target, cwd), profileName }));
    } catch (error) {
      failed.push({ target, message: error.message });
    }
  }
  return { written, failed };
}

/** One line naming everything the alert would change, for the status row. */
export function updateSummary(updates) {
  const parts = [];
  if (updates?.app?.available) parts.push(`Termdeck ${updates.app.latest}`);
  for (const theme of updates?.themes ?? []) parts.push(`${theme.name} ${theme.to}`);
  return parts.length > 0 ? `! Update available: ${parts.join(" · ")} — press U to review` : "";
}

/** Home-relative paths keep the destination readable inside a narrow pane. */
export function shortenPath(value, home = process.env.HOME) {
  return home && value.startsWith(`${home}/`) ? `~${value.slice(home.length)}` : value;
}

/** Exit codes a shell expects after each terminating signal. */
const SIGNAL_EXITS = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 };

/** Last-resort cleanup: if the terminal is already gone there is nothing better to do. */
function attempt(action) {
  try {
    action();
  } catch {
    // ignored on purpose
  }
}

/** Long enough to be seen as a change, short enough that a held arrow key still flies. */
const TRANSITION_MS = 180;
const FRAME_MS = 30;

export function openDashboard({ input = process.stdin, output = process.stdout, checkForUpdates = null, reload = reloadGhostty, ghostty = detectGhostty().installed, validate = ghostty ? validateGhosttyConfig : null, greet = renderGreeting, now = () => Date.now(), animate = null } = {}) {
  const themes = loadThemes();
  const names = Object.keys(profiles);
  let active = readState();
  let visible = themes;
  let themeIndex = Math.max(0, themes.findIndex((theme) => theme.slug === active?.theme));
  let profileIndex = Math.max(0, names.indexOf(active?.profile));
  let message = "";
  let showingHelp = false;
  // Rendered once and kept: the greeting runs a shell, and a repaint per keypress
  // would spawn one on every arrow key.
  const greetings = new Map();
  let showingGreeting = false;
  let filter = "";
  let filtering = false;
  let updates = null;
  let showingUpdate = false;
  let pendingUpgrade = null;

  if (!input.isTTY || !output.isTTY) throw new Error("The control center needs an interactive terminal. Use \"termdeck help\" for command mode.");
  const depth = detectDepth({ stream: output });
  const destination = shortenPath(resolvePaths().config);

  return new Promise((resolve, reject) => {
    const screen = createScreen({ output, redraw: () => draw() });

    // Animation needs real colour to mix and a real terminal to paint into. In
    // sixteen colours a blend has nothing to land on, and off a terminal there is
    // nobody watching, so both cases skip straight to the finished frame.
    const animated = animate ?? (Boolean(output.isTTY) && depth >= 8);
    let transition = null;
    let timer = null;

    /**
     * Runs only while a cross-fade is in flight and stops the moment it lands, so
     * an open deck sitting idle wakes nothing up. A blinking cursor was tried here
     * and taken out again: it meant a timer ticking for as long as the deck was
     * open, to move one character, which is not a trade a terminal should make.
     */
    function stopAnimating() {
      if (timer) clearInterval(timer);
      timer = null;
      transition = null;
    }

    function pump() {
      if (timer) return;
      timer = setInterval(() => {
        if (transition && now() - transition.startedAt >= TRANSITION_MS) transition = null;
        draw();
        if (!transition) stopAnimating();
      }, FRAME_MS);
      timer.unref?.();
    }

    /**
     * Re-signs an installed greeting for the theme just applied. A failure here is
     * reported by the caller's own message rather than undoing an apply that has
     * already been written and accepted.
     */
    function resign(theme) {
      try {
        return resignGreeting(theme);
      } catch {
        return null;
      }
    }

    /**
     * The greeting as the selected theme would sign it, rendered once per theme
     * and then kept. Rendering runs a shell; the signature is drawn per theme, so
     * one cached copy would salute the wrong theme for every other row.
     */
    function greetingFor(theme) {
      if (!theme) return null;
      if (!greetings.has(theme.slug)) {
        try {
          greetings.set(theme.slug, greet({ blocks: readGreetingConfig()?.blocks, theme }).replace(/^\n|\n$/g, ""));
        } catch (error) {
          greetings.set(theme.slug, `The greeting could not be rendered: ${error.message}`);
        }
      }
      return greetings.get(theme.slug);
    }

    // What the stage is currently showing. Comparing it in draw() means every path
    // that changes the selection gets the cross-fade, rather than each key handler
    // having to remember to ask for one.
    let shown = null;
    const signalHandlers = new Map();
    const updateCheck = new AbortController();
    let restored = false;
    let settled = false;

    /** Puts the terminal back the way we found it. Safe to call more than once. */
    function restore() {
      if (restored) return;
      restored = true;
      // The interval goes with the alternate screen. Left running, one more tick
      // would repaint the whole deck into the reader's normal buffer, because
      // closing the screen dropped the cache it compares against.
      stopAnimating();
      attempt(() => input.setRawMode(false));
      attempt(() => input.pause());
      attempt(() => screen.close());
    }

    function detach() {
      input.off("keypress", onKey);
      for (const [signal, handler] of signalHandlers) process.off(signal, handler);
      signalHandlers.clear();
      process.off("exit", restore);
      // A release feed that is still answering must not hold the process open.
      attempt(() => updateCheck.abort());
    }

    function close() {
      if (settled) return;
      settled = true;
      detach();
      restore();
      resolve(pendingUpgrade ? { update: pendingUpgrade } : undefined);
    }

    function fail(error) {
      if (settled) return;
      settled = true;
      detach();
      restore();
      reject(error);
    }

    function draw() {
      // A tick that arrives after the deck has closed has nothing left to paint on.
      if (settled) return;
      try {
        const selected = visible[themeIndex];
        if (animated && shown && selected && shown !== selected && !transition) {
          transition = { from: shown, startedAt: now() };
          pump();
        }
        shown = selected || shown;

        screen.paint(buildFrame({
          themes: visible,
          themeIndex,
          profileIndex,
          active,
          message,
          help: showingHelp,
          greeting: showingGreeting ? greetingFor(visible[themeIndex]) : null,
          updates,
          showingUpdate,
          filter,
          filtering,
          destination,
          ghostty,
          columns: output.columns,
          rows: output.rows,
          depth,
          // While a transition runs the stage shows a theme part way between the
          // one it was showing and the one now selected. The catalog and the title
          // already name the selection: only the stage is in motion.
          stageTheme: transition && visible[themeIndex]
            ? blendThemes(transition.from, visible[themeIndex], Math.min(1, (now() - transition.startedAt) / TRANSITION_MS))
            : null,
        }).rows);
      } catch (error) {
        fail(error);
      }
    }

    /** Re-applies the query, keeping the current theme selected when it survives. */
    function refilter() {
      const slug = visible[themeIndex]?.slug;
      visible = filterThemes(themes, filter);
      const kept = visible.findIndex((theme) => theme.slug === slug);
      themeIndex = kept >= 0 ? kept : 0;
    }

    /** Shows what is happening before the terminal blocks, then the outcome. */
    function runTask(pending, work) {
      message = pending;
      draw();
      message = work();
      draw();
    }

    function applySelection() {
      const theme = visible[themeIndex];
      const profileName = names[profileIndex];
      try {
        applyGhostty({ theme, profile: getProfile(profileName), profileName, font: active?.font || null, icon: Boolean(active?.icon), validate });
        active = readState();
        // The signature is drawn per theme, so applying from here has to re-sign the
        // greeting exactly as the command-line apply does. It did not, and a reader
        // who changed theme from the deck kept being greeted by the previous one.
        resign(theme);
        // Reloading a terminal that is not installed is not worth a subprocess,
        // and reporting plain success would be a lie.
        if (!ghostty) return `! Written, but Ghostty is not installed — press X to export ${theme.name} instead`;
        const outcome = reload();
        return outcome.reloaded
          ? `✓ ${theme.name} + ${profileName} applied — Ghostty reloaded`
          : `✓ Applied — press ⌘⇧, to reload Ghostty (${outcome.reason})`;
      } catch (error) {
        return `! ${error.message}`;
      }
    }

    function exportSelection() {
      const theme = visible[themeIndex];
      const { written, failed } = exportEverywhere(theme, names[profileIndex]);
      if (failed.length === 0) return `✓ Exported ${theme.name} to dist/ for ${written.length} terminals`;
      const reasons = [...new Set(failed.map((failure) => failure.message))].join(" · ");
      const targetList = failed.map((failure) => failure.target).join(", ");
      return `! Exported ${written.length} of ${targets.length} packages — ${targetList} failed: ${reasons}`;
    }

    function apply() {
      const theme = visible[themeIndex];
      if (!theme) return draw();
      runTask(`… Applying ${theme.name} with the ${names[profileIndex]} profile`, applySelection);
    }

    function exportAll() {
      const theme = visible[themeIndex];
      if (!theme) return draw();
      runTask(`… Exporting ${theme.name} for ${targets.length} terminals`, exportSelection);
    }

    /**
     * Re-applies the themes whose catalog version moved ahead of the managed
     * Ghostty config. Purely local: the files are already on disk.
     */
    function refreshThemes(pending) {
      try {
        for (const entry of pending) {
          const theme = themes.find((candidate) => candidate.slug === entry.slug);
          if (!theme) continue;
          applyGhostty({ theme, profile: getProfile(entry.profile), profileName: entry.profile, font: entry.font, icon: Boolean(active?.icon), validate });
          resign(theme);
        }
        const outcome = reload();
        active = readState();
        const label = pending.map((entry) => `${entry.name} ${entry.to}`).join(", ");
        return outcome.reloaded
          ? `✓ Refreshed ${label} — Ghostty reloaded`
          : `✓ Refreshed ${label} — press ⌘⇧, to reload Ghostty (${outcome.reason})`;
      } catch (error) {
        return `! ${error.message}`;
      }
    }

    /**
     * The answer to the alert. An application upgrade rewrites the files this
     * process is running from, so it is handed back to the caller and performed
     * once the terminal has been restored; a theme refresh is local and runs here.
     */
    function confirmUpdate() {
      showingUpdate = false;
      if (updates?.plan) {
        pendingUpgrade = updates;
        return close();
      }
      const pending = updates?.themes ?? [];
      const manual = updates?.app?.available ? ` · update Termdeck with: ${updates.installation.manual}` : "";
      if (pending.length === 0) {
        message = manual ? `! Update Termdeck with: ${updates.installation.manual}` : "";
        return draw();
      }
      const label = pending.map((entry) => entry.name).join(", ");
      runTask(`… Refreshing ${label}`, () => {
        const outcome = refreshThemes(pending);
        updates = { ...updates, themes: [], available: Boolean(updates.app?.available), alert: false };
        return `${outcome}${manual}`;
      });
    }

    function onUpdateKey(value, key) {
      if (key.name === "y" || value === "y" || key.name === "return") return confirmUpdate();
      if (key.name === "n" || value === "n" || key.name === "u" || value === "u" || key.name === "escape") {
        showingUpdate = false;
        if (updates?.app?.available) attempt(() => dismissUpdate({ version: updates.app.latest }));
        message = "Update postponed — press U to review it again";
        draw();
      }
    }

    function onFilterKey(value, key) {
      if (key.name === "escape") {
        filtering = false;
        filter = "";
        refilter();
      } else if (key.name === "return") {
        return apply();
      } else if (key.name === "backspace") {
        filter = filter.slice(0, -1);
        refilter();
      } else if (key.name === "up") themeIndex = visible.length ? (themeIndex - 1 + visible.length) % visible.length : 0;
      else if (key.name === "down") themeIndex = visible.length ? (themeIndex + 1) % visible.length : 0;
      else if (key.name === "left") profileIndex = (profileIndex - 1 + names.length) % names.length;
      else if (key.name === "right") profileIndex = (profileIndex + 1) % names.length;
      else if (typeof value === "string" && /^[^\u0000-\u001f\u007f]$/u.test(value) && !key.ctrl && !key.meta) {
        filter += value;
        refilter();
      }
      draw();
    }

    function onKey(value, key = {}) {
      try {
        if (key.ctrl && key.name === "c") return close();
        if (showingUpdate) return onUpdateKey(value, key);
        if (filtering) return onFilterKey(value, key);
        if (showingGreeting && (key.name === "escape" || key.name === "q")) { showingGreeting = false; draw(); return; }
        if (key.name === "q" || key.name === "escape") return close();
        if (key.name === "?" || value === "?") { showingHelp = !showingHelp; draw(); return; }
        if (showingHelp) return;
        if (key.name === "g") {
          showingGreeting = !showingGreeting;
          draw();
          return;
        }
        message = "";
        if (key.name === "u" && updates?.available) { showingUpdate = true; draw(); return; }
        if (key.name === "x") return exportAll();
        if (key.name === "return") return apply();
        if (value === "/") filtering = true;
        else if (key.name === "up" || key.name === "k") themeIndex = (themeIndex - 1 + visible.length) % visible.length;
        else if (key.name === "down" || key.name === "j") themeIndex = (themeIndex + 1) % visible.length;
        else if (key.name === "left" || key.name === "h") profileIndex = (profileIndex - 1 + names.length) % names.length;
        else if (key.name === "right" || key.name === "l") profileIndex = (profileIndex + 1) % names.length;
        else if (/^[1-4]$/.test(value)) profileIndex = Number(value) - 1;
        else if (key.name === "r" && visible.length > 0) themeIndex = visible.indexOf(pickRandomTheme(visible, visible[themeIndex]?.slug));
        draw();
      } catch (error) {
        fail(error);
      }
    }

    readline.emitKeypressEvents(input);
    input.setRawMode(true);
    input.resume();
    screen.open();
    input.on("keypress", onKey);

    // Safety nets: a signal or an unexpected exit must never leave the caller
    // stuck in the alternate screen with a hidden cursor and no echo.
    for (const [signal, code] of Object.entries(SIGNAL_EXITS)) {
      const handler = () => {
        process.exitCode = code;
        close();
      };
      signalHandlers.set(signal, handler);
      process.on(signal, handler);
    }
    process.on("exit", restore);

    draw();

    // The check starts only after the deck is on screen, so a slow release feed
    // can never delay the first frame. Its answer arrives as the update alert.
    if (checkForUpdates) {
      Promise.resolve()
        .then(() => checkForUpdates({ signal: updateCheck.signal, state: active }))
        .then((result) => {
          if (settled || !result?.available) return;
          updates = result;
          showingUpdate = Boolean(result.alert) && !filtering && !showingHelp;
          message = showingUpdate ? "" : updateSummary(result);
          draw();
        })
        .catch(() => {
          // An unreachable release feed is not worth interrupting the deck for.
        });
    }
  });
}
