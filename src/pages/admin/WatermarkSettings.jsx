import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Check, X, Loader2, AlertCircle, Droplets } from 'lucide-react'
import WatermarkEditor from '../../components/common/WatermarkEditor.jsx'
import { useAuth } from '../../contexts/AuthContext.jsx'

function WatermarkSettings({ darkMode }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const token = localStorage.getItem('transphotos_token')
  const [config, setConfig] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [messageType, setMessageType] = useState('success')

  // 非超级管理员重定向
  useEffect(() => {
    if (user && user.role !== 'superadmin') {
      navigate('/admin')
    }
  }, [user, navigate])

  useEffect(() => {
    fetch('/api/admin/watermark/config', {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          setConfig(data.config)
        }
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [token])

  const handleSave = (newConfig) => {
    setSaving(true)
    setMessage('')
    fetch('/api/admin/watermark/config', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(newConfig)
    })
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          setConfig(data.config)
          setMessage('水印配置已保存成功！')
          setMessageType('success')
        } else {
          setMessage(data.error || '保存失败')
          setMessageType('error')
        }
        setSaving(false)
        setTimeout(() => setMessage(''), 3000)
      })
      .catch(() => {
        setMessage('网络错误，请重试')
        setMessageType('error')
        setSaving(false)
      })
  }

  // 使用占位图作为预览
  const placeholderImage = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iODAwIiBoZWlnaHQ9IjYwMCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cmVjdCB3aWR0aD0iODAwIiBoZWlnaHQ9IjYwMCIgZmlsbD0iI2E1YjhjNSIvPjx0ZXh0IHg9IjUwJSIgeT0iNTAlIiBmb250LWZhbWlseT0iQXJpYWwiIGZvbnQtc2l6ZT0iNDAiIGZpbGw9IiNmZmYiIHRleHQtYW5jaG9yPSJtaWRkbGUiIGR5PSIuM2VtIj7pmLblnIrlpKHotYTlvaLnq5DmnI88L3RleHQ+PC9zdmc+'

  if (loading) {
    return (
      <div style={{ padding: '40px 20px', maxWidth: '1400px', margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'center', padding: '60px' }}>
          <Loader2 size={32} style={{ animation: 'spin 1s linear infinite', color: '#667eea' }} />
        </div>
      </div>
    )
  }

  return (
    <div style={{ padding: '30px 20px', maxWidth: '1400px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <div>
          <h1 style={{ fontSize: '28px', margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Droplets size={28} style={{ color: '#667eea' }} /> 水印样式管理
          </h1>
          <p style={{ color: darkMode ? '#9ca3af' : '#6b7280', margin: '0' }}>
            设置默认水印样式，管理员审核时可直接使用或在此基础上调整
          </p>
        </div>
        <Link to="/admin" style={{ color: '#667eea', textDecoration: 'none', fontSize: '14px', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <ArrowLeft size={16} /> 返回管理中心
        </Link>
      </div>

      {/* 当前配置预览卡片 */}
      {config && (
        <div className="glass-surface" style={{
          background: darkMode ? 'rgba(31, 41, 55, 0.9)' : 'rgba(255, 255, 255, 0.95)',
          borderRadius: '12px',
          padding: '20px',
          marginBottom: '20px',
          border: darkMode ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(0,0,0,0.06)',
          boxShadow: '0 2px 8px rgba(0,0,0,0.04)'
        }}>
          <h3 style={{ margin: '0 0 12px', fontSize: '16px', color: darkMode ? '#f9fafb' : '#111827' }}>当前默认水印配置</h3>
          <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap', fontSize: '14px' }}>
            <div><strong>文本:</strong> {config.text}</div>
            <div><strong>大小:</strong> {config.fontSize}%（图宽）</div>
            <div><strong>透明度:</strong> {Math.round(config.opacity * 100)}%</div>
            <div><strong>角度:</strong> {config.rotation}°</div>
            <div><strong>颜色:</strong> {config.color}</div>
            <div><strong>位置:</strong> ({config.x}%, {config.y}%)</div>
            <div><strong>阴影:</strong> {config.shadow ? `开 (强度${Math.round((config.shadowOpacity || 0.5) * 100)}%, 大小${config.shadowSize || 2})` : '关'}</div>
          </div>
        </div>
      )}

      {message && (
        <div style={{
          padding: '12px 20px',
          borderRadius: '8px',
          marginBottom: '16px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          background: messageType === 'success' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
          color: messageType === 'success' ? '#10b981' : '#ef4444',
          fontSize: '14px'
        }}>
          {messageType === 'success' ? <Check size={18} /> : <AlertCircle size={18} />}
          {message}
        </div>
      )}

      {/* 水印编辑器 */}
      <WatermarkEditor
        imageUrl={placeholderImage}
        initialConfig={config}
        onSave={handleSave}
        onCancel={null}
        darkMode={darkMode}
      />

      {saving && (
        <div style={{ textAlign: 'center', marginTop: '16px', color: '#667eea' }}>
          <Loader2 size={20} style={{ animation: 'spin 1s linear infinite', display: 'inline-block', marginRight: '8px', verticalAlign: 'middle' }} />
          正在保存...
        </div>
      )}
    </div>
  )
}

export default WatermarkSettings
