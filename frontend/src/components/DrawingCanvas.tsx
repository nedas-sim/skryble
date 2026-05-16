import { useCallback, useEffect, useRef, useState } from 'react';
import { useGame } from '../contexts/GameContext';
import type { StrokeSegment } from '../types/game';

const COLORS = [
  '#000000', '#ffffff', '#ff0000', '#ff6600', '#ffcc00', '#00cc00',
  '#0066ff', '#9900cc', '#ff66cc', '#00cccc', '#996633', '#666666',
  '#ff9999', '#ffcc99', '#ffff99', '#99ff99', '#99ccff', '#cc99ff',
  '#ffccee', '#ccffff',
];

// Canvas internal resolution vs CSS display size
const CANVAS_W = 800;
const CANVAS_H = 600;
const CSS_W = 640;
const SCALE = CSS_W / CANVAS_W; // 0.8

interface Props {
  isDrawer: boolean;
}

type Tool = 'brush' | 'eraser' | 'fill';

export default function DrawingCanvas({ isDrawer }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { drawStroke, fillCanvas, clearCanvas, onStrokeReceived, onFillReceived, onCanvasCleared, onTurnEnded } = useGame();

  const [tool, setTool] = useState<Tool>('brush');
  const [color, setColor] = useState('#000000');
  const [size, setSize] = useState(6);
  const drawing = useRef(false);
  const lastPos = useRef<{ x: number; y: number } | null>(null);

  // Custom cursor state (CSS coords relative to canvas-wrapper)
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [cursorVisible, setCursorVisible] = useState(false);

  const getCtx = () => canvasRef.current?.getContext('2d') ?? null;

  const resetCanvas = useCallback(() => {
    const ctx = getCtx();
    if (!ctx || !canvasRef.current) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvasRef.current.width, canvasRef.current.height);
  }, []);

  useEffect(() => { resetCanvas(); }, [resetCanvas]);

  // Stop drawing on mouseup anywhere on the page
  useEffect(() => {
    const stop = () => { drawing.current = false; lastPos.current = null; };
    window.addEventListener('mouseup', stop);
    return () => window.removeEventListener('mouseup', stop);
  }, []);

  useEffect(() => {
    const unsub = onStrokeReceived((seg: StrokeSegment) => {
      const ctx = getCtx();
      if (ctx) drawSegment(ctx, seg);
    });
    return unsub;
  }, [onStrokeReceived]);

  useEffect(() => {
    const unsub = onFillReceived((x, y, c) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (ctx) floodFill(ctx, canvas, Math.round(x), Math.round(y), c);
    });
    return unsub;
  }, [onFillReceived]);

  useEffect(() => {
    const unsub = onCanvasCleared(() => resetCanvas());
    return unsub;
  }, [onCanvasCleared, resetCanvas]);

  useEffect(() => {
    const unsub = onTurnEnded(() => resetCanvas());
    return unsub;
  }, [onTurnEnded, resetCanvas]);

  const drawSegment = (ctx: CanvasRenderingContext2D, seg: StrokeSegment) => {
    const strokeColor = seg.tool === 'eraser' ? '#ffffff' : seg.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = seg.size;

    if (seg.x0 === seg.x1 && seg.y0 === seg.y1) {
      // Dot: zero-length segment — draw filled circle
      ctx.beginPath();
      ctx.fillStyle = strokeColor;
      ctx.arc(seg.x0, seg.y0, seg.size / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.strokeStyle = strokeColor;
      ctx.moveTo(seg.x0, seg.y0);
      ctx.lineTo(seg.x1, seg.y1);
      ctx.stroke();
    }
  };

  const getCanvasPos = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const scaleX = canvasRef.current!.width / rect.width;
    const scaleY = canvasRef.current!.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const getCSSPos = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawer) return;
    const pos = getCanvasPos(e);

    if (tool === 'fill') {
      const canvas = canvasRef.current!;
      const ctx = canvas.getContext('2d')!;
      floodFill(ctx, canvas, Math.round(pos.x), Math.round(pos.y), color);
      fillCanvas(pos.x, pos.y, color);
      return;
    }

    drawing.current = true;
    lastPos.current = pos;

    // Draw a dot immediately so single clicks produce a visible mark
    const dot: StrokeSegment = { x0: pos.x, y0: pos.y, x1: pos.x, y1: pos.y, color, size, tool: tool === 'eraser' ? 'eraser' : 'brush' };
    const ctx = getCtx();
    if (ctx) drawSegment(ctx, dot);
    drawStroke(dot);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    // Always update cursor position
    setCursorPos(getCSSPos(e));

    if (!isDrawer || !drawing.current || !lastPos.current) return;
    const pos = getCanvasPos(e);
    const seg: StrokeSegment = {
      x0: lastPos.current.x,
      y0: lastPos.current.y,
      x1: pos.x,
      y1: pos.y,
      color,
      size,
      tool: tool === 'eraser' ? 'eraser' : 'brush',
    };
    const ctx = getCtx();
    if (ctx) drawSegment(ctx, seg);
    drawStroke(seg);
    lastPos.current = pos;
  };

  const handleMouseEnter = (e: React.MouseEvent<HTMLCanvasElement>) => {
    setCursorVisible(true);
    setCursorPos(getCSSPos(e));
    if (!isDrawer || tool === 'fill') return;
    // Resume stroke if mouse button is still held
    if (e.buttons === 1) {
      drawing.current = true;
      lastPos.current = getCanvasPos(e);
    }
  };

  const handleMouseLeave = (e: React.MouseEvent<HTMLCanvasElement>) => {
    setCursorVisible(false);
    // Extend the stroke to the clamped canvas boundary so the line always reaches the edge
    if (isDrawer && drawing.current && lastPos.current && tool !== 'fill') {
      const rect = canvasRef.current!.getBoundingClientRect();
      const scaleX = canvasRef.current!.width / rect.width;
      const scaleY = canvasRef.current!.height / rect.height;
      const x = Math.max(0, Math.min(CANVAS_W, (e.clientX - rect.left) * scaleX));
      const y = Math.max(0, Math.min(CANVAS_H, (e.clientY - rect.top) * scaleY));
      if (x !== lastPos.current.x || y !== lastPos.current.y) {
        const seg: StrokeSegment = { x0: lastPos.current.x, y0: lastPos.current.y, x1: x, y1: y, color, size, tool: tool === 'eraser' ? 'eraser' : 'brush' };
        const ctx = getCtx();
        if (ctx) drawSegment(ctx, seg);
        drawStroke(seg);
        lastPos.current = { x, y };
      }
    }
  };

  const handleClear = () => {
    resetCanvas();
    clearCanvas();
  };

  // Cursor visual size in CSS pixels
  const cursorCSSSize = size * SCALE;
  const cursorColor = tool === 'eraser' ? '#888888' : color;

  return (
    <div className="canvas-wrapper">
      <canvas
        ref={canvasRef}
        width={CANVAS_W}
        height={CANVAS_H}
        className="canvas"
        style={{ cursor: isDrawer ? 'none' : 'default' }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      />

      {isDrawer && cursorVisible && cursorPos && (
        <div
          className="canvas-cursor"
          style={{
            left: cursorPos.x,
            top: cursorPos.y,
            width: cursorCSSSize,
            height: cursorCSSSize,
            borderColor: cursorColor,
          }}
        />
      )}

      {isDrawer && (
        <div className="canvas-tools">
          <div className="tool-group">
            {(['brush', 'eraser', 'fill'] as Tool[]).map(t => (
              <button
                key={t}
                className={`tool-btn ${tool === t ? 'tool-btn--active' : ''}`}
                onClick={() => setTool(t)}
                title={t.charAt(0).toUpperCase() + t.slice(1)}
              >
                {t === 'brush' ? '✏️' : t === 'eraser' ? '⬜' : '🪣'}
              </button>
            ))}
          </div>

          {tool !== 'fill' && (
            <div className="size-group">
              <input
                type="range"
                min={2}
                max={40}
                value={size}
                onChange={e => setSize(+e.target.value)}
                title="Brush size"
              />
              <span className="size-label">{size}px</span>
            </div>
          )}

          <div className="color-palette">
            {COLORS.map(c => (
              <button
                key={c}
                className={`color-swatch ${color === c ? 'color-swatch--active' : ''}`}
                style={{ backgroundColor: c, border: c === '#ffffff' ? '1px solid #ccc' : undefined }}
                onClick={() => { setColor(c); if (tool === 'eraser') setTool('brush'); }}
                title={c}
              />
            ))}
          </div>

          <button className="btn btn-ghost btn-sm" onClick={handleClear}>
            Clear
          </button>
        </div>
      )}
    </div>
  );
}

