class SketchRenderer {
  constructor(canvas, state) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.state = state;

    // Reusable offscreen canvas for per-layer compositing (supports eraser)
    this.layerCanvas = document.createElement('canvas');
    this.layerCtx = this.layerCanvas.getContext('2d');

    // Reusable checkerboard pattern
    this.checkerPattern = this.createCheckerPattern();
  }

  createCheckerPattern() {
    const p = document.createElement('canvas');
    p.width = 24;
    p.height = 24;
    const pctx = p.getContext('2d');
    pctx.fillStyle = '#e2e8f0';
    pctx.fillRect(0, 0, 24, 24);
    pctx.fillStyle = '#cbd5e1';
    pctx.fillRect(0, 0, 12, 12);
    pctx.fillRect(12, 12, 12, 12);
    return this.ctx.createPattern(p, 'repeat');
  }

  resizeToStage(stageEl) {
    const dpr = window.devicePixelRatio || 1;
    const rect = stageEl.getBoundingClientRect();
    this.canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    this.dpr = dpr;
    this.stageWidth = rect.width;
    this.stageHeight = rect.height;
  }

  fitToScreen() {
    const { width, height } = this.state.doc;
    const pad = 64;
    const availW = Math.max(100, (this.stageWidth || 800) - pad);
    const availH = Math.max(100, (this.stageHeight || 600) - pad);
    const zoom = Math.min(1, availW / width, availH / height);
    this.state.viewport.zoom = Math.max(0.1, Math.min(4, zoom));
    this.state.viewport.panX = ((this.stageWidth || 800) - width * this.state.viewport.zoom) / 2;
    this.state.viewport.panY = ((this.stageHeight || 600) - height * this.state.viewport.zoom) / 2;
  }

  screenToDoc(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const { zoom, panX, panY } = this.state.viewport;
    return {
      x: (sx - panX) / zoom,
      y: (sy - panY) / zoom,
    };
  }

  docToScreen(docX, docY) {
    const { zoom, panX, panY } = this.state.viewport;
    return {
      x: docX * zoom + panX,
      y: docY * zoom + panY,
    };
  }

  renderItem(ctx, item) {
    if (item.type === 'stroke') {
      drawStroke(ctx, item);
    } else if (item.type === 'shape') {
      drawShape(ctx, item);
    } else if (item.type === 'text') {
      drawText(ctx, item);
    } else if (item.type === 'fill' || item.type === 'image') {
      this.drawRasterItem(ctx, item);
    }
  }

  drawRasterItem(ctx, item) {
    let img = this.state.rasterCache.get(item.id);
    if (!img && item.dataUrl) {
      img = new Image();
      img.onload = () => this.render();
      img.src = item.dataUrl;
      this.state.rasterCache.set(item.id, img);
    }
    if (img && (img instanceof HTMLCanvasElement || (img.complete && img.naturalWidth > 0))) {
      ctx.save();
      ctx.globalAlpha = item.opacity ?? 1;
      ctx.drawImage(img, item.x || 0, item.y || 0, item.width, item.height);
      ctx.restore();
    }
  }

  render(previewItem = null) {
    const ctx = this.ctx;
    const dpr = this.dpr || 1;
    const { width, height, background, fullBackground, layers, activeLayerId } = this.state.doc;
    const { zoom, panX, panY } = this.state.viewport;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.stageWidth, this.stageHeight);

    if (fullBackground && background !== 'transparent') {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, this.stageWidth, this.stageHeight);

      // Composite each visible layer across the entire viewport (no paper clipping)
      if (this.layerCanvas.width !== this.canvas.width || this.layerCanvas.height !== this.canvas.height) {
        this.layerCanvas.width = this.canvas.width;
        this.layerCanvas.height = this.canvas.height;
      }

      const lctx = this.layerCtx;
      for (const layer of layers) {
        if (!layer.visible) continue;
        lctx.save();
        lctx.setTransform(1, 0, 0, 1, 0, 0);
        lctx.clearRect(0, 0, this.layerCanvas.width, this.layerCanvas.height);
        lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        lctx.translate(panX, panY);
        lctx.scale(zoom, zoom);

        for (const item of layer.items) {
          this.renderItem(lctx, item);
        }
        if (previewItem && layer.id === activeLayerId) {
          this.renderItem(lctx, previewItem);
        }
        lctx.restore();

        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = layer.opacity ?? 1;
        ctx.drawImage(this.layerCanvas, 0, 0);
        ctx.restore();
      }

      // Transform into document space for selection box
      ctx.translate(panX, panY);
      ctx.scale(zoom, zoom);
    } else {
      // Transform into document space
      ctx.translate(panX, panY);
      ctx.scale(zoom, zoom);

      // Document drop shadow
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 28 / zoom;
      ctx.shadowOffsetY = 8 / zoom;
      ctx.fillStyle = background === 'transparent' ? '#ffffff' : background;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();

      // Background fill or checkerboard
      if (background === 'transparent') {
        ctx.fillStyle = this.checkerPattern;
        ctx.fillRect(0, 0, width, height);
      } else {
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, width, height);
      }

      // Clip to document bounds
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.clip();

      // Ensure offscreen layer buffer matches document size
      if (this.layerCanvas.width !== width || this.layerCanvas.height !== height) {
        this.layerCanvas.width = width;
        this.layerCanvas.height = height;
      }

      // Composite each visible layer
      for (const layer of layers) {
        if (!layer.visible) continue;
        const lctx = this.layerCtx;
        lctx.clearRect(0, 0, width, height);

        for (const item of layer.items) {
          this.renderItem(lctx, item);
        }

        if (previewItem && layer.id === activeLayerId) {
          this.renderItem(lctx, previewItem);
        }

        ctx.save();
        ctx.globalAlpha = layer.opacity ?? 1;
        ctx.drawImage(this.layerCanvas, 0, 0);
        ctx.restore();
      }

      ctx.restore(); // end clip
    }

    // Selection bounding box
    if (this.state.selectedItemId && this.state.tool === 'select') {
      const activeLayer = this.state.getActiveLayer();
      const selected = activeLayer?.items.find(it => it.id === this.state.selectedItemId);
      if (selected) {
        const b = getItemBounds(selected);
        ctx.save();
        ctx.strokeStyle = '#3b82f6';
        ctx.lineWidth = 1.5 / zoom;
        ctx.setLineDash([5 / zoom, 4 / zoom]);
        ctx.strokeRect(b.x, b.y, b.w, b.h);
        ctx.setLineDash([]);

        // Corner handles
        const hs = 7 / zoom;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#3b82f6';
        const corners = [
          [b.x, b.y],
          [b.x + b.w, b.y],
          [b.x, b.y + b.h],
          [b.x + b.w, b.y + b.h],
        ];
        for (const [cx, cy] of corners) {
          ctx.fillRect(cx - hs / 2, cy - hs / 2, hs, hs);
          ctx.strokeRect(cx - hs / 2, cy - hs / 2, hs, hs);
        }
        ctx.restore();
      }
    }

    ctx.restore();
  }

  /**
   * Render flattened document to an offscreen canvas (for export or flood fill).
   */
  renderFlattened(forceOpaqueBg = false) {
    const { width, height, background, fullBackground, layers } = this.state.doc;

    let minX = 0;
    let minY = 0;
    let outW = width;
    let outH = height;

    if (fullBackground && background !== 'transparent') {
      const stageW = Math.max(width, Math.ceil(this.stageWidth || width));
      const stageH = Math.max(height, Math.ceil(this.stageHeight || height));
      let maxX = stageW;
      let maxY = stageH;
      for (const layer of layers) {
        if (!layer.visible) continue;
        for (const item of layer.items) {
          const b = getItemBounds(item);
          if (b.w > 0 || b.h > 0) {
            minX = Math.min(minX, Math.floor(b.x));
            minY = Math.min(minY, Math.floor(b.y));
            maxX = Math.max(maxX, Math.ceil(b.x + b.w));
            maxY = Math.max(maxY, Math.ceil(b.y + b.h));
          }
        }
      }
      outW = maxX - minX;
      outH = maxY - minY;
    }

    const out = document.createElement('canvas');
    out.width = outW;
    out.height = outH;
    const ctx = out.getContext('2d');

    if (background !== 'transparent') {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, outW, outH);
    } else if (forceOpaqueBg) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outW, outH);
    }

    if (this.layerCanvas.width !== outW || this.layerCanvas.height !== outH) {
      this.layerCanvas.width = outW;
      this.layerCanvas.height = outH;
    }

    for (const layer of layers) {
      if (!layer.visible) continue;
      this.layerCtx.save();
      this.layerCtx.setTransform(1, 0, 0, 1, 0, 0);
      this.layerCtx.clearRect(0, 0, outW, outH);
      this.layerCtx.translate(-minX, -minY);
      for (const item of layer.items) {
        this.renderItem(this.layerCtx, item);
      }
      this.layerCtx.restore();

      ctx.save();
      ctx.globalAlpha = layer.opacity ?? 1;
      ctx.drawImage(this.layerCanvas, 0, 0);
      ctx.restore();
    }

    return out;
  }
}
