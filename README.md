# VectorDraw Studio

> 🌐 **官网与在线工作台（打开浏览器直接用）**：https://fitoe.github.io/vectordraw/
> ⬇️ **Rust 绿色单文件桌面版下载（Windows x86_64，双击即用）**：[vectordraw-windows-x86_64.exe](https://github.com/fitoe/vectordraw/releases/download/v0.3.0/vectordraw-windows-x86_64.exe) · [全部 Releases](https://github.com/fitoe/vectordraw/releases/tag/v0.3.0)

Open-source **CorelDRAW-parity** vector graphics design studio built as a **thin outer application shell** on top of the [`vectorfilm-plugin-editor`](https://github.com/fitoe/vectorfilm/tree/main/plugins/vectorfilm-plugin-editor) framework.

## Architecture: Core in Framework, Shell in VectorDraw

All geometry, Bezier node continuity, shaping booleans, interactive effects, CMYK color management, and print exporters live inside **`vectorfilm-plugin-editor`**. `vectordraw` contains **only the outer CorelDRAW-style UI & thin RPC launcher**.

### CorelDRAW Feature Matrix Covered

- **Full Toolbox**: Pick (`V`), Shape/Node Bezier Editor (`A`), Rectangle / Rounded Rect (`R`), Ellipse (`O`), Star (`S`), Polygon (`Y`), Spiral (`G`), Graph Paper (`D`), Artistic Text (`T`), Path Text (`Fit Text to Path`), Knife Split, Hand Pan (`H`).
- **Transforms & Organization**: Exact Move, Duplicate (`Ctrl+D`), Rotate, Mirror H/V, Skew, Group/Ungroup (`Ctrl+G` / `Ctrl+U`), Lock/Unlock, Z-Order (Front/Back/Forward/Backward), Align & Distribute H/V, Unlimited Undo/Redo.
- **All 7 CorelDRAW Shaping Booleans**: `Weld`, `Trim`, `Intersect`, `Simplify`, `Front Minus Back`, `Back Minus Front`, `Create Boundary`.
- **Signature Interactive Effects**: `Contour`, `Blend`, `Envelope`, `2.5D Extrude`, `Drop Shadow`, `PowerClip` container clipping, `Fountain Fill` (Linear/Radial gradient), Dashed Outline Pen.
- **Print & Multi-Page Prepress**: Multi-page tabs, Page Presets (`A4`, `A4 Landscape`, `Business Card 90×54mm`, `1080p`), Orientation Flip, Bleed lines, Guidelines, Vertical CMYK Palette (Left-click = Fill, Right-click = Stroke, `✕` = None).
- **File I/O**: Save/Load `.vdraw`, Export **SVG**, **CMYK PDF 1.4**, **CMYK EPS 3.0**, **PNG**, and **VectorFilm `.json` Animation**.

## Quick Start

```powershell
cargo run --release
# Open http://127.0.0.1:7980 in your browser
```

## License

Apache-2.0
