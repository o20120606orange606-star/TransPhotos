import { useRef, useState, useEffect } from 'react'
import { X, Eraser, Pencil, RotateCcw, Check, Square } from 'lucide-react'

function BlurTool({ imageSrc, onClose, onApply, darkMode }) {
  const canvasRef = useRef(null)
  const [isDrawing, setIsDrawing] = useState(false)
  const [mode, setMode] = useState('blur')
  const [brushSize, setBrushSize] = useState(40)
  const [imgLoaded, setImgLoaded] = useState(false)
  const imgRef = useRef(null)
  const [canvasSize, setCanvasSize] = useState({ w: 800, h: 600 })
  const [startPos, setStartPos] = useState(null)
  const originalCanvasRef = useRef(null)

  useEffect(() => {
    if (!imageSrc) return
    const img = new Image()
    img.onload = () => {
      imgRef.current = img
      const maxW = 900
      const ratio = img.width > maxW ? maxW / img.width : 1
      const w = Math.round(img.width * ratio)
      const h = Math.round(img.height * ratio)
      setCanvasSize({ w, h })
      setImgLoaded(true)
    }
    img.src = imageSrc
  }, [imageSrc])

  useEffect(() => {
    if (!imgLoaded || !imgRef.current || !canvasRef.current) return
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    ctx.drawImage(imgRef.current, 0, 0, canvasSize.w, canvasSize.h)
    const orig = document.createElement('canvas')
    orig.width = canvasSize.w
    orig.height = canvasSize.h
    const octx = orig.getContext('2d')
    octx.drawImage(imgRef.current, 0, 0, canvasSize.w, canvasSize.h)
    originalCanvasRef.current = orig
  }, [imgLoaded, canvasSize])

  const getPos = (e) => {
    const rect = canvasRef.current.getBoundingClientRect()
    const clientX = e.touches ? e.touches[0].clientX : e.clientX
    const clientY = e.touches ? e.touches[0].clientY : e.clientY
    return {
      x: (clientX - rect.left) * (canvasSize.w / rect.width),
      y: (clientY - rect.top) * (canvasSize.h / rect.height)
    }
  }

  const applyBlurAt = (x, y) => {
    const ctx = canvasRef.current.getContext('2d')
    const size = brushSize
    const half = size / 2
    const sx = Math.max(0, Math.round(x - half))
    const sy = Math.max(0, Math.round(y - half))
    const sw = Math.min(size, canvasSize.w - sx)
    const sh = Math.min(size, canvasSize.h - sy)
    if (sw <= 0 || sh <= 0) return
    try {
      const factor = mode === 'blur' ? 8 : 12
      const small = document.createElement('canvas')
      small.width = Math.max(1, Math.round(sw / factor))
      small.height = Math.max(1, Math.round(sh / factor))
      const sctx = small.getContext('2d')
      sctx.drawImage(canvasRef.current, sx, sy, sw, sh, 0, 0, small.width, small.height)
      ctx.save()
      ctx.beginPath()
      ctx.arc(x, y, half, 0, Math.PI * 2)
      ctx.clip()
      if (mode === 'blur') {
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
      } else {
        ctx.imageSmoothingEnabled = false
      }
      ctx.drawImage(small, sx, sy, sw, sh)
      ctx.restore()
    } catch (e) {
      const ctx2 = canvasRef.current.getContext('2d')
      ctx2.save()
      ctx2.beginPath()
      ctx2.arc(x, y, half, 0, Math.PI * 2)
      ctx2.fillStyle = darkMode ? '#1f2937' : '#d1d5db'
      ctx2.fill()
      ctx2.restore()
    }
  }

  const handleMouseDown = (e) => {
    e.preventDefault()
    setIsDrawing(true)
    const pos = getPos(e)
    setStartPos(pos)
    applyBlurAt(pos.x, pos.y)
  }

  const handleMouseMove = (e) => {
    if (!isDrawing) return
    e.preventDefault()
    const pos = getPos(e)
    if (startPos) {
      const dx = pos.x - startPos.x
      const dy = pos.y - startPos.y
      const dist = Math.sqrt(dx * dx + dy * dy)
      const steps = Math.max(1, Math.floor(dist / (brushSize / 4)))
      for (let i = 0; i < steps; i++) {
        const t = i / steps
        applyBlurAt(startPos.x + dx * t, startPos.y + dy * t)
      }
    }
    setStartPos(pos)
    applyBlurAt(pos.x, pos.y)
  }

  const handleMouseUp = () => {
    setIsDrawing(false)
    setStartPos(null)
  }

  const handleReset = () => {
    if (!canvasRef.current || !originalCanvasRef.current) return
    const ctx = canvasRef.current.getContext('2d')
    ctx.drawImage(originalCanvasRef.current, 0, 0)
  }

  const handleApply = () => {
    if (!canvasRef.current) return
    canvasRef.current.toBlob((blob) => {
      if (blob) onApply(blob, canvasSize)
      else alert('图片处理失败，请重试')
    }, 'image/jpeg', 0.92)
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)',
      display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
      zIndex: 2000, overflowY: 'auto', padding: '20px'
    }}>
      <div style={{
        background: darkMode ? '#1f2937' : '#ffffff',
        color: darkMode ? '#fff' : '#111',
        borderRadius: '14px', padding: '24px', maxWidth: '1000px', width: '100%',
        boxShadow: '0 20px 60px rgba(0,0,0,0.4)'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '22px' }}>🔒 图片打码 / 虚化工具</h2>
            <p style={{ margin: '4px 0 0', fontSize: '13px', opacity: 0.75 }}>
              请在图片上涂抹需要隐藏的区域（如车牌、人脸、身份证号等）。处理后的图片将作为上传版本。
            </p>
          </div>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '24px', color: 'inherit' }}>
            <X size={24} />
          </button>
        </div>

        <div style={{
          display: 'flex', gap: '12px', flexWrap: 'wrap',
          padding: '12px', borderRadius: '10px',
          background: darkMode ? '#0f172a' : '#f8fafc',
          marginBottom: '16px', alignItems: 'center'
        }}>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={() => setMode('blur')} style={{
              padding: '8px 16px', borderRadius: '8px', cursor: 'pointer',
              border: mode === 'blur' ? '2px solid #6366f1' : '2px solid transparent',
              background: mode === 'blur' ? '#6366f1' : (darkMode ? '#1f2937' : '#fff'),
              color: mode === 'blur' ? '#fff' : 'inherit',
              display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px'
            }}><Eraser size={14} /> 高斯模糊</button>
            <button onClick={() => setMode('pixelate')} style={{
              padding: '8px 16px', borderRadius: '8px', cursor: 'pointer',
              border: mode === 'pixelate' ? '2px solid #6366f1' : '2px solid transparent',
              background: mode === 'pixelate' ? '#6366f1' : (darkMode ? '#1f2937' : '#fff'),
              color: mode === 'pixelate' ? '#fff' : 'inherit',
              display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px'
            }}><Square size={14} /> 像素化打码</button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
            <Pencil size={14} />
            <span>笔刷大小:</span>
            <input type="range" min="20" max="120" value={brushSize}
              onChange={(e) => setBrushSize(Number(e.target.value))} />
            <span style={{ minWidth: '30px', textAlign: 'right' }}>{brushSize}px</span>
          </div>
          <button onClick={handleReset} style={{
            padding: '8px 14px', borderRadius: '8px', border: '1px solid #ef4444',
            background: 'transparent', color: '#ef4444', cursor: 'pointer', fontSize: '13px', marginLeft: 'auto'
          }}><RotateCcw size={14} style={{ display: 'inline', verticalAlign: 'middle' }} /> 还原原图</button>
        </div>

        <div style={{
          background: '#000', borderRadius: '10px', padding: '4px',
          display: 'flex', justifyContent: 'center', overflow: 'hidden',
          marginBottom: '16px'
        }}>
          {imgLoaded ? (
            <canvas ref={canvasRef} width={canvasSize.w} height={canvasSize.h}
              onMouseDown={handleMouseDown} onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp} onMouseLeave={handleMouseUp}
              onTouchStart={handleMouseDown} onTouchMove={handleMouseMove}
              onTouchEnd={handleMouseUp}
              style={{
                cursor: 'crosshair', maxWidth: '100%', height: 'auto',
                display: 'block', touchAction: 'none'
              }} />
          ) : (
            <div style={{ padding: '80px', color: '#999' }}>加载图片中...</div>
          )}
        </div>

        <div style={{
          padding: '12px 16px', borderRadius: '10px',
          background: darkMode ? 'rgba(251,191,36,0.1)' : 'rgba(251,191,36,0.15)',
          border: '1px solid #fbbf24', fontSize: '13px', marginBottom: '16px'
        }}>
          💡 <strong>提示：</strong>将鼠标在车牌、人脸等隐私区域上拖动涂抹，可以按住鼠标连续涂抹。请确保所有需要保护的隐私信息都已被覆盖！
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
          <button onClick={onClose} style={{
            padding: '10px 20px', borderRadius: '8px', border: '1px solid #d1d5db',
            background: 'transparent', cursor: 'pointer', fontSize: '14px', color: 'inherit'
          }}>取消</button>
          <button onClick={handleApply} style={{
            padding: '10px 24px', borderRadius: '8px', border: 'none',
            background: 'linear-gradient(135deg,#6366f1 0%,#8b5cf6 100%)',
            color: '#fff', cursor: 'pointer', fontSize: '14px', fontWeight: 500,
            display: 'flex', alignItems: 'center', gap: '6px'
          }}><Check size={16} /> 使用处理后的图片</button>
        </div>
      </div>
    </div>
  )
}

export default BlurTool
