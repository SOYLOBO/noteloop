# Third-party software and assets

The [MIT license](LICENSE) covers the project’s own code, documentation and original example, “Amber Skies.” It does not relicense dependencies, fonts, model weights or any recordings a user imports. The example includes the composed note data and the rendered audio.

## Browser distribution

| Component | Use | License |
| --- | --- | --- |
| [Spotify Basic Pitch](https://github.com/spotify/basic-pitch-ts) | Model weights and note decoding | Apache-2.0 |
| [TensorFlow.js](https://github.com/tensorflow/tfjs) | Inference and WebAssembly runtime | Apache-2.0, with MIT-licensed portions in the Layers package |
| [Mediabunny](https://github.com/Vanilagy/mediabunny) | Media decoding and encoding | MPL-2.0 |
| [Tone.js MIDI](https://github.com/Tonejs/Midi), [jsPDF](https://github.com/parallax/jsPDF) | File exports | MIT |
| [Lucide](https://lucide.dev/license) | UI icons | ISC and MIT for Feather portions |
| [DM Sans](https://github.com/googlefonts/dm-fonts), [Manrope](https://github.com/googlefonts/manrope) | Fonts supplied by Fontsource | SIL OFL 1.1 |
| [Noto Music](https://github.com/notofonts/music) | Clef outlines converted to drawing commands in `src/clefs.js` | [SIL OFL 1.1](assets/noto-music-license.txt) |

The build bundles local copies of the model and the fonts. Dependency versions and integrity hashes are recorded in [package-lock.json](package-lock.json). Keep the generated `licenses.txt` with the static site. The standalone HTML includes these notices in its `licenses` element.

Mediabunny is bundled without source edits. Its source is in the `src/` directory of the exact npm archive linked in the generated notices and available after installation in `node_modules/mediabunny/src/`. If you modify MPL-covered files and distribute the result, make their corresponding source available under MPL-2.0.
