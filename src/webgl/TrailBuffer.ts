import * as THREE from 'three';

/**
 * Offscreen fluid cursor trail texture generator.
 * Encodes:
 *   R = trail density / ripple persistence (0..1)
 *   G = normalized horizontal velocity (0.5 = zero)
 *   B = normalized vertical velocity (0.5 = zero)
 *
 * Used by both the hero liquid shader (for organic boundary wake)
 * and the subtle cursor-reactive grain / wake layer.
 */
export class TrailBuffer {
  public readonly canvas: HTMLCanvasElement;
  public readonly ctx: CanvasRenderingContext2D;
  public readonly texture: THREE.CanvasTexture;

  private readonly size: number;
  private lastX = -1;
  private lastY = -1;
  private active = false;
  private pulses: Array<{ x: number; y: number; radius: number; alpha: number }> = [];

  constructor(size = 128) {
    this.size = size;
    this.canvas = document.createElement('canvas');
    this.canvas.width = size;
    this.canvas.height = size;
    const ctx = this.canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Could not acquire 2D context for TrailBuffer');
    }
    this.ctx = ctx;
    // Neutral fill: zero trail, zero velocity (128, 128)
    this.ctx.fillStyle = 'rgb(0, 128, 128)';
    this.ctx.fillRect(0, 0, size, size);

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;
  }

  public addPoint(normX: number, normY: number, vx: number, vy: number): void {
    const x = normX * this.size;
    // CanvasTexture uses flipY = true, so canvas y=0 maps to WebGL uv.y=1 (top of screen)
    const y = normY * this.size;

    if (!this.active) {
      this.lastX = x;
      this.lastY = y;
      this.active = true;
    }

    const dx = x - this.lastX;
    const dy = y - this.lastY;
    const dist = Math.hypot(dx, dy);
    const steps = Math.min(8, Math.max(1, Math.ceil(dist / 2.2)));

    const rVx = Math.max(0, Math.min(255, Math.round(128 + vx * 2400)));
    const rVy = Math.max(0, Math.min(255, Math.round(128 - vy * 2400)));

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = this.lastX + dx * t;
      const py = this.lastY + dy * t;
      const radius = Math.min(18, Math.max(7, 8 + dist * 0.45));

      const grad = this.ctx.createRadialGradient(px, py, 0, px, py, radius);
      grad.addColorStop(0, `rgba(255, ${rVx}, ${rVy}, 0.52)`);
      grad.addColorStop(0.55, `rgba(180, ${rVx}, ${rVy}, 0.22)`);
      grad.addColorStop(1, `rgba(0, 128, 128, 0)`);

      this.ctx.fillStyle = grad;
      this.ctx.beginPath();
      this.ctx.arc(px, py, radius, 0, Math.PI * 2);
      this.ctx.fill();
    }

    this.lastX = x;
    this.lastY = y;
  }

  public addPulse(normX: number, normY: number): void {
    this.pulses.push({
      x: normX * this.size,
      y: normY * this.size,
      radius: 4,
      alpha: 0.72,
    });
  }

  public update(): void {
    // Smooth exponential fade back toward neutral (0, 128, 128)
    this.ctx.fillStyle = 'rgba(0, 128, 128, 0.085)';
    this.ctx.fillRect(0, 0, this.size, this.size);

    // Expanding touch/click ripples
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const p = this.pulses[i];
      p.radius += 2.2;
      p.alpha *= 0.91;

      this.ctx.strokeStyle = `rgba(220, 148, 148, ${p.alpha.toFixed(3)})`;
      this.ctx.lineWidth = 3.5;
      this.ctx.beginPath();
      this.ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      this.ctx.stroke();

      if (p.alpha < 0.03) {
        this.pulses.splice(i, 1);
      }
    }

    this.texture.needsUpdate = true;
  }

  public dispose(): void {
    this.texture.dispose();
  }
}
