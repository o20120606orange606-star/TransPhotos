import { useState, useEffect } from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './contexts/AuthContext.jsx'
import Header from './components/layout/Header'
import Footer from './components/layout/Footer'
import BanModal from './components/common/BanModal'

function ScrollToTop() {
  const { pathname, search } = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [pathname, search])
  return null
}
import Home from './pages/Home'
import Gallery from './pages/Gallery'
import PhotoDetail from './pages/PhotoDetail'
import Upload from './pages/Upload'

import Profile from './pages/SelfProfile'
import UserProfile from './pages/UserProfile'
import Login from './pages/Login'
import Register from './pages/Register'
import AdminDashboard from './pages/admin/Dashboard'
import AdminStats from './pages/admin/Stats'
import AdminTitles from './pages/admin/Titles'
import AdminPhotos from './pages/admin/Photos'
import PhotoReview from './pages/admin/PhotoReview'
import ReviewChannels from './pages/admin/ReviewChannels'
import ReviewQueue from './pages/admin/ReviewQueue'
import WatermarkSettings from './pages/admin/WatermarkSettings'
import GlassSettings from './pages/admin/GlassSettings'
import AiSettings from './pages/admin/AiSettings'
import AssistantBubble from './components/ai/AssistantBubble'
import AdminUsers from './pages/admin/Users'
import AdminCategories from './pages/admin/Categories'
import AdminGroups from './pages/admin/Groups'
import AdminPrivileges from './pages/admin/Privileges'
import AdminUserManagement from './pages/admin/AdminUserManagement'
import AdminDatabases from './pages/admin/Databases'
import AdminRecycleBin from './pages/admin/RecycleBin'
import Databases from './pages/Databases'
import MyTickets from './pages/MyTickets'
import CreateTicket from './pages/CreateTicket'
import TicketDetail from './pages/TicketDetail'
import AdminTickets from './pages/admin/Tickets'
import Announcements from './pages/Announcements'
import AdminAnnouncements from './pages/admin/Announcements'
import AdminRules from './pages/admin/Rules.jsx'
import AdminForum from './pages/admin/AdminForum'
import FeaturedManager from './pages/admin/FeaturedManager'
import Forum from './pages/Forum'
import CreatePost from './pages/CreatePost'
import PostDetail from './pages/PostDetail'
import Messages from './pages/Messages'
import System from './pages/admin/System'
import SiteClosed from './pages/SiteClosed'
import SystemLogin from './pages/SystemLogin'
import Rules, { RuleDetailPage as RuleDetail } from './pages/Rules.jsx'
import './App.css'

function AdminRoute({ children }) {
  const { user, loading, isAdmin } = useAuth()
  if (loading) return <div>加载中...</div>
  if (!user || !isAdmin) {
    return <Navigate to="/login" />
  }
  return children
}

function SystemRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) return <div>加载中...</div>
  if (!user || user.role !== 'system') {
    return <Navigate to="/login" />
  }
  return children
}

function SystemGuard() {
  const { user, loading } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    if (!loading && user && user.role === 'system' && location.pathname !== '/system') {
      navigate('/system', { replace: true })
    }
  }, [user, loading, location.pathname, navigate])
  return null
}

function SiteClosedGuard({ children }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  const [siteStatus, setSiteStatus] = useState({ siteOpen: true, closedMessage: '' })
  const [checked, setChecked] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch('/api/site-status')
      .then(r => r.json())
      .then(data => {
        if (!cancelled && data.success) {
          setSiteStatus({ siteOpen: data.siteOpen, closedMessage: data.closedMessage })
        }
        setChecked(true)
      })
      .catch(() => setChecked(true))
    return () => { cancelled = true }
  }, [location.pathname])

  if (!checked) return null
  if (siteStatus.siteOpen) return children
  if (loading) return null
  if (user && user.role === 'system') return children
  if (location.pathname === '/system-login') return children

  return <SiteClosed message={siteStatus.closedMessage} />
}

