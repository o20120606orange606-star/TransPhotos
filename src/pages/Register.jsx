import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Mail, Lock, Eye, EyeOff, Train, User, CheckCircle, Clock, Send } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import SimpleMathCaptcha from '../components/common/SimpleMathCaptcha.jsx'
import './Auth.css'

function Register({ darkMode }) {
  const navigate = useNavigate()
  const { register, sendCode } = useAuth()
  const [showPassword, setShowPassword] = useState(false)
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
    confirmPassword: '',
    code: ''
  })
  const [captchaId, setCaptchaId] = useState('')
  const [captchaVerified, setCaptchaVerified] = useState(false)
  const [countdown, setCountdown] = useState(0)
  const [error, setError] = useState('')
  const [sendingCode, setSendingCode] = useState(false)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (countdown > 0) {
      const timer = setTimeout(() => setCountdown(countdown - 1), 1000)
      return () => clearTimeout(timer)
    }
  }, [countdown])

  const handleCaptchaSuccess = (id) => {
    setCaptchaId(id)
    setCaptchaVerified(true)
    setError('')
  }

  const handleSendCode = async () => {
    if (!formData.email) { setError('请先输入邮箱'); return }
    if (!captchaVerified) { setError('请先完成人机验证'); return }
    if (countdown > 0) return

    setSendingCode(true)
    setError('')
    const data = await sendCode(formData.email, captchaId)
    if (data.success) {
      setCountdown(60)
      alert('验证码已发送！请查收邮箱')
    } else {
      setError(data.error || '发送失败')
      setCaptchaVerified(false)
      setCaptchaId('')
    }
    setSendingCode(false)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!captchaVerified) {
      setError('请先完成人机验证')
      return
    }
    if (formData.password !== formData.confirmPassword) {
      setError('两次输入的密码不一致')
      return
    }
    if (formData.password.length < 6) {
      setError('密码至少6位字符')
      return
    }

    setError('')
    setLoading(true)
    const data = await register(formData.username, formData.email, formData.password, formData.code)
    if (data.success) {
      navigate('/')
    } else {
      setError(data.error || '注册失败')
    }
    setLoading(false)
  }

  return (
    <div className={`auth-page ${darkMode ? 'dark' : 'light'}`}>
      <div className="auth-container">
        <motion.div className="auth-card register" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <div className="auth-header">
            <div className="auth-logo">
              <Train size={40} />
              <span>TransPhotos</span>
            </div>
            <h1>创建账户</h1>
            <p>加入交通工具摄影爱好者社区</p>
          </div>

          <form onSubmit={handleSubmit} className="auth-form">
            <div className="form-group">
              <label>用户名</label>
              <div className="input-wrapper">
                <User size={18} className="input-icon" />
                <input type="text" placeholder="你的用户名" value={formData.username}
                  onChange={e => setFormData({...formData, username: e.target.value})} required minLength={3} />
              </div>
            </div>

            <div className="form-group">
              <label>邮箱地址</label>
              <div className="input-wrapper">
                <Mail size={18} className="input-icon" />
                <input type="email" placeholder="your@email.com" value={formData.email}
                  onChange={e => setFormData({...formData, email: e.target.value})} required />
              </div>
            </div>

            <div className="form-group">
              <label>人机验证</label>
              {!captchaVerified ? (
                <SimpleMathCaptcha onSuccess={handleCaptchaSuccess} />
              ) : (
                <div className="captcha-verified-success">
                  ✓ 已通过验证
                </div>
              )}
            </div>

            <div className="form-group">
              <label>邮箱验证码</label>
              <div className="input-wrapper">
                <CheckCircle size={18} className="input-icon" />
                <input type="text" placeholder="请输入6位验证码" value={formData.code}
                  onChange={e => setFormData({...formData, code: e.target.value})} required />
                <button type="button" onClick={handleSendCode} disabled={countdown > 0 || sendingCode || !captchaVerified}
                  style={{padding: '8px 16px', borderRadius: '6px', border: 'none', background: (countdown > 0 || sendingCode || !captchaVerified) ? '#94a3b8' : '#667eea', color: '#fff', cursor: 'pointer', whiteSpace: 'nowrap'}}>
                  {countdown > 0 ? <><Clock size={14} style={{display: 'inline', verticalAlign: 'middle'}} /> {countdown}s</> : <><Send size={14} style={{display: 'inline', verticalAlign: 'middle'}} /> 发送</>}
                </button>
              </div>
            </div>

            <div className="form-group">
              <label>密码</label>
              <div className="input-wrapper">
                <Lock size={18} className="input-icon" />
                <input type={showPassword ? 'text' : 'password'} placeholder="至少6位字符" value={formData.password}
                  onChange={e => setFormData({...formData, password: e.target.value})} required minLength={6} />
                <button type="button" className="toggle-password" onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div className="form-group">
              <label>确认密码</label>
              <div className="input-wrapper">
                <Lock size={18} className="input-icon" />
                <input type="password" placeholder="再次输入密码" value={formData.confirmPassword}
                  onChange={e => setFormData({...formData, confirmPassword: e.target.value})} required />
              </div>
            </div>

            {error && <div style={{color: '#ef4444', fontSize: '14px', textAlign: 'center', padding: '8px 0'}}>{error}</div>}

            <button type="submit" className="submit-btn" disabled={loading || !captchaVerified}>
              {loading ? '注册中...' : '注册'}
            </button>
          </form>

          <div className="auth-footer">
            <p>已有账户？ <Link to="/login">立即登录</Link></p>
          </div>
        </motion.div>
      </div>
    </div>
  )
}

export default Register
