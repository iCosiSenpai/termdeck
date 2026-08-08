import fs from "node:fs";
import path from "node:path";
import { projectRoot } from "./catalog.js";
import { exportTheme } from "./exporters.js";
import { getProfile } from "./profiles.js";
import { terminalCapabilities } from "./capabilities.js";

export function writeThemeExport({ theme, target, output, profileName = "cozy", assetDir = null }) {
  const source = path.join(projectRoot, theme.wallpaper);
  fs.mkdirSync(path.dirname(output), { recursive: true });

  let wallpaperFile = null;
  if (terminalCapabilities[target]?.wallpaper) {
    if (!fs.existsSync(source)) throw new Error(`Wallpaper asset missing: ${source}`);
    // Where the artwork goes is the caller's to decide, because a directory a
    // terminal watches for configuration is no place to put an image: iTerm2 reads
    // every entry in DynamicProfiles as a profile, and reported one error for the
    // assets directory and another for each file inside it. An export, which nothing
    // is watching, keeps its artwork beside the package it belongs to.
    const directory = assetDir || path.join(path.dirname(output), "assets");
    wallpaperFile = path.join(directory, path.basename(source));
    fs.mkdirSync(directory, { recursive: true });
    fs.copyFileSync(source, wallpaperFile);
  }

  const content = exportTheme(theme, target, {
    profile: getProfile(profileName),
    profileName,
    wallpaperPath: wallpaperFile || undefined,
  });
  fs.writeFileSync(output, content);
  return { output, wallpaperFile, profileName };
}
