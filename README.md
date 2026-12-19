# VectorDraw Studio

Open-source **CorelDRAW-style** vector graphics design studio built as a **thin outer application shell** on top of the [`vectorfilm-plugin-editor`](https://github.com/fitoe/vectorfilm/tree/main/plugins/vectorfilm-plugin-editor) framework.

## Architecture: Thin Shell, Reusable Core

All geometry, Bezier node continuity (`Cusp` / `Smooth` / `Symmetric`), 7 CorelDRAW Shaping booleans, interactive effects (`Contour`, `Blend`, `Envelope`, `Extrude`, `Fit Text to Path`), CMYK color management, multi-page documents, and native print-ready PDF 1.4 / SVG / VectorFilm export live inside the reusable **`vectorfilm-plugin-editor`** framework.

`vectordraw` contains **only the outer studio UI & thin RPC host** (`src/main.rs` + `ui/`):

- **Top Menu & Context Property Bar**: Undo/Redo, 7 Shaping Booleans (`Weld`, `Trim`, `Intersect`, `Simplify`, `Front-Back`, `Back-Front`, `Boundary`), `Contour`, `Blend`, `Extrude`, `Envelope`, `Convert to Curves`, Align, Export SVG / CMYK PDF / VectorFilm `.json`.
- **Left Professional Toolbox**: Pick/Select, Shape/Node Editor, Rectangle, Ellipse, Star, Polygon, Text, Hand Pan.
- **Infinite Canvas + Dynamic Rulers + Multi-Page Tabs**: Zoom/pan around cursor, add & switch pages (`Page 1`, `Page 2`, ...).
- **Right Object Manager Docker & Signature Vertical CMYK Palette**: Left-click sets Fill, Right-click sets Outline/Stroke!

## Quick Start

```powershell
# Clone alongside vectorfilm (or point Cargo.toml to vectorfilm-plugin-editor)
cargo run --release
# Open http://127.0.0.1:7980 in your browser
```

## License

Apache-2.0
