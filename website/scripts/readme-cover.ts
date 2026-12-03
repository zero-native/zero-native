// Writes public/brand/readme-cover-{light,dark}.svg, the README's cover (GitHub shows the dark one in dark mode): the
// name and what it is on the left; a TSX file and the same screen drawn by Jetpack Compose and SwiftUI on the right.
// Brand: the mark (two arcs, Android green and Swift orange dots), ink #0E1116. `bun run brand` runs this, then makes
// the PNGs (the README uses PNGs: GitHub draws an SVG's text in whatever font the viewer has).
import { writeFileSync } from "node:fs"
import { join } from "node:path"

const out = join(import.meta.dir, "..", "public", "brand")
type Theme = { bg: string; ink: string; muted: string; card: string; line: string; code: string; codeMuted: string; codeBg: string; phone: string; screen: string; row: string }
const light: Theme = { bg: "#F5F6F8", ink: "#0E1116", muted: "#5B6472", card: "#FFFFFF", line: "#E3E6EB", code: "#E6E9EE", codeMuted: "#8A93A0", codeBg: "#0E1116", phone: "#0E1116", screen: "#FFFFFF", row: "#EEF0F3" }
const dark: Theme = { bg: "#0E1116", ink: "#FFFFFF", muted: "#A9B1BC", card: "#171B22", line: "#262C36", code: "#E6E9EE", codeMuted: "#7D8693", codeBg: "#171B22", phone: "#2A303A", screen: "#F5F6F8", row: "#E6E9EE" }
const GREEN = "#3DDC84", ORANGE = "#F05138", BLUE = "#2563EB"
const SANS = "Segoe UI, Helvetica Neue, Arial, sans-serif"
const MONO = "Cascadia Mono, Consolas, Menlo, monospace"

function mark(x: number, y: number, size: number, ink: string): string {
  const s = size / 336
  return `<g transform="translate(${x} ${y}) scale(${s}) translate(-88 -88)"><g fill="none" stroke="${ink}" stroke-width="56" stroke-linecap="round"><path d="M384 233.4 A130 130 0 0 1 233.4 384"/><path d="M128 278.6 A130 130 0 0 1 278.6 128"/></g><circle cx="347.9" cy="164.1" r="36" fill="${ORANGE}"/><circle cx="164.1" cy="347.9" r="36" fill="${GREEN}"/></g>`
}

function chip(x: number, y: number, label: string, dot: string, t: Theme): string {
  const w = chipWidth(label)
  return `<g><rect x="${x}" y="${y}" width="${w}" height="48" rx="24" fill="${t.card}" stroke="${t.line}" stroke-width="2"/><circle cx="${x + 28}" cy="${y + 24}" r="7" fill="${dot}"/><text x="${x + 46}" y="${y + 32}" font-family="${SANS}" font-size="21" font-weight="600" fill="${t.ink}">${label}</text></g>`
}

function chipWidth(label: string): number {
  return 46 + label.length * 9.7 + 24
}

// A phone with the counter screen: a title row, a big number, a button, two list rows.
function phone(x: number, y: number, label: string, dot: string, t: Theme, round: number, ios: boolean): string {
  const w = 150, h = 300
  const camera = ios
    ? `<rect x="${x + w / 2 - 22}" y="${y + 15}" width="44" height="12" rx="6" fill="#0E1116"/>`
    : `<circle cx="${x + w / 2}" cy="${y + 20}" r="5" fill="#0E1116"/>`
  return `<g>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${round}" fill="${t.phone}"/>
  <rect x="${x + 7}" y="${y + 7}" width="${w - 14}" height="${h - 14}" rx="${round - 6}" fill="${t.screen}"/>
  ${camera}
  <rect x="${x + 22}" y="${y + 40}" width="64" height="8" rx="4" fill="#C9CED6"/>
  <text x="${x + 22}" y="${y + 92}" font-family="${SANS}" font-size="38" font-weight="700" fill="#0E1116">12</text>
  <text x="${x + 22}" y="${y + 114}" font-family="${SANS}" font-size="15" fill="#5B6472">taps</text>
  <rect x="${x + 22}" y="${y + 132}" width="${w - 44}" height="36" rx="18" fill="${BLUE}"/>
  <text x="${x + w / 2}" y="${y + 156}" text-anchor="middle" font-family="${SANS}" font-size="15" font-weight="600" fill="#FFFFFF">Tap me</text>
  <rect x="${x + 22}" y="${y + 186}" width="${w - 44}" height="30" rx="10" fill="${t.row}"/>
  <rect x="${x + 22}" y="${y + 224}" width="${w - 44}" height="30" rx="10" fill="${t.row}"/>
  <circle cx="${x + 32}" cy="${y + h + 30}" r="7" fill="${dot}"/>
  <text x="${x + 46}" y="${y + h + 37}" font-family="${SANS}" font-size="19" font-weight="600" fill="${t.ink}">${label}</text>
</g>`
}

