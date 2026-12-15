import type { Preset } from './presets'

// A ring buffer of the last two seconds or so of frame times, at 60fps.
export class FrameStats {
  private samples: number[] = []
  private cap = 120
  push(ms: number) {
    this.samples.push(ms)
    if (this.samples.length > this.cap) this.samples.shift()
  }
  private percentile(p: number) {
    if (!this.samples.length) return 0
    const sorted = [...this.samples].sort((a, b) => a - b)
    return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]
  }
  get avg() {
    return this.samples.length ? this.samples.reduce((a, b) => a + b, 0) / this.samples.length : 0
  }
  get p95() {
    return this.percentile(0.95)
  }
  get p99() {
    return this.percentile(0.99)
  }
}

// Steps the render scale down when sustained frame time is over budget, and
// back up once it recovers. Small steps avoid visible resolution pumping.
export function dynamicResolution() {
  let scale = 1
  let goodStreak = 0
  return (stats: FrameStats, targetMs: number) => {
    if (stats.avg > targetMs * 1.1) {
      scale = Math.max(0.5, scale - 0.05)
      goodStreak = 0
    } else if (stats.avg < targetMs * 0.85) {
      goodStreak++
      if (goodStreak > 30) {
        scale = Math.min(1, scale + 0.05)
        goodStreak = 0
      }
    } else goodStreak = 0
    return scale
  }
}

export function createDevOverlay() {
  const el = document.createElement('div')
  el.id = 'dev-overlay'
  Object.assign(el.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    zIndex: '9999',
    background: 'rgba(0,0,0,.6)',
    color: '#9f9',
    font: '11px/1.4 monospace',
    padding: '4px 7px',
    whiteSpace: 'pre',
    pointerEvents: 'none',
  })
  document.body.appendChild(el)
  let last = 0
  return (
    stats: FrameStats,
    info: { render: { drawCalls: number; triangles: number } },
    backend: string,
    preset: Preset,
    scale: number,
    now: number,
  ) => {
    if (now - last < 0.25) return
    last = now
    el.textContent =
      `${backend} · ${preset} · scale ${scale.toFixed(2)}\n` +
      `${(1000 / (stats.avg || 1)).toFixed(0)} fps · avg ${stats.avg.toFixed(1)}ms · p95 ${stats.p95.toFixed(1)}ms\n` +
      `${info.render.drawCalls} draws · ${Math.round(info.render.triangles / 1000)}k tris`
  }
}
