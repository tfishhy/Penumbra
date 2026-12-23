# Moves: changing how light feels

A move is a word with a fixed meaning, so "make it pop" becomes something you can do. Apply them to scene options:

```sh
npx penumbra-light directions blinds | npx penumbra-light move bolder warmer
```

or in code, `applyMoves(options, ["bolder", "warmer"])` from `penumbra-light/design`. With no words, `npx penumbra-light move` lists them. Each prints the new options and anything the critique finds in them.

| Move | Ask for it when | What it does |
|---|---|---|
| `bolder` | It's fine and nobody will remember it | Stronger, lower key light (longer shadows), less fill |
| `quieter` | It competes with the content | Weaker, higher key, more fill, half the haze and glare |
| `warmer` / `cooler` | It feels clinical / stuffy | Colour toward lamplight / daylight |
| `softer` / `crisper` | Edges are harsh / mushy | Larger / smaller source |
| `darker` / `brighter` | It should feel like evening / it's gloomy | The room's `night`, keeping enough sky to read by |
| `hazier` | The light has no body | Haze and dust on the key light only |
| `entrance` | The lighting is just there; a hero that should open | The lights come on one after another, the key light last; the sky stays, so the page can be read meanwhile |
| `alive` | It holds too still; a page people stay on | The most colourful light goes through its own hue and the two beside it, once in 24 s, and drifts a little |
| `distill` | It's busy | Keeps the key light and the sky; drops the rest |

## How to use them

- **One or two at a time, then look.** Three `bolder`s is not three times as good.
- **Contrast is the key light against the sky** (`ambient`). To make one element stand out, take light away from the others before adding any to it.
- **Say what you moved** in the reply and in `LIGHTING.md`: "bolder: key 0.4 to 0.54, sun from 40° to 31°".
- **Heights are moves too.** Often the answer to "bolder" is one hero raised from 8 to 20 and everything else lowered to 3, with the lights untouched.
