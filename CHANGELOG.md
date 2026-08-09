# Changelog

Termdeck and its themes follow [Semantic Versioning](https://semver.org/). Application releases and theme releases are tracked independently.

## [Unreleased]

### Greeting

- **A greeting per theme, in that theme's character.** A new `signature` block draws a line of glyphs and the phrase the theme's own description promises: aurora peaks for Nordic Aurora, a circuit trace for Cyber Circuit, sparks off the anvil for Ember Forge, a graphite ramp for Carbon Mono, a moon on a wire for Chrome Moon. Opening a terminal in one no longer looks like opening a terminal in another.
  - The colour is still an ANSI index and never a theme's hex, which is what keeps the greeting universal: it wears whichever theme is applied without being rewritten. Only the shape is per theme, so only a change of theme needs a regeneration — and `termdeck apply` now does that regeneration, so the greeting never signs itself with the theme before last.
  - Every glyph is inside U+2500–U+25FF, the band every terminal font carries; a test refuses anything outside it, and refuses two themes drawing the same line.
  - `signature` replaces the Termdeck mark in the default set. A reader's own terminal is not an advertising surface, and `mark` is still there for anyone who wants it.
  - In the Control Center, <kbd>G</kbd> now shows the greeting as the theme being browsed would sign it, rendered once per theme rather than once for the first and wrong for the rest.

### Profiles

- **The four profiles now differ in the thing you actually look at.** They were separated by numbers nobody can see: focus and presentation were both fully opaque with no blur, cozy and glass were eight points of opacity apart, and all four showed *exactly the same amount of wallpaper* — a profile called "visible artwork" produced the same picture as one called "solid contrast". `background-image-opacity` was a property of the theme alone and no profile could touch it.
  - A profile now scales the theme's own wallpaper opacity. On a theme set to 0.17, the four resolve to **48% for Glass, 20% for Cozy, 4% for Focus, and none at all for Presentation** — a wallpaper is the first thing to go when the window is on somebody else's screen.
  - Window opacity and blur are spread to match: 72% with blur 48 for Glass against 92% with blur 20 for Cozy, and fully opaque with no blur for the two that are meant to be solid.
  - Focus is now the tightest padding of the four at 8×6 rather than, as it was, roomier than Cozy — distraction-free means more room for what you are reading. Presentation is the most generous at 28×24.
  - All thirty-two combinations of theme and profile were checked against Ghostty 1.3.1 with `+validate-config`.
- The Control Center's comparison leads with the artwork percentage, resolved for the theme selected, since that is the loudest difference between the four. On a narrow terminal the compact line drops whole facts from the end rather than being cut through the middle of one.

### Fixed

- **Applying a theme from the Control Center left the greeting signed by the previous theme.** `termdeck apply` re-signed it; pressing Enter in the deck went straight to `applyGhostty` and never did. The re-signing now lives in one place that both call, so the deck cannot forget what the command line remembers.

### Control Center

- The profile comparison now carries the cursor, drawn as its shape rather than named, with the one profile that blinks marked. It was the only difference between the four that the table left out and the preview alone showed.
- The path `ENTER` would rewrite is narrowed from the middle rather than cropped at the end, so the filename survives. Cropping the end defeated the reason for printing a path at all.
- On a short terminal the panel's blocks stay together and the slack falls at the bottom. Pushing the comparison to the last row held its position steady but opened a band of empty rows above it, which reads as something failing to load. The live window is also drawn down to five rows now — two borders, a prompt, and one command under it — where before it gave up and fell back to swatches.

### Fixed

- The cross-fade could take the Control Center down and could outlive it. A filter matching nothing empties the catalog, and a fade already in flight had nowhere to land: `blendThemes` read the destination's background unconditionally, so down, `/`, and a letter no theme carries — inside the 180 ms a fade lasts — ended the session with a `TypeError`. And the interval was never cleared: `restore()` put the alternate screen back but left it running, and since closing the screen drops the frame cache, the next tick wrote the whole deck into the reader's normal buffer over whatever was there, including over the error that had just closed it. Measured at 2683 bytes after close; now zero.
- The greeting's signature interpolated a theme's name, glyphs, and phrase into single-quoted `printf` arguments and quoted none of them. A theme called `Kuro's Rover` produced a `greeting.sh` that `sh -n` rejects — a file every new interactive shell sources.
- `termdeck apply` rewrote the greeting between writing Ghostty's configuration and reloading it, with nothing catching a failure: an unwritable `greeting.sh` meant `✓ Applied`, `✓ Ghostty accepted what Termdeck wrote`, then exit 1 and no reload. It now reports the failure and reloads anyway. It also claimed to have re-signed greetings that carry no signature block, where the regenerated file is byte-identical.
- `termdeck greeting uninstall` resolved a theme before dispatching, so a slug left in `state.json` by a theme a later version had dropped made the greeting unremovable.
- The header's right edge was computed two ways a column apart, so the status moved depending on whether a theme was applied, and both overhung the rule beneath it.

- **Moving through the catalog cross-fades the preview** instead of replacing it. Every colour a theme carries — background, foreground, cursor, selection, and all sixteen slots — is mixed together over 180 ms, so the stage reads as one surface changing colour rather than a screen being swapped. The catalog and the title name the selection immediately; only the stage is in motion.
  - It runs on a timer that starts when a fade begins and clears itself the moment it lands, so an open deck sitting idle wakes nothing up. The timer is unreferenced, so it can never hold the process open.
  - A blinking preview cursor was built here and taken out again: it meant a timer ticking for as long as the deck was open in order to move one character, which is not a trade a terminal should make.
  - Animation is skipped without truecolour or off a terminal — a blend has nothing to land on in sixteen colours, and nobody is watching a pipe — so those cases go straight to the finished frame.

- **The deck is laid out again from the top.** Four rows of block art carrying the deck's own name were the largest thing on screen and told a reader who had just opened Termdeck what they had opened; the header is now one row, and it spends the space on what is actually applied. The repository line and the author credit are gone from a screen nobody opens to read them.
- **The live preview runs a session instead of listing the theme's own hex values.** It used to print `theme = tokyo-midnight`, `background = #0A0B1A`, `cursor = …` — a table of numbers, in the one place on screen where the colours themselves were already visible, repeating what the pane above had said. It now runs a prompt, a listing, a dirty branch, a test suite that passes and one that could fail, so the palette is judged doing the work a reader looks at all day: blue for paths, green for what passed, red for what did not, yellow for what changed, magenta for the branch. Every colour is taken by ANSI slot, so the session shows what the terminal will really do with the sixteen slots the theme sets.
  - A command and its output are one group and are kept or dropped together as the pane shrinks, because `❯ git status --short` printing nothing is a worse preview than not running it.
- **The profile selector answers the question it exists to answer.** A row reading `PROFILE 1 COZY 2 FOCUS 3 GLASS 4 PRESENTATION` named four things a reader already knew the names of and said nothing about how they differ. The four are now a comparison — opacity, blur, padding, and window size, side by side, with the selected row marked — so the difference between Cozy and Glass is visible rather than described. Below 88 columns it collapses to the selected profile and its numbers rather than being dropped.
- The theme slug appeared four times over: as a window title, as its tab, in a command line, and again as `theme = slug`. It appears once. The catalog's colour signature was also wide enough to truncate the names it was labelling, which is now the other way round.

### Themes

- **All eight themes revised to 1.1.0.** Every background and every accent was reset so that no two themes read as the same theme, and carbon-mono's palette was lifted out of a defect. Nothing else moved: the sixteen slots keep the hues they were designed with, because those were chosen against the artwork sitting behind them, and rotating them is what detaches a theme from its own wallpaper.
  - Backgrounds were 1.3 apart at the closest, which is below the point anyone can see a difference — cyber-circuit and carbon-mono were the same black. They are now at least 3.5 apart and spread across fourteen points of lightness rather than stacked in four, from cyber-circuit's near-black to velvet-dusk's lifted plum.
  - Accents were 12.4 apart at the closest, two pinks. They are now at least 15.3 apart.
  - carbon-mono's own six colours were 5.9 apart, close enough that its red and its green read as the same grey. Lifting its chroma to 27 puts them 8.1 apart while keeping it the least colourful theme in the deck, which is what its name promises.
- Added `src/colour.js` and a suite that holds all of it: contrast in WCAG's ratio and distance in CIEDE2000, both verified against known values. Six floors are now enforced — distance between palettes, between backgrounds, between accents, between a theme's own colours, WCAG AA on every slot against its own background, and AAA on body text — so two themes cannot drift back together in a later edit.
  - The floors are anchored to a corpus rather than invented. Across the 383 dark themes Ghostty ships, the median distance between two palettes is 21.1; but among themes anyone would name, Nord and Catppuccin Mocha measure 11.3 and Nord and Dracula 14.1, and nobody confuses those. What separates themes to the eye is the background, the accent, and the character of the palette.
  - Honest about what is not fixed: the closest pair of palettes is still 6.0 apart. Four separate approaches were measured — rotating hues per theme, a constrained search, regenerating in LCh at fixed chroma, and scaling chroma per theme — and none lifted that number without either pushing a green into yellow, flattening a theme's own colours into one another, or moving hues far enough that a palette no longer matched its artwork. Raising it properly means redesigning themes together with their wallpapers, which is a larger piece of work than a revision.

## [0.8.0] - 2026-08-08

### Fixed

- A managed block is rewritten where it sits instead of being lifted to the end of the file. Every file Termdeck edits has its block appended on first write, which is right; but rewriting one moved it back to the end, overruling anyone who had positioned it. In a shell startup file that is not cosmetic — the Kiro CLI's own block asks to stay last, and Termdeck's greeting was being appended past it on every install.

### Termdeck

- Added `termdeck greeting`: the first screen of a new terminal, which until now showed none of the theme you had chosen. Five blocks — the Termdeck mark, the sixteen colours as a strip, machine and uptime, git branch, and a greeting that changes with the hour — each one picked by name, with `git` left out of the default set because it runs `git` in every directory you open a shell in. `termdeck greeting` shows the result and lists the blocks, `install` writes it, `uninstall` takes it back.
  - It is one greeting rather than one per theme: everything is painted in ANSI colour indices instead of hex, and indices 0-15 are what a theme repaints, so it wears whichever theme is active in whichever terminal and switching theme regenerates nothing. A test rejects any hex colour or truecolour escape reaching the generated script.
  - It is generated POSIX shell, not a `termdeck` invocation. Starting Node measured 147 ms against 0.82 ms for sourcing a script, on something that runs for every window, tab, and split. Termdeck writes `~/.config/termdeck/greeting.sh` and adds one guarded line inside a marked block in `.zshrc` or `.bashrc`, with a backup taken first; the line tests for the file, so a dotfile carried to another machine does nothing there rather than failing on every new shell. fish is refused by name instead of being handed POSIX it cannot run.
  - It prints only for an interactive shell writing to a terminal, runs its body in a subshell so no variable escapes into the reader's shell, and returns zero when it prints nothing. That last one was a real defect caught by its own test: a short-circuited `&&` left its own failure as the exit status, so a new shell began with `$?` set to `1` and any prompt that reports the last status — Starship, for one — showed an error that never happened.
  - The preview runs the very script the shell will run, with only the guards lifted, rather than drawing an imitation of it in JavaScript.
  - The Control Center shows it with `G`, painted in the theme being browsed instead of the one the terminal is wearing: the indexed escapes are translated to that theme's colours for the preview alone, so the installed script stays universal while the preview follows the selection. It is rendered once and repainted while browsing, so the catalog can be walked with it open without spawning another shell, and a greeting that fails to render says so in the panel rather than taking the deck down.
  - `termdeck sync` regenerates the script, for when a new version of Termdeck writes a better one than the copy on disk. Changing theme still regenerates nothing.

- A working profile now sizes the window as well as painting it: 100 × 30 columns and rows for Cozy, 96 × 28 for Focus, 104 × 32 for Glass, 120 × 36 for Presentation, each clearing the 88 × 26 the Control Center's full layout wants. Terminals open at whatever size was last remembered, often an 80 × 25 rectangle that crops the artwork to nothing and forces the deck into its compact layout. Probing all four applications showed that none honours the XTWINOPS resize sequence `CSI 8 ; rows ; cols t` — Ghostty 1.3.1, Kitty 0.48.2, Alacritty 0.17.0, and iTerm2 3.6.11 all ignored it, which is deliberate on their part: a running program should not resize the window it was launched in. So the size is written as native configuration instead, and verified in each application: `window-width`/`window-height` for Ghostty, `initial_window_width`/`initial_window_height` for Kitty together with `remember_window_size no` (without which Kitty reuses the last size and ignores the initial one), `[window.dimensions]` for Alacritty, and `Columns`/`Rows` in the iTerm2 Dynamic Profile.
- Added `termdeck sync`, which brings every terminal Termdeck has written into up to date with the current output. It takes no arguments because the receipt already records which terminal holds which theme under which profile: it re-applies Ghostty, republishes the theme list when one was published, and re-installs each recorded theme under its recorded profile. This is the command to run after upgrading, when a new version writes something the installed copies do not have. A theme that has since left the catalog is reported rather than skipped quietly.

- The translucency note for terminals with no artwork now names both solid profiles rather than only `focus`, which on Alacritty maps to `decorations = "None"` — a window with no title bar and no close button. `presentation` is solid and keeps the window intact, and the note says which is which.

## [0.7.0] - 2026-08-08

### Removed

- **Breaking:** the Warp target. `termdeck export --target warp` and `termdeck install --target warp` now fail with the list of remaining targets. Warp's theme schema reaches colours, cursor, and background art and stops there: window opacity, blur, padding, and pane dimming are global application settings that a theme file cannot address, so a Cozy or Glass profile arrived at Warp with two of its five visual surfaces intact and the rest silently dropped. It was also the only target needing a format conversion — JPEG via macOS `sips` — and the only one that had to keep its artwork inside the directory the terminal reads, since it resolves `background_image.path` relative to it. Removing it deletes that exception, the `sips` dependency, and a capability row that promised less than every other line in the table. Four terminals remain, all configured automatically.

### Fixed

- Artwork no longer lands in a directory a terminal parses as configuration. iTerm2 reads every entry in `DynamicProfiles/` as a Dynamic Profile, so the `assets/` directory Termdeck put beside the profiles made it report `Could not read Dynamic Profile from file .../DynamicProfiles/assets` plus one further error for each image inside. Each terminal's images now live in `<termdeck home>/installs/<terminal>/`, referenced absolutely — one directory per terminal, so uninstalling one cannot delete an image another still points at. Warp keeps its artwork beside the theme, because it is the one terminal that resolves `background_image.path` relative to its themes directory.
- `uninstall` removes an artwork directory it created once the last image is gone, instead of leaving an empty `assets/` behind.
- `uninstall` no longer leaves behind an empty configuration file, or a backup of Termdeck's own work. A reader with no `kitty.conf` before installing gets the file written for them and removed again afterwards; a reader who has one keeps it byte for byte, backed up first. Backups are now taken only when there is something of the reader's in the file to protect, so installing repeatedly no longer accumulates copies of a file only Termdeck ever wrote.

### Termdeck

- `install` now says what the chosen terminal cannot represent, that translucency asked of a terminal with no artwork only reveals your desktop, and that installing is not choosing. Alacritty has no background image, so a theme installed there is colours, opacity, padding and cursor — visibly less than the wallpaper the deck advertises, and worth knowing before hunting for the artwork rather than after. For every terminal with a theme picker, `install` states outright that nothing changes until the theme is selected there; Warp's instruction now also says that a themes directory it has never seen is discovered only after a minute or a restart.

## [0.6.0] - 2026-08-08

### Removed

- **Breaking:** the Apple Terminal and WezTerm export targets. `termdeck export --target terminal` and `--target wezterm` now fail with the list of remaining targets. Apple Terminal's package was the only one that fabricated another platform's binary serialization by hand, and installing it would have meant writing into `com.apple.Terminal`'s preference domain. WezTerm is configured in Lua, by hand, by people who want a module to `require` rather than a file left in a directory; serving that well is a different feature. Five terminals remain, and all five are now configured automatically.

### Termdeck

- Folded `install-themes` into `install`, which now has one meaning across every terminal: making a theme available. `termdeck install --all --target ghostty` publishes the catalog to Ghostty's theme list, `--all --target iterm2|warp` fills a theme picker, and `--all` is refused for Kitty and Alacritty because a single `include` or `import` can only point at one theme. `apply` remains the verb that activates one.
- Completed the set with `termdeck install <theme> --target alacritty`. TOML forbids declaring a table twice, so when an `alacritty.toml` already declares `[general]` or an `import`, Termdeck writes the theme, leaves the configuration untouched, and hands over the single line to add — pointing at a fixed path, so it is only ever added once.

- Added `termdeck install <theme> --target iterm2|warp|kitty`, which puts the generated package where that terminal reads it instead of leaving it in `./dist/` with instructions. Every file written is recorded in `installs.json`, so `termdeck uninstall --target NAME` takes back exactly those rather than guessing from a naming convention. Kitty's `include` goes inside a marked block with a backup taken first, the way the Ghostty integration already works, and a terminal that is not installed is reported rather than having a configuration directory created for it.

- Put a linter in front of `npm run check`, which until now verified syntax and behaviour but nothing in between. It found a shadowed global, three dead parameters, four `forEach` calls used as `map`, and a handful of pointless escapes — all now fixed. Biome is a development dependency and never reaches an installed copy; Termdeck still ships with no runtime dependencies.

## [0.5.5] - 2026-08-08

### Termdeck

- Made the Special Editions' parity with Core themes a rule `npm run check` enforces rather than a property that happened to hold: Ghostty colour surfaces, the dock icon, the managed block, publication to Ghostty's theme list, and all seven export targets are asserted identical across categories. Verified by injecting a `category === "core"` branch into each of the four and confirming every one is caught.

## [0.5.0] - 2026-08-08

### Termdeck

- Gave the theme every surface Ghostty colours, not only the classic sixteen: the character under the block cursor, the split divider, and both search highlights, which until now stayed black-on-golden-yellow under all eight themes.
- Let the theme paint Ghostty's own macOS dock icon with `--icon`: the ghost in the theme's accent, the screen as a gradient from its background up to its selection tone. Opt-in, remembered between applies, removed by `--no-icon` or `termdeck uninstall`, and written only where macOS can act on it.
- Added `termdeck install-themes`, which publishes the catalog to Ghostty's own theme directory so `ghostty +list-themes` lists all eight and `theme = Termdeck Tokyo Midnight` resolves without Termdeck in the loop. Published files are prefixed, because Ghostty ships 463 themes and searches the reader's directory first.
- Made Ghostty validate the managed block before the reader's configuration is opened: only a block `ghostty +validate-config` accepts is merged, and a rejection arrives as Ghostty's own diagnostic with nothing written and nothing to undo. Problems elsewhere in the file are reported, never repaired — validating the merged file would have blamed Termdeck for an unrelated mistake and undone a good change to atone for it.
- Stopped reporting a plain success when Ghostty is not installed: `termdeck apply` still writes the managed block, then says the file will go unread and names the export that reaches the terminal you are actually using. The Control Center says the same in its status row and on the destination line, and neither spawns a reload for a terminal that is not there.
- Made the Ghostty bundle location overridable with `TERMDECK_GHOSTTY_APP`, so an installation outside `/Applications` is recognised.

## [0.4.0] - 2026-08-07

### Termdeck

- Rebuilt the Control Center around stating each thing once: removed the duplicated Terminal Profile heading, the second release version, the wallpaper note that was true of every theme, the two self-evident column titles, and the selection echo in the status row.
- Moved the profile selector into the pane it changes and made the Live Preview answer to it: the title bar appears as a tab strip, as bare window buttons, or not at all, the content indents by the profile's padding, and the cursor is drawn as the block, bar, or hollow block the profile asks for.
- Left opacity and blur stated as numbers instead of faked, because a terminal cannot be translucent inside another terminal and every theme background already sits within a few percent of the deck behind it.
- Gave the catalog the three colours that actually differ between themes — the accent, its green, and its magenta — in place of the bright grey and red slots that looked alike in all eight, tinted each row by the theme it names, and painted the selection as a chip in that theme's own background.
- Grew the Live Preview into the space the terminal actually has, up to a full listing with the sixteen ANSI slots painted on the theme's own background, and guaranteed the window closes its border at every size.
- Made the status row answer what is applied to Ghostty, and invite the first apply when nothing is.
- Named the configuration file Enter would rewrite inside the deck, so no managed file is changed before its path has been shown.
- Led the footer with the action, moved the power keys to the `?` guide on narrow terminals, and put the catalog filter query and its match count directly above the results they produced.
- Kept every theme name readable at every terminal size by sizing the catalog on width alone, instead of squeezing it whenever the terminal was merely short.
- Credited each Special Edition's rights holder in the theme pane instead of repeating the property its description already names.
- Documented that Ghostty is the only terminal Termdeck configures automatically, and gave each of the other six the one step that installs its exported package.
- Added a background update check on launch: the Control Center alerts when a newer Termdeck release is published or the applied theme has fallen behind the catalog, and installs or re-applies nothing until the alert is confirmed.
- Added `termdeck update` with a confirmation prompt, an unattended `--yes`, an opt-out through `TERMDECK_NO_UPDATE_CHECK`, and an upgrade command chosen from how the copy was installed instead of assumed.
- Upgraded Ghostty, WezTerm, and Kitty exports to complete visual configurations with wallpaper assets and selected working-profile effects.
- Replaced the iTerm2 color-only file with a live Dynamic Profile carrying artwork, transparency, blur, cursor, and ANSI colors.
- Added native Apple Terminal and Warp theme packages, including terminal-specific wallpaper handling.
- Expanded Alacritty output with its supported opacity, macOS blur, padding, decorations, and cursor options while explicitly excluding unsupported background images and panes.
- Added a source-of-truth capability registry and `termdeck capabilities` command.
- Added reliable Ghostty reload through its native macOS scripting action after applying a theme.
- Renamed the ambiguous Control Center mode selector to Terminal Profile and added an in-context description of its visual effects.
- Stopped all terminal profiles from overriding the user's font size; Ghostty now keeps its stock or user-configured value.
- Added the original Termdeck stacked-terminal icon, a transparent GitHub asset, and a universal Unicode mark in the Control Center header.
- Established granitic commit rules for durable, atomic checkpoints and release isolation.
- Made artwork provenance mandatory catalog metadata and added an automatically verified wallpaper notice for future themes.
- Parsed and validated the theme catalog once per process and shared it as immutable data instead of re-reading every theme file on each lookup.
- Measured Control Center text in terminal columns and degraded its palette to 256-colour, 16-colour, and monochrome terminals instead of assuming truecolor.
- Rebuilt the Control Center from pure panels composed into one row per terminal line, so the catalog, live preview, and controls can no longer draw over each other on small terminals.
- Added a scrolling viewport with hidden-item indicators to the theme catalog, keeping the selection on screen and the controls intact as the deck grows.
- Generated the footer hints and the keyboard guide from a single keymap, and framed the guide as a proper modal.
- Repainted only the Control Center rows that actually changed, inside a synchronized terminal frame, instead of clearing and redrawing the entire screen on every keystroke.
- Coalesced terminal resize events into a single redraw so dragging a window no longer floods the terminal with full repaints.
- Guaranteed the Control Center restores the cursor, the main screen, and terminal echo on SIGHUP, SIGINT, SIGTERM, an abrupt exit, or a failed repaint, and exits with the conventional signal status.
- Replaced the Live Preview swatch grid with a miniature terminal window rendered in the selected theme's own background, foreground, cursor, and palette, sized to the space available and falling back to swatches where colour is unavailable.
- Added `/` to filter the catalog by name, slug, description, or category while browsing, with live match counts, an explained empty result, and `Esc` to clear.
- Made the Control Center announce what it is doing before applying or exporting blocks the terminal, and report every export target instead of claiming success when some packages failed.
- Made the Control Center's random key always land on a different theme, sharing one selection rule with `termdeck random` and no longer failing on a single-theme catalog.
- Made command output follow the environment: styling is dropped when stdout is redirected or `NO_COLOR` is set, `FORCE_COLOR` restores it, and colour blocks degrade to shades instead of escape sequences.

### Theme releases

| Theme | Version | Category | Release notes |
| --- | --- | --- | --- |
| Chrome Moon | 1.0.0 | Special | Initial *Cyberpunk: Edgerunners* fan-edition palette and Lucy-and-David lunar wallpaper |

## [0.3.0] - 2026-08-07

### Termdeck

- Split the dashboard catalog into **Core Collection** and **Special Editions**.
- Added independent SemVer metadata for every theme.
- Added theme-version persistence to the managed Ghostty state.
- Added release, repository, and author metadata to the Control Center.
- Added `termdeck version` with canonical release and project links.
- Added original wallpapers for every Core Theme.
- Added deterministic, theme-aware terminal screenshot generation.
- Rebuilt the README as a complete visual product page and gallery.

### Theme releases

| Theme | Version | Category | Release notes |
| --- | --- | --- | --- |
| Nordic Aurora | 1.0.0 | Core | Initial palette and Arctic observatory wallpaper |
| Cyber Circuit | 1.0.0 | Core | Initial palette and circuit-city wallpaper |
| Tokyo Midnight | 1.0.0 | Core | Initial palette and rainy rooftop wallpaper |
| Velvet Dusk | 1.0.0 | Core | Initial palette and twilight observatory wallpaper |
| Ember Forge | 1.0.0 | Core | Initial palette and basalt forge wallpaper |
| Carbon Mono | 1.0.0 | Core | Initial palette and graphite architecture wallpaper |
| Resonant Rover | 1.0.0 | Special | Initial fan-edition palette and Male Rover wallpaper |

## [0.2.0] - 2026-08-07

- Added the full-screen Termdeck Control Center.
- Added keyboard navigation, visual palette preview, profile selection, and bulk export.
- Added Homebrew tap and curl fallback distribution.

## [0.1.0] - 2026-08-07

- Initial Ghostty theme engine.
- Added seven palettes, four working profiles, safe config management, and five export targets.

[0.8.0]: https://github.com/iCosiSenpai/termdeck/releases/tag/v0.8.0
[0.7.0]: https://github.com/iCosiSenpai/termdeck/releases/tag/v0.7.0
[0.6.0]: https://github.com/iCosiSenpai/termdeck/releases/tag/v0.6.0
[0.5.5]: https://github.com/iCosiSenpai/termdeck/releases/tag/v0.5.5
[0.5.0]: https://github.com/iCosiSenpai/termdeck/releases/tag/v0.5.0
[0.4.0]: https://github.com/iCosiSenpai/termdeck/releases/tag/v0.4.0
[0.3.0]: https://github.com/iCosiSenpai/termdeck/releases/tag/v0.3.0
[0.2.0]: https://github.com/iCosiSenpai/termdeck/releases/tag/v0.2.0
[0.1.0]: https://github.com/iCosiSenpai/termdeck/commit/f7dc075
