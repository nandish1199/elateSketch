const SWATCH_COLORS = [
  '#0f172a', '#334155', '#64748b', '#94a3b8', '#ffffff', '#ef4444', '#f97316',
  '#f59e0b', '#eab308', '#84cc16', '#22c55e', '#10b981', '#06b6d4', '#0ea5e9',
  '#3b82f6', '#6366f1', '#8b5cf6', '#a855f7', '#d946ef', '#ec4899', '#f43f5e',
];

class SketchState {
  constructor() {
    this.doc = {
      width: 1280,
      height: 800,
      background: '#ffffff',
      layers: [],
      activeLayerId: null,
    };

    this.tool = 'brush'; // select, pan, brush, eraser, shape, text, fill, eyedropper
    this.brush = 'pen'; // pen, calligraphy, marker, spray, sketchy
    this.shape = 'rect'; // rect, ellipse, line, arrow, star, triangle

    this.strokeColor = '#1e293b';
    this.fillColor = '#3b82f6';
    this.fillEnabled = true;
    this.size = 6;
    this.opacity = 1;
    this.fontFamily = 'Inter, system-ui, sans-serif';
    this.fontSize = 32;

    this.selectedItemId = null;

    this.viewport = {
      zoom: 1,
      panX: 0,
      panY: 0,
    };

    this.undoStack = [];
    this.redoStack = [];
    this.maxHistory = 40;

    // Runtime cache for decoded Image/Canvas elements of raster items
    this.rasterCache = new Map();

    this.initDocument(1280, 800, '#ffffff', false);
  }

  initDocument(width, height, background = '#ffffff', fullBackground = false) {
    const baseLayer = {
      id: uid('layer'),
      name: 'Layer 1',
      visible: true,
      opacity: 1,
      items: [],
    };
    this.doc = {
      width,
      height,
      background,
      fullBackground,
      layers: [baseLayer],
      activeLayerId: baseLayer.id,
    };
    this.selectedItemId = null;
    this.undoStack = [];
    this.redoStack = [];
    this.rasterCache.clear();
  }

  getActiveLayer() {
    return this.doc.layers.find(l => l.id === this.doc.activeLayerId) || this.doc.layers[0];
  }

  /**
   * Push a snapshot of the current document onto the undo stack.
   */
  pushHistory() {
    const snapshot = this.serializeDoc();
    this.undoStack.push(snapshot);
    if (this.undoStack.length > this.maxHistory) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  undo() {
    if (this.undoStack.length === 0) return false;
    this.redoStack.push(this.serializeDoc());
    const prev = this.undoStack.pop();
    this.restoreDoc(prev);
    return true;
  }

  redo() {
    if (this.redoStack.length === 0) return false;
    this.undoStack.push(this.serializeDoc());
    const next = this.redoStack.pop();
    this.restoreDoc(next);
    return true;
  }

  serializeDoc() {
    return JSON.stringify(this.doc);
  }

  restoreDoc(jsonStr) {
    const parsed = JSON.parse(jsonStr);
    this.doc = parsed;
    if (!this.doc.layers.some(l => l.id === this.doc.activeLayerId)) {
      this.doc.activeLayerId = this.doc.layers[0]?.id || null;
    }
    this.selectedItemId = null;
  }

  addLayer(name) {
    this.pushHistory();
    const num = this.doc.layers.length + 1;
    const layer = {
      id: uid('layer'),
      name: name || `Layer ${num}`,
      visible: true,
      opacity: 1,
      items: [],
    };
    this.doc.layers.push(layer);
    this.doc.activeLayerId = layer.id;
    this.selectedItemId = null;
    return layer;
  }

  duplicateActiveLayer() {
    const active = this.getActiveLayer();
    if (!active) return null;
    this.pushHistory();
    const copy = JSON.parse(JSON.stringify(active));
    copy.id = uid('layer');
    copy.name = `${active.name} Copy`;
    copy.items.forEach(it => {
      it.id = uid('item');
    });
    const idx = this.doc.layers.indexOf(active);
    this.doc.layers.splice(idx + 1, 0, copy);
    this.doc.activeLayerId = copy.id;
    this.selectedItemId = null;
    return copy;
  }

  deleteActiveLayer() {
    if (this.doc.layers.length <= 1) return false;
    this.pushHistory();
    const idx = this.doc.layers.findIndex(l => l.id === this.doc.activeLayerId);
    if (idx === -1) return false;
    this.doc.layers.splice(idx, 1);
    const nextIdx = Math.max(0, idx - 1);
    this.doc.activeLayerId = this.doc.layers[nextIdx].id;
    this.selectedItemId = null;
    return true;
  }

  moveLayer(layerId, direction) {
    const idx = this.doc.layers.findIndex(l => l.id === layerId);
    if (idx === -1) return false;
    const target = idx + direction;
    if (target < 0 || target >= this.doc.layers.length) return false;
    this.pushHistory();
    const [removed] = this.doc.layers.splice(idx, 1);
    this.doc.layers.splice(target, 0, removed);
    return true;
  }

  clearActiveLayer() {
    const active = this.getActiveLayer();
    if (!active || active.items.length === 0) return false;
    this.pushHistory();
    active.items = [];
    this.selectedItemId = null;
    return true;
  }
}