function AppContent({ darkMode, theme, setTheme }) {
  const location = useLocation()
  const isSystemPage = location.pathname.startsWith('/system')
  const isFullscreenPage = location.pathname === '/system-login'

  return (
    <div className="app">
      <SiteClosedGuard>
        {!isSystemPage && !isFullscreenPage && <Header darkMode={darkMode} theme={theme} setTheme={setTheme} />}
        <SystemGuard />
        <BanModal />
        <main className={isSystemPage || isFullscreenPage ? 'system-main' : 'main-content'}>
            <Routes>
              <Route path="/" element={<Home darkMode={darkMode} />} />
              <Route path="/gallery" element={<Gallery darkMode={darkMode} />} />
              <Route path="/databases" element={<Databases darkMode={darkMode} />} />
              <Route path="/tickets" element={<MyTickets darkMode={darkMode} />} />
              <Route path="/tickets/create" element={<CreateTicket darkMode={darkMode} />} />
              <Route path="/tickets/:id" element={<TicketDetail darkMode={darkMode} />} />
              <Route path="/announcements" element={<Announcements darkMode={darkMode} />} />
              <Route path="/rules" element={<Rules darkMode={darkMode} />} />
              <Route path="/rules/:id" element={<RuleDetail darkMode={darkMode} />} />
              <Route path="/messages" element={<Messages darkMode={darkMode} />} />
              <Route path="/forum" element={<Forum darkMode={darkMode} />} />
              <Route path="/forum/create" element={<CreatePost darkMode={darkMode} />} />
              <Route path="/forum/:id/edit" element={<CreatePost darkMode={darkMode} />} />
              <Route path="/forum/:id" element={<PostDetail darkMode={darkMode} />} />
              <Route path="/photo/:id" element={<PhotoDetail darkMode={darkMode} />} />
              <Route path="/upload" element={<Upload darkMode={darkMode} />} />
              
              <Route path="/profile" element={<Profile darkMode={darkMode} />} />
              <Route path="/profile/:id" element={<UserProfile darkMode={darkMode} />} />
              <Route path="/login" element={<Login darkMode={darkMode} />} />
              <Route path="/register" element={<Register darkMode={darkMode} />} />
              <Route path="/system-login" element={<SystemLogin darkMode={darkMode} />} />
              <Route path="/admin" element={<AdminRoute><AdminDashboard darkMode={darkMode} /></AdminRoute>} />
              <Route path="/admin/stats" element={<AdminRoute><AdminStats darkMode={darkMode} /></AdminRoute>} />
              <Route path="/admin/titles" element={<AdminRoute><AdminTitles darkMode={darkMode} /></AdminRoute>} />
              <Route path="/admin/photos" element={<AdminRoute><AdminPhotos darkMode={darkMode} /></AdminRoute>} />
              <Route path="/admin/photos/:id/review" element={<AdminRoute><PhotoReview darkMode={darkMode} /></AdminRoute>} />
              <Route path="/admin/review" element={<AdminRoute><ReviewChannels darkMode={darkMode} /></AdminRoute>} />
              <Route path="/admin/review/channel/:categoryId" element={<AdminRoute><ReviewQueue darkMode={darkMode} /></AdminRoute>} />
              <Route path="/admin/photos/review/random" element={<AdminRoute><AdminPhotos darkMode={darkMode} mode="review_random" /></AdminRoute>} />
              <Route path="/admin/watermark" element={<AdminRoute><WatermarkSettings darkMode={darkMode} /></AdminRoute>} />
              <Route path="/admin/glass" element={<AdminRoute><GlassSettings darkMode={darkMode} /></AdminRoute>} />
              <Route path="/admin/ai" element={<AdminRoute><AiSettings darkMode={darkMode} /></AdminRoute>} />
              <Route path="/admin/users"
                element={<AdminRoute><AdminUsers darkMode={darkMode} /></AdminRoute>} />
              <Route path="/admin/categories"
                element={<AdminRoute><AdminCategories darkMode={darkMode} /></AdminRoute>} />
              <Route path="/admin/groups"
                element={<AdminRoute><AdminGroups darkMode={darkMode} /></AdminRoute>} />
              <Route path="/admin/privileges"
                element={<AdminRoute><AdminPrivileges darkMode={darkMode} /></AdminRoute>} />
              <Route path="/admin/user-management"
                element={<AdminRoute><AdminUserManagement darkMode={darkMode} /></AdminRoute>} />
              <Route path="/admin/databases"
                element={<AdminRoute><AdminDatabases darkMode={darkMode} /></AdminRoute>} />
              <Route path="/admin/recycle-bin"
                element={<AdminRoute><AdminRecycleBin darkMode={darkMode} /></AdminRoute>} />
              <Route path="/admin/tickets"
                element={<AdminRoute><AdminTickets darkMode={darkMode} /></AdminRoute>} />
              <Route path="/admin/announcements"
                element={<AdminRoute><AdminAnnouncements darkMode={darkMode} /></AdminRoute>} />
              <Route path="/admin/rules"
                element={<AdminRoute><AdminRules darkMode={darkMode} /></AdminRoute>} />
              <Route path="/admin/forum"
                element={<AdminRoute><AdminForum darkMode={darkMode} /></AdminRoute>} />
              <Route path="/admin/featured"
                element={<AdminRoute><FeaturedManager darkMode={darkMode} /></AdminRoute>} />
              <Route path="/system"
                element={<SystemRoute><System darkMode={darkMode} /></SystemRoute>} />
            </Routes>
          </main>
          {!isSystemPage && !isFullscreenPage && <Footer darkMode={darkMode} />}
          {!isSystemPage && !isFullscreenPage && <AssistantBubble darkMode={darkMode} />}
      </SiteClosedGuard>
        </div>
  )
}

function App() {
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('transphotos_theme')
    if (saved && ['light', 'dark', 'glass'].includes(saved)) return saved
    const oldDark = localStorage.getItem('darkMode')
    if (oldDark !== null) return JSON.parse(oldDark) ? 'dark' : 'light'
    return 'light'
  })

  const darkMode = theme === 'dark'

  useEffect(() => {
    document.body.className = theme === 'glass' ? 'glass light' : theme
    localStorage.setItem('transphotos_theme', theme)
    localStorage.removeItem('darkMode')
  }, [theme])

  // 启动时拉取全站液态玻璃配置并注入 CSS 变量（公开接口，所有访客生效）
  useEffect(() => {
    let cancelled = false
    const hexToRgba = (hex, alpha) => {
      const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim())
      if (!m) return `rgba(255, 255, 255, ${alpha})`
      const n = parseInt(m[1], 16)
      return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
    }
    const clamp01 = v => Math.min(1, Math.max(0, Number(v) || 0))
    fetch('/api/glass-config')
      .then(res => res.json())
      .then(data => {
        if (cancelled || !data.success) return
        const g = { ...data.config }
        const vars = {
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
        }
        Object.entries(vars).forEach(([k, v]) => document.body.style.setProperty(k, v))
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  return (
    <AuthProvider>
      <Router>
        <ScrollToTop />
        <AppContent darkMode={darkMode} theme={theme} setTheme={setTheme} />
      </Router>
    </AuthProvider>
  )
}

export default App
