import { useState, useEffect, useRef } from 'react'
import { RotateCcw, Check, X } from 'lucide-react'
import './SwipeCaptcha.css'

function SwipeCaptcha({ onSuccess, onFailure }) {
  const [captcha, setCaptcha] = useState(null)
  const [sliderX, setSliderX] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [status, setStatus] = useState('idle')
  const [message, setMessage] = useState('向右拖动滑块完成拼图')
  const [puzzleImgSrc, setPuzzleImgSrc] = useState('')
  const canvasRef = useRef(null)
  const puzzleImgRef = useRef(null)
  const containerRef = useRef(null)
  const startXRef = useRef(0)
  const containerWidthRef = useRef(0)
  const captchaRef = useRef(null)

  const CANVAS_WIDTH = 320
  const CANVAS_HEIGHT = 160
  const PUZZLE_SIZE = 42
  const PUZZLE_MARGIN = 3

  const loadCaptcha = () => {
    const targetX = Math.floor(Math.random() * (CANVAS_WIDTH - PUZZLE_SIZE - 60)) + 50
    const targetY = Math.floor(Math.random() * (CANVAS_HEIGHT - PUZZLE_SIZE - 30)) + 15
    const id = Math.random().toString(36).substring(2, 15)
    const newCaptcha = { id, targetX, targetY }
    captchaRef.current = newCaptcha
    setCaptcha(newCaptcha)
    setSliderX(0)
    setStatus('idle')
    setMessage('向右拖动滑块完成拼图')
    setTimeout(() => drawCanvas(targetX, targetY), 30)
  }

  const drawPuzzlePath = (ctx, x, y, size) => {
    const r = size * 0.18
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + size / 2 - r, y)
    ctx.arc(x + size / 2, y, r, Math.PI, 0, true)
    ctx.lineTo(x + size, y)
    ctx.lineTo(x + size, y + size / 2 - r)
    ctx.arc(x + size, y + size / 2, r, Math.PI * 1.5, Math.PI * 0.5, false)
    ctx.lineTo(x + size, y + size)
    ctx.lineTo(x, y + size)
    ctx.closePath()
  }

  const drawBackground = (ctx) => {
    const gradients = [
      ['#667eea', '#764ba2'],
      ['#f093fb', '#f5576c'],
      ['#4facfe', '#00f2fe'],
      ['#43e97b', '#38f9d7'],
      ['#fa709a', '#fee140'],
      ['#30cfd0', '#330867'],
      ['#a8edea', '#fed6e3'],
      ['#ff9a9e', '#fecfef'],
      ['#89f7fe', '#66a6ff']
    ]
    const g = gradients[Math.floor(Math.random() * gradients.length)]
    const bgGrad = ctx.createLinearGradient(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
    bgGrad.addColorStop(0, g[0])
    bgGrad.addColorStop(1, g[1])
    ctx.fillStyle = bgGrad
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)'
    for (let i = 0; i < 40; i++) {
      const x = Math.random() * CANVAS_WIDTH
      const y = Math.random() * CANVAS_HEIGHT
      const r = Math.random() * 20 + 5
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)'
    ctx.lineWidth = 2
    for (let i = 0; i < 8; i++) {
      ctx.beginPath()
      ctx.moveTo(0, i * 22)
      ctx.bezierCurveTo(
        CANVAS_WIDTH * 0.3, i * 22 + 30,
        CANVAS_WIDTH * 0.6, i * 22 - 20,
        CANVAS_WIDTH, i * 22 + 10
      )
      ctx.stroke()
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const icons = ['✈', '🛫', '🛬', '✈️', '📍']
    for (let i = 0; i < 5; i++) {
      ctx.font = `${30 + Math.random() * 30}px Arial`
      ctx.fillText(
        icons[Math.floor(Math.random() * icons.length)],
        Math.random() * CANVAS_WIDTH,
        Math.random() * CANVAS_HEIGHT
      )
    }
  }

  const drawCanvas = (targetX, targetY) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')

    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

    const off = document.createElement('canvas')
    off.width = CANVAS_WIDTH
    off.height = CANVAS_HEIGHT
    const offCtx = off.getContext('2d')
    drawBackground(offCtx)

    ctx.drawImage(off, 0, 0)

    drawPuzzlePath(ctx, targetX, targetY, PUZZLE_SIZE)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)'
    ctx.lineWidth = 2
    ctx.stroke()

    const puzzleCanvas = document.createElement('canvas')
    puzzleCanvas.width = PUZZLE_SIZE + PUZZLE_MARGIN * 2
    puzzleCanvas.height = PUZZLE_SIZE + PUZZLE_MARGIN * 2
    const pctx = puzzleCanvas.getContext('2d')

    drawPuzzlePath(pctx, PUZZLE_MARGIN, PUZZLE_MARGIN, PUZZLE_SIZE)
    pctx.closePath()
    pctx.save()
    pctx.clip()
    pctx.drawImage(off, -targetX + PUZZLE_MARGIN, -targetY + PUZZLE_MARGIN)
    pctx.restore()

    drawPuzzlePath(pctx, PUZZLE_MARGIN, PUZZLE_MARGIN, PUZZLE_SIZE)
    pctx.strokeStyle = 'rgba(255, 255, 255, 0.95)'
    pctx.lineWidth = 2
    pctx.stroke()

    const dataUrl = puzzleCanvas.toDataURL('image/png')
    setPuzzleImgSrc(dataUrl)
    if (puzzleImgRef.current) {
      puzzleImgRef.current.src = dataUrl
    }
  }

  useEffect(() => {
    loadCaptcha()
  }, [])

  const handleMouseDown = (e) => {
    if (status === 'success' || !captcha) return
    setDragging(true)
    startXRef.current = e.clientX || e.touches?.[0]?.clientX || 0
    containerWidthRef.current = containerRef.current?.offsetWidth || CANVAS_WIDTH
    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
    document.addEventListener('touchmove', handleMouseMove, { passive: false })
    document.addEventListener('touchend', handleMouseUp)
  }

  const handleMouseMove = (e) => {
    if (!dragging) return
    if (e.preventDefault) e.preventDefault()
    const clientX = e.clientX || e.touches?.[0]?.clientX || 0
    let diff = clientX - startXRef.current
    const maxX = containerWidthRef.current - 42
    if (diff < 0) diff = 0
    if (diff > maxX) diff = maxX
    setSliderX(diff)
  }

  const handleMouseUp = () => {
    if (!dragging) return
    setDragging(false)
    document.removeEventListener('mousemove', handleMouseMove)
    document.removeEventListener('mouseup', handleMouseUp)
    document.removeEventListener('touchmove', handleMouseMove)
    document.removeEventListener('touchend', handleMouseUp)
    if (sliderX > 5 && captchaRef.current) verifyCaptcha()
  }

  const verifyCaptcha = () => {
    const cur = captchaRef.current
    if (!cur) return
    setStatus('verifying')
    setMessage('验证中...')
    const scale = CANVAS_WIDTH / (containerWidthRef.current || CANVAS_WIDTH)
    const userX = sliderX * scale
    const tolerance = PUZZLE_SIZE * 0.15
    const diff = Math.abs(userX - cur.targetX)

    setTimeout(() => {
      if (diff <= tolerance) {
        setStatus('success')
        setMessage('验证成功')
        if (onSuccess) onSuccess(cur.id)
      } else {
        setStatus('fail')
        setMessage('验证失败，请重试')
        if (onFailure) onFailure('位置不正确')
        setTimeout(() => loadCaptcha(), 1500)
      }
    }, 300)
  }

  if (!captcha) {
    return (
      <div className="swipe-captcha loading">
        <span>加载验证中...</span>
      </div>
    )
  }

  const puzzleTopPct = captcha ? (captcha.targetY / CANVAS_HEIGHT) * 100 : 0
  const maxSliderPx = containerWidthRef.current || CANVAS_WIDTH

  return (
    <div className="swipe-captcha" ref={containerRef}>
      <div className="captcha-canvas-wrap">
        <canvas
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          className={`captcha-canvas ${status}`}
        />
        <div
          className="puzzle-piece"
          style={{
            transform: `translateX(${sliderX}px)`,
            top: `${puzzleTopPct}%`
          }}
        >
          <img ref={puzzleImgRef} className="puzzle-piece-img" alt="拼图" src={puzzleImgSrc || undefined} />
        </div>
        {status === 'success' && (
          <div className="captcha-overlay success">
            <Check size={28} />
            <span>验证成功</span>
          </div>
        )}
        {status === 'fail' && (
          <div className="captcha-overlay fail">
            <X size={28} />
            <span>验证失败</span>
          </div>
        )}
      </div>

      <div className={`captcha-slider ${status}`}>
        <div
          className="slider-track"
          style={{ width: `${(sliderX / maxSliderPx) * 100}%` }}
        />
        <div className="slider-hint">
          {status === 'success' ? '✓ 验证成功' : message}
        </div>
        <div
          className={`slider-button ${dragging ? 'dragging' : ''}`}
          style={{ left: `${sliderX}px` }}
          onMouseDown={handleMouseDown}
          onTouchStart={handleMouseDown}
        >
          {status === 'success' ? <Check size={18} /> :
            status === 'fail' ? <X size={18} /> :
            <span className="slider-arrow">»</span>
          }
        </div>
        <button
          className="captcha-refresh"
          onClick={(e) => { e.stopPropagation(); loadCaptcha() }}
          title="刷新验证"
        >
          <RotateCcw size={14} />
        </button>
      </div>
    </div>
  )
}

export default SwipeCaptcha