function floodFill(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  startX: number,
  startY: number,
  fillColorHex: string,
) {
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;
  const width = canvas.width;
  const height = canvas.height;

  const idx = (x: number, y: number) => (y * width + x) * 4;
  const startIdx = idx(startX, startY);
  const targetR = data[startIdx];
  const targetG = data[startIdx + 1];
  const targetB = data[startIdx + 2];
  const targetA = data[startIdx + 3];

  const fillR = parseInt(fillColorHex.slice(1, 3), 16);
  const fillG = parseInt(fillColorHex.slice(3, 5), 16);
  const fillB = parseInt(fillColorHex.slice(5, 7), 16);

  if (targetR === fillR && targetG === fillG && targetB === fillB) return;

  const match = (x: number, y: number) => {
    const i = idx(x, y);
    return data[i] === targetR && data[i + 1] === targetG && data[i + 2] === targetB && data[i + 3] === targetA;
  };

  const set = (x: number, y: number) => {
    const i = idx(x, y);
    data[i] = fillR; data[i + 1] = fillG; data[i + 2] = fillB; data[i + 3] = 255;
  };

  const queue: [number, number][] = [[startX, startY]];
  const visited = new Uint8Array(width * height);
  visited[startY * width + startX] = 1;

  while (queue.length > 0) {
    const [x, y] = queue.pop()!;
    set(x, y);
    for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]] as [number, number][]) {
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      if (visited[ny * width + nx]) continue;
      if (!match(nx, ny)) continue;
      visited[ny * width + nx] = 1;
      queue.push([nx, ny]);
    }
  }

  ctx.putImageData(imageData, 0, 0);
}
