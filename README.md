# claude-code-mods

Mods for [Claude Code](https://claude.com/claude-code). Each folder is one mod; this repository is the marketplace they install from.

| Mod | What it does |
| --- | --- |
| [`matrix-rain`](#matrix-rain) | Digital rain behind the conversation while Claude is working |

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install matrix-rain --marketplace sahilsaggar/claude-code-mods
```

Answer `y` to add the marketplace, then pick a scope. From a shell, the same thing is:

```
claude plugin install matrix-rain --marketplace sahilsaggar/claude-code-mods
```

## matrix-rain

Green digital rain, in the style of the film, falls behind the conversation while Claude is working and fades out when the turn ends.

- Streams of half-width katakana, digits and a few signs run down the window's columns, a bright head over a tail that dies away to dark green.
- Each glyph stays where it was written and flickers to another now and then.
- Some columns stand further back: dimmer and slower.
- The rain shows only in cells the interface leaves blank, so it never covers text, and it is hidden while a dialog is open.

### What it needs

- **The fullscreen terminal layout.** The rain is drawn under the fullscreen interface and nowhere else: set `"tui": "fullscreen"` in your Claude Code settings. It does not draw on the main screen, in the desktop or mobile apps, or in an editor.
- **Motion allowed.** Claude Code does not draw it while reduced motion or a screen reader is on.
- **A font with half-width katakana** (U+FF66 to U+FF9D). Most terminals fall back to a system font that has them.
- A Claude Code build with mods and the `Underlay` site. It was built and tested on Claude Code 2.1.346.

### Commands

| Command | What it does |
| --- | --- |
| `/matrix-rain` | Turns the rain off, or back on |
| `/matrix-rain on`, `/matrix-rain off` | Sets it either way |
| `/matrix-rain dim` | The default look: half brightness, green heads, easy to read over |
| `/matrix-rain film` | Brighter, with white heads, closer to the film |

The choice is remembered across sessions.

### Limits

- Glyphs are the size of your terminal's text; a terminal cannot draw them larger, glow them or mirror them.
- A terminal cannot blend a translucent layer, so `dim` and `film` differ in the colors themselves.
- On very large windows each frame is a few hundred kilobytes; the rain repaints about fifteen times a second.

### Working on it

```
claude plugin validate matrix-rain
claude plugin test matrix-rain
claude --plugin-dir matrix-rain
```

The whole mod is `matrix-rain/hooks/register.tsx`; its tests are in `matrix-rain/tests/`.

## License

MIT, see [LICENSE](LICENSE).

These mods are fan-made and are not affiliated with or endorsed by Anthropic, or by the makers or owners of The Matrix.
