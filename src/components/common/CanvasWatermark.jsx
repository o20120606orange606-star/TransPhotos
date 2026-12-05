import { useState, useRef, useEffect, useCallback } from 'react'
import { Type, Maximize, RotateCw, Move, Droplet, ChevronLeft, ChevronRight, Check, HelpCircle } from 'lucide-react'
import './CanvasWatermark.css'

function CanvasWatermark({ imageSrc, initialConfig, defaultText, onBack, onNext, onSkip, darkMode }) {
  const canvasRef = useRef(null)
  const wrapRef = useRef(null)
  const [img, setImg] = useState(null)
  const [imgLoaded, setImgLoaded] = useState(false)
  const [canvasSize, setCanvasSize] = useState({ w: 0, h: 0 })
  const [dragging, setDragging] = useState(false)
  const [showHelp, setShowHelp] = useState(false)

  // 水印文本与颜色锁定（不可编辑，来自站点默认或固定）
  const lockedText = (initialConfig && initialConfig.text) || defaultText || 'TransPhotos'
  const lockedColor = (initialConfig && initialConfig.color) || '#ffffff'

  const baseConfig = (initialConfig && typeof initialConfig === 'object')
    ? { ...initialConfig }
    : { text: lockedText, fontSize: 5, opacity: 0.75, rotation: -30, color: lockedColor, x: 50, y: 50, shadow: true, shadowOpacity: 0.6, shadowSize: 3 }

  const [config, setConfig] = useState({
    fontSize: baseConfig.fontSize || 5,
    rotation: (baseConfig.rotation === undefined || baseConfig.rotation === null) ? -30 : baseConfig.rotation,
    opacity: (baseConfig.opacity === undefined || baseConfig.opacity === null) ? 0.75 : baseConfig.opacity,
    x: (baseConfig.x === undefined || baseConfig.x === null) ? 50 : baseConfig.x,
    y: (baseConfig.y === undefined || baseConfig.y === null) ? 50 : baseConfig.y,
    shadow: baseConfig.shadow !== false,
    shadowOpacity: baseConfig.shadowOpacity || 0.6,
    shadowSize: baseConfig.shadowSize || 3
  })

  const update = (key, value) => setConfig(prev => ({ ...prev, [key]: value }))

  // 加载图片
  useEffect(() => {
    const el = new Image()
    el.crossOrigin = 'anonymous'
    el.onload = () => {
      setImg(el)
      setImgLoaded(true)
    }
    el.src = imageSrc
    return () => { el.onload = null }
  }, [imageSrc])

  const fitSize = useCallback((naturalW, naturalH, boxW = 560, boxH = 420) => {
    const ratio = Math.min(boxW / naturalW, boxH / naturalH, 1)
    return { w: Math.max(120, Math.round(naturalW * ratio)), h: Math.max(90, Math.round(naturalH * ratio)) }
  }, [])

  // 图片就绪后确定画布尺寸
  useEffect(() => {
    if (!img) return
    const measure = () => {
      const cw = wrapRef.current ? wrapRef.current.clientWidth : 560
      const ch = 420
      const size = fitSize(img.naturalWidth, img.naturalHeight, cw - 16, ch - 16)
      setCanvasSize(size)
    }
    measure()
    const ro = new ResizeObserver(measure)
    if (wrapRef.current) ro.observe(wrapRef.current)
    window.addEventListener('resize', measure)
    return () => { ro.disconnect(); window.removeEventListener('resize', measure) }
  }, [img, fitSize])

  // 绘制
  useEffect(() => {
    if (!img || !canvasSize.w) return
    const cv = canvasRef.current
    if (!cv) return
    // 高分屏适配：缓冲区按 devicePixelRatio 放大，CSS 尺寸不变，避免预览被拉伸模糊
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    cv.width = Math.round(canvasSize.w * dpr)
    cv.height = Math.round(canvasSize.h * dpr)
    cv.style.width = canvasSize.w + 'px'
    cv.style.height = canvasSize.h + 'px'
    const ctx = cv.getContext('2d')
    if (!ctx) return
    ctx.scale(dpr, dpr)

    // 背景原图
    ctx.clearRect(0, 0, canvasSize.w, canvasSize.h)
    ctx.drawImage(img, 0, 0, canvasSize.w, canvasSize.h)

    const fontSize = Math.max(10, Math.round(canvasSize.w * (config.fontSize / 100)))
    const posX = (config.x / 100) * canvasSize.w
    const posY = (config.y / 100) * canvasSize.h
    ctx.save()
    ctx.font = `bold ${fontSize}px Arial, Helvetica, sans-serif`
    ctx.fillStyle = lockedColor
    ctx.globalAlpha = config.opacity
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    // 阴影（模拟后端 SVG filter）
    if (config.shadow && config.shadowOpacity > 0 && config.shadowSize > 0) {
      const offset = Math.max(1, Math.round(fontSize * config.shadowSize * 0.03))
      const blur = Math.max(1, Math.round(fontSize * config.shadowSize * 0.04))
      ctx.shadowColor = `rgba(0,0,0,${Math.min(1, config.shadowOpacity)})`
      ctx.shadowOffsetX = offset
      ctx.shadowOffsetY = offset
      ctx.shadowBlur = blur
    }

    ctx.translate(posX, posY)
    ctx.rotate((config.rotation * Math.PI) / 180)
    ctx.fillText(lockedText, 0, 0)
    ctx.restore()
  }, [img, canvasSize, config, lockedText, lockedColor])

  // 拖拽定位
  const handleMouseDown = (e) => { e.preventDefault(); setDragging(true) }
  const handleMouseMove = useCallback((e) => {
    if (!dragging || !canvasSize.w) return
    const cv = canvasRef.current
    const rect = cv.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * 100
    const y = ((e.clientY - rect.top) / rect.height) * 100
    setConfig(prev => ({
      ...prev,
      x: Math.max(3, Math.min(97, x)),
      y: Math.max(3, Math.min(97, y))
    }))
  }, [dragging, canvasSize])
  const handleMouseUp = () => setDragging(false)
  useEffect(() => {
    if (dragging) {
      window.addEventListener('mousemove', handleMouseMove)
      window.addEventListener('mouseup', handleMouseUp)
      return () => {
        window.removeEventListener('mousemove', handleMouseMove)
        window.removeEventListener('mouseup', handleMouseUp)
      }
    }
  }, [dragging, handleMouseMove])

  const presets = [
    { name: '左上', x: 15, y: 15 },
    { name: '右上', x: 85, y: 15 },
    { name: '居中', x: 50, y: 50 },
    { name: '左下', x: 15, y: 85 },
    { name: '右下', x: 85, y: 85 }
  ]

  const finalConfig = { ...config, text: lockedText, color: lockedColor }

  return (
    <div className={`cwm-editor ${darkMode ? 'dark' : 'light'}`}>
      <div className="cwm-info-banner">
        <HelpCircle size={16} />
        <span>预览效果与最终水印基本一致。水印文字与颜色固定，可调整<b>大小</b>、<b>方向</b>与<b>位置</b>。</span>
      </div>

      <div className="cwm-body">
        {/* 左侧画布 */}
        <div className="cwm-preview-wrap" ref={wrapRef}>
          {!imgLoaded && <div className="cwm-loading"><div className="cwm-spinner" /></div>}
          <div className="cwm-canvas-box" style={{ height: canvasSize.h || 0 }}>
            <canvas
              ref={canvasRef}
              className={`cwm-canvas ${dragging ? 'dragging' : ''}`}
              onMouseDown={handleMouseDown}
              onMouseUp={handleMouseUp}
              style={{ cursor: dragging ? 'grabbing' : 'grab' }}
            />
            {imgLoaded && (
              <span className="cwm-drag-hint"><Move size={13} /> 拖动水印调整位置</span>
            )}
          </div>
        </div>

        {/* 右侧控制 */}
        <div className="cwm-controls">
          <div className="cwm-text-lock">
            <span className="cwm-lock-label"><Type size={14} /> 水印文字</span>
            <span className="cwm-lock-value">{lockedText}</span>
          </div>

          <div className="cwm-control">
            <label><Maximize size={14} /> 大小（占图宽） <span className="cwm-val">{config.fontSize}%</span></label>
            <input type="range" min="1" max="15" step="0.5"
              value={config.fontSize}
              onChange={(e) => update('fontSize', parseFloat(e.target.value))} />
            <div className="cwm-mini-labels"><span>小</span><span>大</span></div>
          </div>

          <div className="cwm-control">
            <label><RotateCw size={14} /> 方向（旋转） <span className="cwm-val">{config.rotation}°</span></label>
            <input type="range" min="-90" max="90" value={config.rotation}
              onChange={(e) => update('rotation', parseInt(e.target.value))} />
            <div className="cwm-mini-labels"><span>左</span><span>右</span></div>
          </div>

          <div className="cwm-control">
            <label><Move size={14} /> 快捷位置</label>
            <div className="cwm-presets">
              {presets.map(p => (
                <button key={p.name}
                  className={'cwm-preset ' + (Math.abs(config.x - p.x) < 1 && Math.abs(config.y - p.y) < 1 ? 'active' : '')}
                  onClick={() => { update('x', p.x); update('y', p.y) }}>
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          <div className="cwm-control">
            <label><Droplet size={14} /> 不透明度 <span className="cwm-val">{Math.round(config.opacity * 100)}%</span></label>
            <input type="range" min="5" max="100" value={config.opacity * 100}
              onChange={(e) => update('opacity', parseInt(e.target.value) / 100)} />
          </div>
        </div>
      </div>

      <div className="cwm-actions">
        {onSkip && (
          <button type="button" className="cwm-btn cwm-btn-ghost" onClick={onSkip}>
            <HelpCircle size={16} /> 交给管理员处理
          </button>
        )}
        <div className="cwm-actions-right">
          <button type="button" className="cwm-btn cwm-btn-ghost" onClick={onBack}>
            <ChevronLeft size={16} /> 上一步
          </button>
          <button type="button" className="cwm-btn cwm-btn-primary" onClick={() => onNext && onNext(finalConfig)}>
            {onSkip ? <>下一步 <ChevronRight size={16} /></> : <><Check size={16} /> 使用此水印</>}
          </button>
        </div>
      </div>
    </div>
  )
}

export default CanvasWatermark