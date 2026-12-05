import { useState, useRef, useEffect, useCallback } from 'react'
import { Move, RotateCw, Maximize, Droplet, Type, Palette, RotateCcw, Check, X, ZoomIn, ZoomOut, Shapes } from 'lucide-react'
import './WatermarkEditor.css'

function WatermarkEditor({ imageUrl, initialConfig, onSave, onCancel, darkMode }) {
  // fontSize = 图片宽度的百分比（如 5 表示图宽的 5%）
  const defaultConfig = {
    text: 'TransPhotos',
    fontSize: 5,
    opacity: 0.5,
    rotation: -30,
    color: '#ffffff',
    x: 50,
    y: 50,
    shadow: true,
    shadowOpacity: 0.5,
    shadowSize: 2
  }

  // 兼容旧格式
  const normalizeConfig = (cfg) => {
    if (!cfg) return { ...defaultConfig }
    const normalized = { ...defaultConfig, ...cfg }
    if (normalized.fontSize > 15) {
      normalized.fontSize = Math.round((normalized.fontSize / 1000) * 1000) / 10
    }
    return normalized
  }

  const [config, setConfig] = useState(normalizeConfig(initialConfig))
  const [dragging, setDragging] = useState(false)
  const [imageLoaded, setImageLoaded] = useState(false)
  // 图片在页面上的实际渲染尺寸和位置（用于对齐水印）
  const [renderedRect, setRenderedRect] = useState({ left: 0, top: 0, width: 0, height: 0 })
  const [zoom, setZoom] = useState(1)
  const containerRef = useRef(null)
  const imageRef = useRef(null)

  const updateConfig = (key, value) => {
    setConfig(prev => ({ ...prev, [key]: value }))
  }

  // 实时获取图片在容器中的实际渲染位置（用于水印精确对齐）
  const updateRenderedRect = useCallback(() => {
    if (imageRef.current && containerRef.current) {
      const rect = imageRef.current.getBoundingClientRect()
      const containerRect = containerRef.current.getBoundingClientRect()
      setRenderedRect({
        left: rect.left - containerRect.left,
        top: rect.top - containerRect.top,
        width: rect.width,
        height: rect.height
      })
    }
  }, [])

  // 拖拽：统一使用 Pointer 事件，同时支持鼠标与移动端触摸
  const handlePointerDown = (e) => {
    e.preventDefault()
    setDragging(true)
  }

  const handlePointerMove = useCallback((e) => {
    if (!dragging || !renderedRect.width) return
    if (e.cancelable) e.preventDefault()
    const containerBox = containerRef.current.getBoundingClientRect()
    const x = ((e.clientX - containerBox.left - renderedRect.left) / renderedRect.width) * 100
    const y = ((e.clientY - containerBox.top - renderedRect.top) / renderedRect.height) * 100
    setConfig(prev => ({
      ...prev,
      x: Math.max(2, Math.min(98, x)),
      y: Math.max(2, Math.min(98, y))
    }))
  }, [dragging, renderedRect])

  const handlePointerUp = () => {
    setDragging(false)
  }

  useEffect(() => {
    if (!dragging) return
    window.addEventListener('pointermove', handlePointerMove, { passive: false })
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerUp)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerUp)
    }
  }, [dragging, handlePointerMove])

  // 图片加载完成
  const handleImageLoad = (e) => {
    setImageLoaded(true)
    setTimeout(updateRenderedRect, 0)
  }

  // 监听容器尺寸变化
  useEffect(() => {
    if (!imageLoaded) return
    updateRenderedRect()
    const ro = new ResizeObserver(updateRenderedRect)
    if (containerRef.current) ro.observe(containerRef.current)
    window.addEventListener('resize', updateRenderedRect)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', updateRenderedRect)
    }
  }, [imageLoaded, updateRenderedRect, zoom])

  // === 核心：按图片宽度百分比计算实际像素字号 ===
  // 前端显示字号 = 图片显示宽度 × fontSize%
  // 后端实际字号 = 图片真实宽度 × fontSize%
  // 两者比例相同，因此视觉效果一致
  const displayFontSize = renderedRect.width
    ? Math.round(renderedRect.width * (config.fontSize / 100))
    : 0

  // 阴影计算（与后端 SVG filter 一致）
  // shadowOffset = 字号 × shadowSize × 3%
  // shadowBlur = 字号 × shadowSize × 4%
  const shadowEnabled = config.shadow && config.shadowSize > 0 && config.shadowOpacity > 0
  const shadowOffsetPx = shadowEnabled
    ? Math.max(1, Math.round(displayFontSize * config.shadowSize * 0.03))
    : 0
  const shadowBlurPx = shadowEnabled
    ? Math.max(1, Math.round(displayFontSize * config.shadowSize * 0.04))
    : 0
  const shadowAlpha = config.shadow ? Math.max(0, Math.min(1, config.shadowOpacity)) : 0

  // CSS text-shadow: offset offset blur rgba(0,0,0,shadowOpacity)
  // 与后端 SVG feGaussianBlur + feOffset 效果一致
  const textShadowStyle = shadowEnabled
    ? `${shadowOffsetPx}px ${shadowOffsetPx}px ${shadowBlurPx}px rgba(0,0,0,${shadowAlpha})`
    : 'none'

  const handleReset = () => {
    setConfig({ ...defaultConfig })
  }

  const presets = [
    { name: '左上', x: 15, y: 15 },
    { name: '右上', x: 85, y: 15 },
    { name: '居中', x: 50, y: 50 },
    { name: '左下', x: 15, y: 85 },
    { name: '右下', x: 85, y: 85 }
  ]

  return (
    <div className={`watermark-editor ${darkMode ? 'dark' : 'light'}`}>
      {/* 图片预览区域 */}
      <div className="watermark-preview" ref={containerRef}>
        {!imageLoaded && (
          <div className="watermark-loading">
            <div className="loading-spinner"></div>
            <span>加载图片中...</span>
          </div>
        )}
        <img
          ref={imageRef}
          src={imageUrl}
          alt="待审核照片"
          className={`preview-image ${imageLoaded ? 'loaded' : ''}`}
          onLoad={handleImageLoad}
          style={{ transform: `scale(${zoom})` }}
        />

        {/* 水印覆盖层：精确定位到图片的 (x%, y%) 坐标 */}
        {imageLoaded && renderedRect.width > 0 && (
          <div
            className={`watermark-overlay ${dragging ? 'dragging' : ''}`}
            style={{
              left: `${renderedRect.left + (renderedRect.width * config.x / 100)}px`,
              top: `${renderedRect.top + (renderedRect.height * config.y / 100)}px`,
              fontSize: `${Math.max(8, displayFontSize)}px`,
              opacity: config.opacity,
              transform: `translate(-50%, -50%) rotate(${config.rotation}deg)`,
              color: config.color,
              textShadow: textShadowStyle,
              WebkitTextStroke: '0',  // 移除之前的描边
              touchAction: 'none',
              cursor: dragging ? 'grabbing' : 'grab',
              userSelect: 'none'
            }}
            onPointerDown={handlePointerDown}
          >
            {config.text}
          </div>
        )}

        {/* 缩放控制 */}
        {imageLoaded && (
          <div className="zoom-controls">
            <button onClick={() => setZoom(z => Math.max(0.3, z - 0.1))}><ZoomOut size={16} /></button>
            <span className="zoom-value">{Math.round(zoom * 100)}%</span>
            <button onClick={() => setZoom(z => Math.min(2, z + 0.1))}><ZoomIn size={16} /></button>
          </div>
        )}
      </div>

      {/* 控制面板 */}
      <div className="watermark-controls">
        <div className="controls-header">
          <h3><Type size={18} /> 水印设置</h3>
        </div>

        {/* 水印文本 */}
        <div className="control-group">
          <label><Type size={14} /> 水印文本</label>
          <input
            type="text"
            value={config.text}
            onChange={(e) => updateConfig('text', e.target.value)}
            placeholder="输入水印文字"
            className="control-input"
          />
        </div>

        {/* 字体大小 */}
        <div className="control-group">
          <label><Maximize size={14} /> 字号（占图宽） <span className="value">{config.fontSize}% ≈ {Math.max(8, displayFontSize)}px</span></label>
          <input
            type="range"
            min="1"
            max="15"
            step="0.5"
            value={config.fontSize}
            onChange={(e) => updateConfig('fontSize', parseFloat(e.target.value))}
            className="control-slider"
          />
        </div>

        {/* 透明度 */}
        <div className="control-group">
          <label><Droplet size={14} /> 不透明度 <span className="value">{Math.round(config.opacity * 100)}%</span></label>
          <input
            type="range"
            min="5"
            max="100"
            value={config.opacity * 100}
            onChange={(e) => updateConfig('opacity', parseInt(e.target.value) / 100)}
            className="control-slider"
          />
        </div>

        {/* 旋转角度 */}
        <div className="control-group">
          <label><RotateCw size={14} /> 旋转角度 <span className="value">{config.rotation}°</span></label>
          <input
            type="range"
            min="-90"
            max="90"
            value={config.rotation}
            onChange={(e) => updateConfig('rotation', parseInt(e.target.value))}
            className="control-slider"
          />
        </div>

        {/* 颜色 */}
        <div className="control-group">
          <label><Palette size={14} /> 颜色</label>
          <div className="color-picker-wrapper">
            <input
              type="color"
              value={config.color}
              onChange={(e) => updateConfig('color', e.target.value)}
              className="color-picker"
            />
            <input
              type="text"
              value={config.color}
              onChange={(e) => updateConfig('color', e.target.value)}
              className="color-text-input"
            />
            <div className="preset-colors">
              {['#ffffff', '#000000', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff'].map(c => (
                <button
                  key={c}
                  className="preset-color-btn"
                  style={{ background: c, border: config.color === c ? '2px solid #667eea' : '1px solid rgba(0,0,0,0.1)' }}
                  onClick={() => updateConfig('color', c)}
                />
              ))}
            </div>
          </div>
        </div>

        {/* 阴影设置（新增） */}
        <div className="control-group shadow-section">
          <label>
            <Shapes size={14} /> 阴影
            <span className="toggle-switch">
              <input
                type="checkbox"
                checked={config.shadow}
                onChange={(e) => updateConfig('shadow', e.target.checked)}
              />
              <span className="toggle-slider"></span>
            </span>
          </label>
          {config.shadow && (
            <>
              <div className="sub-control">
                <label className="sub-label">阴影强度 <span className="value">{Math.round(config.shadowOpacity * 100)}%</span></label>
                <input
                  type="range"
                  min="5"
                  max="90"
                  value={config.shadowOpacity * 100}
                  onChange={(e) => updateConfig('shadowOpacity', parseInt(e.target.value) / 100)}
                  className="control-slider"
                />
              </div>
              <div className="sub-control">
                <label className="sub-label">阴影大小 <span className="value">{config.shadowSize}</span></label>
                <input
                  type="range"
                  min="1"
                  max="5"
                  step="0.5"
                  value={config.shadowSize}
                  onChange={(e) => updateConfig('shadowSize', parseFloat(e.target.value))}
                  className="control-slider"
                />
              </div>
            </>
          )}
        </div>

        {/* 位置预设 */}
        <div className="control-group">
          <label><Move size={14} /> 快捷位置</label>
          <div className="position-presets">
            {presets.map((p) => (
              <button
                key={p.name}
                className={`position-preset ${Math.abs(config.x - p.x) < 1 && Math.abs(config.y - p.y) < 1 ? 'active' : ''}`}
                onClick={() => { updateConfig('x', p.x); updateConfig('y', p.y) }}
              >
                {p.name}
              </button>
            ))}
          </div>
          <p className="hint">或直接在图片上拖拽水印调整位置</p>
        </div>

        {/* 操作按钮 */}
        <div className="control-actions">
          <button className="btn btn-secondary" onClick={handleReset}>
            <RotateCcw size={16} /> 重置
          </button>
          <div className="action-right">
            {onCancel && (
              <button className="btn btn-outline" onClick={onCancel}>
                <X size={16} /> 取消
              </button>
            )}
            <button className="btn btn-primary" onClick={() => onSave && onSave(config)}>
              <Check size={16} /> 应用水印并通过
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default WatermarkEditor
