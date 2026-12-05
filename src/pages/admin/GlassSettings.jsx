import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Loader2, AlertCircle, Palette, RotateCcw, Save, Download } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'

const DEFAULT_CONFIG = {
  bgColor: '#e6ebff',
  accent1: '#6366f1', accent1Opacity: 0.60,
  accent2: '#a855f7', accent2Opacity: 0.52,
  accent3: '#ec4899', accent3Opacity: 0.48,
  accent4: '#0ea5e9', accent4Opacity: 0.52,
  accent5: '#fb923c', accent5Opacity: 0.30,
  accent6: '#2dd4bf', accent6Opacity: 0.32,
  cardOpacity: 0.38,
  secondaryOpacity: 0.24,
  surfaceOpacity: 0.36,
  borderOpacity: 0.30,
  blur: 28,
  saturate: 1.9,
  radius: 20,
  shadow: 0.10
}

// 把配置转换为 --glass-* CSS 变量（与服务端 buildGlassCssVars 逻辑一致）
const hexToRgba = (hex, alpha) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim())
  if (!m) return `rgba(255, 255, 255, ${alpha})`
  const n = parseInt(m[1], 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}
const clamp01 = v => Math.min(1, Math.max(0, Number(v) || 0))
const buildGlassCssVars = (g) => ({
  '--glass-bg-color': g.bgColor,
  '--glass-accent-1': hexToRgba(g.accent1, clamp01(g.accent1Opacity)),
  '--glass-accent-2': hexToRgba(g.accent2, clamp01(g.accent2Opacity)),
  '--glass-accent-3': hexToRgba(g.accent3, clamp01(g.accent3Opacity)),
  '--glass-accent-4': hexToRgba(g.accent4, clamp01(g.accent4Opacity)),
  '--glass-accent-5': hexToRgba(g.accent5, clamp01(g.accent5Opacity)),
  '--glass-accent-6': hexToRgba(g.accent6, clamp01(g.accent6Opacity)),
  '--glass-card-bg': `rgba(255, 255, 255, ${clamp01(g.cardOpacity)})`,
  '--glass-secondary-bg': `rgba(255, 255, 255, ${clamp01(g.secondaryOpacity)})`,
  '--glass-surface-fill': `linear-gradient(165deg, rgba(255, 255, 255, ${clamp01(g.surfaceOpacity)}) 0%, rgba(255, 255, 255, ${clamp01(g.surfaceOpacity) * 0.47}) 45%, rgba(255, 255, 255, ${clamp01(g.surfaceOpacity) * 0.19}) 100%)`,
  '--glass-border-fill': `linear-gradient(165deg, rgba(255, 255, 255, 0.95) 0%, rgba(255, 255, 255, ${clamp01(g.borderOpacity)}) 40%, rgba(255, 255, 255, ${clamp01(g.borderOpacity) * 1.83}) 100%)`,
  '--glass-blur': `${Number(g.blur) || 28}px`,
  '--glass-saturate': String(Number(g.saturate) || 1.9),
  '--glass-radius': `${Number(g.radius) || 20}px`,
  '--glass-shadow': String(clamp01(g.shadow))
})

// 把接口失败信息转成可读的诊断文案（含 HTTP 状态码与响应片段，便于定位）
const describeLoadError = (status, data, raw) => {
  if (data?.error) return `配置加载失败：${data.error}`
  if (data?.message) return `配置加载失败：${data.message}`
  const snippet = String(raw || '').replace(/\s+/g, ' ').slice(0, 90)
  return `配置加载失败：接口返回异常（HTTP ${status}）${snippet ? ' · ' + snippet : ''}`
}

const ACCENTS = [
  { color: 'accent1', opacity: 'accent1Opacity', label: '光晕 1（左上 · 靛蓝）' },
  { color: 'accent2', opacity: 'accent2Opacity', label: '光晕 2（右上 · 紫色）' },
  { color: 'accent3', opacity: 'accent3Opacity', label: '光晕 3（右下 · 粉红）' },
  { color: 'accent4', opacity: 'accent4Opacity', label: '光晕 4（左下 · 天蓝）' },
  { color: 'accent5', opacity: 'accent5Opacity', label: '光晕 5（中部 · 橙色）' },
  { color: 'accent6', opacity: 'accent6Opacity', label: '光晕 6（顶部 · 青色）' }
]

