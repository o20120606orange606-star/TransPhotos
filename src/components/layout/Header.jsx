import { useState, useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Menu, X, Palette, User, Upload, Camera, Home as HomeIcon, Settings, Globe, Database, Train, MessageSquare, Bell as BellIcon, Mail, BookOpen, Clock, Zap } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'
import AnnouncementWidget from '../AnnouncementWidget.jsx'
import ThemeSwitcher from './ThemeSwitcher.jsx'
import './Header.css'

function Header({ darkMode, theme, setTheme }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [themeOpen, setThemeOpen] = useState(false)

  const toggleMenu = () => {
    setMenuOpen(!menuOpen)
    if (userMenuOpen) setUserMenuOpen(false)
    if (themeOpen) setThemeOpen(false)
  }

  const toggleUserMenu = () => {
    setUserMenuOpen(!userMenuOpen)
    if (menuOpen) setMenuOpen(false)
    if (themeOpen) setThemeOpen(false)
  }

  const toggleThemePanel = () => {
    setThemeOpen(!themeOpen)
    if (userMenuOpen) setUserMenuOpen(false)
    if (menuOpen) setMenuOpen(false)
  }
  const [unreadCount, setUnreadCount] = useState(0)
  const location = useLocation()
  const { user, logout, isAdmin } = useAuth()

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 50)
    window.addEventListener('scroll', handleScroll)
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  useEffect(() => {
    if (!user) {
      setUnreadCount(0)
      return
    }
    const fetchUnread = async () => {
      try {
        const token = localStorage.getItem('transphotos_token')
        const res = await fetch('/api/messages/unread-count', {
          headers: { Authorization: `Bearer ${token}` }
        })
        if (res.ok) {
          const data = await res.json()
          if (data.success) setUnreadCount(data.total_unread || 0)
        }
      } catch {}
    }
    fetchUnread()
    const interval = setInterval(fetchUnread, 30000)
    return () => clearInterval(interval)
  }, [user, location.pathname])

  const navItems = [
    { path: '/', label: '首页', icon: <HomeIcon size={16} /> },
    { path: '/gallery', label: '图库', icon: <Camera size={16} /> },
    { path: '/forum', label: '论坛', icon: <Globe size={16} /> },
    { path: '/databases', label: '数据库', icon: <Database size={16} /> },
    { path: '/rules', label: '规则', icon: <BookOpen size={16} /> },
    { path: '/upload', label: '上传', icon: <Upload size={16} />, requireAuth: true },
    
    { path: '/tickets', label: '工单', icon: <MessageSquare size={16} />, requireAuth: true },
    { path: '/admin', label: '管理', icon: <Settings size={16} />, requireAdmin: true }
  ]

  const handleLogout = () => {
    logout()
    setUserMenuOpen(false)
  }

  return (
    <header className={`header ${scrolled ? 'scrolled' : ''} ${darkMode ? 'dark' : 'light'}`}>
      <div className="header-container">
        <Link to="/" className="logo" onClick={() => setMenuOpen(false)}>
          <Train className="logo-icon" size={32} />
          <span className="logo-text">
            <span className="logo-primary">Trans</span>
            <span className="logo-secondary">Photos</span>
          </span>
        </Link>

        <nav className={`nav ${menuOpen ? 'open' : ''}`}>
          {navItems.map((item) => {
            if (item.requireAuth && !user) return null
            if (item.requireAdmin && !isAdmin) return null
            const isActive = item.path === '/' 
              ? location.pathname === '/' 
              : location.pathname === item.path || 
                (location.pathname.startsWith(item.path + '/') && 
                 !(item.path === '/admin' && location.pathname.startsWith('/admin/tickets')))
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`nav-item ${isActive ? 'active' : ''}`}
                onClick={() => setMenuOpen(false)}
              >
                {item.icon}
                <span>{item.label}</span>
              </Link>
            )
          })}
        </nav>

        <div className="header-actions">
          <AnnouncementWidget darkMode={darkMode} />
          {user && (
            <Link to="/messages" className="announcement-btn" title="消息" onClick={() => setUserMenuOpen(false)}>
              <Mail size={18} />
              {unreadCount > 0 && (
                <span className="badge" style={unreadCount > 99 ? { fontSize: '9px' } : {}}>
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </Link>
          )}
          <div className="theme-toggle-wrap">
            <button className="theme-toggle" onClick={toggleThemePanel} title="切换风格">
              <Palette size={18} />
            </button>
            {themeOpen && (
              <ThemeSwitcher theme={theme} setTheme={setTheme} darkMode={darkMode} onClose={() => setThemeOpen(false)} />
            )}
          </div>

          {user ? (
            <div className="user-menu" onClick={toggleUserMenu}>
              <div className="user-avatar">
                {user.avatar ? (
                  <img
                    src={user.avatar.startsWith('http') ? user.avatar : (user.avatar.startsWith('/uploads') ? user.avatar : `/uploads/${user.avatar}`)}
                    alt={user.username}
                    style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }}
                    onError={(e) => { e.target.style.display = 'none'; e.target.nextSibling.style.display = 'flex' }}
                  />
                ) : null}
                <User size={20} style={{ display: user.avatar ? 'none' : 'flex' }} />
              </div>
              <span className="username">{user.name || user.username}</span>
              {user.title && <span className="user-title" style={{fontSize: '10px', color: '#8b5cf6', marginLeft: '4px'}}>[{user.title}]</span>}
              {userMenuOpen && (
                <div className="user-dropdown" onClick={e => e.stopPropagation()}>
                  <Link to="/profile" onClick={() => setUserMenuOpen(false)}>个人中心</Link>
                  <Link to="/messages" onClick={() => setUserMenuOpen(false)}>我的消息{unreadCount > 0 && <span style={{ marginLeft: '6px', background: '#ef4444', color: '#fff', borderRadius: '10px', padding: '1px 6px', fontSize: '11px' }}>{unreadCount > 99 ? '99+' : unreadCount}</span>}</Link>
                  <Link to="/tickets" onClick={() => setUserMenuOpen(false)}>我的工单</Link>
                  <Link to="/upload" onClick={() => setUserMenuOpen(false)}>上传照片</Link>
                  {isAdmin && <Link to="/admin" onClick={() => setUserMenuOpen(false)}>后台管理</Link>}
                  <button onClick={handleLogout}>退出登录</button>
                </div>
              )}
            </div>
          ) : (
            <Link to="/login" className="login-btn">登录</Link>
          )}

          <button className="menu-toggle" onClick={toggleMenu}>
            {menuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>
      </div>
    </header>
  )
}

export default Header
