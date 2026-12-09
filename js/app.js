class ElateSketchApp {
  constructor() {
    this.state = new SketchState();
    this.stageEl = document.getElementById('canvas-stage');
    this.canvas = document.getElementById('main-canvas');
    this.renderer = new SketchRenderer(this.canvas, this.state);

    // Interaction tracking
    this.isDrawing = false;
    this.isPanning = false;
    this.spacePressed = false;
    this.activeItem = null;
    this.dragStartDoc = null;
    this.panStartScreen = null;
    this.panStartOffset = null;
    this.pendingTextPos = null;

    this.initUI();
    this.bindEvents();
    if (window.innerWidth <= 768) {
      this.toggleInspector(true);
    }
    this.handleResize();
    this.renderer.fitToScreen();
    this.syncUI();
    this.renderer.render();
  }

  initUI() {
    // Populate color swatches
    const swatchGrid = document.getElementById('swatch-grid');
    SWATCH_COLORS.forEach(hex => {
      const btn = document.createElement('button');
      btn.className = 'swatch';
      btn.style.backgroundColor = hex;
      btn.title = hex;
      btn.addEventListener('click', () => {
        this.state.strokeColor = hex;
        this.syncColorInputs();
      });
      swatchGrid.appendChild(btn);
    });
  }

  bindEvents() {
    window.addEventListener('resize', () => this.handleResize());
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => this.handleResize()).observe(this.stageEl);
    }

    // Retractable right inspector panel
    document.getElementById('btn-toggle-inspector').addEventListener('click', () => {
      this.toggleInspector();
    });
    document.getElementById('btn-expand-inspector').addEventListener('click', () => {
      this.toggleInspector(false);
    });

    // Tool dock buttons
    document.querySelectorAll('.tool-btn').forEach(btn => {
      btn.addEventListener('click', () => this.setTool(btn.dataset.tool));
    });

    // Brush presets
    document.querySelectorAll('[data-brush]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.state.brush = btn.dataset.brush;
        this.syncUI();
      });
    });

    // Shape presets
    document.querySelectorAll('[data-shape]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.state.shape = btn.dataset.shape;
        this.syncUI();
      });
    });

    // Color inputs
    const strokeInput = document.getElementById('input-stroke-color');
    strokeInput.addEventListener('input', e => {
      this.state.strokeColor = e.target.value;
      this.syncColorInputs();
    });

    const fillInput = document.getElementById('input-fill-color');
    fillInput.addEventListener('input', e => {
      this.state.fillColor = e.target.value;
    });

    document.getElementById('chk-fill-enabled').addEventListener('change', e => {
      this.state.fillEnabled = e.target.checked;
    });

    // Sliders
    document.getElementById('range-size').addEventListener('input', e => {
      this.state.size = Number(e.target.value);
      document.getElementById('val-size').textContent = `${this.state.size}px`;
    });

    document.getElementById('range-opacity').addEventListener('input', e => {
      this.state.opacity = Number(e.target.value) / 100;
      document.getElementById('val-opacity').textContent = `${e.target.value}%`;
    });

    document.getElementById('select-font').addEventListener('change', e => {
      this.state.fontFamily = e.target.value;
    });

    document.getElementById('range-font-size').addEventListener('input', e => {
      this.state.fontSize = Number(e.target.value);
      document.getElementById('val-font-size').textContent = `${this.state.fontSize}px`;
    });

    // Topbar actions
    document.getElementById('btn-undo').addEventListener('click', () => this.undo());
    document.getElementById('btn-redo').addEventListener('click', () => this.redo());
    document.getElementById('btn-clear').addEventListener('click', () => {
      if (this.state.clearActiveLayer()) {
        this.syncUI();
        this.renderer.render();
      }
    });

    document.getElementById('btn-zoom-in').addEventListener('click', () => this.adjustZoom(1.2));
    document.getElementById('btn-zoom-out').addEventListener('click', () => this.adjustZoom(1 / 1.2));
    document.getElementById('btn-zoom-reset').addEventListener('click', () => {
      this.renderer.fitToScreen();
      this.syncZoomReadout();
      this.renderer.render();
    });

    // Selection actions
    document.getElementById('btn-del-obj').addEventListener('click', () => this.deleteSelected());
    document.getElementById('btn-dup-obj').addEventListener('click', () => this.duplicateSelected());

    // Layer actions
    document.getElementById('btn-add-layer').addEventListener('click', () => {
      this.state.addLayer();
      this.syncUI();
      this.renderer.render();
    });
    document.getElementById('btn-dup-layer').addEventListener('click', () => {
      this.state.duplicateActiveLayer();
      this.syncUI();
      this.renderer.render();
    });
    document.getElementById('btn-del-layer').addEventListener('click', () => {
      if (this.state.deleteActiveLayer()) {
        this.syncUI();
        this.renderer.render();
      }
    });

    // Text editor overlay
    document.getElementById('btn-text-commit').addEventListener('click', () => this.commitText());
    document.getElementById('btn-text-cancel').addEventListener('click', () => this.cancelText());
    document.getElementById('text-editor-input').addEventListener('keydown', e => {
      if (e.key === 'Enter' && (e.ctrlKey || !e.shiftKey)) {
        e.preventDefault();
        this.commitText();
      } else if (e.key === 'Escape') {
        this.cancelText();
      }
    });

    // Modals
    document.getElementById('btn-new').addEventListener('click', () => {
      document.getElementById('modal-new').classList.remove('hidden');
    });
    document.getElementById('btn-export').addEventListener('click', () => {
      document.getElementById('modal-export').classList.remove('hidden');
    });
    document.querySelectorAll('[data-close]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.getElementById(btn.dataset.close).classList.add('hidden');
      });
    });

    document.querySelectorAll('.doc-preset').forEach(btn => {
      btn.addEventListener('click', () => {
        document.getElementById('new-width').value = btn.dataset.w;
        document.getElementById('new-height').value = btn.dataset.h;
      });
    });

    const newBgSelect = document.getElementById('new-bg');
    const newBgColorInput = document.getElementById('new-bg-color');
    const newBgColorWrap = document.getElementById('new-bg-color-wrap');
    const newBgHex = document.getElementById('new-bg-hex');
    const newFullBg = document.getElementById('new-full-bg');

    newBgSelect.addEventListener('change', () => {
      const isTransparent = newBgSelect.value === 'transparent';
      newBgColorWrap.classList.toggle('hidden', isTransparent);
      newFullBg.disabled = isTransparent;
      if (isTransparent) newFullBg.checked = false;
    });

    newBgColorInput.addEventListener('input', e => {
      newBgHex.textContent = e.target.value.toUpperCase();
    });

    document.getElementById('btn-create-doc').addEventListener('click', () => {
      const w = clamp(Number(document.getElementById('new-width').value) || 1280, 100, 4096);
      const h = clamp(Number(document.getElementById('new-height').value) || 800, 100, 4096);
      const bg = newBgSelect.value === 'transparent' ? 'transparent' : newBgColorInput.value;
      const fullBg = bg !== 'transparent' && newFullBg.checked;
      this.state.initDocument(w, h, bg, fullBg);
      if (fullBg) {
        this.state.viewport.zoom = 1;
        this.state.viewport.panX = 0;
        this.state.viewport.panY = 0;
      } else {
        this.renderer.fitToScreen();
      }
      this.syncUI();
      this.renderer.render();
      document.getElementById('modal-new').classList.add('hidden');
    });

    document.querySelectorAll('.export-fmt-btn').forEach(btn => {
      btn.addEventListener('click', () => this.exportDocument(btn.dataset.fmt));
    });

    // Open project or image
    const fileInput = document.getElementById('file-input');
    document.getElementById('btn-open').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', e => this.handleFileOpen(e));

    // Canvas pointer & wheel events
    this.canvas.addEventListener('pointerdown', e => this.onPointerDown(e));
    window.addEventListener('pointermove', e => this.onPointerMove(e));
    window.addEventListener('pointerup', e => this.onPointerUp(e));
    window.addEventListener('pointercancel', e => this.onPointerUp(e));
    this.canvas.addEventListener('wheel', e => this.onWheel(e), { passive: false });

    // Keyboard shortcuts
    window.addEventListener('keydown', e => this.onKeyDown(e));
    window.addEventListener('keyup', e => this.onKeyUp(e));
  }

  handleResize() {
    this.renderer.resizeToStage(this.stageEl);
    this.renderer.render();
  }

  toggleInspector(forceCollapse = null) {
    const panel = document.getElementById('inspector-panel');
    const toggleBtn = document.getElementById('btn-toggle-inspector');
    const reopenTab = document.getElementById('btn-expand-inspector');
    const collapsed = forceCollapse !== null
      ? forceCollapse
      : !panel.classList.contains('collapsed');

    panel.classList.toggle('collapsed', collapsed);
    toggleBtn.classList.toggle('active', !collapsed);
    reopenTab.classList.toggle('hidden', !collapsed);
  }

  setTool(tool) {
    this.state.tool = tool;
    if (tool !== 'select') {
      this.state.selectedItemId = null;
    }
    this.syncUI();
    this.renderer.render();
  }

  undo() {
    if (this.state.undo()) {
      this.syncUI();
      this.renderer.render();
    }
  }

  redo() {
    if (this.state.redo()) {
      this.syncUI();
      this.renderer.render();
    }
  }

  adjustZoom(factor, centerScreen = null) {
    const oldZoom = this.state.viewport.zoom;
    const newZoom = clamp(oldZoom * factor, 0.1, 6);
    const rect = this.canvas.getBoundingClientRect();
    const cx = centerScreen ? centerScreen.x - rect.left : rect.width / 2;
    const cy = centerScreen ? centerScreen.y - rect.top : rect.height / 2;

    this.state.viewport.panX = cx - ((cx - this.state.viewport.panX) / oldZoom) * newZoom;
    this.state.viewport.panY = cy - ((cy - this.state.viewport.panY) / oldZoom) * newZoom;
    this.state.viewport.zoom = newZoom;

    this.syncZoomReadout();
    this.renderer.render();
  }

  onWheel(e) {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      this.adjustZoom(factor, { x: e.clientX, y: e.clientY });
    }
  }

  onPointerDown(e) {
    if (e.button === 1 || this.state.tool === 'pan' || this.spacePressed) {
      this.isPanning = true;
      this.panStartScreen = { x: e.clientX, y: e.clientY };
      this.panStartOffset = { x: this.state.viewport.panX, y: this.state.viewport.panY };
      this.canvas.style.cursor = 'grabbing';
      return;
    }

    if (e.button !== 0) return;

    const pt = this.renderer.screenToDoc(e.clientX, e.clientY);
    const tool = this.state.tool;

    if (tool === 'eyedropper') {
      this.pickColorAt(pt.x, pt.y);
      return;
    }

    if (tool === 'fill') {
      this.applyFloodFill(pt.x, pt.y);
      return;
    }

    if (tool === 'text') {
      this.openTextEditor(pt.x, pt.y, e.clientX, e.clientY);
      return;
    }

    if (tool === 'select') {
      const layer = this.state.getActiveLayer();
      let found = null;
      if (layer) {
        for (let i = layer.items.length - 1; i >= 0; i--) {
          if (hitTestItem(layer.items[i], pt.x, pt.y)) {
            found = layer.items[i];
            break;
          }
        }
      }
      this.state.selectedItemId = found ? found.id : null;
      if (found) {
        this.isDrawing = true;
        this.dragStartDoc = pt;
        this.state.pushHistory();
      }
      this.syncUI();
      this.renderer.render();
      return;
    }

    if (tool === 'brush' || tool === 'eraser') {
      this.isDrawing = true;
      const isEraser = tool === 'eraser';
      this.activeItem = {
        id: uid('stroke'),
        type: 'stroke',
        brush: isEraser ? 'eraser' : this.state.brush,
        color: this.state.strokeColor,
        size: this.state.size,
        opacity: isEraser ? 1 : this.state.opacity,
        points: [{ x: pt.x, y: pt.y }],
        sprayDots:
          !isEraser && this.state.brush === 'spray'
            ? generateSprayDots(pt.x, pt.y, this.state.size * 1.8)
            : undefined,
      };
      this.renderer.render(this.activeItem);
      return;
    }

    if (tool === 'shape') {
      this.isDrawing = true;
      this.activeItem = {
        id: uid('shape'),
        type: 'shape',
        shape: this.state.shape,
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
        strokeColor: this.state.strokeColor,
        fillColor: this.state.fillColor,
        fillEnabled: this.state.fillEnabled,
        size: this.state.size,
        opacity: this.state.opacity,
      };
      this.renderer.render(this.activeItem);
    }
  }

  onPointerMove(e) {
    const pt = this.renderer.screenToDoc(e.clientX, e.clientY);
    document.getElementById('status-coords').textContent = `${Math.round(pt.x)}, ${Math.round(pt.y)}`;

    if (this.isPanning) {
      this.state.viewport.panX = this.panStartOffset.x + (e.clientX - this.panStartScreen.x);
      this.state.viewport.panY = this.panStartOffset.y + (e.clientY - this.panStartScreen.y);
      this.renderer.render();
      return;
    }

    if (!this.isDrawing) return;

    if (this.state.tool === 'select' && this.state.selectedItemId) {
      const layer = this.state.getActiveLayer();
      const item = layer?.items.find(it => it.id === this.state.selectedItemId);
      if (item) {
        translateItem(item, pt.x - this.dragStartDoc.x, pt.y - this.dragStartDoc.y);
        this.dragStartDoc = pt;
        this.renderer.render();
      }
      return;
    }

    if (!this.activeItem) return;

    if (this.activeItem.type === 'stroke') {
      const last = this.activeItem.points[this.activeItem.points.length - 1];
      const dx = pt.x - last.x;
      const dy = pt.y - last.y;
      if (dx * dx + dy * dy >= 1.5) {
        this.activeItem.points.push({ x: pt.x, y: pt.y });
        if (this.activeItem.brush === 'spray') {
          this.activeItem.sprayDots.push(
            ...generateSprayDots(pt.x, pt.y, this.activeItem.size * 1.8)
          );
        }
        this.renderer.render(this.activeItem);
      }
    } else if (this.activeItem.type === 'shape') {
      let x2 = pt.x;
      let y2 = pt.y;
      if (e.shiftKey) {
        const dx = x2 - this.activeItem.x1;
        const dy = y2 - this.activeItem.y1;
        const side = Math.max(Math.abs(dx), Math.abs(dy));
        x2 = this.activeItem.x1 + Math.sign(dx || 1) * side;
        y2 = this.activeItem.y1 + Math.sign(dy || 1) * side;
      }
      this.activeItem.x2 = x2;
      this.activeItem.y2 = y2;
      this.renderer.render(this.activeItem);
    }
  }

  onPointerUp() {
    if (this.isPanning) {
      this.isPanning = false;
      this.updateCursor();
      return;
    }

    if (!this.isDrawing) return;
    this.isDrawing = false;

    if (this.activeItem) {
      const layer = this.state.getActiveLayer();
      if (layer) {
        this.state.pushHistory();
        layer.items.push(this.activeItem);
      }
      this.activeItem = null;
      this.syncUI();
      this.renderer.render();
    }
  }

  pickColorAt(docX, docY) {
    const flat = this.renderer.renderFlattened(true);
    const x = clamp(Math.floor(docX), 0, flat.width - 1);
    const y = clamp(Math.floor(docY), 0, flat.height - 1);
    const pixel = flat.getContext('2d').getImageData(x, y, 1, 1).data;
    this.state.strokeColor = rgbToHex(pixel[0], pixel[1], pixel[2]);
    this.syncColorInputs();
  }

  applyFloodFill(docX, docY) {
    const flat = this.renderer.renderFlattened(false);
    const ctx = flat.getContext('2d');
    const imgData = ctx.getImageData(0, 0, flat.width, flat.height);
    const mask = computeFloodFillMask(imgData, docX, docY, this.state.strokeColor);
    if (!mask) return;

    const c = document.createElement('canvas');
    c.width = flat.width;
    c.height = flat.height;
    c.getContext('2d').putImageData(mask, 0, 0);

    const item = {
      id: uid('fill'),
      type: 'fill',
      x: 0,
      y: 0,
      width: flat.width,
      height: flat.height,
      opacity: this.state.opacity,
      dataUrl: c.toDataURL('image/png'),
    };
    this.state.rasterCache.set(item.id, c);

    const layer = this.state.getActiveLayer();
    if (layer) {
      this.state.pushHistory();
      layer.items.push(item);
      this.syncUI();
      this.renderer.render();
    }
  }

  openTextEditor(docX, docY, clientX, clientY) {
    this.pendingTextPos = { x: docX, y: docY };
    const overlay = document.getElementById('text-editor-overlay');
    const stageRect = this.stageEl.getBoundingClientRect();
    overlay.style.left = `${clamp(clientX - stageRect.left, 8, stageRect.width - 220)}px`;
    overlay.style.top = `${clamp(clientY - stageRect.top, 8, stageRect.height - 100)}px`;
    overlay.classList.remove('hidden');
    const input = document.getElementById('text-editor-input');
    input.value = '';
    input.focus();
  }

  commitText() {
    const input = document.getElementById('text-editor-input');
    const text = input.value.trim();
    if (text && this.pendingTextPos) {
      const layer = this.state.getActiveLayer();
      if (layer) {
        this.state.pushHistory();
        layer.items.push({
          id: uid('text'),
          type: 'text',
          x: this.pendingTextPos.x,
          y: this.pendingTextPos.y,
          text,
          color: this.state.strokeColor,
          fontFamily: this.state.fontFamily,
          fontSize: this.state.fontSize,
          opacity: this.state.opacity,
        });
        this.syncUI();
        this.renderer.render();
      }
    }
    this.cancelText();
  }

  cancelText() {
    document.getElementById('text-editor-overlay').classList.add('hidden');
    this.pendingTextPos = null;
  }

  deleteSelected() {
    if (!this.state.selectedItemId) return;
    const layer = this.state.getActiveLayer();
    if (!layer) return;
    const idx = layer.items.findIndex(it => it.id === this.state.selectedItemId);
    if (idx !== -1) {
      this.state.pushHistory();
      layer.items.splice(idx, 1);
      this.state.selectedItemId = null;
      this.syncUI();
      this.renderer.render();
    }
  }

  duplicateSelected() {
    if (!this.state.selectedItemId) return;
    const layer = this.state.getActiveLayer();
    const item = layer?.items.find(it => it.id === this.state.selectedItemId);
    if (!item) return;
    this.state.pushHistory();
    const copy = JSON.parse(JSON.stringify(item));
    copy.id = uid('item');
    translateItem(copy, 20, 20);
    layer.items.push(copy);
    this.state.selectedItemId = copy.id;
    this.syncUI();
    this.renderer.render();
  }

  exportDocument(fmt) {
    const baseName = (document.getElementById('export-filename').value || 'elate-sketch').trim();

    if (fmt === 'json') {
      const blob = new Blob([this.state.serializeDoc()], { type: 'application/json' });
      this.triggerDownload(URL.createObjectURL(blob), `${baseName}.elatesketch`);
    } else if (fmt === 'png') {
      const flat = this.renderer.renderFlattened(false);
      this.triggerDownload(flat.toDataURL('image/png'), `${baseName}.png`);
    } else if (fmt === 'jpeg') {
      const flat = this.renderer.renderFlattened(true);
      this.triggerDownload(flat.toDataURL('image/jpeg', 0.92), `${baseName}.jpg`);
    }

    document.getElementById('modal-export').classList.add('hidden');
  }

  triggerDownload(url, filename) {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  handleFileOpen(e) {
    const file = e.target.files[0];
    if (!file) return;

    if (file.name.endsWith('.elatesketch') || file.name.endsWith('.json')) {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          this.state.rasterCache.clear();
          this.state.restoreDoc(reader.result);
          this.renderer.fitToScreen();
          this.syncUI();
          this.renderer.render();
        } catch {
          alert('Could not open project file.');
        }
      };
      reader.readAsText(file);
    } else if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const layer = this.state.getActiveLayer();
          if (layer) {
            this.state.pushHistory();
            const item = {
              id: uid('img'),
              type: 'image',
              x: 0,
              y: 0,
              width: img.naturalWidth,
              height: img.naturalHeight,
              opacity: 1,
              dataUrl: reader.result,
            };
            this.state.rasterCache.set(item.id, img);
            layer.items.push(item);
            this.syncUI();
            this.renderer.render();
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  }

  onKeyDown(e) {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

    if (e.code === 'Space') {
      e.preventDefault();
      this.spacePressed = true;
      this.canvas.style.cursor = 'grab';
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) this.redo();
      else this.undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      this.redo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      document.getElementById('modal-export').classList.remove('hidden');
      return;
    }

    if (e.key === 'Delete' || e.key === 'Backspace') {
      this.deleteSelected();
      return;
    }

    if (e.key === ']') {
      this.toggleInspector();
      return;
    }

    const shortcuts = {
      v: 'select',
      h: 'pan',
      b: 'brush',
      e: 'eraser',
      s: 'shape',
      t: 'text',
      g: 'fill',
      i: 'eyedropper',
    };
    const tool = shortcuts[e.key.toLowerCase()];
    if (tool) this.setTool(tool);
  }

  onKeyUp(e) {
    if (e.code === 'Space') {
      this.spacePressed = false;
      this.updateCursor();
    }
  }

  updateCursor() {
    const map = {
      pan: 'grab',
      select: 'default',
      text: 'text',
      eyedropper: 'crosshair',
    };
    this.canvas.style.cursor = map[this.state.tool] || 'crosshair';
  }

  syncColorInputs() {
    document.getElementById('input-stroke-color').value = this.state.strokeColor;
    document.getElementById('hex-stroke').textContent = this.state.strokeColor.toUpperCase();
  }

  syncZoomReadout() {
    document.getElementById('btn-zoom-reset').textContent = `${Math.round(this.state.viewport.zoom * 100)}%`;
  }

  syncUI() {
    // Active tool button
    document.querySelectorAll('.tool-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tool === this.state.tool);
    });

    // Active brush & shape presets
    document.querySelectorAll('[data-brush]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.brush === this.state.brush);
    });
    document.querySelectorAll('[data-shape]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.shape === this.state.shape);
    });

    // Inspector visibility
    const t = this.state.tool;
    const titles = {
      select: 'Select & Move',
      pan: 'Pan Canvas',
      brush: 'Brush',
      eraser: 'Eraser',
      shape: 'Shapes',
      text: 'Text',
      fill: 'Flood Fill',
      eyedropper: 'Color Picker',
    };
    document.getElementById('prop-title').textContent = titles[t] || 'Tool';

    document.getElementById('group-brush-type').classList.toggle('hidden', t !== 'brush');
    document.getElementById('group-shape-type').classList.toggle('hidden', t !== 'shape');
    document.getElementById('group-text-opts').classList.toggle('hidden', t !== 'text');
    document.getElementById('field-fill-color').classList.toggle('hidden', t !== 'shape');
    document.getElementById('group-colors').classList.toggle('hidden', t === 'eraser' || t === 'pan');
    document.getElementById('group-size').classList.toggle('hidden', t === 'pan' || t === 'eyedropper' || t === 'select');
    document.getElementById('group-selection-actions').classList.toggle(
      'hidden',
      !(t === 'select' && this.state.selectedItemId)
    );

    // Undo / Redo buttons
    document.getElementById('btn-undo').disabled = this.state.undoStack.length === 0;
    document.getElementById('btn-redo').disabled = this.state.redoStack.length === 0;

    // Status & zoom
    document.getElementById('status-doc').textContent = `${this.state.doc.width} × ${this.state.doc.height}`;
    this.syncColorInputs();
    this.syncZoomReadout();
    this.updateCursor();
    this.renderLayersList();
  }

  renderLayersList() {
    const list = document.getElementById('layers-list');
    list.innerHTML = '';

    // Render top-most layer first
    const layers = [...this.state.doc.layers].reverse();
    layers.forEach(layer => {
      const row = document.createElement('div');
      row.className = `layer-item ${layer.id === this.state.doc.activeLayerId ? 'active' : ''}`;
      row.addEventListener('click', () => {
        this.state.doc.activeLayerId = layer.id;
        this.state.selectedItemId = null;
        this.syncUI();
        this.renderer.render();
      });

      const visBtn = document.createElement('button');
      visBtn.className = `layer-vis-btn ${layer.visible ? 'visible' : ''}`;
      visBtn.title = layer.visible ? 'Hide Layer' : 'Show Layer';
      visBtn.textContent = layer.visible ? '👁' : '🚫';
      visBtn.addEventListener('click', e => {
        e.stopPropagation();
        this.state.pushHistory();
        layer.visible = !layer.visible;
        this.syncUI();
        this.renderer.render();
      });

      const nameSpan = document.createElement('span');
      nameSpan.className = 'layer-name';
      nameSpan.textContent = layer.name;

      const orderBtns = document.createElement('div');
      orderBtns.className = 'layer-order-btns';

      const upBtn = document.createElement('button');
      upBtn.className = 'layer-order-btn';
      upBtn.textContent = '▲';
      upBtn.title = 'Move Up';
      upBtn.addEventListener('click', e => {
        e.stopPropagation();
        if (this.state.moveLayer(layer.id, 1)) {
          this.syncUI();
          this.renderer.render();
        }
      });

      const downBtn = document.createElement('button');
      downBtn.className = 'layer-order-btn';
      downBtn.textContent = '▼';
      downBtn.title = 'Move Down';
      downBtn.addEventListener('click', e => {
        e.stopPropagation();
        if (this.state.moveLayer(layer.id, -1)) {
          this.syncUI();
          this.renderer.render();
        }
      });

      orderBtns.append(upBtn, downBtn);
      row.append(visBtn, nameSpan, orderBtns);
      list.appendChild(row);
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.elateSketch = new ElateSketchApp();
});
