# claude-code-mods

Mods for [Claude Code](https://claude.com/claude-code): small plugins that change how its terminal interface looks or behaves. Each folder in this repository is one mod, and the repository is the marketplace they install from.

| Mod | What it does | Needs |
| --- | --- | --- |
| [`matrix-rain`](#matrix-rain) | Digital rain behind the conversation while Claude is working | The fullscreen terminal layout |

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install matrix-rain --marketplace sahilsaggar/claude-code-mods
```

Answer `y` to add the marketplace, then pick a scope: `user` turns the mod on in every project. It is active as soon as the install finishes.

The same thing from a shell:

```
claude plugin install matrix-rain --marketplace sahilsaggar/claude-code-mods
```

To update or remove it later:

```
claude plugin marketplace update claude-code-mods
claude plugin update matrix-rain
claude plugin uninstall matrix-rain
```

An update applies the next time Claude Code starts.

## matrix-rain

Green digital rain, in the style of the film, falls behind the conversation while Claude is working. It starts when a turn starts and fades out when the turn ends, so it also tells you at a glance whether Claude is still busy.

- Streams of half-width katakana, digits and a few signs run down the window's columns: a bright head over a tail that dies away to dark green.
- Each glyph stays where it was written and flickers to another now and then.
- Some columns stand further back, dimmer and slower.
- The rain shows only in cells the interface leaves blank. It never covers text, and it is hidden while a dialog or question is open.

### What it needs

- **The fullscreen terminal layout.** This is the one requirement people miss. Add `"tui": "fullscreen"` to `~/.claude/settings.json` and restart Claude Code. The rain does not draw on the main (scrolling) screen, in the desktop or mobile apps, or in an editor extension.
- **Motion allowed.** Claude Code does not draw it while reduced motion or a screen reader is on.
- **A font with half-width katakana** (U+FF66 to U+FF9D). Most terminals fall back to a system font that has them.
- **A recent Claude Code.** The mod was built and tested on version 2.1.346; older builds may not load it.

### Commands

| Command | What it does |
| --- | --- |
| `/matrix-rain` | Turns the rain off, or back on |
| `/matrix-rain on` | Turns it on |
| `/matrix-rain off` | Turns it off |
| `/matrix-rain dim` | The default look: half brightness with green heads, easy to read over |
| `/matrix-rain film` | Brighter, with white heads, closer to the film |

The look and the on/off choice are remembered across sessions.

### No rain?

Work down this list:

1. Is Claude working? The rain falls only during a turn. Try a prompt that takes a while.
2. Is the layout fullscreen? See [What it needs](#what-it-needs).
3. Is it switched off? Run `/matrix-rain on`.
4. Is the window full of text? The rain shows only in blank cells, so a screen packed with long lines leaves it little room. A wider window, or a fresh conversation, shows more of it.
5. Is reduced motion on in Claude Code's settings?
6. Is the mod loaded? `claude plugin list` should show `matrix-rain` as enabled.

### What it does on your machine

The whole mod is one file, [`matrix-rain/hooks/register.tsx`](matrix-rain/hooks/register.tsx), short enough to read before you install it.

- It draws one layer under the interface and repaints it about fifteen times a second while a turn runs. When Claude is idle it does nothing.
- It saves two settings, the look and on/off, in the mod's own store.
- It makes no network requests and reads and writes no files. It hears when a turn starts and ends, only to redraw, and does not use or keep your prompts, the conversation or tool calls.

### Limits

- Glyphs are the size of your terminal's text. A terminal cannot draw them larger, make them glow or mirror them as the film does.
- A terminal cannot blend a translucent layer over the rain, so `dim` and `film` differ in the colors themselves.
- Colors are chosen for a dark terminal background.

### Working on it

From the repository's top folder:

```
claude plugin validate matrix-rain     # check the manifest and the hooks module
claude plugin test matrix-rain         # run the tests in matrix-rain/tests/
claude --plugin-dir matrix-rain        # start a session with this copy loaded
```

Brightness, density and the glyph set are constants near the top of `register.tsx`; speed and tail length are set in its `respawn` function.

## License

MIT, see [LICENSE](LICENSE).

These mods are fan-made and are not affiliated with or endorsed by Anthropic, or by the makers or owners of The Matrix.
