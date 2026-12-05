import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { X, Palette, Check, LogIn } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'
import './ThemeSwitcher.css'

const THEMES = [
  { key: 'light', name: '基础风格', desc: '简洁明亮的经典界面', swatch: 'light' },
  { key: 'dark', name: '暗黑风格', desc: '深邃护眼的夜间模式', swatch: 'dark' },
  { key: 'glass', name: '液态玻璃', desc: '苹果式磨砂半透明质感', swatch: 'glass' }
]

function ThemePreview({ swatch }) {
  if (swatch === 'dark') {
    return (
      <div className="ts-swatch dark">
        <div className="ts-sw-bg"></div>
        <div className="ts-sw-card">
          <div className="ts-sw-line"></div>
          <div className="ts-sw-line short"></div>
          <div className="ts-sw-row"><span></span><span className="pill"></span></div>
        </div>
        <div className="ts-sw-card alt">
          <div className="ts-sw-line"></div>
          <div className="ts-sw-line short"></div>
        </div>
      </div>
    )
  }
  if (swatch === 'glass') {
    return (
      <div className="ts-swatch glass">
        <div className="ts-sw-blob b1"></div>
        <div className="ts-sw-blob b2"></div>
        <div className="ts-sw-card">
          <div className="ts-sw-line"></div>
          <div className="ts-sw-line short"></div>
          <div className="ts-sw-row"><span></span><span className="pill"></span></div>
        </div>
        <div className="ts-sw-card alt">
          <div className="ts-sw-line"></div>
          <div className="ts-sw-line short"></div>
        </div>
      </div>
    )
  }
  return (
    <div className="ts-swatch light">
      <div className="ts-sw-bg"></div>
      <div className="ts-sw-card">
        <div className="ts-sw-line"></div>
        <div className="ts-sw-line short"></div>
        <div className="ts-sw-row"><span></span><span className="pill"></span></div>
      </div>
      <div className="ts-sw-card alt">
        <div className="ts-sw-line"></div>
        <div className="ts-sw-line short"></div>
      </div>
    </div>
  )
}

function ThemeSwitcher({ theme, setTheme, darkMode, onClose }) {
  const { user } = useAuth()
  const panelRef = useRef(null)

  useEffect(() => {
    const handleClick = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) onClose()
    }
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', handleClick)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('keydown', handleKey)
    }
  }, [onClose])

  return (
    <div className={`ts-panel ${darkMode ? 'dark' : 'light'}`} ref={panelRef}>
      <div className="ts-head">
        <span className="ts-title"><Palette size={15} /> 选择风格</span>
        <button className="ts-close" onClick={onClose} aria-label="关闭"><X size={16} /></button>
      </div>

      {!user ? (
        <div className="ts-login">
          <LogIn size={26} />
          <p>请先登录后才能切换风格</p>
          <Link to="/login" className="ts-login-btn" onClick={onClose}>前往登录</Link>
        </div>
      ) : (
        <div className="ts-list">
          {THEMES.map((t) => {
            const active = theme === t.key
            return (
              <button
                key={t.key}
                type="button"
                className={`ts-card ${active ? 'active' : ''}`}
                onClick={() => setTheme(t.key)}
              >
                <ThemePreview swatch={t.swatch} />
                <div className="ts-info">
                  <div className="ts-info-row">
                    <span className="ts-name">{t.name}</span>
                    {active && <Check size={14} className="ts-check" />}
                  </div>
                  <span className="ts-desc">{t.desc}</span>
                </div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default ThemeSwitcher