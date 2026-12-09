/**
 * Generate spray particles around a point (x, y) for deterministic rendering.
 */
function generateSprayDots(x, y, radius, density = 18) {
  const dots = [];
  for (let i = 0; i < density; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.random() * radius;
    dots.push({
      x: x + Math.cos(angle) * dist,
      y: y + Math.sin(angle) * dist,
      r: 0.7 + Math.random() * 1.1,
    });
  }
  return dots;
}

/**
 * Draw a single stroke item onto a 2D canvas context.
 */
function drawStroke(ctx, item) {
  const pts = item.points;
  if (!pts || pts.length === 0) return;

  ctx.save();
  ctx.globalAlpha = item.opacity ?? 1;

  if (item.brush === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = '#000000';
    ctx.fillStyle = '#000000';
    drawSmoothPath(ctx, pts, item.size);
    ctx.restore();
    return;
  }

  ctx.strokeStyle = item.color;
  ctx.fillStyle = item.color;

  switch (item.brush) {
    case 'pen':
      drawSmoothPath(ctx, pts, item.size);
      break;

    case 'marker':
      ctx.globalAlpha = (item.opacity ?? 1) * 0.45;
      ctx.lineCap = 'square';
      ctx.lineJoin = 'round';
      drawSmoothPath(ctx, pts, item.size * 1.6, 'square');
      break;

    case 'calligraphy':
      drawCalligraphyStroke(ctx, pts, item.size);
      break;

    case 'spray':
      drawSprayStroke(ctx, item);
      break;

    case 'sketchy':
      drawSketchyStroke(ctx, pts, item.size);
      break;

    default:
      drawSmoothPath(ctx, pts, item.size);
      break;
  }

  ctx.restore();
}

function drawSmoothPath(ctx, pts, size, cap = 'round') {
  ctx.lineWidth = size;
  ctx.lineCap = cap;
  ctx.lineJoin = 'round';

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, size / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);

  for (let i = 1; i < pts.length - 1; i++) {
    const midX = (pts[i].x + pts[i + 1].x) / 2;
    const midY = (pts[i].y + pts[i + 1].y) / 2;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
  }

  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
}

function drawCalligraphyStroke(ctx, pts, size) {
  const nibAngle = -Math.PI / 4; // 45 deg nib
  const halfLen = Math.max(2, size * 0.85);
  const dx = Math.cos(nibAngle) * halfLen;
  const dy = Math.sin(nibAngle) * halfLen;

  if (pts.length === 1) {
    ctx.lineWidth = Math.max(1.5, size * 0.3);
    ctx.beginPath();
    ctx.moveTo(pts[0].x - dx, pts[0].y - dy);
    ctx.lineTo(pts[0].x + dx, pts[0].y + dy);
    ctx.stroke();
    return;
  }

  for (let i = 1; i < pts.length; i++) {
    const p0 = pts[i - 1];
    const p1 = pts[i];
    ctx.beginPath();
    ctx.moveTo(p0.x - dx, p0.y - dy);
    ctx.lineTo(p0.x + dx, p0.y + dy);
    ctx.lineTo(p1.x + dx, p1.y + dy);
    ctx.lineTo(p1.x - dx, p1.y - dy);
    ctx.closePath();
    ctx.fill();
  }
}

function drawSprayStroke(ctx, item) {
  const dots = item.sprayDots || [];
  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSketchyStroke(ctx, pts, size) {
  // Base hairline
  ctx.lineWidth = Math.max(1, size * 0.28);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.stroke();

  // Connect nearby points for Sketch.io's signature web/fur effect
  const threshold = Math.max(22, size * 4.5);
  const thresholdSq = threshold * threshold;
  const baseAlpha = ctx.globalAlpha;

  ctx.lineWidth = Math.max(0.6, size * 0.14);
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    // Look back up to 24 points for O(n) performance
    const start = Math.max(0, i - 24);
    for (let j = start; j < i; j++) {
      const p2 = pts[j];
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const distSq = dx * dx + dy * dy;
      if (distSq < thresholdSq) {
        const factor = 1 - distSq / thresholdSq;
        ctx.globalAlpha = baseAlpha * factor * 0.35;
        ctx.beginPath();
        ctx.moveTo(p1.x + dx * 0.15, p1.y + dy * 0.15);
        ctx.lineTo(p2.x - dx * 0.15, p2.y - dy * 0.15);
        ctx.stroke();
      }
    }
  }
}

/**
 * Draw a shape item onto a 2D canvas context.
 */
function drawShape(ctx, item) {
  const { shape, x1, y1, x2, y2, strokeColor, fillColor, fillEnabled, size, opacity } = item;
  const x = Math.min(x1, x2);
  const y = Math.min(y1, y2);
  const w = Math.abs(x2 - x1);
  const h = Math.abs(y2 - y1);

  ctx.save();
  ctx.globalAlpha = opacity ?? 1;
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = fillColor;
  ctx.lineWidth = size;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();

  if (shape === 'rect') {
    ctx.rect(x, y, w, h);
    if (fillEnabled) ctx.fill();
    if (size > 0) ctx.stroke();
  } else if (shape === 'ellipse') {
    ctx.ellipse(x + w / 2, y + h / 2, Math.max(1, w / 2), Math.max(1, h / 2), 0, 0, Math.PI * 2);
    if (fillEnabled) ctx.fill();
    if (size > 0) ctx.stroke();
  } else if (shape === 'line') {
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  } else if (shape === 'arrow') {
    const headLen = Math.max(10, size * 3);
    const angle = Math.atan2(y2 - y1, x2 - x1);
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
    ctx.stroke();
  } else if (shape === 'triangle') {
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    if (fillEnabled) ctx.fill();
    if (size > 0) ctx.stroke();
  } else if (shape === 'star') {
    const cx = x + w / 2;
    const cy = y + h / 2;
    const outerR = Math.min(w, h) / 2;
    const innerR = outerR * 0.42;
    const spikes = 5;
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i * Math.PI) / spikes - Math.PI / 2;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    if (fillEnabled) ctx.fill();
    if (size > 0) ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draw a text item onto a 2D canvas context.
 */
function drawText(ctx, item) {
  if (!item.text) return;
  ctx.save();
  ctx.globalAlpha = item.opacity ?? 1;
  ctx.fillStyle = item.color;
  const fontSize = item.fontSize || 32;
  ctx.font = `${fontSize}px ${item.fontFamily || 'Inter, system-ui, sans-serif'}`;
  ctx.textBaseline = 'top';

  const lines = item.text.split('\n');
  lines.forEach((line, idx) => {
    ctx.fillText(line, item.x, item.y + idx * fontSize * 1.25);
  });
  ctx.restore();
}
