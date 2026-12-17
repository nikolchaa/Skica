# Skica

A fast pixel art editor and animator that runs in the browser.

![Skica with a sunrise animation open](assets/screenshot.png)

## Features

- **Drawing:** pencil with pixel-perfect strokes, eraser, fill, line, rectangle and ellipse, and colour picker. Brush size and shape, mirroring, and Shift-click for a straight line from where the last stroke ended.
- **Selecting:** rectangles and a magic wand, with Shift adding, Alt taking away and both keeping the overlap. The Move tool lifts what's selected as floating pixels: drag inside to move them, a handle to scale, outside to turn; Enter puts them down and Esc puts them back.
- **Guides:** rulers along the canvas to pull guides from, a tile grid every so many pixels, and centre lines.
- **Tabs:** any number of sprites open at once, each kept in the browser between visits. Closed ones wait under File → Backups.
- **Animation:** layers with opacity and locking, frames with their own durations, and tags that play forward, in reverse or ping-pong. Onion skin and a live preview.
- **Colour:** HSV picker with alpha, palettes from GIMP (`.gpl`), JASC (`.pal`) and plain hex files, or from the colours a sprite already uses.
- **Export:** PNG at any whole scale, animated GIF, sprite sheets with JSON for game engines, and each frame as a PNG in a zip.
- **Open:** PNG, WebP, BMP and JPEG images, the first frame of a GIF, palettes and hwfetch logos, by menu or by dropping them on the window.
- **Paste** pictures from other apps. One bigger than the canvas opens a dialog to scale it down, smoothly or keeping hard pixels, cut it to a few colours or the palette's, then paste it or start a new sprite from it. Edit → Paste image (Ctrl+Shift+V) opens it for any picture.
- **Phones and tablets:** the panels fold into a drawer, two fingers pinch and pan, and once a pen such as the S-Pen has drawn, fingers only move around, so a resting palm can't draw. The pen's side button draws in the second colour.
- **Undo** for everything, and your work stays in the browser between visits. Nothing is uploaded anywhere.

Press <kbd>?</kbd> for the keyboard shortcuts.

## hwfetch logos

Skica opens and saves [hwfetch](https://github.com/nikolchaa/hwfetch) logo files. It shows the logo the way hwfetch prints it, two pixels to a character, beside sample info in the accent colour. Pick the accent from the logo's colours, set the distro IDs it stands for, and save it back as text. Logos are limited to 9 colours, and the preview says when a sprite has more.

![The hwfetch logo dialog](assets/hwfetch.png)

## Development

```sh
npm install
npm run dev      # http://localhost:5173
npm test
npm run build    # static site in dist/
```

The editor itself lives in `src/lib` and has no dependencies; React only draws the panels around it.

## Project files

`.skica` files are JSON: size, palette, layers, frames and tags, with each cel's pixels run-length encoded and stored as base64.
