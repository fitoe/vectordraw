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
  let panY = 60;
  let drag = null;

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

    // Page artboard
    ctx.fillStyle = '#121723';
    ctx.fillRect(0, 0, state.width, state.height);
    ctx.strokeStyle = 'rgba(148,163,184,0.25)';
    ctx.lineWidth = 1 / zoom;
    ctx.strokeRect(0, 0, state.width, state.height);

    // Draw kernel objects
    for (const o of state.objects) {
      if (!o.visible) continue;
      ctx.save();
      ctx.globalAlpha = o.style.opacity != null ? o.style.opacity : 1;
      if (o.kind && o.kind.kind === 'text') {
        ctx.fillStyle = rgbaCss(o.style.fill || [255, 255, 255, 255]);
        ctx.font = `700 ${o.kind.font_size}px system-ui, sans-serif`;
        ctx.fillText(o.kind.content, o.kind.x, o.kind.y + o.kind.font_size * 0.85);
      } else if (o.svg_d) {
        const p2d = new Path2D(o.svg_d);
        if (o.style.fill) { ctx.fillStyle = rgbaCss(o.style.fill); ctx.fill(p2d); }
        if (o.style.stroke && o.style.stroke_width > 0) {
          ctx.strokeStyle = rgbaCss(o.style.stroke);
          ctx.lineWidth = o.style.stroke_width;
          ctx.stroke(p2d);
        }
      }
      ctx.restore();
    }

    // Selection overlay & Bezier nodes
    for (const id of state.selection) {
      const o = state.objects.find((x) => x.id === id);
      if (!o) continue;
      const [x0, y0, x1, y1] = o.bounds;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.3 / zoom;
      ctx.setLineDash([4 / zoom, 3 / zoom]);
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      ctx.setLineDash([]);

      if (tool === 'node' && o.path && Array.isArray(o.path.nodes)) {
        const r = 4 / zoom;
        for (const n of o.path.nodes) {
          ctx.strokeStyle = '#64748b';
          ctx.lineWidth = 1 / zoom;
          ctx.beginPath();
          ctx.moveTo(n.handle_in[0], n.handle_in[1]);
          ctx.lineTo(n.anchor[0], n.anchor[1]);
          ctx.lineTo(n.handle_out[0], n.handle_out[1]);
          ctx.stroke();
          ctx.fillStyle = '#fff';
          ctx.fillRect(n.anchor[0] - r, n.anchor[1] - r, r * 2, r * 2);
        }
      }
    }

    ctx.restore();
    renderRulers(rect.width, rect.height);
  }

  function applyState(next) {
    state = next;
    objCount.textContent = String(state.objects.length);

    // Object manager docker
    layerList.innerHTML = '';
    for (let i = state.objects.length - 1; i >= 0; i--) {
      const o = state.objects[i];
      const div = document.createElement('div');
      div.className = 'layer-item' + (state.selection.includes(o.id) ? ' sel' : '');
      div.innerHTML = `<span>${o.name}</span><span style="color:#64748b">${o.kind.kind || 'path'}</span>`;
      div.onclick = async (e) => {
        const ids = e.shiftKey ? Array.from(new Set([...state.selection, o.id])) : [o.id];
        applyState(await rpc('select', { ids }));
      };
      layerList.appendChild(div);
    }

    // Multi-page tabs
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

    // Build CMYK palette once
    if (!paletteEl.childElementCount && Array.isArray(state.palette)) {
      for (const sw of state.palette) {
        const el = document.createElement('div');
        el.className = 'swatch';
        const hex = '#' + sw.rgba.slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('');
        el.style.background = hex;
        el.title = `${sw.name} (${hex}) — 左键填充 / 右键描边`;
        el.onclick = async () => applyState(await rpc('set_color', { target: 'fill', hex }));
        el.oncontextmenu = async (e) => {
          e.preventDefault();
          applyState(await rpc('set_color', { target: 'stroke', hex }));
        };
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
  document.querySelectorAll('[data-shape]').forEach((b) => {
    b.addEventListener('click', async () => applyState(await rpc('shaping', { mode: b.dataset.shape })));
  });
  document.querySelectorAll('[data-align]').forEach((b) => {
    b.addEventListener('click', async () => applyState(await rpc('align', { mode: b.dataset.align })));
  });

  document.getElementById('btnUndo').onclick = async () => applyState(await rpc('undo'));
  document.getElementById('btnRedo').onclick = async () => applyState(await rpc('redo'));
  document.getElementById('btnDelete').onclick = async () => applyState(await rpc('delete_selected'));
  document.getElementById('btnCurve').onclick = async () => applyState(await rpc('convert_to_curves'));
  document.getElementById('btnContour').onclick = async () => applyState(await rpc('effect_contour', { steps: 3, offset: 12 }));
  document.getElementById('btnBlend').onclick = async () => applyState(await rpc('effect_blend', { steps: 5 }));
  document.getElementById('btnExtrude').onclick = async () => applyState(await rpc('effect_extrude', { dx: 26, dy: 22 }));
  document.getElementById('btnEnvelope').onclick = async () => applyState(await rpc('effect_envelope_perspective'));

  function downloadBlob(name, content, mime) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: mime }));
    a.download = name;
    a.click();
  }
  document.getElementById('btnExportSvg').onclick = async () => {
    const r = await rpc('export_svg');
    downloadBlob('vectordraw.svg', r.svg, 'image/svg+xml');
  };
  document.getElementById('btnExportPdf').onclick = async () => {
    const r = await rpc('export_pdf_base64', { cmyk: true });
    downloadBlob('vectordraw-cmyk.pdf', r.raw_ascii, 'application/pdf');
  };
  document.getElementById('btnExportVf').onclick = async () => {
    const r = await rpc('export_vectorfilm');
    downloadBlob('vectordraw.vectorfilm.json', JSON.stringify(r, null, 2), 'application/json');
  };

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
    if (['rect', 'ellipse', 'star', 'polygon'].includes(tool)) {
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
    if (drag && drag.mode === 'move') {
      const r = canvas.getBoundingClientRect();
      const [wx, wy] = screenToWorld(e.clientX - r.left, e.clientY - r.top);
      const dx = wx - drag.ox, dy = wy - drag.oy;
      if (Math.hypot(dx, dy) > 1.5) {
        applyState(await rpc('move_selected', { dx, dy }));
      }
    }
    drag = null;
  });

  window.addEventListener('resize', render);
  rpc('get_state').then(applyState);
})();
