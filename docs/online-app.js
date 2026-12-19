(function () {
  'use strict';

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
  function rgbaToCmyk(c) {
    const r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, k = 1 - Math.max(r, g, b);
    if (1 - k < 1e-6) return [0, 0, 0, 1];
    return [(1 - r - k) / (1 - k), (1 - g - k) / (1 - k), (1 - b - k) / (1 - k), k];
  }
  function corner(x, y) { return { anchor: [x, y], handle_in: [x, y], handle_out: [x, y], node_type: 'cusp' }; }
  function rectPath(x, y, w, h) { return { closed: true, nodes: [corner(x, y), corner(x + w, y), corner(x + w, y + h), corner(x, y + h)] }; }
  function ellipsePath(cx, cy, rx, ry) {
    const kx = rx * 0.5522848, ky = ry * 0.5522848;
    return {
      closed: true,
      nodes: [
        { anchor: [cx + rx, cy], handle_in: [cx + rx, cy - ky], handle_out: [cx + rx, cy + ky], node_type: 'symmetric' },
        { anchor: [cx, cy + ry], handle_in: [cx + kx, cy + ry], handle_out: [cx - kx, cy + ry], node_type: 'symmetric' },
        { anchor: [cx - rx, cy], handle_in: [cx - rx, cy + ky], handle_out: [cx - rx, cy - ky], node_type: 'symmetric' },
        { anchor: [cx, cy - ry], handle_in: [cx - kx, cy - ry], handle_out: [cx + kx, cy - ry], node_type: 'symmetric' }
      ]
    };
  }
  function polyPath(cx, cy, r, sides, innerRatio) {
    const isStar = innerRatio < 0.99, total = isStar ? sides * 2 : sides, nodes = [];
    for (let i = 0; i < total; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / total, rad = isStar && i % 2 === 1 ? r * innerRatio : r;
      nodes.push(corner(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad));
    }
    return { closed: true, nodes };
  }
  function spiralPath(cx, cy, radius, turns) {
    const steps = Math.round(turns * 16), nodes = [];
    for (let i = 0; i <= steps; i++) { const t = i / steps, a = t * turns * Math.PI * 2, r = radius * t; nodes.push(corner(cx + Math.cos(a) * r, cy + Math.sin(a) * r)); }
    return { closed: false, nodes };
  }
  function graphPath(x, y, w, h, cols, rows) {
    const nodes = [corner(x, y), corner(x + w, y), corner(x + w, y + h), corner(x, y + h), corner(x, y)];
    for (let c = 1; c < cols; c++) { const gx = x + (w * c) / cols; nodes.push(corner(gx, y), corner(gx, y + h), corner(gx, y)); }
    for (let r = 1; r < rows; r++) { const gy = y + (h * r) / rows; nodes.push(corner(x, gy), corner(x + w, gy), corner(x, gy)); }
    return { closed: false, nodes };
  }
  function fitFreehand(pts, closed) {
    const kept = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const last = kept[kept.length - 1];
      if (Math.hypot(pts[i][0] - last[0], pts[i][1] - last[1]) >= 6) kept.push(pts[i]);
    }
    if (kept.length < 2) kept.push(pts[pts.length - 1]);
    return {
      closed,
      nodes: kept.map((p, i, arr) => {
        const prev = arr[Math.max(0, i - 1)], next = arr[Math.min(arr.length - 1, i + 1)];
        const tx = (next[0] - prev[0]) / 6, ty = (next[1] - prev[1]) / 6;
        return { anchor: p, handle_in: [p[0] - tx, p[1] - ty], handle_out: [p[0] + tx, p[1] + ty], node_type: 'smooth' };
      })
    };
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
    for (const n of p.nodes) { x0 = Math.min(x0, n.anchor[0]); y0 = Math.min(y0, n.anchor[1]); x1 = Math.max(x1, n.anchor[0]); y1 = Math.max(y1, n.anchor[1]); }
    return isFinite(x0) ? [x0, y0, x1, y1] : [0, 0, 0, 0];
  }
  function translatePath(p, dx, dy) {
    for (const n of p.nodes) { n.anchor[0] += dx; n.anchor[1] += dy; n.handle_in[0] += dx; n.handle_in[1] += dy; n.handle_out[0] += dx; n.handle_out[1] += dy; }
  }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  // Real CMYK vector path PDF 1.4 & EPS 3.0 builders for zero-backend online mode
  function buildRealPdf(d) {
    const wpt = d.width * 0.75, hpt = d.height * 0.75;
    let stream = 'q\n';
    for (const o of d.objects) {
      if (!o.visible || !o.path || !o.path.nodes.length || o.kind.kind === 'text') continue;
      if (o.style.fill) { const c = rgbaToCmyk(o.style.fill); stream += `${c[0].toFixed(3)} ${c[1].toFixed(3)} ${c[2].toFixed(3)} ${c[3].toFixed(3)} k\n`; }
      if (o.style.stroke) { const c = rgbaToCmyk(o.style.stroke); stream += `${(o.style.stroke_width * 0.75).toFixed(2)} w\n${c[0].toFixed(3)} ${c[1].toFixed(3)} ${c[2].toFixed(3)} ${c[3].toFixed(3)} K\n`; }
      const mp = (pt) => [(pt[0] * 0.75).toFixed(2), (hpt - pt[1] * 0.75).toFixed(2)];
      const [x0, y0] = mp(o.path.nodes[0].anchor);
      stream += `${x0} ${y0} m\n`;
      const segs = o.path.closed ? o.path.nodes.length : o.path.nodes.length - 1;
      for (let i = 0; i < segs; i++) {
        const a = o.path.nodes[i], b = o.path.nodes[(i + 1) % o.path.nodes.length];
        const [c1x, c1y] = mp(a.handle_out), [c2x, c2y] = mp(b.handle_in), [tx, ty] = mp(b.anchor);
        stream += `${c1x} ${c1y} ${c2x} ${c2y} ${tx} ${ty} c\n`;
      }
      if (o.path.closed) stream += 'h\n';
      stream += (o.style.fill && o.style.stroke ? 'B' : o.style.fill ? 'f' : 'S') + '\n';
    }
    stream += 'Q\n';
    let pdf = '%PDF-1.4\n';
    const offs = [];
    const add = (id, body) => { offs.push(pdf.length); pdf += `${id} 0 obj\n${body}\nendobj\n`; };
    add(1, '<< /Type /Catalog /Pages 2 0 R >>');
    add(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    add(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wpt.toFixed(2)} ${hpt.toFixed(2)}] /Contents 4 0 R /Resources << >> >>`);
    add(4, `<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
    const xref = pdf.length;
    pdf += `xref\n0 5\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
    pdf += `trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return pdf;
  }

  function buildRealEps(d) {
    const wpt = d.width * 0.75, hpt = d.height * 0.75;
    let out = `%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 ${Math.ceil(wpt)} ${Math.ceil(hpt)}\n%%Creator: VectorDraw Studio\n%%EndComments\ngsave\n`;
    for (const o of d.objects) {
      if (!o.visible || !o.path || !o.path.nodes.length || o.kind.kind === 'text') continue;
      const mp = (pt) => [(pt[0] * 0.75).toFixed(2), (hpt - pt[1] * 0.75).toFixed(2)];
      const [x0, y0] = mp(o.path.nodes[0].anchor);
      out += `newpath\n${x0} ${y0} moveto\n`;
      const segs = o.path.closed ? o.path.nodes.length : o.path.nodes.length - 1;
      for (let i = 0; i < segs; i++) {
        const a = o.path.nodes[i], b = o.path.nodes[(i + 1) % o.path.nodes.length];
        const [c1x, c1y] = mp(a.handle_out), [c2x, c2y] = mp(b.handle_in), [tx, ty] = mp(b.anchor);
        out += `${c1x} ${c1y} ${c2x} ${c2y} ${tx} ${ty} curveto\n`;
      }
      if (o.path.closed) out += 'closepath\n';
      if (o.style.fill) { const c = rgbaToCmyk(o.style.fill); out += `gsave ${c[0].toFixed(3)} ${c[1].toFixed(3)} ${c[2].toFixed(3)} ${c[3].toFixed(3)} setcmykcolor fill grestore\n`; }
      if (o.style.stroke) { const c = rgbaToCmyk(o.style.stroke); out += `${(o.style.stroke_width * 0.75).toFixed(2)} setlinewidth ${c[0].toFixed(3)} ${c[1].toFixed(3)} ${c[2].toFixed(3)} ${c[3].toFixed(3)} setcmykcolor stroke\n`; }
    }
    return out + 'grestore\n%%EOF\n';
  }

  function createBrowserSession() {
    let seq = 3;
    const makePage = (name, objs) => ({
      id: `page_${seq++}`, name, width: 794, height: 560, unit: 'mm', bleed: 10,
      guidelines: [], objects: objs || [], selection: [], undo: [], redo: []
    });
    const seed = [
      {
        id: 'obj_1', name: '矩形 1', kind: { kind: 'rect' }, path: rectPath(140, 140, 230, 170),
        style: { fill: [0, 160, 233, 255], fountain_fill: null, stroke: [15, 23, 42, 255], stroke_width: 1.5, stroke_dash: [], stroke_cap: 'round', stroke_join: 'round', opacity: 1, drop_shadow: null },
        visible: true, locked: false, group_id: null, powerclip_parent: null
      },
      {
        id: 'obj_2', name: '星形 1', kind: { kind: 'star' }, path: polyPath(490, 230, 95, 5, 0.45),
        style: { fill: [245, 158, 11, 255], fountain_fill: null, stroke: [15, 23, 42, 255], stroke_width: 1.5, stroke_dash: [], stroke_cap: 'round', stroke_join: 'round', opacity: 1, drop_shadow: null },
        visible: true, locked: false, group_id: null, powerclip_parent: null
      }
    ];
    let pages = [makePage('页面 1', seed)], activePage = 0;
    const doc = () => pages[activePage];
    const pushUndo = () => { const d = doc(); d.undo.push(clone(d.objects)); if (d.undo.length > 80) d.undo.shift(); d.redo = []; };
    const getBounds = (o) => o.kind.kind === 'text' ? [o.kind.x, o.kind.y, o.kind.x + o.kind.content.length * o.kind.font_size * 0.65, o.kind.y + o.kind.font_size] : pathBounds(o.path);

    function snapshot() {
      const d = doc();
      const objects = d.objects.map((o) => {
        let path_glyphs = null;
        if (o.kind.kind === 'path_text' && o.path.nodes.length >= 2) {
          const chars = Array.from(o.kind.content), a = o.path.nodes[0], b = o.path.nodes[1];
          const ev = (t) => { const m = 1 - t; return [m*m*m*a.anchor[0]+3*m*m*t*a.handle_out[0]+3*m*t*t*b.handle_in[0]+t*t*t*b.anchor[0], m*m*m*a.anchor[1]+3*m*m*t*a.handle_out[1]+3*m*t*t*b.handle_in[1]+t*t*t*b.anchor[1]]; };
          path_glyphs = chars.map((ch, idx) => { const t = chars.length === 1 ? 0.5 : idx / (chars.length - 1), p1 = ev(t), p2 = ev(Math.min(1, t + 0.01)); return { ch, x: p1[0], y: p1[1], angle_deg: (Math.atan2(p2[1] - p1[1], p2[0] - p1[0]) * 180) / Math.PI }; });
        }
        return { ...o, svg_d: o.path ? pathToSvgD(o.path) : '', bounds: getBounds(o), path_glyphs };
      });
      return {
        title: d.name, width: d.width, height: d.height, unit: d.unit, bleed: d.bleed, guidelines: d.guidelines,
        active_page: activePage, pages: pages.map((p, i) => ({ index: i, id: p.id, name: p.name })),
        selection: d.selection, can_undo: d.undo.length > 0, can_redo: d.redo.length > 0, objects, palette: PALETTE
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
        d.selection = ids; return snapshot();
      }
      if (method === 'add_object') {
        pushUndo();
        const k = params.kind || 'rect', x = params.x || 100, y = params.y || 100, w = Math.max(4, params.w || 130), h = Math.max(4, params.h || 95), id = `${k}_${seq++}`;
        const isOpen = k === 'spiral' || k === 'graph_paper';
        let path = rectPath(x, y, w, h), kindObj = { kind: k };
        if (k === 'ellipse') path = ellipsePath(x + w / 2, y + h / 2, w / 2, h / 2);
        else if (k === 'star') path = polyPath(x + w / 2, y + h / 2, Math.max(w, h) / 2, 5, 0.45);
        else if (k === 'polygon') path = polyPath(x + w / 2, y + h / 2, Math.max(w, h) / 2, 6, 1.0);
        else if (k === 'spiral') path = spiralPath(x + w / 2, y + h / 2, Math.max(w, h) / 2, 4);
        else if (k === 'graph_paper') path = graphPath(x, y, w, h, 4, 3);
        else if (k === 'text') kindObj = { kind: 'text', x, y, content: params.content || 'VectorDraw', font_size: params.font_size || 36 };
        d.objects.push({
          id, name: `${k.toUpperCase()} ${seq - 1}`, kind: kindObj, path,
          style: { fill: isOpen ? null : (k === 'text' ? [15, 23, 42, 255] : [0, 160, 233, 255]), fountain_fill: null, stroke: [15, 23, 42, 255], stroke_width: k === 'text' ? 0 : 1.5, stroke_dash: [], stroke_cap: 'round', stroke_join: 'round', opacity: 1, drop_shadow: null },
          visible: true, locked: false, group_id: null, powerclip_parent: null
        });
        d.selection = [id]; return snapshot();
      }
      if (method === 'add_custom_path' && Array.isArray(params.nodes) && params.nodes.length >= 2) {
        pushUndo(); const id = `curve_${seq++}`;
        d.objects.push({
          id, name: `贝塞尔曲线 ${seq - 1}`, kind: { kind: 'path' },
          path: { closed: !!params.closed, nodes: clone(params.nodes) },
          style: { fill: params.closed ? [0, 160, 233, 255] : null, fountain_fill: null, stroke: [15, 23, 42, 255], stroke_width: 2, stroke_dash: [], stroke_cap: 'round', stroke_join: 'round', opacity: 1, drop_shadow: null },
          visible: true, locked: false, group_id: null, powerclip_parent: null
        });
        d.selection = [id]; return snapshot();
      }
      if (method === 'add_freehand' && Array.isArray(params.points) && params.points.length >= 2) {
        pushUndo(); const id = `free_${seq++}`;
        d.objects.push({
          id, name: `手绘曲线 ${seq - 1}`, kind: { kind: 'path' },
          path: fitFreehand(params.points, !!params.closed),
          style: { fill: null, fountain_fill: null, stroke: [15, 23, 42, 255], stroke_width: 2, stroke_dash: [], stroke_cap: 'round', stroke_join: 'round', opacity: 1, drop_shadow: null },
          visible: true, locked: false, group_id: null, powerclip_parent: null
        });
        d.selection = [id]; return snapshot();
      }
      if (method === 'import_svg' && typeof params.svg === 'string') {
        pushUndo();
        const parser = new DOMParser(), xml = parser.parseFromString(params.svg, 'image/svg+xml');
        const paths = xml.querySelectorAll('path[d]');
        const added = [];
        paths.forEach((el) => {
          const dStr = el.getAttribute('d') || '';
          const nums = dStr.match(/-?\d*\.?\d+/g);
          if (nums && nums.length >= 4) {
            const nodes = [];
            for (let i = 0; i + 1 < nums.length; i += 2) nodes.push(corner(Number(nums[i]), Number(nums[i + 1])));
            const id = `svg_${seq++}`;
            d.objects.push({
              id, name: `SVG 路径 ${seq - 1}`, kind: { kind: 'path' },
              path: { closed: /[zZ]\s*$/.test(dStr), nodes },
              style: { fill: [59, 130, 246, 220], fountain_fill: null, stroke: [15, 23, 42, 255], stroke_width: 1.5, stroke_dash: [], stroke_cap: 'round', stroke_join: 'round', opacity: 1, drop_shadow: null },
              visible: true, locked: false, group_id: null, powerclip_parent: null
            });
            added.push(id);
          }
        });
        if (added.length) d.selection = added;
        return snapshot();
      }
      if (method === 'set_bounds') {
        pushUndo();
        for (const id of d.selection) {
          const o = d.objects.find((x) => x.id === id);
          if (!o || o.locked || !o.path) continue;
          const [x0, y0, x1, y1] = pathBounds(o.path), cw = Math.max(1e-3, x1 - x0), ch = Math.max(1e-3, y1 - y0);
          const nx = params.x != null ? Number(params.x) : x0, ny = params.y != null ? Number(params.y) : y0;
          const nw = params.w != null ? Math.max(2, Number(params.w)) : cw, nh = params.h != null ? Math.max(2, Number(params.h)) : ch;
          const sx = nw / cw, sy = nh / ch;
          for (const n of o.path.nodes) for (const pt of [n.anchor, n.handle_in, n.handle_out]) {
            pt[0] = nx + (pt[0] - x0) * sx; pt[1] = ny + (pt[1] - y0) * sy;
          }
        }
        return snapshot();
      }
      if (method === 'move_selected') {
        pushUndo();
        for (const id of d.selection) {
          const o = d.objects.find((x) => x.id === id);
          if (!o || o.locked) continue;
          if (o.kind.kind === 'text') { o.kind.x += params.dx; o.kind.y += params.dy; } else translatePath(o.path, params.dx, params.dy);
        }
        return snapshot();
      }
      if (method === 'duplicate_selected') {
        pushUndo(); const added = [];
        for (const id of d.selection) {
          const o = d.objects.find((x) => x.id === id); if (!o) continue;
          const cp = clone(o); cp.id = `dup_${seq++}`; cp.name += ' 副本'; cp.group_id = null;
          if (cp.kind.kind === 'text') { cp.kind.x += 20; cp.kind.y += 20; } else translatePath(cp.path, 20, 20);
          d.objects.push(cp); added.push(cp.id);
        }
        if (added.length) d.selection = added; return snapshot();
      }
      if (method === 'delete_selected') { pushUndo(); d.objects = d.objects.filter((o) => !d.selection.includes(o.id)); d.selection = []; return snapshot(); }
      if (method === 'set_color') {
        pushUndo(); const rgba = hexToRgba(params.hex);
        for (const id of d.selection) {
          const o = d.objects.find((x) => x.id === id); if (!o) continue;
          if (params.target === 'stroke') o.style.stroke = rgba; else { o.style.fill = rgba; o.style.fountain_fill = null; }
        }
        return snapshot();
      }
      if (method === 'set_fountain_fill') {
        pushUndo();
        for (const id of d.selection) { const o = d.objects.find((x) => x.id === id); if (o) o.style.fountain_fill = { kind: params.kind || 'linear', angle_deg: 45, start_color: hexToRgba(params.start || '#00a0e9'), end_color: hexToRgba(params.end || '#6366f1') }; }
        return snapshot();
      }
      if (method === 'set_outline') {
        pushUndo();
        for (const id of d.selection) {
          const o = d.objects.find((x) => x.id === id); if (!o) continue;
          if (params.width != null) o.style.stroke_width = Math.max(0, Number(params.width));
          if (params.dashed != null) o.style.stroke_dash = params.dashed ? [10, 6] : [];
          if (params.opacity != null) o.style.opacity = Math.max(0.05, Math.min(1, Number(params.opacity)));
        }
        return snapshot();
      }
      if (method === 'toggle_drop_shadow') {
        pushUndo();
        for (const id of d.selection) { const o = d.objects.find((x) => x.id === id); if (o) o.style.drop_shadow = o.style.drop_shadow ? null : { dx: 8, dy: 10, blur: 14, color: [0, 0, 0, 120] }; }
        return snapshot();
      }
      if (method === 'transform_selected') {
        pushUndo();
        for (const id of d.selection) {
          const o = d.objects.find((x) => x.id === id); if (!o || o.locked || !o.path) continue;
          const [x0, y0, x1, y1] = pathBounds(o.path), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
          const act = params.action, val = Number(params.value) || 15;
          if (act === 'reverse') { o.path.nodes.reverse(); o.path.nodes.forEach((n) => { const t = n.handle_in; n.handle_in = n.handle_out; n.handle_out = t; }); continue; }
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
      if (method === 'group_selected' && d.selection.length >= 2) { const gid = `grp_${seq++}`; d.selection.forEach((id) => { const o = d.objects.find((x) => x.id === id); if (o) o.group_id = gid; }); return snapshot(); }
      if (method === 'ungroup_selected') { d.selection.forEach((id) => { const o = d.objects.find((x) => x.id === id); if (o) o.group_id = null; }); return snapshot(); }
      if (method === 'toggle_lock') { d.selection.forEach((id) => { const o = d.objects.find((x) => x.id === id); if (o) o.locked = !o.locked; }); return snapshot(); }
      if (method === 'reorder' && d.selection.length) {
        const idx = d.objects.findIndex((o) => o.id === d.selection[0]);
        if (idx >= 0) { const [item] = d.objects.splice(idx, 1); if (params.dir === 'front') d.objects.push(item); else d.objects.unshift(item); }
        return snapshot();
      }
      if (method === 'align' && d.selection.length >= 2) {
        pushUndo();
        const sel = d.objects.filter((o) => d.selection.includes(o.id)), bs = sel.map(getBounds);
        const minX = Math.min(...bs.map((b) => b[0])), maxX = Math.max(...bs.map((b) => b[2])), midX = (minX + maxX) / 2;
        const minY = Math.min(...bs.map((b) => b[1])), maxY = Math.max(...bs.map((b) => b[3])), midY = (minY + maxY) / 2;
        sel.forEach((o, i) => {
          const b = bs[i]; let dx = 0, dy = 0;
          if (params.mode === 'left') dx = minX - b[0]; else if (params.mode === 'center_x') dx = midX - (b[0] + b[2]) / 2;
          else if (params.mode === 'right') dx = maxX - b[2]; else if (params.mode === 'top') dy = minY - b[1];
          else if (params.mode === 'center_y') dy = midY - (b[1] + b[3]) / 2; else if (params.mode === 'bottom') dy = maxY - b[3];
          if (o.kind.kind === 'text') { o.kind.x += dx; o.kind.y += dy; } else translatePath(o.path, dx, dy);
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
          d.objects.push({ id, name: `造型 (${params.mode})`, kind: { kind: 'path' }, path: p, style: clone(a.style), visible: true, locked: false, group_id: null, powerclip_parent: null });
          d.selection = [id];
        }
        return snapshot();
      }
      if (method === 'effect_contour' && d.selection.length) {
        pushUndo(); const base = d.objects.find((o) => o.id === d.selection[0]);
        if (base && base.path) {
          const [x0, y0, x1, y1] = pathBounds(base.path), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
          for (let s = 1; s <= (params.steps || 3); s++) {
            const np = clone(base.path);
            for (const n of np.nodes) for (const pt of [n.anchor, n.handle_in, n.handle_out]) { const vx = pt[0] - cx, vy = pt[1] - cy, l = Math.hypot(vx, vy) || 1; pt[0] += (vx / l) * 12 * s; pt[1] += (vy / l) * 12 * s; }
            const st = clone(base.style); st.fill = [56, 189, 248, Math.round(210 - s * 45)];
            d.objects.push({ id: `ctr_${seq++}`, name: `${base.name} 轮廓 ${s}`, kind: { kind: 'path' }, path: np, style: st, visible: true, locked: false, group_id: null, powerclip_parent: null });
          }
        }
        return snapshot();
      }
      if (method === 'effect_blend' && d.selection.length >= 2) {
        pushUndo(); const a = d.objects.find((o) => o.id === d.selection[0]), b = d.objects.find((o) => o.id === d.selection[1]);
        if (a && b && a.path && b.path) {
          const steps = params.steps || 5, cnt = Math.max(a.path.nodes.length, b.path.nodes.length);
          const fa = a.style.fill || [0, 160, 233, 255], fb = b.style.fill || [245, 158, 11, 255];
          for (let s = 1; s <= steps; s++) {
            const t = s / (steps + 1), nodes = [];
            for (let i = 0; i < cnt; i++) {
              const na = a.path.nodes[i % a.path.nodes.length], nb = b.path.nodes[i % b.path.nodes.length];
              const l2 = (u, v) => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t];
              nodes.push({ anchor: l2(na.anchor, nb.anchor), handle_in: l2(na.handle_in, nb.handle_in), handle_out: l2(na.handle_out, nb.handle_out), node_type: 'smooth' });
            }
            const st = clone(a.style); st.fill = [0, 1, 2, 3].map((k) => Math.round(fa[k] + (fb[k] - fa[k]) * t));
            d.objects.push({ id: `bld_${seq++}`, name: `调和 ${s}`, kind: { kind: 'path' }, path: { closed: true, nodes }, style: st, visible: true, locked: false, group_id: null, powerclip_parent: null });
          }
        }
        return snapshot();
      }
      if (method === 'effect_extrude' && d.selection.length) {
        pushUndo(); const base = d.objects.find((o) => o.id === d.selection[0]);
        if (base && base.path) {
          const dx = params.dx || 24, dy = params.dy || 20, f = base.style.fill || [0, 160, 233, 255];
          const shade = [Math.round(f[0] * 0.6), Math.round(f[1] * 0.6), Math.round(f[2] * 0.6), f[3]], ns = base.path.nodes;
          for (let i = 0; i < ns.length; i++) {
            const a = ns[i].anchor, b = ns[(i + 1) % ns.length].anchor;
            d.objects.push({ id: `ext_${seq++}`, name: `立体面 ${i}`, kind: { kind: 'path' }, path: { closed: true, nodes: [corner(a[0], a[1]), corner(b[0], b[1]), corner(b[0] + dx, b[1] + dy), corner(a[0] + dx, a[1] + dy)] }, style: { ...clone(base.style), fill: shade }, visible: true, locked: false, group_id: null, powerclip_parent: null });
          }
        }
        return snapshot();
      }
      if (method === 'effect_envelope_perspective' && d.selection.length) {
        pushUndo(); const o = d.objects.find((x) => x.id === d.selection[0]);
        if (o && o.path) {
          const [x0, y0, x1, y1] = pathBounds(o.path), inset = (x1 - x0) * 0.14;
          const mapP = (pt) => { const u = (pt[0] - x0) / Math.max(1, x1 - x0), v = (pt[1] - y0) / Math.max(1, y1 - y0); const tx = x0 + inset + (x1 - x0 - inset * 2) * u, bx = x0 + (x1 - x0) * u; pt[0] = tx + (bx - tx) * v; };
          for (const n of o.path.nodes) { mapP(n.anchor); mapP(n.handle_in); mapP(n.handle_out); }
        }
        return snapshot();
      }
      if (method === 'powerclip_place' && d.selection.length >= 2) { const c = d.objects.find((o) => o.id === d.selection[0]); if (c) c.powerclip_parent = d.selection[1]; return snapshot(); }
      if (method === 'powerclip_extract' || method === 'ai_release_clipping_mask') {
        d.selection.forEach((id) => { const o = d.objects.find((x) => x.id === id); if (o) o.powerclip_parent = null; });
        return snapshot();
      }
      if (method === 'ai_clipping_mask' && d.selection.length >= 2) {
        const topMask = d.selection[d.selection.length - 1];
        for (let i = 0; i < d.selection.length - 1; i++) {
          const o = d.objects.find((x) => x.id === d.selection[i]);
          if (o) o.powerclip_parent = topMask;
        }
        return snapshot();
      }
      if (method === 'ai_offset_path' && d.selection.length) {
        pushUndo(); const base = d.objects.find((o) => o.id === d.selection[0]);
        if (base && base.path) {
          const [x0, y0, x1, y1] = pathBounds(base.path), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, delta = Number(params.delta) || 14;
          const np = clone(base.path);
          for (const n of np.nodes) for (const pt of [n.anchor, n.handle_in, n.handle_out]) { const vx = pt[0] - cx, vy = pt[1] - cy, l = Math.hypot(vx, vy) || 1; pt[0] += (vx / l) * delta; pt[1] += (vy / l) * delta; }
          const id = `offset_${seq++}`;
          d.objects.push({ id, name: `${base.name} (Offset)`, kind: { kind: 'path' }, path: np, style: clone(base.style), visible: true, locked: false, group_id: null, powerclip_parent: null });
          d.selection = [id];
        }
        return snapshot();
      }
      if (method === 'ai_compound_path' && d.selection.length >= 2) {
        return dispatch('shaping', { mode: 'weld' });
      }
      if (method === 'ai_pathfinder' && d.selection.length >= 2) {
        const map = { unite: 'weld', minus_front: 'front_minus_back', minus_back: 'back_minus_front', intersect: 'intersect', crop: 'intersect', exclude: 'weld', divide: 'trim', outline: 'boundary' };
        const res = dispatch('shaping', { mode: map[params.mode] || 'weld' });
        if (params.mode === 'outline' && d.selection.length) {
          const o = d.objects.find((x) => x.id === d.selection[0]);
          if (o) { o.style.fill = null; if (!o.style.stroke) { o.style.stroke = [15, 23, 42, 255]; o.style.stroke_width = 1.5; } }
        }
        return snapshot();
      }
      if (method === 'fit_text_to_path' && d.selection.length) {
        pushUndo(); const base = d.objects.find((o) => o.id === d.selection[0]);
        if (base && base.path) {
          const id = `pt_${seq++}`;
          d.objects.push({ id, name: '路径文字', kind: { kind: 'path_text', content: params.content || 'VectorDraw Studio', font_size: 22 }, path: clone(base.path), style: { fill: [15, 23, 42, 255], fountain_fill: null, stroke: null, stroke_width: 0, stroke_dash: [], stroke_cap: 'round', stroke_join: 'round', opacity: 1, drop_shadow: null }, visible: true, locked: false, group_id: null, powerclip_parent: null });
          d.selection = [id];
        }
        return snapshot();
      }
      if (method === 'knife_split' && d.selection.length) {
        pushUndo(); const base = d.objects.find((o) => o.id === d.selection[0]);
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
        pushUndo(); const o = d.objects.find((x) => x.id === params.object_id);
        if (o && o.path && o.path.nodes[params.node_idx]) {
          const idx = params.node_idx, n = o.path.nodes[idx];
          if (params.op === 'move_anchor') { const dx = params.x - n.anchor[0], dy = params.y - n.anchor[1]; n.anchor = [params.x, params.y]; n.handle_in[0] += dx; n.handle_in[1] += dy; n.handle_out[0] += dx; n.handle_out[1] += dy; }
          else if (params.op === 'move_in') n.handle_in = [params.x, params.y];
          else if (params.op === 'move_out') n.handle_out = [params.x, params.y];
          else if (params.op === 'insert') {
            const nxt = o.path.nodes[(idx + 1) % o.path.nodes.length];
            const mid = [(n.anchor[0] + nxt.anchor[0]) / 2, (n.anchor[1] + nxt.anchor[1]) / 2];
            o.path.nodes.splice(idx + 1, 0, corner(mid[0], mid[1]));
          } else if (params.op === 'delete' && o.path.nodes.length > 2) {
            o.path.nodes.splice(idx, 1);
          } else if (params.op === 'cycle_type') {
            n.node_type = n.node_type === 'cusp' ? 'smooth' : n.node_type === 'smooth' ? 'symmetric' : 'cusp';
          }
        }
        return snapshot();
      }
      if (method === 'convert_to_curves') return snapshot();
      if (method === 'set_page_setup') {
        const map = { a4: [595, 842, 'mm'], a4_landscape: [842, 595, 'mm'], business_card: [340, 204, 'mm'], '1080p': [960, 540, 'px'], default: [794, 560, 'mm'] };
        if (params.preset && map[params.preset]) [d.width, d.height, d.unit] = map[params.preset];
        if (params.flip_orientation) { const t = d.width; d.width = d.height; d.height = t; }
        return snapshot();
      }
      if (method === 'add_guideline') { d.guidelines.push({ vertical: !!params.vertical, coord: params.coord || (params.vertical ? d.width / 2 : d.height / 2) }); return snapshot(); }
      if (method === 'add_page') { pages.push(makePage(`页面 ${pages.length + 1}`, [])); activePage = pages.length - 1; return snapshot(); }
      if (method === 'switch_page') { if (params.index >= 0 && params.index < pages.length) activePage = params.index; return snapshot(); }
      if (method === 'save_vdraw') return { vdraw: clone(pages) };
      if (method === 'load_vdraw' && Array.isArray(params.pages) && params.pages.length) { pages = params.pages; activePage = 0; return snapshot(); }
      if (method === 'export_svg') {
        const body = d.objects.filter((o) => o.visible).map((o) => o.kind.kind === 'text'
          ? `  <text x="${o.kind.x}" y="${o.kind.y}" font-size="${o.kind.font_size}" fill="rgb(${(o.style.fill || [0,0,0]).slice(0,3).join(',')})">${o.kind.content}</text>`
          : `  <path d="${pathToSvgD(o.path)}" fill="${o.style.fill ? `rgb(${o.style.fill.slice(0,3).join(',')})` : 'none'}" stroke="${o.style.stroke ? `rgb(${o.style.stroke.slice(0,3).join(',')})` : 'none'}" stroke-width="${o.style.stroke_width}" />`
        ).join('\n');
        return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${d.width}" height="${d.height}" viewBox="0 0 ${d.width} ${d.height}">\n${body}\n</svg>\n` };
      }
      if (method === 'export_eps') return { eps: buildRealEps(d) };
      if (method === 'export_pdf_base64') return { raw_ascii: buildRealPdf(d) };
      if (method === 'export_vectorfilm') {
        const symbols = [], layers = [];
        for (const o of d.objects.filter((x) => x.visible && x.path)) {
          const sid = `sym_${o.id}`;
          symbols.push({ id: sid, duration: 5.0, parts: [{ id: `p_${o.id}`, offset: [0, 0], shape: { d: pathToSvgD(o.path) } }], layers: [] });
          layers.push({ id: o.id, symbol_instance: { symbol: sid } });
        }
        return { schema: 'vectorfilm.scene/v1', project: d.name, duration: 5.0, canvas: { width: Math.round(d.width), height: Math.round(d.height), background: [255, 255, 255, 255] }, symbols, shots: [{ id: 'artboard_1', start: 0, duration: 5.0, layers }] };
      }
      return snapshot();
    };
  }

  let useBackend = false;
  const localDispatch = createBrowserSession();
  async function rpc(method, params = {}) {
    if (useBackend) {
      const res = await fetch('/api/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ method, params }) });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || 'RPC failed');
      return data.result;
    }
    return localDispatch(method, params);
  }

  // ===== CorelDRAW UI Controller =====
  const canvas = document.getElementById('canvas');
  const ctx = canvas.getContext('2d');
  const propBar = document.getElementById('propBar');
  const dockerBody = document.getElementById('dockerBody');
  const pageBar = document.getElementById('pageBar');
  const paletteEl = document.getElementById('palette');
  const stHint = document.getElementById('stHint');
  const stCoord = document.getElementById('stCoord');
  const stFill = document.getElementById('stFill');
  const stStroke = document.getElementById('stStroke');
  const stSw = document.getElementById('stSw');
  const zoomSelect = document.getElementById('zoomSelect');

  const RULER = 20;
  let state = null, tool = 'select', dockerTab = 'objects', zoom = 0.9, panX = 56, panY = 30;
  let drag = null, activeNodeIdx = 0, penDraft = null, freehandPts = null;
  let hoverMeasure = null; // { a: bounds, b: bounds } when Alt is held over another object

  function hitTestObject(o, wx, wy) {
    if (!o.visible) return false;
    const [x0, y0, x1, y1] = o.bounds;
    if (wx < x0 - 6 / zoom || wx > x1 + 6 / zoom || wy < y0 - 6 / zoom || wy > y1 + 6 / zoom) return false;
    if (o.kind.kind === 'text' || o.kind.kind === 'path_text' || !o.svg_d) return true;
    try {
      const p2d = new Path2D(o.svg_d);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const hitFill = o.style.fill && ctx.isPointInPath(p2d, wx, wy);
      ctx.lineWidth = Math.max(8 / zoom, o.style.stroke_width || 2);
      const hitStroke = (o.style.stroke || !o.style.fill) && ctx.isPointInStroke(p2d, wx, wy);
      ctx.restore();
      return !!(hitFill || hitStroke);
    } catch (_) {
      return true;
    }
  }

  function drawRedlineDistance(a, b) {
    const [ax0, ay0, ax1, ay1] = a, [bx0, by0, bx1, by1] = b;
    ctx.save();
    ctx.strokeStyle = '#ef4444'; ctx.fillStyle = '#ef4444'; ctx.lineWidth = 1.2 / zoom;
    ctx.font = `700 ${10 / zoom}px monospace`;
    // Horizontal gap
    if (bx0 > ax1 || ax0 > bx1) {
      const lx = bx0 > ax1 ? ax1 : bx1, rx = bx0 > ax1 ? bx0 : ax0, ym = (Math.max(ay0, by0) + Math.min(ay1, by1)) / 2 || (ay0 + ay1) / 2;
      ctx.beginPath(); ctx.moveTo(lx, ym); ctx.lineTo(rx, ym); ctx.stroke();
      ctx.fillText(`${Math.round(rx - lx)}px`, (lx + rx) / 2 - 12 / zoom, ym - 4 / zoom);
    }
    // Vertical gap
    if (by0 > ay1 || ay0 > by1) {
      const ty = by0 > ay1 ? ay1 : by1, by = by0 > ay1 ? by0 : ay0, xm = (Math.max(ax0, bx0) + Math.min(ax1, bx1)) / 2 || (ax0 + ax1) / 2;
      ctx.beginPath(); ctx.moveTo(xm, ty); ctx.lineTo(xm, by); ctx.stroke();
      ctx.fillText(`${Math.round(by - ty)}px`, xm + 4 / zoom, (ty + by) / 2);
    }
    ctx.restore();
  }

  function openInlineTextEditor(obj) {
    const [x0, y0] = obj.bounds;
    const sx = RULER + panX + x0 * zoom, sy = RULER + panY + y0 * zoom;
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.value = obj.kind.content || '';
    inp.style.cssText = `position:absolute;left:${sx}px;top:${sy}px;min-width:140px;font:700 ${(obj.kind.font_size || 28) * zoom}px Segoe UI,sans-serif;background:rgba(255,255,255,0.92);color:#111;border:1.5px solid #2563eb;border-radius:3px;padding:2px 6px;outline:none;z-index:80;`;
    canvas.parentElement.appendChild(inp);
    inp.focus(); inp.select();
    const finish = async (save) => {
      if (!inp.parentElement) return;
      const val = inp.value; inp.remove();
      if (save && val !== obj.kind.content) {
        if (!useBackend) { obj.kind.content = val; render(); }
        else { await rpc('delete_selected'); applyState(await rpc('add_object', { kind: 'text', x: obj.kind.x, y: obj.kind.y, content: val, font_size: obj.kind.font_size })); }
      }
    };
    inp.onkeydown = (ev) => { if (ev.key === 'Enter') finish(true); else if (ev.key === 'Escape') finish(false); };
    inp.onblur = () => finish(true);
  }
  let uiMode = (typeof localStorage !== 'undefined' && localStorage.getItem('vd_mode')) || 'cdr';
  let aiColorTarget = 'fill'; // 'fill' | 'stroke'
  const dockerTabsEl = document.getElementById('dockerTabs');
  const aiFillSq = document.getElementById('aiFillSq');
  const aiStrokeSq = document.getElementById('aiStrokeSq');

  function setUiMode(mode) {
    uiMode = mode === 'ai' ? 'ai' : 'cdr';
    try { localStorage.setItem('vd_mode', uiMode); } catch (_) {}
    document.body.classList.toggle('mode-ai', uiMode === 'ai');
    document.getElementById('modeCdr').classList.toggle('active', uiMode === 'cdr');
    document.getElementById('modeAi').classList.toggle('active', uiMode === 'ai');
    if (uiMode === 'ai') {
      dockerTab = 'props';
      dockerTabsEl.innerHTML = `
        <button class="dtab active" data-dtab="props">属性</button>
        <button class="dtab" data-dtab="objects">图层</button>
        <button class="dtab" data-dtab="pathfinder">路径查找器</button>
        <button class="dtab" data-dtab="swatches">色板</button>
      `;
    } else {
      dockerTab = 'objects';
      dockerTabsEl.innerHTML = `
        <button class="dtab active" data-dtab="objects">对象</button>
        <button class="dtab" data-dtab="props">属性</button>
        <button class="dtab" data-dtab="effects">造型/特效</button>
      `;
    }
    dockerTabsEl.querySelectorAll('.dtab').forEach((b) => b.onclick = () => {
      dockerTab = b.dataset.dtab;
      dockerTabsEl.querySelectorAll('.dtab').forEach((x) => x.classList.toggle('active', x === b));
      renderDocker();
    });
    document.getElementById('docTabTitle').textContent = uiMode === 'ai' ? '未命名-1.ai (Illustrator 模式)' : '未命名-1.vdraw (CorelDRAW 模式)';
    if (state) { renderPropertyBar(); renderDocker(); render(); }
  }
  document.getElementById('modeCdr').onclick = () => setUiMode('cdr');
  document.getElementById('modeAi').onclick = () => setUiMode('ai');

  function setAiColorTarget(t) {
    aiColorTarget = t === 'stroke' ? 'stroke' : 'fill';
    aiFillSq.classList.toggle('front', aiColorTarget === 'fill');
    aiStrokeSq.classList.toggle('front', aiColorTarget === 'stroke');
  }
  aiFillSq.onclick = () => setAiColorTarget('fill');
  aiStrokeSq.onclick = () => setAiColorTarget('stroke');
  document.getElementById('aiSwapFS').onclick = async () => {
    if (!state || !state.selection.length) return;
    const o = state.objects.find((x) => x.id === state.selection[0]);
    if (!o) return;
    const toHex = (c) => c ? '#' + c.slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('') : 'none';
    const f = toHex(o.style.fill), s = toHex(o.style.stroke);
    await rpc('set_color', { target: 'fill', hex: s });
    applyState(await rpc('set_color', { target: 'stroke', hex: f }));
  };
  document.getElementById('aiDefFS').onclick = async () => {
    await rpc('set_color', { target: 'fill', hex: '#ffffff' });
    await rpc('set_outline', { width: 1.5 });
    applyState(await rpc('set_color', { target: 'stroke', hex: '#000000' }));
  };

  function rgbaCss(c) { return c ? `rgba(${c[0]},${c[1]},${c[2]},${(c[3] / 255).toFixed(3)})` : 'transparent'; }
  function screenToWorld(sx, sy) { return [(sx - RULER - panX) / zoom, (sy - RULER - panY) / zoom]; }
  function downloadBlob(name, content, mime) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([content], { type: mime })); a.download = name; a.click();
  }

  document.querySelectorAll('.menu-trigger').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const wrap = btn.parentElement, wasOpen = wrap.classList.contains('open');
      document.querySelectorAll('.menu-wrap.open').forEach((w) => w.classList.remove('open'));
      if (!wasOpen) wrap.classList.add('open');
    });
  });
  window.addEventListener('click', () => document.querySelectorAll('.menu-wrap.open').forEach((w) => w.classList.remove('open')));

  function getHandleCoords(b) {
    const [x0, y0, x1, y1] = b, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    return [
      { k: 'nw', x: x0, y: y0 }, { k: 'n', x: mx, y: y0 }, { k: 'ne', x: x1, y: y0 },
      { k: 'e', x: x1, y: my }, { k: 'se', x: x1, y: y1 }, { k: 's', x: mx, y: y1 },
      { k: 'sw', x: x0, y: y1 }, { k: 'w', x: x0, y: my }
    ];
  }

  function renderRulers(w, h) {
    ctx.fillStyle = '#d4d7dc'; ctx.fillRect(0, 0, w, RULER); ctx.fillRect(0, 0, RULER, h);
    ctx.strokeStyle = '#6b7280'; ctx.fillStyle = '#374151'; ctx.font = '9px Segoe UI, monospace';
    const step = zoom < 0.5 ? 200 : zoom > 1.8 ? 25 : 50;
    for (let wx = Math.floor(-panX / zoom / step) * step; wx < (w - panX) / zoom; wx += step) {
      const sx = RULER + panX + wx * zoom;
      if (sx < RULER) continue;
      ctx.beginPath(); ctx.moveTo(sx, 11); ctx.lineTo(sx, RULER); ctx.stroke();
      ctx.fillText(String(wx), sx + 2, 9);
    }
    for (let wy = Math.floor(-panY / zoom / step) * step; wy < (h - panY) / zoom; wy += step) {
      const sy = RULER + panY + wy * zoom;
      if (sy < RULER) continue;
      ctx.beginPath(); ctx.moveTo(11, sy); ctx.lineTo(RULER, sy); ctx.stroke();
    }
    ctx.fillStyle = '#c4c8ce'; ctx.fillRect(0, 0, RULER, RULER);
    ctx.strokeStyle = '#9ca3af'; ctx.strokeRect(0.5, 0.5, RULER - 1, RULER - 1);
  }

  function render() {
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
      canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#2b2d30'; ctx.fillRect(0, 0, rect.width, rect.height);
    if (!state) return;

    ctx.save();
    ctx.beginPath(); ctx.rect(RULER, RULER, rect.width - RULER, rect.height - RULER); ctx.clip();
    ctx.translate(RULER + panX, RULER + panY); ctx.scale(zoom, zoom);

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 14; ctx.shadowOffsetX = 3; ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, state.width, state.height);
    ctx.restore();
    ctx.strokeStyle = '#1f2937'; ctx.lineWidth = 1 / zoom; ctx.strokeRect(0, 0, state.width, state.height);

    for (const g of state.guidelines || []) {
      ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 1 / zoom; ctx.setLineDash([4 / zoom, 4 / zoom]);
      ctx.beginPath();
      if (g.vertical) { ctx.moveTo(g.coord, -400); ctx.lineTo(g.coord, state.height + 400); }
      else { ctx.moveTo(-400, g.coord); ctx.lineTo(state.width + 400, g.coord); }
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
        ctx.fillStyle = rgbaCss(o.style.fill || [15, 23, 42, 255]);
        ctx.font = `700 ${o.kind.font_size}px Segoe UI, Microsoft YaHei, sans-serif`;
        ctx.fillText(o.kind.content, o.kind.x, o.kind.y + o.kind.font_size * 0.85);
      } else if (o.kind.kind === 'path_text' && Array.isArray(o.path_glyphs)) {
        ctx.fillStyle = rgbaCss(o.style.fill || [15, 23, 42, 255]);
        ctx.font = `700 ${o.kind.font_size}px Segoe UI, Microsoft YaHei, sans-serif`;
        for (const g of o.path_glyphs) {
          ctx.save(); ctx.translate(g.x, g.y); ctx.rotate((g.angle_deg * Math.PI) / 180); ctx.fillText(g.ch, 0, 0); ctx.restore();
        }
      } else if (o.svg_d) {
        const p2d = new Path2D(o.svg_d);
        if (o.style.fountain_fill) {
          const [x0, y0, x1, y1] = o.bounds;
          const grad = ctx.createLinearGradient(x0, y0, x1, y1);
          grad.addColorStop(0, rgbaCss(o.style.fountain_fill.start_color));
          grad.addColorStop(1, rgbaCss(o.style.fountain_fill.end_color));
          ctx.fillStyle = grad; ctx.fill(p2d);
        } else if (o.style.fill) { ctx.fillStyle = rgbaCss(o.style.fill); ctx.fill(p2d); }
        if (o.style.stroke && o.style.stroke_width > 0) {
          ctx.strokeStyle = rgbaCss(o.style.stroke); ctx.lineWidth = o.style.stroke_width;
          if (o.style.stroke_dash && o.style.stroke_dash.length) ctx.setLineDash(o.style.stroke_dash);
          ctx.stroke(p2d); ctx.setLineDash([]);
        }
      }
      ctx.restore();
    }

    // Live drag-to-draw / resize / pen / freehand preview
    if (drag && (drag.mode === 'draw' || drag.mode === 'resize')) {
      const [x, y, w, h] = drag.previewBox || [0, 0, 0, 0];
      ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 1.2 / zoom; ctx.setLineDash([4 / zoom, 3 / zoom]);
      ctx.strokeRect(x, y, w, h); ctx.setLineDash([]);
    }
    if (drag && drag.mode === 'marquee' && drag.box) {
      const [x, y, w, h] = drag.box;
      ctx.fillStyle = 'rgba(47, 129, 247, 0.14)'; ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#2f81f7'; ctx.lineWidth = 1.2 / zoom; ctx.strokeRect(x, y, w, h);
    }
    if (drag && drag.mode === 'rotate') {
      ctx.fillStyle = '#2563eb'; ctx.font = `700 ${11 / zoom}px monospace`;
      ctx.fillText(`${Math.round(drag.angle || 0)}°`, drag.cx + 12 / zoom, drag.cy - 12 / zoom);
    }
    if (hoverMeasure) drawRedlineDistance(hoverMeasure.a, hoverMeasure.b);
    if (penDraft && penDraft.length) {
      ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 1.6 / zoom;
      ctx.stroke(new Path2D(pathToSvgD({ closed: false, nodes: penDraft })));
      for (const n of penDraft) {
        ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2563eb';
        ctx.fillRect(n.anchor[0] - 3 / zoom, n.anchor[1] - 3 / zoom, 6 / zoom, 6 / zoom);
        ctx.strokeRect(n.anchor[0] - 3 / zoom, n.anchor[1] - 3 / zoom, 6 / zoom, 6 / zoom);
      }
    }
    if (freehandPts && freehandPts.length > 1) {
      ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 1.8 / zoom;
      ctx.beginPath(); ctx.moveTo(freehandPts[0][0], freehandPts[0][1]);
      for (let i = 1; i < freehandPts.length; i++) ctx.lineTo(freehandPts[i][0], freehandPts[i][1]);
      ctx.stroke();
    }

    // Selection Handles & Bezier Nodes
    for (const id of state.selection) {
      const o = state.objects.find((x) => x.id === id);
      if (!o) continue;
      const [x0, y0, x1, y1] = o.bounds, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      if (tool === 'node' && o.path && Array.isArray(o.path.nodes)) {
        const r = 4 / zoom;
        ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 1 / zoom; ctx.setLineDash([3 / zoom, 3 / zoom]);
        ctx.stroke(new Path2D(o.svg_d)); ctx.setLineDash([]);
        o.path.nodes.forEach((n, idx) => {
          ctx.strokeStyle = '#64748b'; ctx.beginPath(); ctx.moveTo(n.handle_in[0], n.handle_in[1]); ctx.lineTo(n.anchor[0], n.anchor[1]); ctx.lineTo(n.handle_out[0], n.handle_out[1]); ctx.stroke();
          ctx.fillStyle = '#2563eb'; ctx.beginPath(); ctx.arc(n.handle_in[0], n.handle_in[1], r * 0.75, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(n.handle_out[0], n.handle_out[1], r * 0.75, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = idx === activeNodeIdx ? '#ef4444' : '#fff'; ctx.strokeStyle = '#111';
          ctx.fillRect(n.anchor[0] - r, n.anchor[1] - r, r * 2, r * 2); ctx.strokeRect(n.anchor[0] - r, n.anchor[1] - r, r * 2, r * 2);
        });
      } else if (dockerTab === 'pathfinder') {
      dockerBody.innerHTML = `
        <div class="d-sec"><div class="d-title">形状模式 (Shape Modes)</div><div class="d-grid">
          <button class="dbtn" data-pf="unite">联集 (Unite)</button>
          <button class="dbtn" data-pf="minus_front">减去顶层</button>
          <button class="dbtn" data-pf="intersect">交集</button>
          <button class="dbtn" data-pf="exclude">差集</button>
        </div></div>
        <div class="d-sec"><div class="d-title">路径查找器 (Pathfinders)</div><div class="d-grid">
          <button class="dbtn" data-pf="divide">分割 (Divide)</button>
          <button class="dbtn" data-pf="minus_back">减去底层</button>
          <button class="dbtn" data-pf="outline">轮廓 (Outline)</button>
          <button class="dbtn" id="pfCompound">复合路径 (Ctrl+8)</button>
        </div></div>
        <div class="d-sec"><div class="d-title">Illustrator 路径与蒙版</div><div class="d-grid">
          <button class="dbtn" id="aiOffBtn">偏移路径 +14</button>
          <button class="dbtn" id="aiOffInBtn">偏移路径 -10</button>
          <button class="dbtn" id="aiMaskBtn">剪贴蒙版 (Ctrl+7)</button>
          <button class="dbtn" id="aiRelMaskBtn">释放蒙版</button>
        </div></div>
      `;
      dockerBody.querySelectorAll('[data-pf]').forEach((b) => b.onclick = async () => applyState(await rpc('ai_pathfinder', { mode: b.dataset.pf })));
      dockerBody.querySelector('#pfCompound').onclick = async () => applyState(await rpc('ai_compound_path'));
      dockerBody.querySelector('#aiOffBtn').onclick = async () => applyState(await rpc('ai_offset_path', { delta: 14 }));
      dockerBody.querySelector('#aiOffInBtn').onclick = async () => applyState(await rpc('ai_offset_path', { delta: -10 }));
      dockerBody.querySelector('#aiMaskBtn').onclick = async () => applyState(await rpc('ai_clipping_mask'));
      dockerBody.querySelector('#aiRelMaskBtn').onclick = async () => applyState(await rpc('ai_release_clipping_mask'));
    } else if (dockerTab === 'swatches') {
      dockerBody.innerHTML = `
        <div class="d-sec">
          <div class="d-title">色板 (当前目标: ${aiColorTarget === 'fill' ? '填色 Fill' : '描边 Stroke'})</div>
          <div class="ai-sw-grid" id="aiSwGrid"></div>
        </div>
      `;
      const grid = dockerBody.querySelector('#aiSwGrid');
      const noneBtn = document.createElement('div');
      noneBtn.className = 'ai-sw sw-none'; noneBtn.title = '无颜色';
      noneBtn.onclick = async () => applyState(await rpc('set_color', { target: aiColorTarget, hex: 'none' }));
      grid.appendChild(noneBtn);
      for (const sw of state.palette || []) {
        const el = document.createElement('div'); el.className = 'ai-sw';
        const hex = '#' + sw.rgba.slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('');
        el.style.background = hex; el.title = `${sw.name} (${hex})`;
        el.onclick = async () => applyState(await rpc('set_color', { target: aiColorTarget, hex }));
        grid.appendChild(el);
      }
    } else {
        ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 1 / zoom; ctx.setLineDash([3 / zoom, 3 / zoom]);
        ctx.strokeRect(x0, y0, x1 - x0, y1 - y0); ctx.setLineDash([]);
        const hs = 6 / zoom; ctx.fillStyle = '#111827';
        for (const h of getHandleCoords(o.bounds)) ctx.fillRect(h.x - hs / 2, h.y - hs / 2, hs, hs);
        ctx.strokeStyle = '#111827'; ctx.beginPath();
        ctx.moveTo(mx - 4 / zoom, my - 4 / zoom); ctx.lineTo(mx + 4 / zoom, my + 4 / zoom);
        ctx.moveTo(mx + 4 / zoom, my - 4 / zoom); ctx.lineTo(mx - 4 / zoom, my + 4 / zoom); ctx.stroke();
      }
    }
    ctx.restore();
    renderRulers(rect.width, rect.height);
  }

  function renderPropertyBar() {
    if (!state) return;
    const selCount = state.selection.length;
    if (tool === 'node' && selCount === 1) {
      const id = state.selection[0];
      propBar.innerHTML = `
        <span class="plbl">节点工具 (#${activeNodeIdx})</span>
        <div class="vsep"></div>
        <button class="ibtn" id="nIns">+ 插入节点</button>
        <button class="ibtn" id="nDel">- 删除节点</button>
        <button class="ibtn" id="nType">切换 尖点/平滑/对称</button>
        <button class="ibtn" id="nRev">反转曲线方向</button>
      `;
      propBar.querySelector('#nIns').onclick = async () => { await rpc('convert_to_curves'); applyState(await rpc('node_edit', { op: 'insert', object_id: id, node_idx: activeNodeIdx })); };
      propBar.querySelector('#nDel').onclick = async () => { await rpc('convert_to_curves'); applyState(await rpc('node_edit', { op: 'delete', object_id: id, node_idx: activeNodeIdx })); };
      propBar.querySelector('#nType').onclick = async () => { await rpc('convert_to_curves'); applyState(await rpc('node_edit', { op: 'cycle_type', object_id: id, node_idx: activeNodeIdx })); };
      propBar.querySelector('#nRev').onclick = async () => applyState(await rpc('transform_selected', { action: 'reverse' }));
      return;
    }
    if (selCount === 0) {
      propBar.innerHTML = `
        <span class="prop-group"><span class="plbl">页面大小</span>
          <select id="pPreset" class="cdr-select">
            <option value="default">自定义 (${Math.round(state.width)}×${Math.round(state.height)})</option>
            <option value="a4">A4 纵向</option><option value="a4_landscape">A4 横向</option>
            <option value="business_card">名片 90×54mm</option><option value="1080p">1080p 屏幕</option>
          </select>
        </span>
        <div class="vsep"></div>
        <button class="ibtn" id="pFlip">横向 / 纵向</button>
        <div class="vsep"></div>
        <span class="plbl">单位: ${state.unit}</span>
      `;
      propBar.querySelector('#pPreset').onchange = async (e) => applyState(await rpc('set_page_setup', { preset: e.target.value }));
      propBar.querySelector('#pFlip').onclick = async () => applyState(await rpc('set_page_setup', { flip_orientation: true }));
    } else if (selCount === 1) {
      const o = state.objects.find((x) => x.id === state.selection[0]); if (!o) return;
      const [x0, y0, x1, y1] = o.bounds;
      propBar.innerHTML = `
        <span class="prop-group"><span class="plbl">X</span><input id="inX" class="cdr-num" value="${x0.toFixed(1)}" /><span class="plbl">Y</span><input id="inY" class="cdr-num" value="${y0.toFixed(1)}" /></span>
        <span class="prop-group"><span class="plbl">W</span><input id="inW" class="cdr-num" value="${(x1 - x0).toFixed(1)}" /><span class="plbl">H</span><input id="inH" class="cdr-num" value="${(y1 - y0).toFixed(1)}" /></span>
        <div class="vsep"></div>
        <button class="ibtn" id="pRot15">旋转 +15°</button>
        <button class="ibtn" id="pMirH">水平镜像</button>
        <button class="ibtn" id="pMirV">垂直镜像</button>
        <div class="vsep"></div>
        <span class="prop-group"><span class="plbl">轮廓</span>
          <select id="pSw" class="cdr-select">
            <option value="0" ${o.style.stroke_width === 0 ? 'selected' : ''}>无</option>
            <option value="1" ${o.style.stroke_width === 1 ? 'selected' : ''}>1 pt</option>
            <option value="1.5" ${o.style.stroke_width === 1.5 ? 'selected' : ''}>1.5 pt</option>
            <option value="3" ${o.style.stroke_width === 3 ? 'selected' : ''}>3 pt</option>
            <option value="6" ${o.style.stroke_width === 6 ? 'selected' : ''}>6 pt</option>
          </select>
        </span>
        <button class="ibtn" id="pCurve">转曲 (Ctrl+Q)</button>
      `;
      const commitBounds = async () => {
        const x = Number(propBar.querySelector('#inX').value), y = Number(propBar.querySelector('#inY').value);
        const w = Number(propBar.querySelector('#inW').value), h = Number(propBar.querySelector('#inH').value);
        if (isFinite(x) && isFinite(y) && isFinite(w) && isFinite(h)) applyState(await rpc('set_bounds', { x, y, w, h }));
      };
      ['#inX', '#inY', '#inW', '#inH'].forEach((sel) => {
        const el = propBar.querySelector(sel);
        el.onchange = commitBounds;
        el.onkeydown = (ev) => { if (ev.key === 'Enter') commitBounds(); };
      });
      propBar.querySelector('#pRot15').onclick = async () => applyState(await rpc('transform_selected', { action: 'rotate', value: 15 }));
      propBar.querySelector('#pMirH').onclick = async () => applyState(await rpc('transform_selected', { action: 'mirror_h' }));
      propBar.querySelector('#pMirV').onclick = async () => applyState(await rpc('transform_selected', { action: 'mirror_v' }));
      propBar.querySelector('#pSw').onchange = async (e) => applyState(await rpc('set_outline', { width: Number(e.target.value) }));
      propBar.querySelector('#pCurve').onclick = async () => { setTool('node'); applyState(await rpc('convert_to_curves')); };
    } else if (dockerTab === 'pathfinder') {
      dockerBody.innerHTML = `
        <div class="d-sec"><div class="d-title">形状模式 (Shape Modes)</div><div class="d-grid">
          <button class="dbtn" data-pf="unite">联集 (Unite)</button>
          <button class="dbtn" data-pf="minus_front">减去顶层</button>
          <button class="dbtn" data-pf="intersect">交集</button>
          <button class="dbtn" data-pf="exclude">差集</button>
        </div></div>
        <div class="d-sec"><div class="d-title">路径查找器 (Pathfinders)</div><div class="d-grid">
          <button class="dbtn" data-pf="divide">分割 (Divide)</button>
          <button class="dbtn" data-pf="minus_back">减去底层</button>
          <button class="dbtn" data-pf="outline">轮廓 (Outline)</button>
          <button class="dbtn" id="pfCompound">复合路径 (Ctrl+8)</button>
        </div></div>
        <div class="d-sec"><div class="d-title">Illustrator 路径与蒙版</div><div class="d-grid">
          <button class="dbtn" id="aiOffBtn">偏移路径 +14</button>
          <button class="dbtn" id="aiOffInBtn">偏移路径 -10</button>
          <button class="dbtn" id="aiMaskBtn">剪贴蒙版 (Ctrl+7)</button>
          <button class="dbtn" id="aiRelMaskBtn">释放蒙版</button>
        </div></div>
      `;
      dockerBody.querySelectorAll('[data-pf]').forEach((b) => b.onclick = async () => applyState(await rpc('ai_pathfinder', { mode: b.dataset.pf })));
      dockerBody.querySelector('#pfCompound').onclick = async () => applyState(await rpc('ai_compound_path'));
      dockerBody.querySelector('#aiOffBtn').onclick = async () => applyState(await rpc('ai_offset_path', { delta: 14 }));
      dockerBody.querySelector('#aiOffInBtn').onclick = async () => applyState(await rpc('ai_offset_path', { delta: -10 }));
      dockerBody.querySelector('#aiMaskBtn').onclick = async () => applyState(await rpc('ai_clipping_mask'));
      dockerBody.querySelector('#aiRelMaskBtn').onclick = async () => applyState(await rpc('ai_release_clipping_mask'));
    } else if (dockerTab === 'swatches') {
      dockerBody.innerHTML = `
        <div class="d-sec">
          <div class="d-title">色板 (当前目标: ${aiColorTarget === 'fill' ? '填色 Fill' : '描边 Stroke'})</div>
          <div class="ai-sw-grid" id="aiSwGrid"></div>
        </div>
      `;
      const grid = dockerBody.querySelector('#aiSwGrid');
      const noneBtn = document.createElement('div');
      noneBtn.className = 'ai-sw sw-none'; noneBtn.title = '无颜色';
      noneBtn.onclick = async () => applyState(await rpc('set_color', { target: aiColorTarget, hex: 'none' }));
      grid.appendChild(noneBtn);
      for (const sw of state.palette || []) {
        const el = document.createElement('div'); el.className = 'ai-sw';
        const hex = '#' + sw.rgba.slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('');
        el.style.background = hex; el.title = `${sw.name} (${hex})`;
        el.onclick = async () => applyState(await rpc('set_color', { target: aiColorTarget, hex }));
        grid.appendChild(el);
      }
    } else {
      propBar.innerHTML = `
        <span class="plbl">已选 ${selCount} 项</span><div class="vsep"></div>
        <button class="ibtn" id="pGrp">组合</button><button class="ibtn" id="pUngrp">取消组合</button><div class="vsep"></div>
        <button class="ibtn" data-sh="weld">焊接</button><button class="ibtn" data-sh="trim">修剪</button>
        <button class="ibtn" data-sh="intersect">相交</button><button class="ibtn" data-sh="simplify">简化</button>
        <button class="ibtn" data-sh="front_minus_back">前减后</button><button class="ibtn" data-sh="back_minus_front">后减前</button>
        <button class="ibtn" data-sh="boundary">边界</button><div class="vsep"></div>
        <button class="ibtn" data-al="left">左对齐</button><button class="ibtn" data-al="center_x">水平居中</button>
        <button class="ibtn" data-al="top">顶对齐</button><button class="ibtn" id="pDist">水平分布</button>
      `;
      propBar.querySelector('#pGrp').onclick = async () => applyState(await rpc('group_selected'));
      propBar.querySelector('#pUngrp').onclick = async () => applyState(await rpc('ungroup_selected'));
      propBar.querySelector('#pDist').onclick = async () => applyState(await rpc('distribute', { axis: 'h' }));
      propBar.querySelectorAll('[data-sh]').forEach((b) => b.onclick = async () => applyState(await rpc('shaping', { mode: b.dataset.sh })));
      propBar.querySelectorAll('[data-al]').forEach((b) => b.onclick = async () => applyState(await rpc('align', { mode: b.dataset.al })));
    }
  }

  function renderDocker() {
    if (!state) return;
    if (dockerTab === 'objects') {
      dockerBody.innerHTML = '';
      for (let i = state.objects.length - 1; i >= 0; i--) {
        const o = state.objects[i], row = document.createElement('div');
        row.className = 'layer-row' + (state.selection.includes(o.id) ? ' sel' : '');
        row.innerHTML = `<span>${o.name}${o.locked ? ' [锁]' : ''}${o.group_id ? ' [组]' : ''}</span><span style="color:#9ca3af;font-size:10.5px">${o.kind.kind || 'curve'}</span>`;
        row.onclick = async (e) => applyState(await rpc('select', { ids: e.shiftKey ? Array.from(new Set([...state.selection, o.id])) : [o.id] }));
        dockerBody.appendChild(row);
      }
    } else if (dockerTab === 'props') {
      const o = state.selection.length ? state.objects.find((x) => x.id === state.selection[0]) : null;
      dockerBody.innerHTML = `
        <div class="d-sec"><div class="d-title">填充 (Fill)</div><div class="d-grid"><button class="dbtn" id="dGrad">线性渐变</button><button class="dbtn" id="dNoFill">无填充</button></div></div>
        <div class="d-sec"><div class="d-title">轮廓笔 (Outline)</div><div class="d-grid"><button class="dbtn" id="dSolid">实线</button><button class="dbtn" id="dDash">虚线</button></div>
          <div class="d-row"><span class="plbl">不透明度</span><input id="dOp" type="range" min="10" max="100" value="${Math.round((o ? o.style.opacity : 1) * 100)}" style="width:110px" /></div></div>
        <div class="d-sec"><div class="d-title">排列与锁定</div><div class="d-grid"><button class="dbtn" id="dFront">置顶</button><button class="dbtn" id="dBack">置底</button><button class="dbtn" id="dLock">锁定 / 解锁</button><button class="dbtn" id="dSkew">倾斜 12°</button></div></div>
      `;
      dockerBody.querySelector('#dGrad').onclick = async () => applyState(await rpc('set_fountain_fill', { kind: 'linear', start: '#00a0e9', end: '#6366f1' }));
      dockerBody.querySelector('#dNoFill').onclick = async () => applyState(await rpc('set_color', { target: 'fill', hex: 'none' }));
      dockerBody.querySelector('#dSolid').onclick = async () => applyState(await rpc('set_outline', { dashed: false }));
      dockerBody.querySelector('#dDash').onclick = async () => applyState(await rpc('set_outline', { dashed: true }));
      dockerBody.querySelector('#dOp').onchange = async (e) => applyState(await rpc('set_outline', { opacity: Number(e.target.value) / 100 }));
      dockerBody.querySelector('#dFront').onclick = async () => applyState(await rpc('reorder', { dir: 'front' }));
      dockerBody.querySelector('#dBack').onclick = async () => applyState(await rpc('reorder', { dir: 'back' }));
      dockerBody.querySelector('#dLock').onclick = async () => applyState(await rpc('toggle_lock'));
      dockerBody.querySelector('#dSkew').onclick = async () => applyState(await rpc('transform_selected', { action: 'skew_x', value: 12 }));
    } else if (dockerTab === 'pathfinder') {
      dockerBody.innerHTML = `
        <div class="d-sec"><div class="d-title">形状模式 (Shape Modes)</div><div class="d-grid">
          <button class="dbtn" data-pf="unite">联集 (Unite)</button>
          <button class="dbtn" data-pf="minus_front">减去顶层</button>
          <button class="dbtn" data-pf="intersect">交集</button>
          <button class="dbtn" data-pf="exclude">差集</button>
        </div></div>
        <div class="d-sec"><div class="d-title">路径查找器 (Pathfinders)</div><div class="d-grid">
          <button class="dbtn" data-pf="divide">分割 (Divide)</button>
          <button class="dbtn" data-pf="minus_back">减去底层</button>
          <button class="dbtn" data-pf="outline">轮廓 (Outline)</button>
          <button class="dbtn" id="pfCompound">复合路径 (Ctrl+8)</button>
        </div></div>
        <div class="d-sec"><div class="d-title">Illustrator 路径与蒙版</div><div class="d-grid">
          <button class="dbtn" id="aiOffBtn">偏移路径 +14</button>
          <button class="dbtn" id="aiOffInBtn">偏移路径 -10</button>
          <button class="dbtn" id="aiMaskBtn">剪贴蒙版 (Ctrl+7)</button>
          <button class="dbtn" id="aiRelMaskBtn">释放蒙版</button>
        </div></div>
      `;
      dockerBody.querySelectorAll('[data-pf]').forEach((b) => b.onclick = async () => applyState(await rpc('ai_pathfinder', { mode: b.dataset.pf })));
      dockerBody.querySelector('#pfCompound').onclick = async () => applyState(await rpc('ai_compound_path'));
      dockerBody.querySelector('#aiOffBtn').onclick = async () => applyState(await rpc('ai_offset_path', { delta: 14 }));
      dockerBody.querySelector('#aiOffInBtn').onclick = async () => applyState(await rpc('ai_offset_path', { delta: -10 }));
      dockerBody.querySelector('#aiMaskBtn').onclick = async () => applyState(await rpc('ai_clipping_mask'));
      dockerBody.querySelector('#aiRelMaskBtn').onclick = async () => applyState(await rpc('ai_release_clipping_mask'));
    } else if (dockerTab === 'swatches') {
      dockerBody.innerHTML = `
        <div class="d-sec">
          <div class="d-title">色板 (当前目标: ${aiColorTarget === 'fill' ? '填色 Fill' : '描边 Stroke'})</div>
          <div class="ai-sw-grid" id="aiSwGrid"></div>
        </div>
      `;
      const grid = dockerBody.querySelector('#aiSwGrid');
      const noneBtn = document.createElement('div');
      noneBtn.className = 'ai-sw sw-none'; noneBtn.title = '无颜色';
      noneBtn.onclick = async () => applyState(await rpc('set_color', { target: aiColorTarget, hex: 'none' }));
      grid.appendChild(noneBtn);
      for (const sw of state.palette || []) {
        const el = document.createElement('div'); el.className = 'ai-sw';
        const hex = '#' + sw.rgba.slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('');
        el.style.background = hex; el.title = `${sw.name} (${hex})`;
        el.onclick = async () => applyState(await rpc('set_color', { target: aiColorTarget, hex }));
        grid.appendChild(el);
      }
    } else {
      dockerBody.innerHTML = `
        <div class="d-sec"><div class="d-title">交互式特效</div><div class="d-grid">
          <button class="dbtn" id="eContour">轮廓图</button><button class="dbtn" id="eBlend">调和 (选2项)</button>
          <button class="dbtn" id="eExtrude">2.5D 立体化</button><button class="dbtn" id="eEnvelope">封套透视</button>
          <button class="dbtn" id="eShadow">阴影开关</button><button class="dbtn" id="eClip">PowerClip</button>
        </div></div>
        <div class="d-sec"><div class="d-title">曲线与路径文字</div><div class="d-grid"><button class="dbtn" id="ePathTxt">路径文字</button><button class="dbtn" id="eKnife">刻刀切分</button></div></div>
      `;
      dockerBody.querySelector('#eContour').onclick = async () => applyState(await rpc('effect_contour', { steps: 3, offset: 12 }));
      dockerBody.querySelector('#eBlend').onclick = async () => applyState(await rpc('effect_blend', { steps: 5 }));
      dockerBody.querySelector('#eExtrude').onclick = async () => applyState(await rpc('effect_extrude', { dx: 22, dy: 18 }));
      dockerBody.querySelector('#eEnvelope').onclick = async () => applyState(await rpc('effect_envelope_perspective'));
      dockerBody.querySelector('#eShadow').onclick = async () => applyState(await rpc('toggle_drop_shadow'));
      dockerBody.querySelector('#eClip').onclick = async () => applyState(await rpc('powerclip_place'));
      dockerBody.querySelector('#eKnife').onclick = async () => applyState(await rpc('knife_split', { vertical: true }));
      dockerBody.querySelector('#ePathTxt').onclick = async () => { const t = window.prompt('输入路径文字:', 'VectorDraw Studio'); if (t) applyState(await rpc('fit_text_to_path', { content: t, font_size: 22 })); };
    }
  }

  function applyState(next) {
    state = next;
    renderPropertyBar();
    renderDocker();
    const selObj = state.selection.length ? state.objects.find((x) => x.id === state.selection[0]) : null;
    const fCss = selObj && selObj.style.fill ? rgbaCss(selObj.style.fill) : 'transparent';
    const sCss = selObj && selObj.style.stroke ? rgbaCss(selObj.style.stroke) : 'transparent';
    stFill.style.background = fCss;
    stStroke.style.background = sCss;
    aiFillSq.style.background = fCss;
    aiStrokeSq.style.borderColor = selObj && selObj.style.stroke ? sCss : '#111';
    stSw.textContent = selObj ? `${selObj.style.stroke_width}pt` : '无';

    pageBar.innerHTML = '';
    for (const p of state.pages) {
      const b = document.createElement('button');
      b.className = 'pg-tab' + (p.index === state.active_page ? ' active' : '');
      b.textContent = uiMode === 'ai' ? `画板 ${p.index + 1}` : p.name;
      b.onclick = async () => applyState(await rpc('switch_page', { index: p.index }));
      pageBar.appendChild(b);
    }
    const addB = document.createElement('button');
    addB.className = 'pg-add'; addB.textContent = '+'; addB.title = '插入新页面';
    addB.onclick = async () => applyState(await rpc('add_page')); pageBar.appendChild(addB);

    if (!paletteEl.childElementCount) {
      const noneSw = document.createElement('div');
      noneSw.className = 'sw sw-none'; noneSw.title = '无颜色（左键无填充 / 右键无轮廓）';
      noneSw.onclick = async () => applyState(await rpc('set_color', { target: 'fill', hex: 'none' }));
      noneSw.oncontextmenu = async (e) => { e.preventDefault(); applyState(await rpc('set_color', { target: 'stroke', hex: 'none' })); };
      paletteEl.appendChild(noneSw);
      for (const sw of state.palette) {
        const el = document.createElement('div'); el.className = 'sw';
        const hex = '#' + sw.rgba.slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('');
        el.style.background = hex; el.title = `${sw.name} (${hex}) 左键填充 / 右键轮廓`;
        el.onclick = async () => applyState(await rpc('set_color', { target: 'fill', hex }));
        el.oncontextmenu = async (e) => { e.preventDefault(); applyState(await rpc('set_color', { target: 'stroke', hex })); };
        paletteEl.appendChild(el);
      }
    }
    render();
  }

  function setTool(next) {
    tool = next; penDraft = null; freehandPts = null;
    document.querySelectorAll('.tool').forEach((b) => b.classList.toggle('active', b.dataset.tool === next));
    const hints = {
      select: '挑选工具：拖动对象移动，拖动 8 个黑点缩放，Shift+单击多选',
      node: '节点工具：点击选节点，拖拽锚点/蓝手柄，顶部属性栏可增删节点与切换平滑/对称',
      pen: '钢笔工具：单击放节点、按住拖动拉贝塞尔手柄，按 Enter 完成曲线',
      freehand: '自由手绘工具：按住鼠标涂鸦，松手自动拟合平滑贝塞尔曲线',
      knife: '刻刀工具：单击选中对象将其一分为二',
      pan: '平移工具：按住拖拽画布，滚轮缩放',
      rect: '矩形工具：按住鼠标拖拽绘制任意宽高矩形',
      ellipse: '椭圆工具：按住鼠标拖拽绘制任意宽高椭圆',
      polygon: '多边形工具：按住鼠标拖拽绘制六边形',
      star: '星形工具：按住鼠标拖拽绘制五角星',
      spiral: '螺旋线工具：按住鼠标拖拽绘制螺旋线',
      graph_paper: '图纸网格工具：按住鼠标拖拽绘制网格',
      text: '文本工具：单击页面输入美术字'
    };
    stHint.textContent = hints[next] || '';
    renderPropertyBar();
    render();
  }

  document.querySelectorAll('.tool').forEach((b) => b.onclick = () => setTool(b.dataset.tool));
  document.querySelectorAll('.dtab').forEach((b) => b.onclick = () => {
    dockerTab = b.dataset.dtab;
    document.querySelectorAll('.dtab').forEach((x) => x.classList.toggle('active', x === b));
    renderDocker();
  });

  const doUndo = async () => applyState(await rpc('undo'));
  const doRedo = async () => applyState(await rpc('redo'));
  const doDup = async () => applyState(await rpc('duplicate_selected'));
  const doDel = async () => applyState(await rpc('delete_selected'));
  const doSave = async () => downloadBlob('design.vdraw', JSON.stringify((await rpc('save_vdraw')).vdraw, null, 2), 'application/json');
  const doOpen = () => document.getElementById('vdrawFile').click();
  const doImportSvg = () => document.getElementById('svgFile').click();
  const doSvg = async () => downloadBlob('vectordraw.svg', (await rpc('export_svg')).svg, 'image/svg+xml');
  const doPdf = async () => downloadBlob('vectordraw-cmyk.pdf', (await rpc('export_pdf_base64', { cmyk: true })).raw_ascii, 'application/pdf');
  const doEps = async () => downloadBlob('vectordraw.eps', (await rpc('export_eps')).eps, 'application/postscript');
  const doVf = async () => downloadBlob('vectordraw.vectorfilm.json', JSON.stringify(await rpc('export_vectorfilm'), null, 2), 'application/json');

  document.getElementById('bSave').onclick = document.getElementById('mSaveVdraw').onclick = doSave;
  document.getElementById('bOpen').onclick = document.getElementById('mLoadVdraw').onclick = doOpen;
  document.getElementById('mImportSvg').onclick = doImportSvg;
  document.getElementById('bUndo').onclick = document.getElementById('mUndo').onclick = doUndo;
  document.getElementById('bRedo').onclick = document.getElementById('mRedo').onclick = doRedo;
  document.getElementById('bDup').onclick = document.getElementById('mDup').onclick = doDup;
  document.getElementById('bDel').onclick = document.getElementById('mDel').onclick = doDel;
  document.getElementById('bExpSvg').onclick = document.getElementById('mExpSvg').onclick = doSvg;
  document.getElementById('bExpPdf').onclick = document.getElementById('mExpPdf').onclick = doPdf;
  document.getElementById('bExpVf').onclick = document.getElementById('mExpVf').onclick = doVf;
  document.getElementById('mExpEps').onclick = doEps;
  document.getElementById('mExpPng').onclick = () => { const a = document.createElement('a'); a.href = canvas.toDataURL('image/png'); a.download = 'vectordraw.png'; a.click(); };
  document.getElementById('mZoom100').onclick = () => { zoom = 1; zoomSelect.value = '1'; render(); };
  document.getElementById('mZoomFit').onclick = () => { zoom = 0.9; panX = 56; panY = 30; zoomSelect.value = '0.9'; render(); };
  document.getElementById('mAddGuideV').onclick = async () => applyState(await rpc('add_guideline', { vertical: true }));
  document.getElementById('mAddGuideH').onclick = async () => applyState(await rpc('add_guideline', { vertical: false }));
  document.getElementById('mAddPage').onclick = async () => applyState(await rpc('add_page'));
  document.getElementById('mFlipPage').onclick = async () => applyState(await rpc('set_page_setup', { flip_orientation: true }));
  document.querySelectorAll('[data-preset]').forEach((b) => b.onclick = async () => applyState(await rpc('set_page_setup', { preset: b.dataset.preset })));
  document.getElementById('mGroup').onclick = async () => applyState(await rpc('group_selected'));
  document.getElementById('mUngroup').onclick = async () => applyState(await rpc('ungroup_selected'));
  document.getElementById('mLock').onclick = async () => applyState(await rpc('toggle_lock'));
  document.getElementById('mFront').onclick = async () => applyState(await rpc('reorder', { dir: 'front' }));
  document.getElementById('mBack').onclick = async () => applyState(await rpc('reorder', { dir: 'back' }));
  document.getElementById('mCurve').onclick = async () => { setTool('node'); applyState(await rpc('convert_to_curves')); };
  document.getElementById('mOffsetPath').onclick = async () => applyState(await rpc('ai_offset_path', { delta: 14 }));
  document.getElementById('mPowerClip').onclick = async () => applyState(await rpc(uiMode === 'ai' ? 'ai_clipping_mask' : 'powerclip_place'));
  document.getElementById('mReleaseClip').onclick = async () => applyState(await rpc('ai_release_clipping_mask'));
  document.getElementById('mCompound').onclick = async () => applyState(await rpc('ai_compound_path'));
  document.getElementById('mContour').onclick = async () => applyState(await rpc('effect_contour', { steps: 3, offset: 12 }));
  document.getElementById('mBlend').onclick = async () => applyState(await rpc('effect_blend', { steps: 5 }));
  document.getElementById('mEnvelope').onclick = async () => applyState(await rpc('effect_envelope_perspective'));
  document.getElementById('mExtrude').onclick = async () => applyState(await rpc('effect_extrude', { dx: 22, dy: 18 }));
  document.getElementById('mShadow').onclick = async () => applyState(await rpc('toggle_drop_shadow'));
  document.getElementById('mPathText').onclick = async () => { const t = window.prompt('输入路径文字:', 'VectorDraw Studio'); if (t) applyState(await rpc('fit_text_to_path', { content: t, font_size: 22 })); };

  zoomSelect.onchange = () => { zoom = Number(zoomSelect.value) || 1; render(); };
  document.getElementById('vdrawFile').onchange = async (e) => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    applyState(await rpc('load_vdraw', { pages: JSON.parse(await f.text()) }));
  };
  document.getElementById('svgFile').onchange = async (e) => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    applyState(await rpc('import_svg', { svg: await f.text() }));
  };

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

    if (tool === 'pen') {
      if (!penDraft) penDraft = [];
      penDraft.push({ anchor: [wx, wy], handle_in: [wx, wy], handle_out: [wx, wy], node_type: 'symmetric' });
      drag = { mode: 'pen-handle', idx: penDraft.length - 1 };
      render(); return;
    }

    if (tool === 'freehand') {
      freehandPts = [[wx, wy]];
      drag = { mode: 'freehand' };
      render(); return;
    }

    if (tool === 'node' && state && state.selection.length === 1) {
      const o = state.objects.find((x) => x.id === state.selection[0]);
      if (o && o.path && Array.isArray(o.path.nodes)) {
        const hitR = 9 / zoom;
        for (let idx = 0; idx < o.path.nodes.length; idx++) {
          const n = o.path.nodes[idx];
          if (Math.hypot(n.anchor[0] - wx, n.anchor[1] - wy) < hitR) {
            activeNodeIdx = idx; renderPropertyBar();
            await rpc('convert_to_curves');
            drag = { mode: 'node', op: 'move_anchor', id: o.id, idx }; return;
          }
          if (Math.hypot(n.handle_in[0] - wx, n.handle_in[1] - wy) < hitR) {
            activeNodeIdx = idx; await rpc('convert_to_curves');
            drag = { mode: 'node', op: 'move_in', id: o.id, idx }; return;
          }
          if (Math.hypot(n.handle_out[0] - wx, n.handle_out[1] - wy) < hitR) {
            activeNodeIdx = idx; await rpc('convert_to_curves');
            drag = { mode: 'node', op: 'move_out', id: o.id, idx }; return;
          }
        }
      }
    }

    if (tool === 'select' && state) {
      // Check 8-handle resize & outside-corner rotate on single selection
      if (state.selection.length === 1) {
        const o = state.objects.find((x) => x.id === state.selection[0]);
        if (o && !o.locked) {
          const hitR = 8 / zoom;
          for (const h of getHandleCoords(o.bounds)) {
            if (Math.hypot(h.x - wx, h.y - wy) < hitR) {
              drag = { mode: 'resize', handle: h.k, orig: [...o.bounds], previewBox: [o.bounds[0], o.bounds[1], o.bounds[2] - o.bounds[0], o.bounds[3] - o.bounds[1]] };
              return;
            }
          }
          // Outside-corner rotation zone (8..24px from corners, LeaferJS / Figma / AI style)
          const [x0, y0, x1, y1] = o.bounds, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
          for (const [kx, ky] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) {
            const dist = Math.hypot(kx - wx, ky - wy);
            if (dist >= hitR && dist <= 24 / zoom) {
              drag = { mode: 'rotate', cx, cy, startAng: Math.atan2(wy - cy, wx - cx), angle: 0 };
              return;
            }
          }
        }
      }
      let hit = null;
      for (let i = state.objects.length - 1; i >= 0; i--) {
        if (hitTestObject(state.objects[i], wx, wy)) { hit = state.objects[i]; break; }
      }
      if (hit) {
        applyState(await rpc('select', { ids: e.shiftKey ? Array.from(new Set([...state.selection, hit.id])) : [hit.id] }));
        drag = { mode: 'move', ox: wx, oy: wy };
      } else {
        applyState(await rpc('select', { ids: [] }));
        drag = { mode: 'marquee', ox: wx, oy: wy, box: [wx, wy, 0, 0] };
      }
      return;
    }

    if (tool === 'knife' && state) {
      let hit = null;
      for (let i = state.objects.length - 1; i >= 0; i--) {
        const [x0, y0, x1, y1] = state.objects[i].bounds;
        if (wx >= x0 - 4 && wx <= x1 + 4 && wy >= y0 - 4 && wy <= y1 + 4) { hit = state.objects[i]; break; }
      }
      if (hit) { await rpc('select', { ids: [hit.id] }); applyState(await rpc('knife_split', { vertical: true })); }
      return;
    }

    if (tool === 'text') {
      const content = window.prompt('输入美术字内容:', 'VectorDraw');
      if (content) applyState(await rpc('add_object', { kind: 'text', x: wx, y: wy, content }));
      return;
    }

    // Drag-to-draw for all parametric shapes!
    if (['rect', 'ellipse', 'star', 'polygon', 'spiral', 'graph_paper'].includes(tool)) {
      drag = { mode: 'draw', kind: tool, ox: wx, oy: wy, previewBox: [wx, wy, 1, 1] };
    }
  });

  canvas.addEventListener('dblclick', (e) => {
    if (!state) return;
    const r = canvas.getBoundingClientRect(), [wx, wy] = screenToWorld(e.clientX - r.left, e.clientY - r.top);
    for (let i = state.objects.length - 1; i >= 0; i--) {
      const o = state.objects[i];
      if (o.kind.kind === 'text' && hitTestObject(o, wx, wy)) { openInlineTextEditor(o); return; }
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    const [wx, wy] = screenToWorld(sx, sy);
    stCoord.textContent = `${wx.toFixed(1)}, ${wy.toFixed(1)}`;
    // Alt hover smart redline distance measurement
    if (!drag && e.altKey && state && state.selection.length === 1) {
      const sel = state.objects.find((x) => x.id === state.selection[0]);
      const hov = state.objects.slice().reverse().find((x) => x.id !== sel.id && hitTestObject(x, wx, wy));
      hoverMeasure = (sel && hov) ? { a: sel.bounds, b: hov.bounds } : null;
      render(); return;
    } else if (hoverMeasure) { hoverMeasure = null; render(); }

    if (!drag) return;
    if (drag.mode === 'pan') { panX = drag.ox + (sx - drag.sx); panY = drag.oy + (sy - drag.sy); render(); }
    else if (drag.mode === 'marquee') {
      drag.box = [Math.min(drag.ox, wx), Math.min(drag.oy, wy), Math.abs(wx - drag.ox), Math.abs(wy - drag.oy)];
      render();
    } else if (drag.mode === 'rotate') {
      let deg = ((Math.atan2(wy - drag.cy, wx - drag.cx) - drag.startAng) * 180) / Math.PI;
      if (e.shiftKey) deg = Math.round(deg / 15) * 15;
      drag.angle = deg; render();
    } else if (drag.mode === 'draw') {
      const x = Math.min(drag.ox, wx), y = Math.min(drag.oy, wy);
      let w = Math.max(2, Math.abs(wx - drag.ox)), h = Math.max(2, Math.abs(wy - drag.oy));
      if (e.shiftKey) { const s = Math.max(w, h); w = s; h = s; }
      drag.previewBox = [x, y, w, h]; render();
    } else if (drag.mode === 'resize') {
      let [x0, y0, x1, y1] = drag.orig;
      const ow = Math.max(1, x1 - x0), oh = Math.max(1, y1 - y0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      if (drag.handle.includes('w')) x0 = wx;
      if (drag.handle.includes('e')) x1 = wx;
      if (drag.handle.includes('n')) y0 = wy;
      if (drag.handle.includes('s')) y1 = wy;
      let nx = Math.min(x0, x1), ny = Math.min(y0, y1), nw = Math.max(4, Math.abs(x1 - x0)), nh = Math.max(4, Math.abs(y1 - y0));
      if (e.shiftKey) { const sc = Math.max(nw / ow, nh / oh); nw = ow * sc; nh = oh * sc; }
      if (e.altKey) { nx = cx - nw / 2; ny = cy - nh / 2; }
      drag.previewBox = [nx, ny, nw, nh]; render();
    } else if (drag.mode === 'pen-handle' && penDraft) {
      const n = penDraft[drag.idx];
      n.handle_out = [wx, wy];
      n.handle_in = [2 * n.anchor[0] - wx, 2 * n.anchor[1] - wy];
      render();
    } else if (drag.mode === 'freehand' && freehandPts) {
      const last = freehandPts[freehandPts.length - 1];
      if (Math.hypot(wx - last[0], wy - last[1]) > 5 / zoom) { freehandPts.push([wx, wy]); render(); }
    }
  });

  window.addEventListener('pointerup', async (e) => {
    if (!drag) return;
    const r = canvas.getBoundingClientRect();
    const [wx, wy] = screenToWorld(e.clientX - r.left, e.clientY - r.top);
    const cur = drag; drag = null;
    if (cur.mode === 'move') {
      const dx = wx - cur.ox, dy = wy - cur.oy;
      if (Math.hypot(dx, dy) > 1.5) applyState(await rpc('move_selected', { dx, dy }));
    } else if (cur.mode === 'marquee') {
      const [bx, by, bw, bh] = cur.box;
      if (bw > 4 && bh > 4 && state) {
        const ids = state.objects.filter((o) => o.visible && o.bounds[0] <= bx + bw && o.bounds[2] >= bx && o.bounds[1] <= by + bh && o.bounds[3] >= by).map((o) => o.id);
        applyState(await rpc('select', { ids }));
      } else render();
    } else if (cur.mode === 'rotate') {
      if (Math.abs(cur.angle) > 0.5) applyState(await rpc('transform_selected', { action: 'rotate', value: cur.angle }));
      else render();
    } else if (cur.mode === 'draw') {
      const [x, y, w, h] = cur.previewBox;
      const fw = w < 6 ? 120 : w, fh = h < 6 ? 90 : h;
      applyState(await rpc('add_object', { kind: cur.kind, x, y, w: fw, h: fh }));
    } else if (cur.mode === 'resize') {
      const [x, y, w, h] = cur.previewBox;
      applyState(await rpc('set_bounds', { x, y, w, h }));
    } else if (cur.mode === 'node') {
      applyState(await rpc('node_edit', { op: cur.op, object_id: cur.id, node_idx: cur.idx, x: wx, y: wy }));
    } else if (cur.mode === 'freehand' && freehandPts && freehandPts.length >= 2) {
      const pts = freehandPts; freehandPts = null;
      applyState(await rpc('add_freehand', { points: pts, closed: false }));
    }
  });

  window.addEventListener('keydown', async (e) => {
    if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
    if (e.key === 'Enter' && penDraft && penDraft.length >= 2) {
      const nodes = penDraft; penDraft = null;
      applyState(await rpc('add_custom_path', { nodes, closed: false }));
      return;
    }
    if (e.ctrlKey && e.key.toLowerCase() === 'z') doUndo();
    else if (e.ctrlKey && e.key.toLowerCase() === 'y') doRedo();
    else if (e.ctrlKey && e.key.toLowerCase() === 'd') { e.preventDefault(); doDup(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'g') { e.preventDefault(); rpc('group_selected').then(applyState); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'u') { e.preventDefault(); rpc('ungroup_selected').then(applyState); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'i') { e.preventDefault(); doImportSvg(); }
    else if (e.ctrlKey && e.key === '7') { e.preventDefault(); rpc('ai_clipping_mask').then(applyState); }
    else if (e.ctrlKey && e.key === '8') { e.preventDefault(); rpc('ai_compound_path').then(applyState); }
    else if (e.shiftKey && e.key.toLowerCase() === 'x') { document.getElementById('aiSwapFS').click(); }
    else if (e.key === 'Delete') doDel();
    else if (!e.ctrlKey && !e.metaKey) {
      const k = e.key.toLowerCase();
      if (uiMode === 'ai' && k === 'x') { setAiColorTarget(aiColorTarget === 'fill' ? 'stroke' : 'fill'); renderDocker(); return; }
      if (uiMode === 'ai' && k === 'd') { document.getElementById('aiDefFS').click(); return; }
      const map = uiMode === 'ai'
        ? { v: 'select', a: 'node', p: 'pen', n: 'freehand', c: 'knife', m: 'rect', l: 'ellipse', s: 'star', y: 'polygon', g: 'spiral', t: 'text', h: 'pan' }
        : { v: 'select', a: 'node', p: 'pen', f: 'freehand', k: 'knife', r: 'rect', o: 'ellipse', s: 'star', y: 'polygon', g: 'spiral', d: 'graph_paper', t: 'text', h: 'pan' };
      if (map[k]) setTool(map[k]);
    }
  });

  window.addEventListener('resize', render);
  setUiMode(uiMode);

  fetch('/api/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"method":"get_state","params":{}}' })
    .then((r) => r.ok ? r.json() : Promise.reject())
    .then((d) => { if (d && d.ok) { useBackend = true; applyState(d.result); } else { applyState(localDispatch('get_state')); } })
    .catch(() => { applyState(localDispatch('get_state')); });
})();