// 导出背景图可选比例（尺寸按长边约 2400-2560 输出）
const BG_RATIOS = [
  { key: '16:9', label: '16:9 横屏', width: 2560, height: 1440 },
  { key: '9:16', label: '9:16 竖屏', width: 1440, height: 2560 },
  { key: '4:3', label: '4:3 横屏', width: 2400, height: 1800 },
  { key: '3:4', label: '3:4 竖屏', width: 1800, height: 2400 },
  { key: '1:1', label: '1:1 方形', width: 2000, height: 2000 },
  { key: '3:2', label: '3:2 摄影', width: 2400, height: 1600 }
]

// 与线上背景一致的光晕层：位置为视口百分比，半径为 1600×900 参考尺寸下的像素
const BG_LAYERS = [
  { color: 'accent1', opacity: 'accent1Opacity', x: 0.08, y: 0.10, rx: 900, ry: 700, stop: 0.65 },
  { color: 'accent2', opacity: 'accent2Opacity', x: 0.94, y: 0.04, rx: 820, ry: 620, stop: 0.62 },
  { color: 'accent3', opacity: 'accent3Opacity', x: 0.86, y: 0.94, rx: 900, ry: 720, stop: 0.65 },
  { color: 'accent4', opacity: 'accent4Opacity', x: 0.04, y: 0.92, rx: 820, ry: 660, stop: 0.62 },
  { color: 'accent5', opacity: 'accent5Opacity', x: 0.50, y: 0.46, rx: 720, ry: 560, stop: 0.68 },
  { color: 'accent6', opacity: 'accent6Opacity', x: 0.70, y: 0.26, rx: 620, ry: 520, stop: 0.62 }
]

