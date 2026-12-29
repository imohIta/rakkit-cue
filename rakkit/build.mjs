// Builds the Rakkit page of the game and copies what it needs into the
// Rakkit application, where it is served from /cue/.
//
//   node rakkit/build.mjs [path to Rakkit's public/cue]
//
// Run it after `yarn build`. The page is made from dist/index.html so that it
// follows the original game's markup: only the playing area is kept. The
// about panel, the lobby and every link to another site are left out.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const dist = join(root, "dist")
const target = resolve(process.argv[2] ?? join(root, "..", "rakkit", "public", "cue"))

const original = readFileSync(join(dist, "index.html"), "utf8")
const main = original.slice(original.indexOf("<main>"), original.indexOf("</main>") + "</main>".length)
const lobbyStart = main.indexOf('<div id="lobbyContainer">')
if (main.length < 1000 || lobbyStart === -1) {
  throw new Error("dist/index.html no longer has the layout this script expects.")
}
// The lobby is the last thing inside <main>.
const playingArea = main.slice(0, lobbyStart) + "</main>"

const styles = ["fonts", "index", "aiminputs", "powerinput", "notification", "tray", "chat", "menu", "wood"]
const scripts = ["three_core", "three_module", "three_examples", "messaging", "index"]

const page = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Rakkit cue game</title>
    <meta name="robots" content="noindex" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=0, viewport-fit=cover" />
${styles.map((name) => `    <link rel="stylesheet" href="css/${name}.css" />`).join("\n")}
    <link rel="stylesheet" href="rakkit.css" />
${scripts.map((name) => `    <script defer src="${name}.js"></script>`).join("\n")}
  </head>
  <body>
    ${playingArea}
    <!-- This game is free software under the GNU GPL, version 3. Its source code: see SOURCE.txt beside this page. -->
  </body>
</html>
`
writeFileSync(join(dist, "rakkit.html"), page)

rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })
const copy = (from, to = from) => cpSync(join(dist, from), join(target, to), { recursive: true })

copy("rakkit.html", "index.html")
copy("css")
copy("sounds")
mkdirSync(join(target, "assets"))
copy("assets/wave.jpg")
mkdirSync(join(target, "models"))
for (const file of readdirSync(join(dist, "models"))) {
  if (file.includes(".min.")) copy(`models/${file}`)
}
// The named bundles, and the numbered ones webpack loads on demand.
for (const file of readdirSync(dist)) {
  if (scripts.some((name) => file === `${name}.js`) || /^\d+\.js$/.test(file)) copy(file)
}
cpSync(join(root, "rakkit", "rakkit.css"), join(target, "rakkit.css"))
cpSync(join(root, "LICENSE"), join(target, "LICENSE.txt"))
cpSync(join(root, "rakkit", "SOURCE.txt"), join(target, "SOURCE.txt"))
if (!existsSync(join(target, "index.js"))) {
  throw new Error("dist/index.js is missing: run `yarn build` first.")
}
console.log(`Rakkit cue game written to ${target}`)
