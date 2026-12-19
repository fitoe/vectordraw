(function () {
  'use strict';

  const canvas = document.getElementById('canvas');
  const ctx = canvas.getContext('2d');
  const layerList = document.getElementById('layerList');
  const objCount = document.getElementById('objCount');
  const pageBar = document.getElementById('pageBar');
  const paletteEl = document.getElementById('palette');
  const stTool = document.getElementById('stTool');
  const stCoord = document.getElementById('stCoord');

  const RULER = 22;
  let state = null;
  let tool = 'select';
  let zoom = 1.0;
  let panX = 80;
  let panY = 50;
  let drag = null;
  let dashOn = false;

  async function rpc(method, params = {}) {
    const res = await fetch('/api/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method, params })
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'RPC failed');
    return data.result;
  }

  function rgbaCss(c) {
    if (!c) return 'none';
    return `rgba(${c[0]},${c[1]},${c[2]},${(c[3] / 255).toFixed(3)})`;
  }

  function screenToWorld(sx, sy) {
    return [(sx - RULER - panX) / zoom, (sy - RULER - panY) / zoom];
  }

  function renderRulers(w, h) {
    ctx.fillStyle = '#151a24';
    ctx.fillRect(0, 0, w, RULER);
    ctx.fillRect(0, 0, RULER, h);
    ctx.strokeStyle = 'rgba(148,163,184,0.28)';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    const step = zoom < 0.5 ? 200 : zoom > 2 ? 25 : 50;
    const sx0 = Math.floor(-panX / zoom / step) * step;
    for (let wx = sx0; wx < (w - panX) / zoom; wx += step) {
      const sx = RULER + panX + wx * zoom;
      if (sx < RULER) continue;
      ctx.beginPath(); ctx.moveTo(sx, 12); ctx.lineTo(sx, RULER); ctx.stroke();
      ctx.fillText(String(wx), sx + 2, 10);
    }
    ctx.fillStyle = '#1f2636';
    ctx.fillRect(0, 0, RULER, RULER);
  }

  function buildFillStyle(o) {
    const ff = o.style.fountain_fill;
    if (ff) {
      const [x0, y0, x1, y1] = o.bounds;
      const grad = ff.kind === 'radial'
        ? ctx.createRadialGradient((x0 + x1) / 2, (y0 + y1) / 2, 4, (x0 + x1) / 2, (y0 + y1) / 2, Math.max(x1 - x0, y1 - y0) * 0.6)
        : ctx.createLinearGradient(x0, y0, x1, y1);
      grad.addColorStop(0, rgbaCss(ff.start_color));
      grad.addColorStop(1, rgbaCss(ff.end_color));
      return grad;
    }
    return o.style.fill ? rgbaCss(o.style.fill) : null;
  }

  function render() {
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0a0d14';
    ctx.fillRect(0, 0, rect.width, rect.height);
    if (!state) return;

    ctx.save();
    ctx.beginPath();
    ctx.rect(RULER, RULER, rect.width - RULER, rect.height - RULER);
    ctx.clip();
    ctx.translate(RULER + panX, RULER + panY);
    ctx.scale(zoom, zoom);

    // Print bleed boundary
    if (state.bleed > 0) {
      ctx.strokeStyle = 'rgba(244,63,94,0.45)';
      ctx.lineWidth = 1 / zoom;
      ctx.setLineDash([5 / zoom, 4 / zoom]);
      ctx.strokeRect(-state.bleed, -state.bleed, state.width + state.bleed * 2, state.height + state.bleed * 2);
      ctx.setLineDash([]);
    }

    // Page artboard
    ctx.fillStyle = '#121723';
    ctx.fillRect(0, 0, state.width, state.height);
    ctx.strokeStyle = 'rgba(148,163,184,0.28)';
    ctx.lineWidth = 1 / zoom;
    ctx.strokeRect(0, 0, state.width, state.height);

    // Guidelines
    if (Array.isArray(state.guidelines)) {
      ctx.strokeStyle = 'rgba(56,189,248,0.65)';
      ctx.setLineDash([4 / zoom, 4 / zoom]);
      for (const g of state.guidelines) {
        ctx.beginPath();
        if (g.vertical) { ctx.moveTo(g.coord, -500); ctx.lineTo(g.coord, state.height + 500); }
        else { ctx.moveTo(-500, g.coord); ctx.lineTo(state.width + 500, g.coord); }
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // Draw kernel objects
    for (const o of state.objects) {
      if (!o.visible) continue;
      ctx.save();
      ctx.globalAlpha = o.style.opacity != null ? o.style.opacity : 1;

      // PowerClip container clipping
      if (o.powerclip_parent) {
        const parent = state.objects.find((p) => p.id === o.powerclip_parent);
        if (parent && parent.svg_d) {
          ctx.clip(new Path2D(parent.svg_d));
        }
      }

      // DropShadow
      if (o.style.drop_shadow) {
        ctx.shadowOffsetX = o.style.drop_shadow.dx * zoom;
        ctx.shadowOffsetY = o.style.drop_shadow.dy * zoom;
        ctx.shadowBlur = o.style.drop_shadow.blur;
        ctx.shadowColor = rgbaCss(o.style.drop_shadow.color);
      }

      if (o.kind && o.kind.kind === 'text') {
        ctx.fillStyle = rgbaCss(o.style.fill || [255, 255, 255, 255]);
        ctx.font = `700 ${o.kind.font_size}px system-ui, sans-serif`;
        ctx.fillText(o.kind.content, o.kind.x, o.kind.y + o.kind.font_size * 0.85);
      } else if (o.kind && o.kind.kind === 'path_text' && Array.isArray(o.path_glyphs)) {
        ctx.fillStyle = rgbaCss(o.style.fill || [255, 255, 255, 255]);
        ctx.font = `700 ${o.kind.font_size}px system-ui, sans-serif`;
        for (const g of o.path_glyphs) {
          ctx.save();
          ctx.translate(g.x, g.y);
          ctx.rotate((g.angle_deg * Math.PI) / 180);
          ctx.fillText(g.ch, 0, 0);
          ctx.restore();
        }
      } else if (o.svg_d) {
        const p2d = new Path2D(o.svg_d);
        const fillStyle = buildFillStyle(o);
        if (fillStyle) { ctx.fillStyle = fillStyle; ctx.fill(p2d); }
        if (o.style.stroke && o.style.stroke_width > 0) {
          ctx.strokeStyle = rgbaCss(o.style.stroke);
          ctx.lineWidth = o.style.stroke_width;
          ctx.lineCap = o.style.stroke_cap || 'round';
          ctx.lineJoin = o.style.stroke_join || 'round';
          if (Array.isArray(o.style.stroke_dash) && o.style.stroke_dash.length > 0) {
            ctx.setLineDash(o.style.stroke_dash);
          }
          ctx.stroke(p2d);
          ctx.setLineDash([]);
        }
      }
      ctx.restore();
    }

    // Selection overlay & interactive Bezier nodes
    for (const id of state.selection) {
      const o = state.objects.find((x) => x.id === id);
      if (!o) continue;
      const [x0, y0, x1, y1] = o.bounds;
      ctx.strokeStyle = o.locked ? '#f59e0b' : '#38bdf8';
      ctx.lineWidth = 1.3 / zoom;
      ctx.setLineDash([4 / zoom, 3 / zoom]);
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      ctx.setLineDash([]);

      if (tool === 'node' && o.path && Array.isArray(o.path.nodes)) {
        const r = 4.5 / zoom;
        for (const n of o.path.nodes) {
          ctx.strokeStyle = '#64748b';
          ctx.lineWidth = 1 / zoom;
          ctx.beginPath();
          ctx.moveTo(n.handle_in[0], n.handle_in[1]);
          ctx.lineTo(n.anchor[0], n.anchor[1]);
          ctx.lineTo(n.handle_out[0], n.handle_out[1]);
          ctx.stroke();
          ctx.fillStyle = '#10b981';
          ctx.beginPath(); ctx.arc(n.handle_in[0], n.handle_in[1], r * 0.75, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(n.handle_out[0], n.handle_out[1], r * 0.75, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#fff';
          ctx.strokeStyle = '#3b82f6';
          ctx.fillRect(n.anchor[0] - r, n.anchor[1] - r, r * 2, r * 2);
          ctx.strokeRect(n.anchor[0] - r, n.anchor[1] - r, r * 2, r * 2);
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
      const o = state.objects[i];
      const div = document.createElement('div');
      div.className = 'layer-item' + (state.selection.includes(o.id) ? ' sel' : '');
      const tags = `${o.locked ? '🔒' : ''}${o.group_id ? '📦' : ''}${o.powerclip_parent ? '✂️' : ''}`;
      div.innerHTML = `<span>${o.name} ${tags}</span><span style="color:#64748b">${o.kind.kind || 'path'}</span>`;
      div.onclick = async (e) => {
        const ids = e.shiftKey ? Array.from(new Set([...state.selection, o.id])) : [o.id];
        applyState(await rpc('select', { ids }));
      };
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
    addBtn.className = 'page-tab';
    addBtn.textContent = '+ 新增页';
    addBtn.onclick = async () => applyState(await rpc('add_page'));
    pageBar.appendChild(addBtn);

    if (!paletteEl.childElementCount && Array.isArray(state.palette)) {
      // CorelDRAW top "No Color" X swatch
      const noCol = document.createElement('div');
      noCol.className = 'swatch';
      noCol.style.cssText = 'background:#1e293b;color:#f43f5e;font-size:11px;display:grid;place-items:center;font-weight:900;';
      noCol.textContent = '✕';
      noCol.title = '无颜色（左键无填充 / 右键无描边）';
      noCol.onclick = async () => applyState(await rpc('set_color', { target: 'fill', hex: 'none' }));
      noCol.oncontextmenu = async (e) => { e.preventDefault(); applyState(await rpc('set_color', { target: 'stroke', hex: 'none' })); };
      paletteEl.appendChild(noCol);

      for (const sw of state.palette) {
        const el = document.createElement('div');
        el.className = 'swatch';
        const hex = '#' + sw.rgba.slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('');
        el.style.background = hex;
        el.title = `${sw.name} (${hex}) — 左键填充 / 右键描边`;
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
    stTool.textContent = `工具: ${next}`;
    render();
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
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: mime }));
    a.download = name;
    a.click();
  }
  document.getElementById('btnSaveVdraw').onclick = async () => {
    const r = await rpc('save_vdraw');
    downloadBlob('project.vdraw', JSON.stringify(r.vdraw, null, 2), 'application/json');
  };
  document.getElementById('btnLoadVdraw').onclick = () => document.getElementById('vdrawFile').click();
  document.getElementById('vdrawFile').onchange = async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const pages = JSON.parse(await f.text());
    applyState(await rpc('load_vdraw', { pages }));
  };
  document.getElementById('btnExportSvg').onclick = async () => downloadBlob('vectordraw.svg', (await rpc('export_svg')).svg, 'image/svg+xml');
  document.getElementById('btnExportPdf').onclick = async () => downloadBlob('vectordraw-cmyk.pdf', (await rpc('export_pdf_base64', { cmyk: true })).raw_ascii, 'application/pdf');
  document.getElementById('btnExportEps').onclick = async () => downloadBlob('vectordraw.eps', (await rpc('export_eps')).eps, 'application/postscript');
  document.getElementById('btnExportPng').onclick = () => {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = 'vectordraw.png';
    a.click();
  };
  document.getElementById('btnExportVf').onclick = async () => downloadBlob('vectordraw.vectorfilm.json', JSON.stringify(await rpc('export_vectorfilm'), null, 2), 'application/json');

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const [wx, wy] = screenToWorld(sx, sy);
    zoom = Math.max(0.2, Math.min(6.0, zoom * (e.deltaY < 0 ? 1.12 : 0.89)));
    panX = sx - RULER - wx * zoom;
    panY = sy - RULER - wy * zoom;
    render();
  }, { passive: false });

  canvas.addEventListener('pointerdown', async (e) => {
    const r = canvas.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const [wx, wy] = screenToWorld(sx, sy);
    if (tool === 'pan' || e.button === 1) {
      drag = { mode: 'pan', sx, sy, ox: panX, oy: panY };
      return;
    }
    if (tool === 'node' && state && state.selection.length === 1) {
      const o = state.objects.find((x) => x.id === state.selection[0]);
      if (o && o.path && Array.isArray(o.path.nodes)) {
        const hitR = 9 / zoom;
        for (let idx = 0; idx < o.path.nodes.length; idx++) {
          const n = o.path.nodes[idx];
          if (Math.hypot(n.anchor[0] - wx, n.anchor[1] - wy) < hitR) {
            await rpc('convert_to_curves');
            drag = { mode: 'node', op: 'move_anchor', id: o.id, idx };
            return;
          }
          if (Math.hypot(n.handle_in[0] - wx, n.handle_in[1] - wy) < hitR) {
            await rpc('convert_to_curves');
            drag = { mode: 'node', op: 'move_in', id: o.id, idx };
            return;
          }
          if (Math.hypot(n.handle_out[0] - wx, n.handle_out[1] - wy) < hitR) {
            await rpc('convert_to_curves');
            drag = { mode: 'node', op: 'move_out', id: o.id, idx };
            return;
          }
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
        const ids = e.shiftKey ? Array.from(new Set([...state.selection, hit.id])) : [hit.id];
        applyState(await rpc('select', { ids }));
        drag = { mode: 'move', ox: wx, oy: wy };
      } else {
        applyState(await rpc('select', { ids: [] }));
      }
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
    const r = canvas.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const [wx, wy] = screenToWorld(sx, sy);
    stCoord.textContent = `X: ${wx.toFixed(1)}  Y: ${wy.toFixed(1)}  |  缩放: ${Math.round(zoom * 100)}%`;
    if (drag && drag.mode === 'pan') {
      panX = drag.ox + (sx - drag.sx);
      panY = drag.oy + (sy - drag.sy);
      render();
    }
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
