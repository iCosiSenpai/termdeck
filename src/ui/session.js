/**
 * The shell session drawn inside the live preview.
 *
 * The old preview listed the theme's own hex values, which told the reader what
 * they were about to get in the least useful form available: a table of numbers,
 * repeating what the pane above already said. A palette is judged by watching it
 * work — a prompt, a listing, a branch that is dirty, a suite that fails — so
 * this draws that instead.
 *
 * Every colour is taken by ANSI slot rather than by name, so the session shows
 * what the terminal will actually do with the sixteen slots a theme sets, and
 * exercises the ones a reader looks at all day: blue for paths, green for what
 * passed, red for what did not, yellow for what changed, magenta for the branch.
 */

/**
 * Groups, not lines. A command and its output are one group and are kept or
 * dropped together, because `❯ git status --short` printing nothing is a worse
 * preview than not running it at all.
 *
 * `rank` orders what survives a short pane: the prompt is kept first, the rest in
 * the order a reader would miss them.
 */
export function sessionGroups({ theme, palette, cursor, showCursor = true }) {
  const fg = (slot) => palette.fg(theme.palette[slot]);
  const text = palette.fg(theme.foreground);
  const dim = fg(8);
  const accent = palette.fg(theme.cursor);
  const prompt = `${accent}❯ ${text}`;

  return [
    { rank: 2, lines: [`${fg(4)}~/dev/termdeck${dim} on ${fg(5)} main${fg(3)} ✚2`] },
    {
      rank: 1,
      lines: [
        `${prompt}ls`,
        `${fg(4)}src${dim}/  ${fg(4)}themes${dim}/  ${fg(4)}test${dim}/  ${text}README.md  ${text}package.json`,
      ],
    },
    {
      rank: 3,
      lines: [
        `${prompt}npm test`,
        ` ${fg(2)}✓ ${text}125 passing   ${fg(1)}✖ ${text}0 failing   ${fg(3)}⚠ ${text}2 skipped`,
      ],
    },
    {
      rank: 4,
      lines: [
        `${prompt}git status --short`,
        ` ${fg(3)}M ${text}src/ui/session.js`,
        `${fg(1)}?? ${text}src/ui/deck.js`,
      ],
    },
    {
      rank: 5,
      lines: [
        `${prompt}termdeck apply ${fg(6)}${theme.slug}`,
        ` ${fg(10)}✓ ${text}Ghostty accepted what Termdeck wrote`,
      ],
    },
    { rank: 0, lines: [`${prompt}${showCursor ? cursor : " "}`] },
  ];
}
