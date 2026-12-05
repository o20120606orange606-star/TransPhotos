import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Shield, Lock, User, AlertCircle } from 'lucide-react'
import './SystemLogin.css'

export default function SystemLogin({ darkMode }) {
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (!username.trim() || !password) { setError('请输入用户名和密码'); return }
    setLoading(true)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password })
      })
      const data = await res.json()
      if (data.success && data.token) {
        const adminRoles = ['system', 'superadmin', 'admin']
        if (!adminRoles.includes(data.user.role) && !data.user?.permissions?.['admin.access']) {
          setError('仅管理员账号可从此入口登录')
          setLoading(false)
          return
        }
        localStorage.setItem('transphotos_token', data.token)
        localStorage.setItem('transphotos_user', JSON.stringify(data.user))
        window.location.href = '/admin'
      } else {
        setError(data.error || '登录失败')
      }
    } catch (err) {
      setError('无法连接服务器')
    }
    setLoading(false)
  }

  return (
    <div className="sys-login-page">
      <div className="sys-login-bg">
        <div className="sys-login-gradient"></div>
        <div className="sys-login-pattern"></div>
      </div>

      <motion.div
        className="sys-login-box"
        initial={{ opacity: 0, y: 30, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.5 }}
      >
        <div className="sys-login-icon">
          <Shield size={36} />
        </div>
        <h1>管理后台登录</h1>
        <p className="sys-login-desc">网站当前处于关闭状态，仅管理员账号可登录</p>

        <form onSubmit={handleSubmit}>
          <div className="sys-input-group">
            <User size={18} />
            <input
              type="text"
              placeholder="管理员账号"
              value={username}
              onChange={e => setUsername(e.target.value)}
              autoFocus
              autoComplete="username"
            />
          </div>
          <div className="sys-input-group">
            <Lock size={18} />
            <input
              type="password"
              placeholder="密码"
              value={password}
              onChange={e => setPassword(e.target.value)}
              autoComplete="current-password"
              onKeyDown={e => e.key === 'Enter' && handleSubmit(e)}
            />
          </div>

          {error && (
            <div className="sys-login-error">
              <AlertCircle size={14} /> {error}
            </div>
          )}

          <button type="submit" className="sys-login-btn" disabled={loading}>
            {loading ? '登录中...' : '登 录'}
          </button>
        </form>

        <button className="sys-login-back" onClick={() => navigate('/')}>
          ← 返回
        </button>
      </motion.div>
    </div>
  )
}