function GlassSettings({ darkMode }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const token = localStorage.getItem('transphotos_token')
  const [config, setConfig] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [readonlyNotice, setReadonlyNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [messageType, setMessageType] = useState('success')
  const [ratioKey, setRatioKey] = useState('16:9')
  const previewRef = useRef(null)
  const bodyVarsRef = useRef(null)

  const subText = darkMode ? '#9ca3af' : '#6b7280'
  const border = darkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)'
  const isSuperAdmin = user?.role === 'superadmin'

  // 非超级管理员重定向
  useEffect(() => {
    if (user && !isSuperAdmin) navigate('/admin')
  }, [user, isSuperAdmin, navigate])

  // 加载当前配置：优先管理员接口；失败/超时则回退到公开接口只读展示，绝不无限转圈
  useEffect(() => {
    let cancelled = false
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 12000)

    // 公开接口兜底（无需鉴权，任何访客都能拿到当前配置）
    const loadPublicFallback = async () => {
      try {
        const r = await fetch('/api/glass-config')
        const t = await r.text()
        const d = JSON.parse(t)
        if (d && d.success && d.config) return d.config
      } catch { /* 忽略 */ }
      return null
    }

    const applyReadonlyFallback = async (notice) => {
      const pub = await loadPublicFallback()
      if (cancelled) return false
      if (pub) {
        setConfig({ ...DEFAULT_CONFIG, ...pub })
        setReadonlyNotice(notice)
        return true
      }
      return false
    }

    const load = async () => {
      try {
        const res = await fetch('/api/admin/glass-config', {
          headers: { Authorization: `Bearer ${token}` },
          signal: ctrl.signal
        })
        const raw = await res.text()
        let data = null
        try { data = JSON.parse(raw) } catch { /* 非 JSON */ }
        if (cancelled) return
        if (data && data.success && data.config) {
          setConfig({ ...DEFAULT_CONFIG, ...data.config })
        } else {
          const ok = await applyReadonlyFallback('管理员接口暂不可用，当前以只读模式展示（仍可调整预览，保存可能失败）')
          if (!ok && !cancelled) setLoadError(describeLoadError(res.status, data, raw))
        }
      } catch (e) {
        if (cancelled) return
        const ok = await applyReadonlyFallback('管理员接口请求超时或网络异常，当前以只读模式展示')
        if (!ok && !cancelled) {
          setLoadError(e.name === 'AbortError'
            ? '请求超时：服务器未在 12 秒内响应，请确认后端服务已启动'
            : `网络异常：${e.message || '无法连接服务器'}`)
        }
      } finally {
        clearTimeout(timer)
        if (!cancelled) setLoading(false)
      }
    }
    load()

    return () => { cancelled = true; clearTimeout(timer); ctrl.abort() }
  }, [token])

  // 记录进入页面前的 body 变量，离开时还原
  useEffect(() => {
    const body = document.body
    const names = ['--glass-bg-color', '--glass-accent-1', '--glass-accent-2', '--glass-accent-3', '--glass-accent-4', '--glass-accent-5', '--glass-accent-6', '--glass-card-bg', '--glass-secondary-bg', '--glass-surface-fill', '--glass-border-fill', '--glass-blur', '--glass-saturate', '--glass-radius', '--glass-shadow']
    bodyVarsRef.current = {}
    names.forEach(n => { bodyVarsRef.current[n] = body.style.getPropertyValue(n) })
    return () => {
      names.forEach(n => body.style.setProperty(n, bodyVarsRef.current[n]))
    }
  }, [])

  // 实时预览：把当前配置同步到 body（模拟玻璃效果）+ 预览容器
  useEffect(() => {
    if (!config) return
    const vars = buildGlassCssVars(config)
    const body = document.body
    if (document.body.classList.contains('glass')) {
      Object.entries(vars).forEach(([k, v]) => body.style.setProperty(k, v))
    }
    if (previewRef.current) {
      Object.entries(vars).forEach(([k, v]) => previewRef.current.style.setProperty(k, v))
    }
  }, [config])

  const update = (key, value) => setConfig(c => ({ ...c, [key]: value }))

  const handleSave = async () => {
    setSaving(true)
    setMessage('')
    try {
      const res = await fetch('/api/admin/glass-config', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(config)
      })
      const raw = await res.text()
      let data = null
      try { data = JSON.parse(raw) } catch { /* 非 JSON */ }
      if (data && data.success) {
        setConfig({ ...DEFAULT_CONFIG, ...data.config })
        setMessage('液态玻璃参数已保存，全站生效！')
        setMessageType('success')
      } else {
        setMessage(describeLoadError(res.status, data, raw).replace('配置加载失败', '保存失败'))
        setMessageType('error')
      }
    } catch (e) {
      setMessage('网络错误，请重试：' + (e.message || '无法连接服务器'))
      setMessageType('error')
    }
    setSaving(false)
    setTimeout(() => setMessage(''), 4000)
  }

  const handleReset = () => setConfig({ ...DEFAULT_CONFIG })

  // 按当前参数把背景光晕绘制到画布并导出 PNG
  const handleDownloadBackground = () => {
    const ratio = BG_RATIOS.find(r => r.key === ratioKey) || BG_RATIOS[0]
    const { width, height } = ratio
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      setMessage('当前浏览器不支持导出图片')
      setMessageType('error')
      return
    }

    ctx.fillStyle = config.bgColor || DEFAULT_CONFIG.bgColor
    ctx.fillRect(0, 0, width, height)

    // 以 1600×900 为参考等比放大光晕，保持与全站背景相似的观感
    const scale = Math.sqrt((width * height) / (1600 * 900))
    BG_LAYERS.forEach(layer => {
      const rx = layer.rx * scale
      const ry = layer.ry * scale
      ctx.save()
      ctx.translate(layer.x * width, layer.y * height)
      ctx.scale(rx, ry)
      const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
      gradient.addColorStop(0, hexToRgba(config[layer.color], clamp01(config[layer.opacity])))
      gradient.addColorStop(layer.stop, hexToRgba(config[layer.color], 0))
      ctx.fillStyle = gradient
      ctx.fillRect(-1, -1, 2, 2)
      ctx.restore()
    })

    canvas.toBlob(blob => {
      if (!blob) {
        setMessage('导出失败，请重试')
        setMessageType('error')
        return
      }
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `transphotos-glass-${ratio.key.replace(':', 'x')}.png`
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 3000)
      setMessage(`已导出 ${ratio.label} 背景图（${width}×${height}）`)
      setMessageType('success')
      setTimeout(() => setMessage(''), 4000)
    }, 'image/png')
  }

  if (loading) {
    return (
      <div style={{ padding: '40px 20px', maxWidth: '1200px', margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'center', padding: '60px' }}>
          <Loader2 size={32} style={{ animation: 'spin 1s linear infinite', color: '#667eea' }} />
        </div>
      </div>
    )
  }

  if (!config) {
    return (
      <div style={{ padding: '60px 20px', maxWidth: '600px', margin: '0 auto', textAlign: 'center' }}>
        <AlertCircle size={40} style={{ color: '#ef4444', marginBottom: 16 }} />
        <h1 style={{ fontSize: 20, margin: '0 0 10px' }}>液态玻璃调参加载失败</h1>
        <p style={{ color: subText, margin: '0 0 20px', fontSize: 14 }}>{loadError || '配置加载失败'}</p>
        <button onClick={() => { setLoading(true); setLoadError(''); window.location.reload() }}
          style={{ padding: '10px 24px', borderRadius: 12, border: 'none', background: 'linear-gradient(135deg, #667eea, #764ba2)', color: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
          重新加载
        </button>
      </div>
    )
  }

  const sectionStyle = {
    background: darkMode ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.6)',
    border: `1px solid ${border}`,
    borderRadius: '16px',
    padding: '20px 24px',
    marginBottom: '16px'
  }
  const labelStyle = { fontSize: 13, fontWeight: 600, margin: '0 0 10px', color: darkMode ? '#e5e7eb' : '#374151' }

  const colorRow = (field, label) => (
    <div key={field.color} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '8px 0' }}>
      <span style={{ fontSize: 13, color: darkMode ? '#d1d5db' : '#4b5563' }}>{label}</span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <input
          type="range" min="0" max="1" step="0.01"
          value={config[field.opacity]}
          onChange={e => update(field.opacity, parseFloat(e.target.value))}
          style={{ width: 120, accentColor: '#667eea' }}
        />
        <span style={{ fontSize: 12, color: subText, width: 34, textAlign: 'right' }}>{config[field.opacity].toFixed(2)}</span>
        <input
          type="color"
          value={config[field.color]}
          onChange={e => update(field.color, e.target.value)}
          style={{ width: 38, height: 30, padding: 0, border: `1px solid ${border}`, borderRadius: 6, cursor: 'pointer', background: 'none' }}
        />
      </div>
    </div>
  )

  const sliderRow = (key, label, min, max, step, unit = '') => (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '8px 0' }}>
      <span style={{ fontSize: 13, color: darkMode ? '#d1d5db' : '#4b5563' }}>{label}</span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <input
          type="range" min={min} max={max} step={step}
          value={config[key]}
          onChange={e => update(key, parseFloat(e.target.value))}
          style={{ width: 160, accentColor: '#667eea' }}
        />
        <span style={{ fontSize: 12, color: subText, width: 56, textAlign: 'right' }}>{config[key]}{unit}</span>
      </div>
    </div>
  )

  return (
    <div style={{ padding: '30px 20px', maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 28, margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: 10 }}>
            <Palette size={28} style={{ color: '#667eea' }} /> 液态玻璃调参
          </h1>
          <p style={{ color: subText, margin: 0 }}>调整全站液态玻璃主题的背景光晕、玻璃白度、模糊强度等参数，保存后对所有访客生效</p>
        </div>
        <button onClick={() => navigate('/admin')} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 16px', borderRadius: 12, border: `1px solid ${border}`, background: darkMode ? 'rgba(255,255,255,0.06)' : '#fff', color: darkMode ? '#e5e7eb' : '#374151', fontSize: 14 }}>
          <ArrowLeft size={16} /> 返回后台
        </button>
      </div>

      {readonlyNotice && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8, padding: '12px 16px', borderRadius: 12, marginBottom: 16,
          background: 'rgba(245,158,11,0.12)', color: '#b45309', fontSize: 14
        }}>
          <AlertCircle size={16} /> {readonlyNotice}
        </div>
      )}

      {message && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8, padding: '12px 16px', borderRadius: 12, marginBottom: 16,
          background: messageType === 'success' ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.12)',
          color: messageType === 'success' ? '#059669' : '#dc2626', fontSize: 14
        }}>
          {messageType === 'success' ? <Save size={16} /> : <AlertCircle size={16} />} {message}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16, alignItems: 'start' }}>
        {/* 左列：参数控件 */}
        <div>
          <div style={sectionStyle}>
            <h3 style={labelStyle}><Palette size={14} style={{ verticalAlign: '-2px' }} /> 背景底色与光晕</h3>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '8px 0' }}>
              <span style={{ fontSize: 13, color: darkMode ? '#d1d5db' : '#4b5563' }}>背景底色</span>
              <input type="color" value={config.bgColor} onChange={e => update('bgColor', e.target.value)}
                style={{ width: 38, height: 30, padding: 0, border: `1px solid ${border}`, borderRadius: 6, cursor: 'pointer', background: 'none' }} />
            </div>
            {ACCENTS.map(f => colorRow(f, f.label))}
          </div>

          <div style={sectionStyle}>
            <h3 style={labelStyle}>玻璃表面质感</h3>
            {sliderRow('surfaceOpacity', '玻璃白度（表面）', 0, 0.9, 0.01)}
            {sliderRow('borderOpacity', '玻璃白度（描边）', 0, 0.9, 0.01)}
            {sliderRow('cardOpacity', '卡片背景白度', 0, 1, 0.01)}
            {sliderRow('secondaryOpacity', '次级背景白度', 0, 1, 0.01)}
          </div>

          <div style={sectionStyle}>
            <h3 style={labelStyle}>光学效果</h3>
            {sliderRow('blur', '模糊强度（px）', 0, 60, 1, 'px')}
            {sliderRow('saturate', '色彩饱和度', 0.5, 4, 0.1, '×')}
            {sliderRow('radius', '卡片圆角（px）', 0, 40, 1, 'px')}
            {sliderRow('shadow', '投影浓度', 0, 0.5, 0.01)}
          </div>

          <div style={sectionStyle}>
            <h3 style={labelStyle}><Download size={14} style={{ verticalAlign: '-2px' }} /> 下载背景图</h3>
            <p style={{ fontSize: 12, color: subText, margin: '0 0 12px', lineHeight: 1.6 }}>
              按当前调参导出背景图片（PNG），可选择常用比例。
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              {BG_RATIOS.map(r => {
                const active = r.key === ratioKey
                return (
                  <button
                    key={r.key}
                    onClick={() => setRatioKey(r.key)}
                    style={{
                      padding: '8px 12px', borderRadius: 10, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                      border: `1px solid ${active ? '#667eea' : border}`,
                      background: active ? 'rgba(102,126,234,0.12)' : (darkMode ? 'rgba(255,255,255,0.06)' : '#fff'),
                      color: active ? '#4f46e5' : (darkMode ? '#d1d5db' : '#4b5563')
                    }}
                  >
                    {r.label}
                  </button>
                )
              })}
            </div>
            <button
              onClick={handleDownloadBackground}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                padding: '12px 16px', borderRadius: 12, border: `1px solid ${border}`,
                background: darkMode ? 'rgba(255,255,255,0.06)' : '#fff',
                color: darkMode ? '#e5e7eb' : '#374151', fontSize: 14, fontWeight: 600, cursor: 'pointer'
              }}
            >
              <Download size={16} /> 下载当前参数的背景图
            </button>
          </div>

          <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
            <button onClick={handleSave} disabled={saving}
              style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '14px 20px', borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, #667eea, #764ba2)', color: '#fff', fontSize: 15, fontWeight: 600, cursor: 'pointer', opacity: saving ? 0.7 : 1 }}>
              {saving ? <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> : <Save size={16} />}
              {saving ? '保存中...' : '保存并应用'}
            </button>
            <button onClick={handleReset}
              style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 20px', borderRadius: 14, border: `1px solid ${border}`, background: darkMode ? 'rgba(255,255,255,0.06)' : '#fff', color: darkMode ? '#e5e7eb' : '#374151', fontSize: 15, cursor: 'pointer' }}>
              <RotateCcw size={16} /> 恢复默认
            </button>
          </div>
        </div>

        {/* 右列：实时预览（复用 --glass-* 变量，所见即所得） */}
        <div>
          <div ref={previewRef} style={{
            borderRadius: 24, padding: 20, minHeight: 560,
            backgroundColor: 'var(--glass-bg-color, #e6ebff)',
            backgroundImage: [
              'radial-gradient(900px 700px at 8% 10%, var(--glass-accent-1), transparent 65%)',
              'radial-gradient(820px 620px at 94% 4%, var(--glass-accent-2), transparent 62%)',
              'radial-gradient(900px 720px at 86% 94%, var(--glass-accent-3), transparent 65%)',
              'radial-gradient(820px 660px at 4% 92%, var(--glass-accent-4), transparent 62%)',
              'radial-gradient(720px 560px at 50% 46%, var(--glass-accent-5), transparent 68%)',
              'radial-gradient(620px 520px at 70% 26%, var(--glass-accent-6), transparent 62%)'
            ].join(', '),
            border: `1px solid ${border}`
          }}>
            <p style={{ fontSize: 12, color: '#6b7280', margin: '0 0 12px', fontWeight: 600 }}>实时预览</p>
            <div style={{
              borderRadius: 'var(--glass-radius, 20px)', border: '1.5px solid transparent',
              background: 'var(--glass-surface-fill) padding-box, var(--glass-border-fill) border-box',
              WebkitBackdropFilter: 'blur(var(--glass-blur, 28px)) saturate(var(--glass-saturate, 1.9))',
              backdropFilter: 'blur(var(--glass-blur, 28px)) saturate(var(--glass-saturate, 1.9))',
              boxShadow: '0 10px 34px rgba(31, 38, 135, var(--glass-shadow, 0.10)), inset 0 1px 1px rgba(255,255,255,0.85)',
              padding: 20, marginBottom: 14, backgroundAttachment: 'fixed'
            }}>
              <div style={{ height: 10, width: '40%', borderRadius: 6, background: 'rgba(255,255,255,0.7)', marginBottom: 10 }} />
              <div style={{ height: 8, width: '70%', borderRadius: 6, background: 'rgba(255,255,255,0.45)', marginBottom: 8 }} />
              <div style={{ height: 8, width: '55%', borderRadius: 6, background: 'rgba(255,255,255,0.45)' }} />
            </div>
            <div style={{ display: 'flex', gap: 12 }}>
              <div style={{
                flex: 1, borderRadius: 'var(--glass-radius, 20px)', border: '1.5px solid transparent',
                background: 'var(--glass-surface-fill) padding-box, var(--glass-border-fill) border-box',
                WebkitBackdropFilter: 'blur(var(--glass-blur, 28px)) saturate(var(--glass-saturate, 1.9))',
                backdropFilter: 'blur(var(--glass-blur, 28px)) saturate(var(--glass-saturate, 1.9))',
                boxShadow: '0 10px 34px rgba(31, 38, 135, var(--glass-shadow, 0.10)), inset 0 1px 1px rgba(255,255,255,0.85)',
                height: 120, backgroundAttachment: 'fixed'
              }} />
              <div style={{
                flex: 1, borderRadius: 'var(--glass-radius, 20px)', border: '1.5px solid transparent',
                background: 'var(--glass-surface-fill) padding-box, var(--glass-border-fill) border-box',
                WebkitBackdropFilter: 'blur(var(--glass-blur, 28px)) saturate(var(--glass-saturate, 1.9))',
                backdropFilter: 'blur(var(--glass-blur, 28px)) saturate(var(--glass-saturate, 1.9))',
                boxShadow: '0 10px 34px rgba(31, 38, 135, var(--glass-shadow, 0.10)), inset 0 1px 1px rgba(255,255,255,0.85)',
                height: 120, backgroundAttachment: 'fixed'
              }} />
            </div>
          </div>
          <p style={{ fontSize: 12, color: subText, margin: '10px 4px 0', lineHeight: 1.6 }}>
            提示：当前主题为玻璃模式时，调整参数会即时应用到整个网站，离开本页自动还原；点「保存并应用」后才正式对所有访客生效。
          </p>
        </div>
      </div>
    </div>
  )
}

export default GlassSettings
