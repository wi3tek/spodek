import { Injectable } from '@angular/core';

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  vr: number;
  alpha: number;
}

export const CONFETTI_COLORS = ['#f59e0b', '#fbbf24', '#10b981', '#3b82f6', '#ef4444', '#ffffff'];

@Injectable({
  providedIn: 'root',
})
export class ConfettiService {
  private rafId: number | null = null;
  private activeCanvas: HTMLCanvasElement | null = null;

  launchConfetti(canvas?: HTMLCanvasElement | null): void {
    this.stopConfetti();
    if (!canvas || typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    this.activeCanvas = canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const particles: ConfettiParticle[] = [];
    const count = 80;
    for (let i = 0; i < count; i++) {
      const fromLeft = i % 2 === 0;
      const originX = fromLeft ? width * 0.22 : width * 0.78;
      const originY = height * 0.34;
      const spreadAngle = (Math.random() - 0.5) * 1.35 + (fromLeft ? -0.35 : Math.PI + 0.35);
      const speed = 4.5 + Math.random() * 7.5;
      particles.push({
        x: originX + (Math.random() - 0.5) * 40,
        y: originY + (Math.random() - 0.5) * 30,
        vx: Math.cos(spreadAngle) * speed,
        vy: -Math.abs(Math.sin(spreadAngle) * speed) - 2.5 - Math.random() * 3.5,
        size: 6 + Math.random() * 5,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        rotation: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.22,
        alpha: 1,
      });
    }

    let lastTime = performance.now();
    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 16.667, 2.5);
      lastTime = now;

      ctx.clearRect(0, 0, width, height);
      let alive = 0;

      for (const p of particles) {
        p.vy += 0.24 * dt;
        p.vx *= Math.pow(0.985, dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rotation += p.vr * dt;
        if (p.y > height * 0.78) {
          p.alpha = Math.max(0, p.alpha - 0.03 * dt);
        }

        if (p.y < height + 30 && p.alpha > 0.02) {
          alive++;
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size * 0.35, p.size, p.size * 0.7);
          ctx.restore();
        }
      }

      if (alive > 0) {
        this.rafId = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, width, height);
        this.rafId = null;
        this.activeCanvas = null;
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }

  stopConfetti(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.activeCanvas) {
      const ctx = this.activeCanvas.getContext('2d');
      ctx?.clearRect(0, 0, this.activeCanvas.width, this.activeCanvas.height);
      this.activeCanvas = null;
    }
  }
}
