window.ElateSketch = window.ElateSketch || {};

/**
 * Generate a short unique ID for layers and drawable objects.
 */
function uid(prefix = 'id') {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36).slice(-4)}`;
}

/**
 * Clamp a number between min and max.
 */
function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/**
 * Convert #rrggbb hex string to { r, g, b }.
 */
function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map(c => c + c).join('')
    : clean;
  const num = parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

/**
 * Convert RGB bytes to uppercase #RRGGBB hex.
 */
function rgbToHex(r, g, b) {
  return (
    '#' +
    [r, g, b]
      .map(x => clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/**
 * Compute bounding box { x, y, w, h } for any drawable item.
 */
function getItemBounds(item) {
  if (item.type === 'stroke') {
    if (!item.points || item.points.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of item.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const pad = (item.size || 4) / 2 + (item.brush === 'sketchy' ? 20 : 2);
    return {
      x: minX - pad,
      y: minY - pad,
      w: Math.max(4, maxX - minX + pad * 2),
      h: Math.max(4, maxY - minY + pad * 2),
    };
  }

  if (item.type === 'shape') {
    const x = Math.min(item.x1, item.x2);
    const y = Math.min(item.y1, item.y2);
    const w = Math.abs(item.x2 - item.x1);
    const h = Math.abs(item.y2 - item.y1);
    const pad = (item.size || 2) / 2;
    return { x: x - pad, y: y - pad, w: w + pad * 2, h: h + pad * 2 };
  }

  if (item.type === 'text') {
    const lines = (item.text || '').split('\n');
    const maxChars = Math.max(1, ...lines.map(l => l.length));
    const fontSize = item.fontSize || 32;
    const w = maxChars * fontSize * 0.6;
    const h = lines.length * fontSize * 1.25;
    return { x: item.x, y: item.y, w, h };
  }

  if (item.type === 'image' || item.type === 'fill') {
    return { x: item.x || 0, y: item.y || 0, w: item.width, h: item.height };
  }

  return { x: 0, y: 0, w: 0, h: 0 };
}

/**
 * Translate an item by (dx, dy).
 */
function translateItem(item, dx, dy) {
  if (item.type === 'stroke') {
    for (const p of item.points) {
      p.x += dx;
      p.y += dy;
    }
    if (item.sprayDots) {
      for (const d of item.sprayDots) {
        d.x += dx;
        d.y += dy;
      }
    }
  } else if (item.type === 'shape') {
    item.x1 += dx;
    item.y1 += dy;
    item.x2 += dx;
    item.y2 += dy;
  } else if (item.type === 'text' || item.type === 'image' || item.type === 'fill') {
    item.x = (item.x || 0) + dx;
    item.y = (item.y || 0) + dy;
  }
}

/**
 * Hit-test if point (px, py) is within item bounds.
 */
function hitTestItem(item, px, py) {
  if (item.type === 'stroke' && item.brush === 'eraser') return false;
  const b = getItemBounds(item);
  return px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h;
}

/**
 * Scanline flood fill on an ImageData buffer.
 * Returns a new ImageData containing ONLY the filled pixels (transparent elsewhere)
 * so it can be stored as a movable/undoable layer item.
 */
function computeFloodFillMask(sourceImageData, startX, startY, fillHex, tolerance = 32) {
  const { width, height, data } = sourceImageData;
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (sx < 0 || sy < 0 || sx >= width || sy >= height) return null;

  const startIdx = (sy * width + sx) * 4;
  const sr = data[startIdx];
  const sg = data[startIdx + 1];
  const sb = data[startIdx + 2];
  const sa = data[startIdx + 3];

  const fillRgb = hexToRgb(fillHex);
  if (
    Math.abs(sr - fillRgb.r) <= 2 &&
    Math.abs(sg - fillRgb.g) <= 2 &&
    Math.abs(sb - fillRgb.b) <= 2 &&
    sa >= 250
  ) {
    return null;
  }

  const out = new ImageData(width, height);
  const outData = out.data;
  const visited = new Uint8Array(width * height);

  const matches = (idx) => {
    const i4 = idx * 4;
    const dr = Math.abs(data[i4] - sr);
    const dg = Math.abs(data[i4 + 1] - sg);
    const db = Math.abs(data[i4 + 2] - sb);
    const da = Math.abs(data[i4 + 3] - sa);
    return dr <= tolerance && dg <= tolerance && db <= tolerance && da <= tolerance;
  };

  const stack = [sx, sy];
  while (stack.length > 0) {
    const y = stack.pop();
    let x = stack.pop();

    let idx = y * width + x;
    if (visited[idx] || !matches(idx)) continue;

    // Move left to find span start
    while (x > 0 && !visited[y * width + (x - 1)] && matches(y * width + (x - 1))) {
      x--;
    }

    let spanAbove = false;
    let spanBelow = false;

    while (x < width) {
      idx = y * width + x;
      if (visited[idx] || !matches(idx)) break;

      visited[idx] = 1;
      const i4 = idx * 4;
      outData[i4] = fillRgb.r;
      outData[i4 + 1] = fillRgb.g;
      outData[i4 + 2] = fillRgb.b;
      outData[i4 + 3] = 255;

      if (y > 0) {
        const upIdx = (y - 1) * width + x;
        const upMatch = !visited[upIdx] && matches(upIdx);
        if (!spanAbove && upMatch) {
          stack.push(x, y - 1);
          spanAbove = true;
        } else if (spanAbove && !upMatch) {
          spanAbove = false;
        }
      }

      if (y < height - 1) {
        const downIdx = (y + 1) * width + x;
        const downMatch = !visited[downIdx] && matches(downIdx);
        if (!spanBelow && downMatch) {
          stack.push(x, y + 1);
          spanBelow = true;
        } else if (spanBelow && !downMatch) {
          spanBelow = false;
        }
      }

      x++;
    }
  }

  return out;
}
