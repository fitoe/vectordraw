(function () {
  'use strict';

  // Pure-browser mirror of vectorfilm-plugin-editor's EditorSession RPC protocol
  // so VectorDraw Studio runs 100% online on GitHub Pages with zero backend!
  const PALETTE = [
    ['Black', [0, 0, 0, 255]], ['90% Black', [26, 26, 26, 255]], ['70% Black', [77, 77, 77, 255]],
    ['50% Black', [128, 128, 128, 255]], ['20% Black', [204, 204, 204, 255]], ['White', [255, 255, 255, 255]],
    ['Cyan', [0, 160, 233, 255]], ['Sky Blue', [56, 189, 248, 255]], ['Royal Blue', [37, 99, 235, 255]],
    ['Indigo', [99, 102, 241, 255]], ['Violet', [139, 92, 246, 255]], ['Magenta', [228, 0, 127, 255]],
    ['Crimson', [225, 29, 72, 255]], ['Red', [239, 68, 68, 255]], ['Orange', [249, 115, 22, 255]],
    ['Amber', [245, 158, 11, 255]], ['Yellow', [250, 204, 21, 255]], ['Lime', [132, 204, 22, 255]],
    ['Green', [34, 197, 94, 255]], ['Emerald', [16, 185, 129, 255]], ['Teal', [20, 184, 166, 255]]
  ].map(([name, rgba]) => ({ name, rgba }));

  function hexToRgba(hex) {
    if (!hex || hex === 'none') return null;
    const h = hex.replace('#', '');
    if (h.length !== 6) return [99, 102, 241, 255];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 255];
  }

  function corner(x, y) { return { anchor: [x, y], handle_in: [x, y], handle_out: [x, y] }; }
  function rectPath(x, y, w, h) {
    return { closed: true, nodes: [corner(x, y), corner(x + w, y), corner(x + w, y + h), corner(x, y + h)] };
  }
  function ellipsePath(cx, cy, rx, ry) {
    const kx = rx * 0.5522848, ky = ry * 0.5522848;
    return {
      closed: true,
      nodes: [
        { anchor: [cx + rx, cy], handle_in: [cx + rx, cy - ky], handle_out: [cx + rx, cy + ky] },
        { anchor: [cx, cy + ry], handle_in: [cx + kx, cy + ry], handle_out: [cx - kx, cy + ry] },
        { anchor: [cx - rx, cy], handle_in: [cx - rx, cy + ky], handle_out: [cx - rx, cy - ky] },
        { anchor: [cx, cy - ry], handle_in: [cx - kx, cy - ry], handle_out: [cx + kx, cy - ry] }
      ]
    };
  }
  function polyPath(cx, cy, r, sides, innerRatio) {
    const isStar = innerRatio < 0.99;
    const total = isStar ? sides * 2 : sides;
    const nodes = [];
    for (let i = 0; i < total; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / total;
      const rad = isStar && i % 2 === 1 ? r * innerRatio : r;
      nodes.push(corner(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad));
    }
    return { closed: true, nodes };
  }
  function spiralPath(cx, cy, radius, turns) {
    const steps = Math.round(turns * 16), nodes = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, a = t * turns * Math.PI * 2, r = radius * t;
      nodes.push(corner(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
    }
    return { closed: false, nodes };
  }
  function graphPath(x, y, w, h, cols, rows) {
    const nodes = [corner(x, y), corner(x + w, y), corner(x + w, y + h), corner(x, y + h), corner(x, y)];
    for (let c = 1; c < cols; c++) { const gx = x + (w * c) / cols; nodes.push(corner(gx, y), corner(gx, y + h), corner(gx, y)); }
    for (let r = 1; r < rows; r++) { const gy = y + (h * r) / rows; nodes.push(corner(x, gy), corner(x + w, gy), corner(x, gy)); }
    return { closed: false, nodes };
  }
  function pathToSvgD(p) {
    if (!p || !p.nodes.length) return '';
    let d = `M ${p.nodes[0].anchor[0].toFixed(2)} ${p.nodes[0].anchor[1].toFixed(2)}`;
    const n = p.closed ? p.nodes.length : p.nodes.length - 1;
    for (let i = 0; i < n; i++) {
      const a = p.nodes[i], b = p.nodes[(i + 1) % p.nodes.length];
      d += ` C ${a.handle_out[0].toFixed(2)} ${a.handle_out[1].toFixed(2)}, ${b.handle_in[0].toFixed(2)} ${b.handle_in[1].toFixed(2)}, ${b.anchor[0].toFixed(2)} ${b.anchor[1].toFixed(2)}`;
    }
    return p.closed ? `${d} Z` : d;
  }
  function pathBounds(p) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of p.nodes) {
      x0 = Math.min(x0, n.anchor[0]); y0 = Math.min(y0, n.anchor[1]);
      x1 = Math.max(x1, n.anchor[0]); y1 = Math.max(y1, n.anchor[1]);
    }
    return isFinite(x0) ? [x0, y0, x1, y1] : [0, 0, 0, 0];
  }
  function translatePath(p, dx, dy) {
    for (const n of p.nodes) {
      n.anchor[0] += dx; n.anchor[1] += dy;
      n.handle_in[0] += dx; n.handle_in[1] += dy;
      n.handle_out[0] += dx; n.handle_out[1] += dy;
    }
  }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function createBrowserSession() {
    let seq = 3;
    const makePage = (name, objs) => ({
      id: `page_${seq++}`, name, width: 960, height: 540, unit: 'px', bleed: 12,
      guidelines: [], objects: objs || [], selection: [], undo: [], redo: []
    });
    const seed = [
      {
        id: 'obj_1', name: 'Hero Card', kind: { kind: 'rect' }, path: rectPath(170, 120, 260, 180),
        style: { fill: [59, 130, 246, 255], fountain_fill: null, stroke: [147, 197, 253, 255], stroke_width: 2, stroke_dash: [], stroke_cap: 'round', stroke_join: 'round', opacity: 1, drop_shadow: null },
        visible: true, locked: false, group_id: null, powerclip_parent: null
      },
      {
        id: 'obj_2', name: 'Star Emblem', kind: { kind: 'star' }, path: polyPath(580, 215, 95, 5, 0.45),
        style: { fill: [245, 158, 11, 255], fountain_fill: null, stroke: [254, 240, 138, 255], stroke_width: 2, stroke_dash: [], stroke_cap: 'round', stroke_join: 'round', opacity: 1, drop_shadow: null },
        visible: true, locked: false, group_id: null, powerclip_parent: null
      }
    ];
    let pages = [makePage('Page 1', seed)];
    let activePage = 0;

    function doc() { return pages[activePage]; }
    function pushUndo() { const d = doc(); d.undo.push(clone(d.objects)); if (d.undo.length > 80) d.undo.shift(); d.redo = []; }
    function getBounds(o) {
      if (o.kind.kind === 'text') return [o.kind.x, o.kind.y, o.kind.x + o.kind.content.length * o.kind.font_size * 0.65, o.kind.y + o.kind.font_size];
      return pathBounds(o.path);
    }
    function snapshot() {
      const d = doc();
      const objects = d.objects.map((o) => {
        let path_glyphs = null;
        if (o.kind.kind === 'path_text' && o.path.nodes.length >= 2) {
          const chars = Array.from(o.kind.content);
          const a = o.path.nodes[0], b = o.path.nodes[1];
          const ev = (t) => {
            const mt = 1 - t;
            return [
              mt * mt * mt * a.anchor[0] + 3 * mt * mt * t * a.handle_out[0] + 3 * mt * t * t * b.handle_in[0] + t * t * t * b.anchor[0],
              mt * mt * mt * a.anchor[1] + 3 * mt * mt * t * a.handle_out[1] + 3 * mt * t * t * b.handle_in[1] + t * t * t * b.anchor[1]
            ];
          };
          path_glyphs = chars.map((ch, idx) => {
            const t = chars.length === 1 ? 0.5 : idx / (chars.length - 1);
            const p1 = ev(t), p2 = ev(Math.min(1, t + 0.01));
            return { ch, x: p1[0], y: p1[1], angle_deg: (Math.atan2(p2[1] - p1[1], p2[0] - p1[0]) * 180) / Math.PI };
          });
        }
        return { ...o, svg_d: o.path ? pathToSvgD(o.path) : '', bounds: getBounds(o), path_glyphs };
      });
      return {
        title: d.name, width: d.width, height: d.height, unit: d.unit, bleed: d.bleed, guidelines: d.guidelines,
        active_page: activePage, pages: pages.map((p, i) => ({ index: i, id: p.id, name: p.name })),
        selection: d.selection, can_undo: d.undo.length > 0, can_redo: d.redo.length > 0,
        objects, palette: PALETTE
      };
    }

    return function dispatch(method, params = {}) {
      const d = doc();
      if (method === 'get_state') return snapshot();
      if (method === 'undo') { if (d.undo.length) { d.redo.push(clone(d.objects)); d.objects = d.undo.pop(); d.selection = []; } return snapshot(); }
      if (method === 'redo') { if (d.redo.length) { d.undo.push(clone(d.objects)); d.objects = d.redo.pop(); d.selection = []; } return snapshot(); }
      if (method === 'select') {
        const ids = Array.isArray(params.ids) ? [...params.ids] : [];
        for (const id of [...ids]) {
          const obj = d.objects.find((o) => o.id === id);
          if (obj && obj.group_id) d.objects.filter((x) => x.group_id === obj.group_id).forEach((x) => { if (!ids.includes(x.id)) ids.push(x.id); });
        }
        d.selection = ids;
        return snapshot();
      }
      if (method === 'add_object') {
        pushUndo();
        const k = params.kind || 'rect', x = params.x || 100, y = params.y || 100, w = params.w || 130, h = params.h || 95;
        const id = `${k}_${seq++}`;
        const isOpen = k === 'spiral' || k === 'graph_paper';
        let path = rectPath(x, y, w, h);
        let kindObj = { kind: k };
        if (k === 'ellipse') path = ellipsePath(x + w / 2, y + h / 2, w / 2, h / 2);
        else if (k === 'star') path = polyPath(x + w / 2, y + h / 2, Math.max(w, h) / 2, 5, 0.45);
        else if (k === 'polygon') path = polyPath(x + w / 2, y + h / 2, Math.max(w, h) / 2, 6, 1.0);
        else if (k === 'spiral') path = spiralPath(x + w / 2, y + h / 2, Math.max(w, h) / 2, 4);
        else if (k === 'graph_paper') path = graphPath(x, y, w, h, 4, 3);
        else if (k === 'text') kindObj = { kind: 'text', x, y, content: params.content || 'VectorDraw', font_size: params.font_size || 36 };
        d.objects.push({
          id, name: `${k.toUpperCase()} ${seq - 1}`, kind: kindObj, path,
          style: { fill: isOpen ? null : [99, 102, 241, 255], fountain_fill: null, stroke: [226, 232, 240, 255], stroke_width: 2, stroke_dash: [], stroke_cap: 'round', stroke_join: 'round', opacity: 1, drop_shadow: null },
          visible: true, locked: false, group_id: null, powerclip_parent: null
        });
        d.selection = [id];
        return snapshot();
      }
      if (method === 'move_selected') {
        pushUndo();
        for (const id of d.selection) {
          const o = d.objects.find((x) => x.id === id);
          if (!o || o.locked) continue;
          if (o.kind.kind === 'text') { o.kind.x += params.dx; o.kind.y += params.dy; }
          else translatePath(o.path, params.dx, params.dy);
        }
        return snapshot();
      }
      if (method === 'duplicate_selected') {
        pushUndo();
        const added = [];
        for (const id of d.selection) {
          const o = d.objects.find((x) => x.id === id);
          if (!o) continue;
          const cp = clone(o); cp.id = `dup_${seq++}`; cp.name += ' Copy'; cp.group_id = null;
          if (cp.kind.kind === 'text') { cp.kind.x += 22; cp.kind.y += 22; } else translatePath(cp.path, 22, 22);
          d.objects.push(cp); added.push(cp.id);
        }
        if (added.length) d.selection = added;
        return snapshot();
      }
      if (method === 'delete_selected') { pushUndo(); d.objects = d.objects.filter((o) => !d.selection.includes(o.id)); d.selection = []; return snapshot(); }
      if (method === 'set_color') {
        pushUndo();
        const rgba = hexToRgba(params.hex);
        for (const id of d.selection) {
          const o = d.objects.find((x) => x.id === id);
          if (!o) continue;
          if (params.target === 'stroke') o.style.stroke = rgba;
          else { o.style.fill = rgba; o.style.fountain_fill = null; }
        }
        return snapshot();
      }
      if (method === 'set_fountain_fill') {
        pushUndo();
        for (const id of d.selection) {
          const o = d.objects.find((x) => x.id === id);
          if (o) o.style.fountain_fill = { kind: params.kind || 'linear', angle_deg: 45, start_color: hexToRgba(params.start || '#6366f1'), end_color: hexToRgba(params.end || '#38bdf8') };
        }
        return snapshot();
      }
      if (method === 'set_outline') {
        pushUndo();
        for (const id of d.selection) {
          const o = d.objects.find((x) => x.id === id);
          if (o) o.style.stroke_dash = params.dashed ? [10, 6] : [];
        }
        return snapshot();
      }
      if (method === 'toggle_drop_shadow') {
        pushUndo();
        for (const id of d.selection) {
          const o = d.objects.find((x) => x.id === id);
          if (o) o.style.drop_shadow = o.style.drop_shadow ? null : { dx: 10, dy: 12, blur: 16, color: [0, 0, 0, 150] };
        }
        return snapshot();
      }
      if (method === 'transform_selected') {
        pushUndo();
        for (const id of d.selection) {
          const o = d.objects.find((x) => x.id === id);
          if (!o || o.locked || !o.path) continue;
          const [x0, y0, x1, y1] = pathBounds(o.path), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
          const act = params.action, val = Number(params.value) || 15;
          const mapPt = (pt) => {
            const dx = pt[0] - cx, dy = pt[1] - cy;
            if (act === 'rotate') { const r = (val * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); pt[0] = cx + dx * c - dy * s; pt[1] = cy + dx * s + dy * c; }
            else if (act === 'mirror_h') pt[0] = cx - dx;
            else if (act === 'mirror_v') pt[1] = cy - dy;
            else if (act === 'skew_x') pt[0] = cx + dx + dy * Math.tan((val * Math.PI) / 180);
          };
          for (const n of o.path.nodes) { mapPt(n.anchor); mapPt(n.handle_in); mapPt(n.handle_out); }
        }
        return snapshot();
      }
      if (method === 'group_selected' && d.selection.length >= 2) {
        const gid = `grp_${seq++}`;
        d.selection.forEach((id) => { const o = d.objects.find((x) => x.id === id); if (o) o.group_id = gid; });
        return snapshot();
      }
      if (method === 'ungroup_selected') {
        d.selection.forEach((id) => { const o = d.objects.find((x) => x.id === id); if (o) o.group_id = null; });
        return snapshot();
      }
      if (method === 'toggle_lock') {
        d.selection.forEach((id) => { const o = d.objects.find((x) => x.id === id); if (o) o.locked = !o.locked; });
        return snapshot();
      }
      if (method === 'reorder' && d.selection.length) {
        const idx = d.objects.findIndex((o) => o.id === d.selection[0]);
        if (idx >= 0) {
          const [item] = d.objects.splice(idx, 1);
          if (params.dir === 'front') d.objects.push(item); else d.objects.unshift(item);
        }
        return snapshot();
      }
      if (method === 'align' && d.selection.length >= 2) {
        pushUndo();
        const sel = d.objects.filter((o) => d.selection.includes(o.id));
        const bs = sel.map(getBounds);
        const minX = Math.min(...bs.map((b) => b[0])), maxX = Math.max(...bs.map((b) => b[2])), midX = (minX + maxX) / 2;
        sel.forEach((o, i) => {
          const b = bs[i];
          const dx = params.mode === 'center_x' ? midX - (b[0] + b[2]) / 2 : minX - b[0];
          if (o.kind.kind === 'text') o.kind.x += dx; else translatePath(o.path, dx, 0);
        });
        return snapshot();
      }
      if (method === 'distribute' && d.selection.length >= 3) {
        pushUndo();
        const sel = d.objects.filter((o) => d.selection.includes(o.id)).map((o) => ({ o, c: (getBounds(o)[0] + getBounds(o)[2]) / 2 })).sort((a, b) => a.c - b.c);
        const first = sel[0].c, step = (sel[sel.length - 1].c - first) / (sel.length - 1);
        sel.forEach((it, i) => { const dx = first + step * i - it.c; if (it.o.kind.kind === 'text') it.o.kind.x += dx; else translatePath(it.o.path, dx, 0); });
        return snapshot();
      }
      if (method === 'shaping' && d.selection.length >= 2) {
        pushUndo();
        const a = d.objects.find((o) => o.id === d.selection[0]), b = d.objects.find((o) => o.id === d.selection[1]);
        if (a && b) {
          const [ax0, ay0, ax1, ay1] = getBounds(a), [bx0, by0, bx1, by1] = getBounds(b);
          let p;
          if (params.mode === 'intersect') p = rectPath(Math.max(ax0, bx0), Math.max(ay0, by0), Math.max(4, Math.min(ax1, bx1) - Math.max(ax0, bx0)), Math.max(4, Math.min(ay1, by1) - Math.max(ay0, by0)));
          else if (params.mode === 'trim' || params.mode === 'front_minus_back' || params.mode === 'simplify') p = rectPath(ax0, ay0, Math.max(8, Math.min(ax1, bx0 > ax0 ? bx0 : ax1) - ax0), ay1 - ay0);
          else p = rectPath(Math.min(ax0, bx0), Math.min(ay0, by0), Math.max(ax1, bx1) - Math.min(ax0, bx0), Math.max(ay1, by1) - Math.min(ay0, by0));
          d.objects = d.objects.filter((o) => o.id !== a.id && o.id !== b.id);
          const id = `shape_${seq++}`;
          d.objects.push({ id, name: `Shaped (${params.mode})`, kind: { kind: 'path' }, path: p, style: clone(a.style), visible: true, locked: false, group_id: null, powerclip_parent: null });
          d.selection = [id];
        }
        return snapshot();
      }
      if (method === 'effect_contour' && d.selection.length) {
        pushUndo();
        const base = d.objects.find((o) => o.id === d.selection[0]);
        if (base && base.path) {
          const [x0, y0, x1, y1] = pathBounds(base.path), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
          for (let s = 1; s <= (params.steps || 3); s++) {
            const np = clone(base.path);
            for (const n of np.nodes) for (const pt of [n.anchor, n.handle_in, n.handle_out]) {
              const vx = pt[0] - cx, vy = pt[1] - cy, l = Math.hypot(vx, vy) || 1;
              pt[0] += (vx / l) * 12 * s; pt[1] += (vy / l) * 12 * s;
            }
            const st = clone(base.style); st.fill = [56, 189, 248, Math.round(210 - s * 45)];
            d.objects.push({ id: `ctr_${seq++}`, name: `${base.name} Contour ${s}`, kind: { kind: 'path' }, path: np, style: st, visible: true, locked: false, group_id: null, powerclip_parent: null });
          }
        }
        return snapshot();
      }
      if (method === 'effect_blend' && d.selection.length >= 2) {
        pushUndo();
        const a = d.objects.find((o) => o.id === d.selection[0]), b = d.objects.find((o) => o.id === d.selection[1]);
        if (a && b && a.path && b.path) {
          const steps = params.steps || 5, cnt = Math.max(a.path.nodes.length, b.path.nodes.length);
          const fa = a.style.fill || [99, 102, 241, 255], fb = b.style.fill || [245, 158, 11, 255];
          for (let s = 1; s <= steps; s++) {
            const t = s / (steps + 1), nodes = [];
            for (let i = 0; i < cnt; i++) {
              const na = a.path.nodes[i % a.path.nodes.length], nb = b.path.nodes[i % b.path.nodes.length];
              const l2 = (u, v) => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t];
              nodes.push({ anchor: l2(na.anchor, nb.anchor), handle_in: l2(na.handle_in, nb.handle_in), handle_out: l2(na.handle_out, nb.handle_out) });
            }
            const st = clone(a.style);
            st.fill = [0, 1, 2, 3].map((k) => Math.round(fa[k] + (fb[k] - fa[k]) * t));
            d.objects.push({ id: `bld_${seq++}`, name: `Blend ${s}`, kind: { kind: 'path' }, path: { closed: true, nodes }, style: st, visible: true, locked: false, group_id: null, powerclip_parent: null });
          }
        }
        return snapshot();
      }
      if (method === 'effect_extrude' && d.selection.length) {
        pushUndo();
        const base = d.objects.find((o) => o.id === d.selection[0]);
        if (base && base.path) {
          const dx = params.dx || 26, dy = params.dy || 22, f = base.style.fill || [99, 102, 241, 255];
          const shade = [Math.round(f[0] * 0.6), Math.round(f[1] * 0.6), Math.round(f[2] * 0.6), f[3]];
          const ns = base.path.nodes;
          for (let i = 0; i < ns.length; i++) {
            const a = ns[i].anchor, b = ns[(i + 1) % ns.length].anchor;
            d.objects.push({
              id: `ext_${seq++}`, name: `Extrude Side ${i}`, kind: { kind: 'path' },
              path: { closed: true, nodes: [corner(a[0], a[1]), corner(b[0], b[1]), corner(b[0] + dx, b[1] + dy), corner(a[0] + dx, a[1] + dy)] },
              style: { ...clone(base.style), fill: shade }, visible: true, locked: false, group_id: null, powerclip_parent: null
            });
          }
        }
        return snapshot();
      }
      if (method === 'effect_envelope_perspective' && d.selection.length) {
        pushUndo();
        const o = d.objects.find((x) => x.id === d.selection[0]);
        if (o && o.path) {
          const [x0, y0, x1, y1] = pathBounds(o.path), inset = (x1 - x0) * 0.14;
          const mapP = (pt) => {
            const u = (pt[0] - x0) / Math.max(1, x1 - x0), v = (pt[1] - y0) / Math.max(1, y1 - y0);
            const tx = x0 + inset + (x1 - x0 - inset * 2) * u, bx = x0 + (x1 - x0) * u;
            pt[0] = tx + (bx - tx) * v;
          };
          for (const n of o.path.nodes) { mapP(n.anchor); mapP(n.handle_in); mapP(n.handle_out); }
        }
        return snapshot();
      }
      if (method === 'powerclip_place' && d.selection.length >= 2) {
        const content = d.objects.find((o) => o.id === d.selection[0]);
        if (content) content.powerclip_parent = d.selection[1];
        return snapshot();
      }
      if (method === 'fit_text_to_path' && d.selection.length) {
        pushUndo();
        const base = d.objects.find((o) => o.id === d.selection[0]);
        if (base && base.path) {
          const id = `pt_${seq++}`;
          d.objects.push({
            id, name: 'Path Text', kind: { kind: 'path_text', content: params.content || 'VectorDraw Path Text', font_size: params.font_size || 24 },
            path: clone(base.path), style: { fill: [255, 255, 255, 255], fountain_fill: null, stroke: null, stroke_width: 0, stroke_dash: [], stroke_cap: 'round', stroke_join: 'round', opacity: 1, drop_shadow: null },
            visible: true, locked: false, group_id: null, powerclip_parent: null
          });
          d.selection = [id];
        }
        return snapshot();
      }
      if (method === 'knife_split' && d.selection.length) {
        pushUndo();
        const base = d.objects.find((o) => o.id === d.selection[0]);
        if (base) {
          const [x0, y0, x1, y1] = getBounds(base), mx = (x0 + x1) / 2;
          d.objects = d.objects.filter((o) => o.id !== base.id);
          d.objects.push({ ...clone(base), id: `cut_${seq++}`, name: `${base.name} A`, kind: { kind: 'path' }, path: rectPath(x0, y0, Math.max(4, mx - x0 - 2), y1 - y0) });
          d.objects.push({ ...clone(base), id: `cut_${seq++}`, name: `${base.name} B`, kind: { kind: 'path' }, path: rectPath(mx + 2, y0, Math.max(4, x1 - mx - 2), y1 - y0) });
          d.selection = [];
        }
        return snapshot();
      }
      if (method === 'node_edit') {
        pushUndo();
        const o = d.objects.find((x) => x.id === params.object_id);
        if (o && o.path && o.path.nodes[params.node_idx]) {
          const n = o.path.nodes[params.node_idx];
          if (params.op === 'move_anchor') { const dx = params.x - n.anchor[0], dy = params.y - n.anchor[1]; n.anchor = [params.x, params.y]; n.handle_in[0] += dx; n.handle_in[1] += dy; n.handle_out[0] += dx; n.handle_out[1] += dy; }
          else if (params.op === 'move_in') n.handle_in = [params.x, params.y];
          else if (params.op === 'move_out') n.handle_out = [params.x, params.y];
        }
        return snapshot();
      }
      if (method === 'convert_to_curves') return snapshot();
      if (method === 'set_page_setup') {
        const map = { a4: [794, 1123, 'mm'], a4_landscape: [1123, 794, 'mm'], business_card: [340, 204, 'mm'], '1080p': [1920, 1080, 'px'], default: [960, 540, 'px'] };
        if (params.preset && map[params.preset]) { [d.width, d.height, d.unit] = map[params.preset]; }
        if (params.flip_orientation) { const t = d.width; d.width = d.height; d.height = t; }
        return snapshot();
      }
      if (method === 'add_guideline') { d.guidelines.push({ vertical: !!params.vertical, coord: params.coord || d.width / 2 }); return snapshot(); }
      if (method === 'add_page') { pages.push(makePage(`Page ${pages.length + 1}`, [])); activePage = pages.length - 1; return snapshot(); }
      if (method === 'switch_page') { if (params.index >= 0 && params.index < pages.length) activePage = params.index; return snapshot(); }
      if (method === 'save_vdraw') return { vdraw: clone(pages) };
      if (method === 'load_vdraw' && Array.isArray(params.pages) && params.pages.length) { pages = params.pages; activePage = 0; return snapshot(); }
      if (method === 'export_svg') {
        const body = d.objects.filter((o) => o.visible).map((o) => o.kind.kind === 'text'
          ? `  <text x="${o.kind.x}" y="${o.kind.y}" font-size="${o.kind.font_size}" fill="rgb(${(o.style.fill || [255,255,255]).slice(0,3).join(',')})">${o.kind.content}</text>`
          : `  <path d="${pathToSvgD(o.path)}" fill="${o.style.fill ? `rgb(${o.style.fill.slice(0,3).join(',')})` : 'none'}" stroke="${o.style.stroke ? `rgb(${o.style.stroke.slice(0,3).join(',')})` : 'none'}" stroke-width="${o.style.stroke_width}" />`
        ).join('\n');
        return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${d.width}" height="${d.height}" viewBox="0 0 ${d.width} ${d.height}">\n${body}\n</svg>\n` };
      }
      if (method === 'export_eps') {
        return { eps: `%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 ${Math.ceil(d.width * 0.75)} ${Math.ceil(d.height * 0.75)}\n%%Creator: VectorDraw Studio Online\n%%EOF\n` };
      }
      if (method === 'export_pdf_base64') {
        const wpt = (d.width * 0.75).toFixed(2), hpt = (d.height * 0.75).toFixed(2);
        const raw = `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wpt} ${hpt}] >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`;
        return { raw_ascii: raw };
      }
      if (method === 'export_vectorfilm') {
        const symbols = [], layers = [];
        for (const o of d.objects.filter((x) => x.visible && x.path)) {
          const sid = `sym_${o.id}`;
          symbols.push({ id: sid, duration: 5.0, parts: [{ id: `p_${o.id}`, offset: [0, 0], shape: { d: pathToSvgD(o.path) } }], layers: [] });
          layers.push({ id: o.id, symbol_instance: { symbol: sid } });
        }
        return { schema: 'vectorfilm.scene/v1', project: d.name, duration: 5.0, canvas: { width: Math.round(d.width), height: Math.round(d.height), background: [15, 23, 42, 255] }, symbols, shots: [{ id: 'artboard_1', start: 0, duration: 5.0, layers }] };
      }
      return snapshot();
    };
  }

  const localDispatch = createBrowserSession();
  async function rpc(method, params = {}) {
    return localDispatch(method, params);
  }

  // ===== UI Controller =====
  const canvas = document.getElementById('canvas');
  const ctx = canvas.getContext('2d');
  const layerList = document.getElementById('layerList');
  const objCount = document.getElementById('objCount');
  const pageBar = document.getElementById('pageBar');
  const paletteEl = document.getElementById('palette');
  const stTool = document.getElementById('stTool');
  const stCoord = document.getElementById('stCoord');

  const RULER = 22;
  let state = null, tool = 'select', zoom = 0.88, panX = 50, panY = 36, drag = null, dashOn = false;

  function rgbaCss(c) { return c ? `rgba(${c[0]},${c[1]},${c[2]},${(c[3] / 255).toFixed(3)})` : 'none'; }
  function screenToWorld(sx, sy) { return [(sx - RULER - panX) / zoom, (sy - RULER - panY) / zoom]; }

  function renderRulers(w, h) {
    ctx.fillStyle = '#151a24'; ctx.fillRect(0, 0, w, RULER); ctx.fillRect(0, 0, RULER, h);
    ctx.strokeStyle = 'rgba(148,163,184,0.28)'; ctx.fillStyle = '#94a3b8'; ctx.font = '10px monospace';
    const step = zoom < 0.5 ? 200 : zoom > 2 ? 25 : 50;
    for (let wx = Math.floor(-panX / zoom / step) * step; wx < (w - panX) / zoom; wx += step) {
      const sx = RULER + panX + wx * zoom;
      if (sx < RULER) continue;
      ctx.beginPath(); ctx.moveTo(sx, 12); ctx.lineTo(sx, RULER); ctx.stroke();
      ctx.fillText(String(wx), sx + 2, 10);
    }
    ctx.fillStyle = '#1f2636'; ctx.fillRect(0, 0, RULER, RULER);
  }

  function buildFillStyle(o) {
    const ff = o.style.fountain_fill;
    if (ff) {
      const [x0, y0, x1, y1] = o.bounds;
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, rgbaCss(ff.start_color)); g.addColorStop(1, rgbaCss(ff.end_color));
      return g;
    }
    return o.style.fill ? rgbaCss(o.style.fill) : null;
  }

  function render() {
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
      canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0a0d14'; ctx.fillRect(0, 0, rect.width, rect.height);
    if (!state) return;

    ctx.save();
    ctx.beginPath(); ctx.rect(RULER, RULER, rect.width - RULER, rect.height - RULER); ctx.clip();
    ctx.translate(RULER + panX, RULER + panY); ctx.scale(zoom, zoom);

    if (state.bleed > 0) {
      ctx.strokeStyle = 'rgba(244,63,94,0.45)'; ctx.lineWidth = 1 / zoom; ctx.setLineDash([5 / zoom, 4 / zoom]);
      ctx.strokeRect(-state.bleed, -state.bleed, state.width + state.bleed * 2, state.height + state.bleed * 2);
      ctx.setLineDash([]);
    }
    ctx.fillStyle = '#121723'; ctx.fillRect(0, 0, state.width, state.height);
    ctx.strokeStyle = 'rgba(148,163,184,0.28)'; ctx.lineWidth = 1 / zoom; ctx.strokeRect(0, 0, state.width, state.height);

    for (const g of state.guidelines || []) {
      ctx.strokeStyle = 'rgba(56,189,248,0.65)'; ctx.setLineDash([4 / zoom, 4 / zoom]);
      ctx.beginPath();
      if (g.vertical) { ctx.moveTo(g.coord, -500); ctx.lineTo(g.coord, state.height + 500); }
      else { ctx.moveTo(-500, g.coord); ctx.lineTo(state.width + 500, g.coord); }
      ctx.stroke(); ctx.setLineDash([]);
    }

    for (const o of state.objects) {
      if (!o.visible) continue;
      ctx.save();
      ctx.globalAlpha = o.style.opacity != null ? o.style.opacity : 1;
      if (o.powerclip_parent) {
        const parent = state.objects.find((p) => p.id === o.powerclip_parent);
        if (parent && parent.svg_d) ctx.clip(new Path2D(parent.svg_d));
      }
      if (o.style.drop_shadow) {
        ctx.shadowOffsetX = o.style.drop_shadow.dx * zoom; ctx.shadowOffsetY = o.style.drop_shadow.dy * zoom;
        ctx.shadowBlur = o.style.drop_shadow.blur; ctx.shadowColor = rgbaCss(o.style.drop_shadow.color);
      }
      if (o.kind.kind === 'text') {
        ctx.fillStyle = rgbaCss(o.style.fill || [255, 255, 255, 255]);
        ctx.font = `700 ${o.kind.font_size}px system-ui, sans-serif`;
        ctx.fillText(o.kind.content, o.kind.x, o.kind.y + o.kind.font_size * 0.85);
      } else if (o.kind.kind === 'path_text' && Array.isArray(o.path_glyphs)) {
        ctx.fillStyle = rgbaCss(o.style.fill || [255, 255, 255, 255]);
        ctx.font = `700 ${o.kind.font_size}px system-ui, sans-serif`;
        for (const g of o.path_glyphs) {
          ctx.save(); ctx.translate(g.x, g.y); ctx.rotate((g.angle_deg * Math.PI) / 180); ctx.fillText(g.ch, 0, 0); ctx.restore();
        }
      } else if (o.svg_d) {
        const p2d = new Path2D(o.svg_d), fs = buildFillStyle(o);
        if (fs) { ctx.fillStyle = fs; ctx.fill(p2d); }
        if (o.style.stroke && o.style.stroke_width > 0) {
          ctx.strokeStyle = rgbaCss(o.style.stroke); ctx.lineWidth = o.style.stroke_width;
          if (o.style.stroke_dash && o.style.stroke_dash.length) ctx.setLineDash(o.style.stroke_dash);
          ctx.stroke(p2d); ctx.setLineDash([]);
        }
      }
      ctx.restore();
    }

    for (const id of state.selection) {
      const o = state.objects.find((x) => x.id === id);
      if (!o) continue;
      const [x0, y0, x1, y1] = o.bounds;
      ctx.strokeStyle = o.locked ? '#f59e0b' : '#38bdf8'; ctx.lineWidth = 1.3 / zoom; ctx.setLineDash([4 / zoom, 3 / zoom]);
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0); ctx.setLineDash([]);
      if (tool === 'node' && o.path && Array.isArray(o.path.nodes)) {
        const r = 4.5 / zoom;
        for (const n of o.path.nodes) {
          ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1 / zoom;
          ctx.beginPath(); ctx.moveTo(n.handle_in[0], n.handle_in[1]); ctx.lineTo(n.anchor[0], n.anchor[1]); ctx.lineTo(n.handle_out[0], n.handle_out[1]); ctx.stroke();
          ctx.fillStyle = '#10b981';
          ctx.beginPath(); ctx.arc(n.handle_in[0], n.handle_in[1], r * 0.75, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(n.handle_out[0], n.handle_out[1], r * 0.75, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.strokeStyle = '#3b82f6';
          ctx.fillRect(n.anchor[0] - r, n.anchor[1] - r, r * 2, r * 2); ctx.strokeRect(n.anchor[0] - r, n.anchor[1] - r, r * 2, r * 2);
        }
      }
    }
    ctx.restore();
    renderRulers(rect.width, rect.height);
  }

  function applyState(next) {
    state = next;
    objCount.textContent = String(state.objects.length);
    layerList.innerHTML = '';
    for (let i = state.objects.length - 1; i >= 0; i--) {
      const o = state.objects[i], div = document.createElement('div');
      div.className = 'layer-item' + (state.selection.includes(o.id) ? ' sel' : '');
      div.innerHTML = `<span>${o.name} ${o.locked ? '🔒' : ''}${o.group_id ? '📦' : ''}${o.powerclip_parent ? '✂️' : ''}</span><span style="color:#64748b">${o.kind.kind || 'path'}</span>`;
      div.onclick = async (e) => applyState(await rpc('select', { ids: e.shiftKey ? Array.from(new Set([...state.selection, o.id])) : [o.id] }));
      layerList.appendChild(div);
    }
    pageBar.innerHTML = '';
    for (const p of state.pages) {
      const b = document.createElement('button');
      b.className = 'page-tab' + (p.index === state.active_page ? ' active' : '');
      b.textContent = p.name;
      b.onclick = async () => applyState(await rpc('switch_page', { index: p.index }));
      pageBar.appendChild(b);
    }
    const addBtn = document.createElement('button');
    addBtn.className = 'page-tab'; addBtn.textContent = '+ 新增页';
    addBtn.onclick = async () => applyState(await rpc('add_page'));
    pageBar.appendChild(addBtn);

    if (!paletteEl.childElementCount) {
      const noCol = document.createElement('div');
      noCol.className = 'swatch';
      noCol.style.cssText = 'background:#1e293b;color:#f43f5e;font-size:11px;display:grid;place-items:center;font-weight:900;';
      noCol.textContent = '✕'; noCol.title = '无颜色（左键无填充 / 右键无描边）';
      noCol.onclick = async () => applyState(await rpc('set_color', { target: 'fill', hex: 'none' }));
      noCol.oncontextmenu = async (e) => { e.preventDefault(); applyState(await rpc('set_color', { target: 'stroke', hex: 'none' })); };
      paletteEl.appendChild(noCol);
      for (const sw of state.palette) {
        const el = document.createElement('div'); el.className = 'swatch';
        const hex = '#' + sw.rgba.slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('');
        el.style.background = hex; el.title = `${sw.name} (${hex}) — 左键填充 / 右键描边`;
        el.onclick = async () => applyState(await rpc('set_color', { target: 'fill', hex }));
        el.oncontextmenu = async (e) => { e.preventDefault(); applyState(await rpc('set_color', { target: 'stroke', hex })); };
        paletteEl.appendChild(el);
      }
    }
    render();
  }

  function setTool(next) {
    tool = next;
    document.querySelectorAll('.tbtn').forEach((b) => b.classList.toggle('active', b.dataset.tool === next));
    stTool.textContent = `工具: ${next}`; render();
  }
  document.querySelectorAll('.tbtn').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
  document.querySelectorAll('[data-shape]').forEach((b) => b.addEventListener('click', async () => applyState(await rpc('shaping', { mode: b.dataset.shape }))));
  document.querySelectorAll('[data-align]').forEach((b) => b.addEventListener('click', async () => applyState(await rpc('align', { mode: b.dataset.align }))));
  document.querySelectorAll('[data-dist]').forEach((b) => b.addEventListener('click', async () => applyState(await rpc('distribute', { axis: b.dataset.dist }))));
  document.querySelectorAll('[data-xf]').forEach((b) => b.addEventListener('click', async () => applyState(await rpc('transform_selected', { action: b.dataset.xf, value: Number(b.dataset.val) }))));
  document.querySelectorAll('[data-z]').forEach((b) => b.addEventListener('click', async () => applyState(await rpc('reorder', { dir: b.dataset.z }))));

  document.getElementById('pagePreset').onchange = async (e) => applyState(await rpc('set_page_setup', { preset: e.target.value }));
  document.getElementById('btnFlipPage').onclick = async () => applyState(await rpc('set_page_setup', { flip_orientation: true }));
  document.getElementById('btnAddGuide').onclick = async () => applyState(await rpc('add_guideline', { vertical: true, coord: state ? state.width * 0.5 : 480 }));
  document.getElementById('btnUndo').onclick = async () => applyState(await rpc('undo'));
  document.getElementById('btnRedo').onclick = async () => applyState(await rpc('redo'));
  document.getElementById('btnDup').onclick = async () => applyState(await rpc('duplicate_selected'));
  document.getElementById('btnGroup').onclick = async () => applyState(await rpc('group_selected'));
  document.getElementById('btnUngroup').onclick = async () => applyState(await rpc('ungroup_selected'));
  document.getElementById('btnLock').onclick = async () => applyState(await rpc('toggle_lock'));
  document.getElementById('btnDelete').onclick = async () => applyState(await rpc('delete_selected'));
  document.getElementById('btnCurve').onclick = async () => applyState(await rpc('convert_to_curves'));
  document.getElementById('btnGrad').onclick = async () => applyState(await rpc('set_fountain_fill', { kind: 'linear', start: '#6366f1', end: '#38bdf8' }));
  document.getElementById('btnDash').onclick = async () => { dashOn = !dashOn; applyState(await rpc('set_outline', { dashed: dashOn })); };
  document.getElementById('btnShadow').onclick = async () => applyState(await rpc('toggle_drop_shadow'));
  document.getElementById('btnContour').onclick = async () => applyState(await rpc('effect_contour', { steps: 3, offset: 12 }));
  document.getElementById('btnBlend').onclick = async () => applyState(await rpc('effect_blend', { steps: 5 }));
  document.getElementById('btnExtrude').onclick = async () => applyState(await rpc('effect_extrude', { dx: 26, dy: 22 }));
  document.getElementById('btnEnvelope').onclick = async () => applyState(await rpc('effect_envelope_perspective'));
  document.getElementById('btnPowerClip').onclick = async () => applyState(await rpc('powerclip_place'));
  document.getElementById('btnKnife').onclick = async () => applyState(await rpc('knife_split', { vertical: true }));
  document.getElementById('btnPathText').onclick = async () => {
    const txt = window.prompt('输入路径文字内容:', 'VectorDraw Path Text');
    if (txt) applyState(await rpc('fit_text_to_path', { content: txt, font_size: 24 }));
  };

  function downloadBlob(name, content, mime) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([content], { type: mime })); a.download = name; a.click();
  }
  document.getElementById('btnSaveVdraw').onclick = async () => downloadBlob('project.vdraw', JSON.stringify((await rpc('save_vdraw')).vdraw, null, 2), 'application/json');
  document.getElementById('btnLoadVdraw').onclick = () => document.getElementById('vdrawFile').click();
  document.getElementById('vdrawFile').onchange = async (e) => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    applyState(await rpc('load_vdraw', { pages: JSON.parse(await f.text()) }));
  };
  document.getElementById('btnExportSvg').onclick = async () => downloadBlob('vectordraw.svg', (await rpc('export_svg')).svg, 'image/svg+xml');
  document.getElementById('btnExportPdf').onclick = async () => downloadBlob('vectordraw-cmyk.pdf', (await rpc('export_pdf_base64', { cmyk: true })).raw_ascii, 'application/pdf');
  document.getElementById('btnExportEps').onclick = async () => downloadBlob('vectordraw.eps', (await rpc('export_eps')).eps, 'application/postscript');
  document.getElementById('btnExportPng').onclick = () => { const a = document.createElement('a'); a.href = canvas.toDataURL('image/png'); a.download = 'vectordraw.png'; a.click(); };
  document.getElementById('btnExportVf').onclick = async () => downloadBlob('vectordraw.vectorfilm.json', JSON.stringify(await rpc('export_vectorfilm'), null, 2), 'application/json');

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    const [wx, wy] = screenToWorld(sx, sy);
    zoom = Math.max(0.2, Math.min(6.0, zoom * (e.deltaY < 0 ? 1.12 : 0.89)));
    panX = sx - RULER - wx * zoom; panY = sy - RULER - wy * zoom; render();
  }, { passive: false });

  canvas.addEventListener('pointerdown', async (e) => {
    const r = canvas.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    const [wx, wy] = screenToWorld(sx, sy);
    if (tool === 'pan' || e.button === 1) { drag = { mode: 'pan', sx, sy, ox: panX, oy: panY }; return; }
    if (tool === 'node' && state && state.selection.length === 1) {
      const o = state.objects.find((x) => x.id === state.selection[0]);
      if (o && o.path && Array.isArray(o.path.nodes)) {
        const hitR = 9 / zoom;
        for (let idx = 0; idx < o.path.nodes.length; idx++) {
          const n = o.path.nodes[idx];
          if (Math.hypot(n.anchor[0] - wx, n.anchor[1] - wy) < hitR) { drag = { mode: 'node', op: 'move_anchor', id: o.id, idx }; return; }
          if (Math.hypot(n.handle_in[0] - wx, n.handle_in[1] - wy) < hitR) { drag = { mode: 'node', op: 'move_in', id: o.id, idx }; return; }
          if (Math.hypot(n.handle_out[0] - wx, n.handle_out[1] - wy) < hitR) { drag = { mode: 'node', op: 'move_out', id: o.id, idx }; return; }
        }
      }
    }
    if (tool === 'select' && state) {
      let hit = null;
      for (let i = state.objects.length - 1; i >= 0; i--) {
        const [x0, y0, x1, y1] = state.objects[i].bounds;
        if (wx >= x0 - 4 && wx <= x1 + 4 && wy >= y0 - 4 && wy <= y1 + 4) { hit = state.objects[i]; break; }
      }
      if (hit) {
        applyState(await rpc('select', { ids: e.shiftKey ? Array.from(new Set([...state.selection, hit.id])) : [hit.id] }));
        drag = { mode: 'move', ox: wx, oy: wy };
      } else applyState(await rpc('select', { ids: [] }));
      return;
    }
    if (tool === 'text') {
      const content = window.prompt('输入美术字内容:', 'VectorDraw');
      if (content) applyState(await rpc('add_object', { kind: 'text', x: wx, y: wy, content }));
      return;
    }
    if (['rect', 'ellipse', 'star', 'polygon', 'spiral', 'graph_paper'].includes(tool)) {
      applyState(await rpc('add_object', { kind: tool, x: wx - 60, y: wy - 45, w: 120, h: 90 }));
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    const [wx, wy] = screenToWorld(sx, sy);
    stCoord.textContent = `X: ${wx.toFixed(1)}  Y: ${wy.toFixed(1)}  |  缩放: ${Math.round(zoom * 100)}%`;
    if (drag && drag.mode === 'pan') { panX = drag.ox + (sx - drag.sx); panY = drag.oy + (sy - drag.sy); render(); }
  });

  window.addEventListener('pointerup', async (e) => {
    const r = canvas.getBoundingClientRect();
    const [wx, wy] = screenToWorld(e.clientX - r.left, e.clientY - r.top);
    if (drag && drag.mode === 'move') {
      const dx = wx - drag.ox, dy = wy - drag.oy;
      if (Math.hypot(dx, dy) > 1.5) applyState(await rpc('move_selected', { dx, dy }));
    } else if (drag && drag.mode === 'node') {
      applyState(await rpc('node_edit', { op: drag.op, object_id: drag.id, node_idx: drag.idx, x: wx, y: wy }));
    }
    drag = null;
  });

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key.toLowerCase() === 'z') document.getElementById('btnUndo').click();
    else if (e.ctrlKey && e.key.toLowerCase() === 'y') document.getElementById('btnRedo').click();
    else if (e.ctrlKey && e.key.toLowerCase() === 'd') { e.preventDefault(); document.getElementById('btnDup').click(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'g') { e.preventDefault(); document.getElementById('btnGroup').click(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'u') { e.preventDefault(); document.getElementById('btnUngroup').click(); }
    else if (e.key === 'Delete') document.getElementById('btnDelete').click();
    else if (!e.ctrlKey && !e.metaKey) {
      const map = { v: 'select', a: 'node', r: 'rect', o: 'ellipse', s: 'star', y: 'polygon', g: 'spiral', d: 'graph_paper', t: 'text', h: 'pan' };
      if (map[e.key.toLowerCase()]) setTool(map[e.key.toLowerCase()]);
    }
  });

  window.addEventListener('resize', render);
  rpc('get_state').then(applyState);
})();
