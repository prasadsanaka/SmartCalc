import { evaluateExpression } from "./math-engine.js";

/**
 * Interactive 2D function plotter on HTML5 Canvas with pan and zoom.
 */
export class GraphPlotter {
  constructor(canvas, coordsLabel) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.coordsLabel = coordsLabel;
    this.view = { centerX: 0, centerY: 0, scale: 44 }; // pixels per unit
    this.curves = [];
    this.dragging = false;
    this.lastPointer = { x: 0, y: 0 };

    this.bindInteractions();
  }

  setCurves(curves) {
    this.curves = curves;
    this.draw();
  }

  zoom(factor) {
    this.view.scale = Math.min(400, Math.max(8, this.view.scale * factor));
    this.draw();
  }

  reset() {
    this.view = { centerX: 0, centerY: 0, scale: 44 };
    this.draw();
  }

  screenToWorld(px, py) {
    const { width, height } = this.canvas;
    const x = (px - width / 2) / this.view.scale + this.view.centerX;
    const y = (height / 2 - py) / this.view.scale + this.view.centerY;
    return { x, y };
  }

  worldToScreen(wx, wy) {
    const { width, height } = this.canvas;
    const px = (wx - this.view.centerX) * this.view.scale + width / 2;
    const py = height / 2 - (wy - this.view.centerY) * this.view.scale;
    return { px, py };
  }

  bindInteractions() {
    this.canvas.addEventListener("pointerdown", (e) => {
      this.dragging = true;
      this.lastPointer = { x: e.clientX, y: e.clientY };
      this.canvas.setPointerCapture(e.pointerId);
    });

    this.canvas.addEventListener("pointermove", (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const scaleX = this.canvas.width / rect.width;
      const scaleY = this.canvas.height / rect.height;
      const cx = (e.clientX - rect.left) * scaleX;
      const cy = (e.clientY - rect.top) * scaleY;
      const world = this.screenToWorld(cx, cy);
      if (this.coordsLabel) {
        this.coordsLabel.textContent = `x: ${world.x.toFixed(2)}, y: ${world.y.toFixed(2)}`;
      }

      if (!this.dragging) return;
      const dx = (e.clientX - this.lastPointer.x) * scaleX;
      const dy = (e.clientY - this.lastPointer.y) * scaleY;
      this.lastPointer = { x: e.clientX, y: e.clientY };
      this.view.centerX -= dx / this.view.scale;
      this.view.centerY += dy / this.view.scale;
      this.draw();
    });

    const stopDrag = () => {
      this.dragging = false;
    };
    this.canvas.addEventListener("pointerup", stopDrag);
    this.canvas.addEventListener("pointercancel", stopDrag);

    this.canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.15 : 0.87;
        this.zoom(factor);
      },
      { passive: false }
    );
  }

  pickGridStep() {
    const targetPixels = 64;
    const rawStep = targetPixels / this.view.scale;
    const pow10 = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const norm = rawStep / pow10;
    if (norm < 1.5) return pow10;
    if (norm < 3.5) return 2 * pow10;
    if (norm < 7.5) return 5 * pow10;
    return 10 * pow10;
  }

  draw() {
    const { ctx, canvas } = this;
    const { width, height } = canvas;

    ctx.fillStyle = "#091020";
    ctx.fillRect(0, 0, width, height);

    const topLeft = this.screenToWorld(0, 0);
    const bottomRight = this.screenToWorld(width, height);
    const xMin = topLeft.x;
    const xMax = bottomRight.x;
    const yMax = topLeft.y;
    const yMin = bottomRight.y;

    const step = this.pickGridStep();

    // Grid lines
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.fillStyle = "rgba(148, 163, 184, 0.72)";
    ctx.font = "11px ui-monospace, SFMono-Regular, Consolas, monospace";

    const firstX = Math.floor(xMin / step) * step;
    for (let x = firstX; x <= xMax; x += step) {
      const { px } = this.worldToScreen(x, 0);
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
      ctx.stroke();

      if (Math.abs(x) > step * 0.01) {
        const originY = Math.min(height - 16, Math.max(14, this.worldToScreen(0, 0).py + 14));
        ctx.fillText(Number(x.toPrecision(4)).toString(), px + 4, originY);
      }
    }

    const firstY = Math.floor(yMin / step) * step;
    for (let y = firstY; y <= yMax; y += step) {
      const { py } = this.worldToScreen(0, y);
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(width, py);
      ctx.stroke();

      if (Math.abs(y) > step * 0.01) {
        const originX = Math.min(width - 42, Math.max(6, this.worldToScreen(0, 0).px + 6));
        ctx.fillText(Number(y.toPrecision(4)).toString(), originX, py - 4);
      }
    }

    // Axes
    const origin = this.worldToScreen(0, 0);
    ctx.strokeStyle = "rgba(226, 232, 240, 0.45)";
    ctx.lineWidth = 1.5;

    ctx.beginPath();
    ctx.moveTo(0, origin.py);
    ctx.lineTo(width, origin.py);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(origin.px, 0);
    ctx.lineTo(origin.px, height);
    ctx.stroke();

    // Plot curves
    for (const curve of this.curves) {
      const expr = curve.expr.trim();
      if (!expr) continue;

      ctx.strokeStyle = curve.color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();

      let penDown = false;
      let prevPy = null;

      for (let px = 0; px <= width; px += 1.5) {
        const { x } = this.screenToWorld(px, 0);
        try {
          const y = evaluateExpression(expr, { angleMode: "RAD", vars: { x } });
          if (!Number.isFinite(y)) {
            penDown = false;
            prevPy = null;
            continue;
          }
          const { py } = this.worldToScreen(x, y);

          // Break line across asymptotes (e.g. tan(x), 1/x)
          if (prevPy !== null && Math.abs(py - prevPy) > height * 0.75) {
            penDown = false;
          }

          if (!penDown) {
            ctx.moveTo(px, py);
            penDown = true;
          } else {
            ctx.lineTo(px, py);
          }
          prevPy = py;
        } catch {
          penDown = false;
          prevPy = null;
        }
      }
      ctx.stroke();
    }
  }
}
