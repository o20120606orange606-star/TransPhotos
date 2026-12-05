// 上游并发闸门：限制同时进行的模型请求数，超出的请求排队并回报位置与预计等待时间
const HISTORY_SIZE = 20
const DEFAULT_DURATION_MS = 9000

class RequestQueue {
  constructor() {
    this.active = 0
    this.waiting = []
    this.durations = []
    this.seq = 0
    this.concurrency = 2
  }

  configure(concurrency) {
    const n = Math.round(Number(concurrency))
    this.concurrency = Number.isFinite(n) && n >= 1 ? n : 1
    this.drain()
  }

  get avgDuration() {
    if (!this.durations.length) return DEFAULT_DURATION_MS
    return Math.round(this.durations.reduce((a, b) => a + b, 0) / this.durations.length)
  }

  stats() {
    return {
      active: this.active,
      waiting: this.waiting.length,
      concurrency: this.concurrency,
      avgSeconds: Math.round(this.avgDuration / 100) / 10
    }
  }

  // 前面还有 ahead 人时的预计等待毫秒数
  estimate(ahead) {
    const perSlot = this.avgDuration / Math.max(1, this.concurrency)
    return Math.max(0, Math.round(ahead * perSlot))
  }

  /**
   * 申请一个并发位。
   * 返回 { id, promise }，promise 兑现为 { id, release }。
   * maxQueueSize = 0 表示不允许排队，忙时直接拒绝。
   */
  acquire({ concurrency, maxQueueSize = 20, timeoutMs = 90000, onUpdate }) {
    this.configure(concurrency)
    const id = ++this.seq

    if (this.active < this.concurrency) {
      this.active++
      return { id, promise: Promise.resolve(this._grant(id)) }
    }

    if (maxQueueSize <= 0 || this.waiting.length >= maxQueueSize) {
      return {
        id,
        promise: Promise.reject(Object.assign(new Error('当前使用人数较多，请稍后再试'), { code: 'QUEUE_FULL' }))
      }
    }

    const promise = new Promise((resolve, reject) => {
      const entry = { id, resolve, reject, onUpdate, timer: null }
      entry.timer = setTimeout(() => {
        this._drop(id)
        reject(Object.assign(
          new Error(`排队超过 ${Math.max(1, Math.round(timeoutMs / 1000))} 秒，请稍后再试`),
          { code: 'QUEUE_TIMEOUT' }
        ))
        this._notify()
      }, timeoutMs)
      this.waiting.push(entry)
      this._notify()
    })

    return { id, promise }
  }

  // 客户端断开时撤销排队
  cancel(id) {
    const idx = this.waiting.findIndex(e => e.id === id)
    if (idx === -1) return
    const [entry] = this.waiting.splice(idx, 1)
    clearTimeout(entry.timer)
    entry.reject(Object.assign(new Error('已取消排队'), { code: 'QUEUE_CANCELLED' }))
    this._notify()
  }

  _grant(id) {
    const startedAt = Date.now()
    let released = false
    return {
      id,
      release: () => {
        if (released) return
        released = true
        this._finish(Date.now() - startedAt)
      }
    }
  }

  _finish(duration) {
    this.active = Math.max(0, this.active - 1)
    if (duration > 0) {
      this.durations.push(duration)
      if (this.durations.length > HISTORY_SIZE) this.durations.shift()
    }
    this.drain()
  }

  _drop(id) {
    const idx = this.waiting.findIndex(e => e.id === id)
    if (idx === -1) return
    clearTimeout(this.waiting[idx].timer)
    this.waiting.splice(idx, 1)
  }

  drain() {
    while (this.active < this.concurrency && this.waiting.length) {
      const next = this.waiting.shift()
      clearTimeout(next.timer)
      this.active++
      next.resolve(this._grant(next.id))
    }
    this._notify()
  }

  _notify() {
    this.waiting.forEach((entry, i) => {
      if (!entry.onUpdate) return
      try {
        entry.onUpdate({
          position: i + 1,
          ahead: i,
          etaMs: this.estimate(i),
          active: this.active,
          waiting: this.waiting.length,
          concurrency: this.concurrency
        })
      } catch {
        // 推送失败不影响队列本身
      }
    })
  }
}

export const aiQueue = new RequestQueue()
