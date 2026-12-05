import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Lock, Eye, EyeOff, Train, User as UserIcon } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import SimpleMathCaptcha from '../components/common/SimpleMathCaptcha.jsx'
import './Auth.css'

function Login({ darkMode }) {
  const navigate = useNavigate()
  const { login } = useAuth()
  const [showPassword, setShowPassword] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [captchaId, setCaptchaId] = useState('')
  const [captchaVerified, setCaptchaVerified] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleCaptchaSuccess = (id) => {
    setCaptchaId(id)
    setCaptchaVerified(true)
    setError('')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!captchaVerified) {
      setError('请先完成人机验证')
      return
    }
    setError('')
    setLoading(true)
    const data = await login(username, password, captchaId)
    if (data.success) {
      if (data.user.role === 'system') {
        navigate('/system')
      } else {
        navigate('/')
      }
    } else {
      setError(data.error || '登录失败')
      setCaptchaVerified(false)
      setCaptchaId('')
    }
    setLoading(false)
  }

  return (
    <div className={`auth-page ${darkMode ? 'dark' : 'light'}`}>
      <div className="auth-container">
        <motion.div className="auth-card" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <div className="auth-header">
            <div className="auth-logo">
              <Train size={40} />
              <span>TransPhotos</span>
            </div>
            <h1>欢迎回来</h1>
            <p>登录你的账户继续探索</p>
          </div>

          <form onSubmit={handleSubmit} className="auth-form">
            <div className="form-group">
              <label>用户名或邮箱</label>
              <div className="input-wrapper">
                <UserIcon size={18} className="input-icon" />
                <input type="text" value={username} onChange={e => setUsername(e.target.value)} placeholder="请输入用户名或邮箱" required />
              </div>
            </div>

            <div className="form-group">
              <label>密码</label>
              <div className="input-wrapper">
                <Lock size={18} className="input-icon" />
                <input type={showPassword ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} placeholder="输入密码" required />
                <button type="button" className="toggle-password" onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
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

            {error && <div style={{color: '#ef4444', fontSize: '14px', textAlign: 'center', padding: '8px 0'}}>{error}</div>}

            <button type="submit" className="submit-btn" disabled={loading || !captchaVerified}>
              {loading ? '登录中...' : '登录'}
            </button>
          </form>

          <div className="auth-footer">
            <p>还没有账户？ <Link to="/register">立即注册</Link></p>
          </div>
        </motion.div>
      </div>
    </div>
  )
}

export default Login
