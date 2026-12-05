import { useEffect, useMemo, useRef, useState } from 'react'
import { Train } from 'lucide-react'
import './IntroSplash.css'

const SEEN_KEY = 'tp_intro_seen_v8'
const CLOUD_SOURCES = Array.from({ length: 7 }, (_, i) => `/intro/cloud-v4-${i + 1}.webp`)
// 重复权重：铺满画面时优先使用云体饱满的照片，薄云只做点缀
const CLOUD_POOL = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6]

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

// 固定种子的伪随机，保证同一尺寸下布局稳定，避免重渲染时云朵跳动
const random = (seed) => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

/**
 * 根据视口尺寸生成云朵布局：
 * 左右各占半屏，少量大云铺满，尺寸随 min(宽, 高) 缩放。
 * 云图已在生成阶段做好边缘羽化，这里不再使用滤镜/遮罩，保证动画流畅。
 */
function buildClouds(width, height) {
  const halfWidth = width / 2
  const cols = clamp(Math.round(halfWidth / 270), 2, 3)
  const rows = 3
  const minSide = Math.min(width, height)
  const clouds = []

  ;['left', 'right'].forEach((side, sideIndex) => {
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const index = row * cols + col
        const seed = index * 7 + sideIndex * 131 + 1
        const depth = row / (rows - 1)
        const xBase = cols > 1 ? 15 + (col / (cols - 1)) * 70 : 50
        const yBase = 10 + depth * 80

        clouds.push({
          key: `${side}-${col}-${row}`,
          side,
          src: CLOUD_SOURCES[CLOUD_POOL[(index * 3 + sideIndex * 5 + row * 2) % CLOUD_POOL.length]],
          x: clamp(xBase + (random(seed) - 0.5) * 10, -4, 104),
          y: clamp(yBase + (random(seed + 1) - 0.5) * 8, 2, 98),
          size: minSide * (0.68 + depth * 0.16 + random(seed + 2) * 0.14),
          rotate: (random(seed + 3) - 0.5) * 8,
          flip: random(seed + 4) > 0.5 ? -1 : 1,
          opacity: 0.92 + random(seed + 5) * 0.08
        })
      }
    }
  })

  return clouds
}

/**
 * 首页开场动画：
 * 真实云朵照片按屏幕尺寸铺满 → TransPhotos Logo 从上方掉落 → 云从中间散开 → 露出首页
 * 每个会话只播放一次，支持「跳过」，并遵循系统的「减少动态效果」设置。
 */
function IntroSplash() {
  const [visible, setVisible] = useState(false)
  const [parting, setParting] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [viewport, setViewport] = useState(() => ({
    width: typeof window === 'undefined' ? 1280 : window.innerWidth,
    height: typeof window === 'undefined' ? 800 : window.innerHeight
  }))
  const timersRef = useRef([])

  const clouds = useMemo(
    () => buildClouds(viewport.width, viewport.height),
    [viewport.width, viewport.height]
  )

  const finish = () => {
    timersRef.current.forEach(clearTimeout)
    timersRef.current = []
    try { sessionStorage.setItem(SEEN_KEY, '1') } catch (e) { /* ignore */ }
    document.body.style.overflow = ''
    setVisible(false)
  }

  useEffect(() => {
    let seen = false
    try { seen = sessionStorage.getItem(SEEN_KEY) === '1' } catch (e) { /* ignore */ }
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (seen || reduceMotion) return undefined

    setVisible(true)
    document.body.style.overflow = 'hidden'
    CLOUD_SOURCES.forEach(src => {
      const img = new Image()
      img.src = src
    })

    timersRef.current.push(setTimeout(() => setParting(true), 2150))
    timersRef.current.push(setTimeout(() => setLeaving(true), 3050))
    timersRef.current.push(setTimeout(() => finish(), 3650))

    return () => {
      timersRef.current.forEach(clearTimeout)
      timersRef.current = []
      document.body.style.overflow = ''
    }
  }, [])

  // 视口变化时重排云朵（防抖），保证任何屏幕都能铺满
  useEffect(() => {
    if (!visible) return undefined
    let timer = 0
    const onResize = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        setViewport({ width: window.innerWidth, height: window.innerHeight })
      }, 180)
    }
    window.addEventListener('resize', onResize)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('resize', onResize)
    }
  }, [visible])

  if (!visible) return null

  const renderHalf = (side) => (
    <div className={`intro-cloud-half ${side}`}>
      {clouds.filter(c => c.side === side).map(c => (
        <div
          key={c.key}
          className="intro-cloud-item"
          style={{
            left: `${c.x}%`,
            top: `${c.y}%`,
            width: `${c.size}px`,
            opacity: c.opacity,
            '--cloud-rotate': `${c.rotate}deg`,
            '--cloud-flip': c.flip
          }}
        >
          <img src={c.src} alt="" draggable="false" />
        </div>
      ))}
    </div>
  )

  return (
    <div className={`intro-splash ${parting ? 'is-parting' : ''} ${leaving ? 'is-leaving' : ''}`}>
      <div className="intro-sky">
        <span className="intro-sun"></span>
        <span className="intro-haze"></span>
      </div>

      {renderHalf('left')}
      {renderHalf('right')}

      <div className="intro-logo">
        <div className="intro-logo-inner">
          <div className="intro-logo-mark">
            <Train className="intro-logo-icon" strokeWidth={2.1} />
          </div>
          <div className="intro-logo-word">
            <span className="intro-logo-trans">Trans</span>
            <span className="intro-logo-photos">Photos</span>
          </div>
          <div className="intro-logo-sub">交通摄影社区</div>
        </div>
      </div>

      <button className="intro-skip" onClick={finish}>跳过 ›</button>
    </div>
  )
}

export default IntroSplash
