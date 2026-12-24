<div align="center">

# <img src="assets/brand/termdeck-icon-128.png" width="64" height="64" alt="Termdeck icon" align="center"> TERMDECK

### Your terminal has settings. Termdeck gives it a control center.

**A cinematic theme deck, wallpaper system, and profile switcher built for [Ghostty](https://ghostty.org).**<br>
Browse visually. Preview safely. Apply only when it feels right.

**[Join Senpai's Clubroom on Discord](https://discord.gg/4jWhecrNgd)**: help, news and chat about every iCosiSenpai project.

[![Release](https://img.shields.io/github/v/release/iCosiSenpai/termdeck?style=for-the-badge&color=67e8f9&labelColor=0b0c18)](https://github.com/iCosiSenpai/termdeck/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/iCosiSenpai/termdeck/ci.yml?branch=main&style=for-the-badge&label=build&labelColor=0b0c18)](https://github.com/iCosiSenpai/termdeck/actions)
[![Ghostty](https://img.shields.io/badge/Ghostty-1.2%2B-bb9af7?style=for-the-badge&labelColor=0b0c18)](https://ghostty.org)
[![License](https://img.shields.io/github/license/iCosiSenpai/termdeck?style=for-the-badge&color=8bd5ca&labelColor=0b0c18)](LICENSE)

[Requirements](#requirements) · [Install](#install) · [Control Center](#the-control-center) · [Theme Gallery](#theme-gallery) · [Greeting](#the-startup-greeting) · [Other terminals](#ghostty-first-and-three-others-as-far-as-they-go) · [Contribute](CONTRIBUTING.md)

Created by [**Alessio Cosi**](https://github.com/iCosiSenpai) · [Repository](https://github.com/iCosiSenpai/termdeck) · [Latest release](https://github.com/iCosiSenpai/termdeck/releases/latest)

</div>

![Tokyo Midnight running in a Termdeck-styled Ghostty window](docs/previews/tokyo-midnight.png)

## Requirements

**[Ghostty](https://ghostty.org).** Termdeck is built for it, tested against it, and every feature that goes beyond sixteen colours exists because Ghostty exposes it: the wallpaper, the opacity and blur, the padding, the window chrome, the split styling, the search highlight, the dock icon, and a configuration reload that lands without restarting anything. It renders on the GPU and stays out of the way, which is the other half of why it is the one this deck is aimed at.

```sh
brew install --cask ghostty
```

Or take it from [ghostty.org/download](https://ghostty.org/download).

**Node.js 20 or newer.** Termdeck runs on it and ships with no runtime dependencies of its own.

## Install

### Homebrew — recommended

```sh
brew install iCosiSenpai/tap/termdeck
termdeck
```

The qualified formula is the one-command installation route recommended for a new Homebrew tap. The shorter `brew install termdeck` becomes available once the project is accepted into Homebrew/core.

### Curl fallback

```sh
curl -fsSL https://raw.githubusercontent.com/iCosiSenpai/termdeck/main/install.sh | sh
termdeck
```

The fallback installer is intentionally small and auditable. It requires Node.js 20+, installs under `~/.local/share/termdeck`, creates a launcher in `~/.local/bin`, and preserves an existing installation as a timestamped backup.

## The Control Center

Running `termdeck` opens the full-screen deck. No theme names to memorize and no configuration file to hand-edit.

The **Terminal Profile** is the behavior layer applied on top of the selected theme. It controls opacity, blur, padding, cursor, titlebar, and inactive-pane treatment; changing profile does not change the palette, artwork, or your font size. Its selector sits inside the pane it changes, directly above the Live Preview, and the window reshapes itself as you switch: the title bar appears as a tab strip, as bare window buttons, or not at all; the content indents by the profile's padding; the cursor is drawn as a block, a bar, or a hollow block. Opacity and blur are stated as numbers rather than faked, because a terminal cannot be translucent inside another terminal.

| Key | Action |
| :---: | --- |
| <kbd>↑</kbd> <kbd>↓</kbd> | Browse Core Themes and Special Editions |
| <kbd>←</kbd> <kbd>→</kbd> | Switch the Terminal Profile: Cozy, Focus, Glass, or Presentation |
| <kbd>Enter</kbd> | Apply the selected theme and profile to Ghostty |
| <kbd>X</kbd> | Export the full native package for every supported terminal |
| <kbd>/</kbd> | Filter the catalog by typing; the query and its match count sit above the results, <kbd>Esc</kbd> clears |
| <kbd>R</kbd> | Pick a random look |
| <kbd>G</kbd> | See a new terminal's startup greeting, painted in the selected theme |
| <kbd>U</kbd> | Review the pending update, shown only when there is one |
| <kbd>?</kbd> | Open the built-in keyboard guide |
| <kbd>Q</kbd> | Close the Control Center; <kbd>Esc</kbd> does the same |

The deck states each thing once. The theme pane carries the name, version, description, palette, profile selector, and live window of the selection; the status row carries what is currently applied to Ghostty, or an invitation to press <kbd>Enter</kbd> when nothing is. Where the pane has rows to spare it also names the configuration file <kbd>Enter</kbd> would rewrite, so nothing changes on disk that you have not seen the path of. Themes are previewed without touching Ghostty until you press <kbd>Enter</kbd>.

Every row of the catalog is tinted by the theme it names — its accent, its green, and its magenta, the three colours that actually differ across the deck — and the selection is a chip painted in that theme's own background and accent, so the list reads as a set of samples rather than a column of labels.

The **Live Preview** pane draws a miniature terminal window using the selected theme's own background, foreground, cursor, and ANSI palette, so a theme is judged in context rather than as a row of colour chips. The window grows with the space available — from a three-line snippet to a full listing with the sixteen ANSI slots painted on the theme's own background — and falls back to palette swatches where the terminal cannot render real colour.

### Four profiles, every palette

| Profile | Designed for | Behavior | Window |
| --- | --- | --- | :---: |
| **Cozy** | Everyday work | Soft translucency, balanced padding | 100 × 30 |
| **Focus** | Deep coding sessions | Solid contrast, hidden chrome, dim inactive splits | 96 × 28 |
| **Glass** | Desktop aesthetics | Frosted macOS blur and visible artwork | 104 × 32 |
| **Presentation** | Screen sharing | Solid background and generous spacing | 120 × 36 |

A profile sizes the window too, in columns and rows. Terminals open at whatever size was last remembered — often an 80 × 25 rectangle that crops the artwork to nothing and leaves the Control Center in its compact layout. None of the four terminals honours the `CSI 8 ; rows ; cols t` resize sequence, verified by probing each one, so the size is written as configuration: `window-width`/`window-height` for Ghostty, `initial_window_width`/`initial_window_height` with `remember_window_size no` for Kitty, `[window.dimensions]` for Alacritty, and `Columns`/`Rows` in the iTerm2 Dynamic Profile. Windows already open keep their size; new ones take the profile's.

## Theme Gallery

Every theme ships with a purpose-built 16:9 wallpaper. The left side stays dark and low-detail for readable code; the visual focus lives on the right. Palette, wallpaper, metadata, and preview are versioned together.

### Core Collection

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/previews/nordic-aurora.png" alt="Nordic Aurora terminal preview" />
      <h3>Nordic Aurora <code>v1.0.0</code></h3>
      <p>Polar-night blues, glacial cyan, aurora green, and a silent observatory above a frozen fjord.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/previews/cyber-circuit.png" alt="Cyber Circuit terminal preview" />
      <h3>Cyber Circuit <code>v1.0.0</code></h3>
      <p>Black glass, electric cyan, hot magenta, and a precise megastructure reflected in rain.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/previews/tokyo-midnight.png" alt="Tokyo Midnight terminal preview" />
      <h3>Tokyo Midnight <code>v1.0.0</code></h3>
      <p>Rainy violet rooftops, elevated rails, quiet lantern light, and neon after midnight.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/previews/velvet-dusk.png" alt="Velvet Dusk terminal preview" />
      <h3>Velvet Dusk <code>v1.0.0</code></h3>
      <p>Plum shadows, rose glass, lavender gardens, and warm candlelight at a dreamlike observatory.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/previews/ember-forge.png" alt="Ember Forge terminal preview" />
      <h3>Ember Forge <code>v1.0.0</code></h3>
      <p>Charcoal basalt, molten orange, tempered steel, and disciplined late-night workshop energy.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/previews/carbon-mono.png" alt="Carbon Mono terminal preview" />
      <h3>Carbon Mono <code>v1.0.0</code></h3>
      <p>Graphite architecture, monochrome restraint, carbon texture, and a single mint signal.</p>
    </td>
  </tr>
</table>

### ◆ Special Editions

Special Editions live in their own section at the bottom of the Control Center. They may explore games, characters, collaborations, events, or limited visual concepts while keeping the same usability standards as the Core Collection.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/previews/resonant-rover.png" alt="Resonant Rover terminal preview" />
      <h3>Resonant Rover <code>v1.0.0</code></h3>
      <p>An unofficial <em>Wuthering Waves</em> fan edition: moonlit resonance, quiet gold, a distant coastal city, and Male Rover.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/previews/chrome-moon.png" alt="Chrome Moon terminal preview" />
      <h3>Chrome Moon <code>v1.0.0</code></h3>
      <p>An unofficial <em>Cyberpunk: Edgerunners</em> fan edition: Lucy and David together on a lunar ridge beneath Earthlight.</p>
    </td>
  </tr>
</table>

<br>

<p align="center"><em>More themes and Special Editions coming soon.</em></p>

<br>

## What a theme owns on Ghostty

Ghostty is the terminal Termdeck configures directly, and it exposes far more than sixteen colours. On Ghostty a theme is not a palette — it is the whole look of the application.

**Every surface Ghostty colours comes from the theme.** Beyond the background, foreground, cursor, selection and the sixteen ANSI slots, the deck also owns the character under the block cursor, the split divider, and both search highlights — the last of which would otherwise stay black-on-golden-yellow under all eight themes.

**The dock icon can match.** Ghostty lets its own macOS app icon be restyled, so `--icon` paints the ghost in the theme's accent and the little screen it holds as a gradient from that theme's background up to its selection tone:

```sh
termdeck apply tokyo-midnight --icon     # ghost #FF7EDB, screen #0B0C18 → #302A5C
termdeck apply tokyo-midnight --no-icon  # back to the official icon
```

Opt-in, remembered, and macOS-only — asked for anywhere else it writes nothing and says so. A theme can declare its own `icon` with a frame (`aluminum`, `beige`, `plastic`, `chrome`), a ghost colour, and up to sixty-four gradient stops.

**The catalog can live in Ghostty's own theme list.** `termdeck install --all --target ghostty` publishes all eight where Ghostty looks for user themes, so they appear in `ghostty +list-themes` marked `(user)` and can be selected without Termdeck in the loop:

```sh
termdeck install --all --target ghostty
ghostty +list-themes | grep Termdeck
```

```
theme = Termdeck Tokyo Midnight
theme = light:Termdeck Carbon Mono,dark:Termdeck Tokyo Midnight   # follows the system
```

Every published file is prefixed, because Ghostty ships 463 themes and searches your directory first — an unprefixed name would silently shadow one of them. `termdeck uninstall` takes back the prefixed files and leaves any theme you wrote yourself alone.

**Ghostty gets the last word before anything is written.** Termdeck asks `ghostty +validate-config` about the managed block on its own, and only a block Ghostty accepts reaches your configuration. A rejection arrives as Ghostty's own diagnostic, with your file never opened:

```
termdeck: Ghostty rejected the generated configuration: cursor-style: invalid value
"triangle", valid values are: bar, block, underline, block_hollow
```

The block is checked in isolation on purpose. Validating the merged file would fail on any unrelated mistake of your own and make Termdeck undo a good change to atone for it. Problems elsewhere in your configuration are reported, never repaired.

## Ghostty first, and three others as far as they go

**Ghostty is the terminal Termdeck is for.** It is the only one `termdeck apply` configures directly, the only one whose configuration is validated before it is written and reloaded after, the only one that gets a themed dock icon, and the only one where a profile reaches every surface it names. It is the one used to develop and test every release.

**Kitty, iTerm2, and Alacritty are supported as far as each of them goes, and no further.** `termdeck install` writes a real native package for each, and each is checked against the actual application before a release — but they are not where the deck's attention is, they receive whatever their own configuration format is able to express, and what a theme looks like in them is not something this project undertakes to guarantee. If one of them matters more to you than Ghostty does, use the exported package as a starting point and expect to edit it.

The table below is what each format can actually carry. The selected Cozy, Focus, Glass, or Presentation profile travels with the palette wherever the terminal has somewhere to put it, rather than being flattened into colours.

| Terminal | Level | Art | Opacity / blur | Cursor | Chrome / layout | Panes | Package |
| --- | --- | :---: | :---: | :---: | :---: | :---: | --- |
| **Ghostty** | Full Experience | ✓ | ✓ | ✓ | ✓ | ✓ | `.conf` |
| **Kitty** | Full Experience | ✓ | ✓ | ✓ | ✓ | ✓ | `.conf` |
| **iTerm2** | Visual Profile | ✓ | ✓ | ✓ | — | Global¹ | Dynamic Profile `.json` |
| **Alacritty** | Native Styling | —² | ✓ | ✓ | ✓ | —² | `.toml` |

1. iTerm2 split dimming and margins are application-wide preferences. Termdeck deliberately leaves those user-owned while its [Dynamic Profile](https://iterm2.com/documentation-dynamic-profiles.html) carries the wallpaper, blend, transparency, blur, cursor, and colors.
2. The complete [Alacritty configuration reference](https://alacritty.org/config-alacritty.html) provides opacity, macOS blur, padding, decorations, and cursor settings but no background-image or native pane system. Termdeck does not fake either feature.

Kitty receives image layout, tint, opacity, macOS blur, padding, decorations, cursor, and inactive-window styling ([Kitty configuration](https://sw.kovidgoyal.net/kitty/conf/)).

Apple Terminal, WezTerm, and Warp were dropped before 0.8.0. Apple Terminal required hand-built `NSKeyedArchiver` plists and a write into another application's preference domain to install. WezTerm is configured in Lua, by hand, by people who want a module to `require` rather than a file left in a directory — serving that well is a different feature, not this one. The reasons for each are in the [changelog](CHANGELOG.md).

### Export packages

The Control Center exports every package with <kbd>X</kbd>. A single target can be scripted with the same working profile:

```sh
termdeck export nordic-aurora --target kitty --profile cozy
termdeck export resonant-rover --target kitty --profile presentation
termdeck export chrome-moon --target iterm2 --profile glass
termdeck capabilities
```

Every export places its wallpaper in an `assets/` directory beside the generated configuration and writes an absolute path, so the file works from wherever you install it. `termdeck install` places it differently, under `~/.config/termdeck/installs/<terminal>/`, because a directory a terminal watches for configuration is no place for an image: iTerm2 reads every entry in `DynamicProfiles/` as a Dynamic Profile, a subdirectory included. `termdeck capabilities` prints the contract directly from the same capability registry used by the exporters.

### Installing a package

`termdeck install` puts the package where its terminal reads it, and takes it back on request:

```sh
termdeck install tokyo-midnight --target iterm2 --profile glass
termdeck install ember-forge --target kitty
termdeck install carbon-mono --target alacritty
termdeck install --all --target iterm2      # every theme, for a terminal with a picker
termdeck sync                               # bring every terminal you installed into up to date
termdeck uninstall --target kitty
```

`termdeck sync` needs no arguments: the receipt already records which terminal holds which theme under which profile, so it re-applies Ghostty, republishes the theme list if it was published, and re-installs every recorded theme. It is the one command to run after upgrading Termdeck, when a new version writes something the old one did not. A theme that no longer exists in the catalog is reported rather than skipped in silence.

One verb, two halves: **install** makes a theme available to a terminal, **apply** activates it in Ghostty. `--all` installs the whole catalog, and is refused for Kitty and Alacritty because a single `include` or `import` can only point at one theme.

Termdeck keeps a receipt of every file it wrote, at `~/.config/termdeck/installs.json`, so uninstalling removes exactly those and never guesses from a naming convention. Where a terminal needs a line adding to a configuration file you own — Kitty's `include` — it goes inside a marked block with a timestamped backup taken first, exactly as the Ghostty integration works. If you had no such file and Termdeck wrote it for you, uninstalling removes it rather than leaving it behind empty, and no backup is taken of a file whose only contents are Termdeck's own block. A terminal that is not installed is reported rather than having a configuration directory created for it.

What a terminal cannot represent is said when you install, not only in the table below. Alacritty has no background image, so a theme installed there is colours, padding and cursor; asking it for translucency with no artwork behind it shows your desktop, which `--profile focus` avoids. And for iTerm2, installing a theme is not choosing it: the profile list is still yours to open.

Kitty and Alacritty are each pointed at one theme file, so installing a second theme replaces the first and takes its files with it. iTerm2 reads a whole directory of Dynamic Profiles, so installs accumulate there and you choose among them.

| Terminal | How a theme gets there | What Termdeck adds to a file you own |
| --- | --- | --- |
| **Ghostty** | `termdeck apply <theme>` | A marked block in its config |
| **iTerm2** | `termdeck install <theme> --target iterm2` | Nothing — it watches its Dynamic Profiles directory |
| **Kitty** | `termdeck install <theme> --target kitty` | One `include`, in a marked block |
| **Alacritty** | `termdeck install <theme> --target alacritty` | One `import`, in a marked block |

Alacritty is the one case Termdeck can refuse. TOML does not allow the same table twice, so if your `alacritty.toml` already declares `[general]` or an `import` of its own, adding a second would stop Alacritty parsing the file. Termdeck writes the theme, leaves your configuration alone, and hands you the single line to add — pointing at a fixed path, so you only ever add it once:

```toml
import = ["~/.config/alacritty/termdeck.toml"]
```

Alacritty loads the importing file last, so anything you set in your own `alacritty.toml` still wins over the imported theme.

## The startup greeting

A terminal that opens on an empty prompt shows none of the theme you chose. `termdeck greeting` fills that first screen, and you pick what goes in it:

```sh
termdeck greeting                                   # see it, and the blocks available
termdeck greeting --blocks mark,palette,git         # try a different set
termdeck greeting install --blocks mark,palette,system,clock
termdeck greeting uninstall
```

| Block | Shows | Costs |
| --- | --- | --- |
| `mark` | The Termdeck mark in the theme's accent | nothing |
| `palette` | All sixteen colours as a strip | nothing |
| `system` | User, host, kernel, uptime | three forks |
| `git` | Branch and whether it is dirty, inside a repository | one `git` call |
| `clock` | A greeting that changes with the hour, and the date | one fork |

`git` is the one block left out of the default set, because it runs `git` in every directory you open a shell in.

**It is one greeting, not one per theme.** Everything is painted in ANSI colour indices rather than hex, and indices 0-15 are exactly what a theme repaints — so the greeting wears whichever theme is active, in whichever terminal, and switching theme regenerates nothing. A test asserts that no hex colour and no truecolour escape ever reaches the generated script.

**It is generated shell, not a `termdeck` call.** Measured on the machine it was written for, starting Node costs 147 ms and sourcing a shell script costs 0.82 ms — and this runs on every window, tab, and split. Termdeck writes `~/.config/termdeck/greeting.sh` and adds one guarded line to your `.zshrc` or `.bashrc`, inside a marked block with a backup taken first. The line tests for the file first, so a dotfile carried to a machine without Termdeck does nothing there instead of failing on every new shell. fish is refused by name rather than handed POSIX it cannot run.

The script prints only when stdout is a terminal and the shell is interactive, so `ssh host command`, cron, and scp are untouched. Its body is a subshell, so it leaves no variable behind. And it returns zero when it prints nothing — a short-circuited `&&` left its own failure as the exit status, which made a new shell start with `$?` set to `1` and prompts that report the last status show an error that never happened.

`termdeck greeting` prints the greeting by running the very script your shell will run, so the preview cannot promise something a new terminal will not show.

In the Control Center, <kbd>G</kbd> shows the greeting inside the theme you are browsing rather than the one your terminal is currently wearing — the indexed escapes are translated to that theme's colours for the preview only, so the script stays universal while the preview shows the selection. It is rendered once and repainted as you browse, so moving through the catalog with it open costs no further shells.

`termdeck sync` regenerates the script, which matters when a new version of Termdeck writes a better one than the copy on disk. Changing theme never needs a regeneration.

## Safe by design

Termdeck does not replace your Ghostty configuration.

- It owns only a clearly marked managed block.
- It creates a backup before every change.
- Theme files and wallpaper assets are installed under `~/.config/termdeck`.
- `termdeck uninstall` removes the managed integration and keeps a recovery copy.
- Ghostty is asked to validate the managed block before your configuration is opened at all.
- Palette previews never modify the active terminal.
- `termdeck install` writes into another terminal's directory only when asked, keeps a receipt of every file, and backs up any configuration of yours it adds a line to.
- `termdeck export` writes to `./dist/` and installs nothing.
- Update checks only read a public release feed; nothing is installed without an explicit confirmation.

On macOS, Ghostty is managed at `~/Library/Application Support/com.mitchellh.ghostty/config`. Some opacity and titlebar changes can require a full Ghostty restart.

## Updates

Opening the Control Center checks for updates in the background. The first frame is never delayed by it: when an answer arrives, an alert names every version it would change and the exact command it would run.

- **Termdeck** is compared against the published release. The upgrade command follows how this copy was installed — Homebrew, the curl installer, or npm. A source checkout is reported and never modified.
- **Themes** are versioned independently. When the catalog has moved past the version recorded in your Ghostty config, the alert offers to apply it again.

Nothing is installed, downloaded, or re-applied until the alert is answered with <kbd>Y</kbd>. <kbd>N</kbd> postpones that release and keeps it one <kbd>U</kbd> away.

```sh
termdeck update          # check, report, and ask before changing anything
termdeck update --yes    # same, unattended
```

The check reads the public release feed once a day and caches the answer in `~/.config/termdeck/updates.json`. Setting `TERMDECK_NO_UPDATE_CHECK=1` turns it off entirely and leaves the local theme comparison as the only report.

## Versioning

Termdeck and every theme use independent [Semantic Versioning](https://semver.org/):

- **Termdeck version** tracks the application, dashboard, installers, and exporters.
- **Theme version** tracks palette, wallpaper, metadata, and visual tuning for that theme.
- Applied state records both versions, making screenshots and bug reports reproducible.

See the complete [changelog](CHANGELOG.md). The currently installed build can always identify itself with `termdeck version`.

<details>
<summary><strong>Power-user commands</strong></summary>

The visual Control Center is the default, but every action remains scriptable:

```sh
termdeck list
termdeck preview tokyo-midnight
termdeck apply nordic-aurora --profile focus
termdeck cycle --profile glass
termdeck random
termdeck export cyber-circuit --target iterm2 --profile glass
termdeck capabilities
termdeck status
termdeck update
termdeck doctor
termdeck uninstall
```

</details>

<details>
<summary><strong>Theme authoring and preview generation</strong></summary>

Theme definitions live in `themes/*.json` and require a SemVer version, category, order, wallpaper, provenance, foreground/background colors, cursor, selection colors, and exactly sixteen ANSI colors. An optional `icon` object overrides the Ghostty dock icon derived from the palette.

```sh
npm run previews
npm run notices
npm run check
```

`npm run previews` deterministically rebuilds every terminal screenshot from the real theme metadata and wallpaper. `npm run notices` generates the legal artwork inventory from that same catalog. Missing or incomplete provenance makes `npm run check` fail, so future themes cannot be added without attribution.

</details>

## Project

- **Release:** [v0.8.0](https://github.com/iCosiSenpai/termdeck/releases/tag/v0.8.0)
- **Repository:** [github.com/iCosiSenpai/termdeck](https://github.com/iCosiSenpai/termdeck)
- **Homebrew tap:** [github.com/iCosiSenpai/homebrew-tap](https://github.com/iCosiSenpai/homebrew-tap)
- **Author:** [github.com/iCosiSenpai](https://github.com/iCosiSenpai)
- **Issues and ideas:** [Termdeck issue tracker](https://github.com/iCosiSenpai/termdeck/issues)

Source code, Core Theme data, and original Core artwork are MIT licensed. Special Editions are unofficial fan works; third-party names, characters, marks, and source properties remain with their respective rights holders. Termdeck is not affiliated with or endorsed by those rights holders. Per-theme terms and attribution are generated from the catalog in the [wallpaper notice](assets/wallpapers/NOTICE.md).

<div align="center">

**Build a terminal worth looking at.**

[⭐ Star Termdeck](https://github.com/iCosiSenpai/termdeck) · [Follow @iCosiSenpai](https://github.com/iCosiSenpai)

</div>
