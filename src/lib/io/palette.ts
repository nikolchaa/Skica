import { blue, type Color, green, parseHex, red, rgba, toHex } from '../color'

/** Reads GIMP `.gpl`, JASC `.pal` or one hex colour per line. */
export function parsePalette(text: string): Color[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim())
  if (lines[0] === 'JASC-PAL') {
    return lines
      .slice(3)
      .map((l) => l.split(/\s+/).map(Number))
      .filter((n) => n.length >= 3 && n.slice(0, 3).every((v) => v >= 0 && v <= 255))
      .map(([r, g, b]) => rgba(r, g, b))
  }
  if (lines[0] === 'GIMP Palette') {
    return lines
      .slice(1)
      .filter((l) => l && !l.startsWith('#') && !/^(Name|Columns):/.test(l))
      .map((l) => l.split(/\s+/).slice(0, 3).map(Number))
      .filter((n) => n.length === 3 && n.every((v) => v >= 0 && v <= 255))
      .map(([r, g, b]) => rgba(r, g, b))
  }
  return lines.map(parseHex).filter((c) => c !== null)
}

export function writeGpl(colors: Color[], name: string): string {
  const rows = colors.map((c) => `${red(c)} ${green(c)} ${blue(c)}\t${toHex(c, false)}`)
  return `GIMP Palette\nName: ${name}\nColumns: 8\n#\n${rows.join('\n')}\n`
}

export function writeHex(colors: Color[]): string {
  return colors.map((c) => toHex(c, false).slice(1)).join('\n') + '\n'
}