function code(x: number, y: number, t: Theme): string {
  const w = 360, h = 300
  const kw = "#7AA2F7", str = "#9ECE6A", tag = "#F7768E", attr = "#E0AF68"
  const lines = [
    `<tspan fill="${kw}">const</tspan> count = <tspan fill="${attr}">signal</tspan>(0)`,
    ``,
    `<tspan fill="${tag}">&lt;Column</tspan> <tspan fill="${attr}">gap</tspan>={12}<tspan fill="${tag}">&gt;</tspan>`,
    `  <tspan fill="${tag}">&lt;Text&gt;</tspan>{count()}<tspan fill="${tag}">&lt;/Text&gt;</tspan>`,
    `  <tspan fill="${tag}">&lt;Pressable</tspan> <tspan fill="${attr}">onPress</tspan>={inc}<tspan fill="${tag}">&gt;</tspan>`,
    `    <tspan fill="${tag}">&lt;Text&gt;</tspan><tspan fill="${str}">Tap me</tspan><tspan fill="${tag}">&lt;/Text&gt;</tspan>`,
    `  <tspan fill="${tag}">&lt;/Pressable&gt;</tspan>`,
    `<tspan fill="${tag}">&lt;/Column&gt;</tspan>`,
  ]
  const text = lines.map((l, i) => `<text x="${x + 26}" y="${y + 84 + i * 26}" font-family="${MONO}" font-size="17" fill="${t.code}" xml:space="preserve">${l}</text>`).join("\n  ")
  return `<g>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18" fill="${t.codeBg}" stroke="${t.line}" stroke-width="2"/>
  <circle cx="${x + 26}" cy="${y + 28}" r="6" fill="#3A414D"/><circle cx="${x + 46}" cy="${y + 28}" r="6" fill="#3A414D"/><circle cx="${x + 66}" cy="${y + 28}" r="6" fill="#3A414D"/>
  <text x="${x + w - 24}" y="${y + 34}" text-anchor="end" font-family="${MONO}" font-size="15" fill="${t.codeMuted}">Home.tsx</text>
  ${text}
</g>`
}

function cover(t: Theme): string {
  const W = 1600, H = 470
  const cx = 822, cy = 70
  const p1 = 1226, p2 = 1394, py = 56
  const from = { x: cx + 360, y: cy + 150 }
  const arrows = `<g fill="none" stroke="${t.muted}" stroke-width="2.5" stroke-linecap="round" opacity="0.55">
  <path d="M${from.x + 12} ${from.y} L ${p1 - 14} ${from.y}"/>
  <path d="M${p1 - 22} ${from.y - 7} L ${p1 - 14} ${from.y} L ${p1 - 22} ${from.y + 7}"/>
</g>`
  const chips: [string, string][] = [["Half the app size", GREEN], ["Fast cold starts", ORANGE], ["OTA built in", BLUE]]
  let x = 82
  const chipSvg = chips.map(([label, dot]) => { const c = chip(x, 322, label, dot, t); x += chipWidth(label) + 14; return c }).join("")
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<rect width="${W}" height="${H}" rx="28" fill="${t.bg}"/>
${mark(80, 82, 88, t.ink)}
<text x="190" y="150" font-family="${SANS}" font-size="78" font-weight="700" letter-spacing="-2" fill="${t.ink}">zero-native</text>
<text x="82" y="230" font-family="${SANS}" font-size="30" fill="${t.ink}">Native Android and iOS apps from TSX.</text>
<text x="82" y="270" font-family="${SANS}" font-size="23" fill="${t.muted}">Drawn by Jetpack Compose and SwiftUI. No React at runtime.</text>
${chipSvg}
${code(cx, cy, t)}
${arrows}
${phone(p1, py, "Compose", GREEN, t, 24, false)}
${phone(p2, py, "SwiftUI", ORANGE, t, 32, true)}
</svg>`
}

for (const [name, t] of [["light", light], ["dark", dark]] as const) writeFileSync(`${out}/readme-cover-${name}.svg`, cover(t))

