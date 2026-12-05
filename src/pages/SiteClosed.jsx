import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Sparkles, LogIn } from 'lucide-react'
import './SiteClosed.css'

export default function SiteClosed({ message }) {
  const navigate = useNavigate()
  const [typedText, setTypedText] = useState('')
  const fullText = message || '欢迎来到Transphotos，网站尚未开启，请耐心等待！'

  useEffect(() => {
    setTypedText('')
    let idx = 0
    const timer = setInterval(() => {
      if (idx < fullText.length) {
        setTypedText(fullText.slice(0, idx + 1))
        idx++
      } else {
        clearInterval(timer)
      }
    }, 80)
    return () => clearInterval(timer)
  }, [fullText])

  const handleLoginClick = () => {
    navigate('/system-login')
  }

  return (
    <div className="site-closed">
      <div className="sc-background">
        <div className="sc-gradient"></div>
        <div className="sc-pattern"></div>
      </div>

      {/* 右上角淡色登录按钮 - 非常不明显，仔细看才能发现 */}
      <button
        className="sc-login-btn"
        onClick={handleLoginClick}
        title="登录"
      >
        <LogIn size={14} />
        <span>登录</span>
      </button>

      <motion.div
        className="sc-content"
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8 }}
      >
        <div className="sc-badge">
          <Sparkles size={16} />
          <span>TransPhotos</span>
        </div>

        <h1 className="sc-title">
          {typedText.split('').map((ch, i) => {
            const isPunct = /[，。！？、！]/.test(ch)
            return <span key={i} className={isPunct ? 'gradient-text' : ''}>{ch}</span>
          })}
          <span className="typing-cursor">|</span>
        </h1>

        <div className="sc-icon">
          <svg width="80" height="80" viewBox="0 0 80 80" fill="none">
            <circle cx="40" cy="40" r="36" stroke="url(#sc-grad)" strokeWidth="3" />
            <path d="M28 40L36 48L52 32" stroke="url(#sc-grad)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
            <defs>
              <linearGradient id="sc-grad" x1="0" y1="0" x2="80" y2="80" gradientUnits="userSpaceOnUse">
                <stop stopColor="#6366f1"/>
                <stop offset="1" stopColor="#8b5cf6"/>
              </linearGradient>
            </defs>
          </svg>
        </div>
      </motion.div>
    </div>
  )
}
