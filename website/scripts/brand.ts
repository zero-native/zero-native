// Makes the PNG and ICO files of the zero-native icon from the SVGs in public/brand/, and the README cover
// (scripts/readme-cover.ts writes its SVGs).
//
//   bun run brand      (in website/) writes public/brand/*.png, public/favicon.ico, public/favicon.svg
//
// The SVGs are the source; the PNGs are committed so the site build doesn't need this step. Run it again after
// changing an SVG.
import { Resvg } from "@resvg/resvg-js"
import { copyFileSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import "./readme-cover" // writes the README cover's SVGs first

const pub = join(import.meta.dir, "..", "public")
const brand = join(pub, "brand")

function png(svgFile: string, size: number): Buffer {
  const svg = readFileSync(join(brand, svgFile), "utf8")
  return new Resvg(svg, { fitTo: { mode: "width", value: size }, font: { loadSystemFonts: true } }).render().asPng()
}

const out: Record<string, Buffer> = {}
for (const size of [16, 32, 48, 180, 192, 512, 1024]) out[`icon-${size}.png`] = png("icon.svg", size)
out["avatar-500.png"] = png("icon-square.svg", 500) // GitHub org avatar, npm: they round the corners themselves
out["social-card.png"] = png("social-card.svg", 1200)
out["readme-cover-light.png"] = png("readme-cover-light.svg", 1600)
out["readme-cover-dark.png"] = png("readme-cover-dark.svg", 1600)
for (const [name, data] of Object.entries(out)) writeFileSync(join(brand, name), data)

// favicon.ico with PNG images inside (every browser since 2010 reads them).
const sizes = [16, 32, 48]
const images = sizes.map((s) => out[`icon-${s}.png`])
const header = Buffer.alloc(6 + 16 * images.length)
header.writeUInt16LE(0, 0)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(images.length, 4)
let offset = header.length
images.forEach((img, i) => {
  const e = 6 + 16 * i
  header.writeUInt8(sizes[i], e)
  header.writeUInt8(sizes[i], e + 1)
  header.writeUInt16LE(1, e + 4) // colour planes
  header.writeUInt16LE(32, e + 6) // bits per pixel
  header.writeUInt32LE(img.length, e + 8)
  header.writeUInt32LE(offset, e + 12)
  offset += img.length
})
writeFileSync(join(pub, "favicon.ico"), Buffer.concat([header, ...images]))
copyFileSync(join(brand, "icon.svg"), join(pub, "favicon.svg"))
console.log(`wrote ${Object.keys(out).length} PNGs, favicon.ico and favicon.svg`)
