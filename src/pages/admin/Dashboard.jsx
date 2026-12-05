import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { LayoutDashboard, Image, Users, Tag, Shield, Crown, Award, Droplet, Database, Trash2, MessageSquare, Megaphone, Globe as Globe2, Power, ToggleLeft, ToggleRight, BookOpen, Zap, Star, Palette, Bot } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'

function AdminDashboard({ darkMode }) {
  const { user, authJsonHeaders, hasPermission, isSuperAdmin } = useAuth()
  const [summary, setSummary] = useState(null)
  const [siteConfig, setSiteConfig] = useState({ siteOpen: true, closedMessage: '' })
  const [savingSite, setSavingSite] = useState(false)
  const [siteMsg, setSiteMsg] = useState(null)

  useEffect(() => {
    const token = localStorage.getItem('transphotos_token')
    fetch('/api/admin/stats', {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => { if (data.success) setSummary(data.stats) })
      .catch(() => {})
  }, [])

  useEffect(() => {
    const token = localStorage.getItem('transphotos_token')
    fetch('/api/admin/site-config', {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => { if (data.success) setSiteConfig(data.config) })
      .catch(() => {})
  }, [])

  const toggleSite = async () => {
    setSavingSite(true)
    setSiteMsg(null)
    try {
      const newOpen = !siteConfig.siteOpen
      const res = await fetch('/api/admin/site-config', {
        method: 'PUT',
        headers: authJsonHeaders(),
        body: JSON.stringify({ siteOpen: newOpen, closedMessage: siteConfig.closedMessage })
      })
      const data = await res.json()
      if (data.success) {
        setSiteConfig(prev => ({ ...prev, siteOpen: newOpen }))
        setSiteMsg({ type: 'success', text: newOpen ? '网站已开启' : '网站已关闭，普通用户将看到关闭提示' })
        setTimeout(() => setSiteMsg(null), 4000)
      } else {
        setSiteMsg({ type: 'error', text: data.error || '操作失败' })
      }
    } catch (e) {
      setSiteMsg({ type: 'error', text: '操作失败: ' + e.message })
    } finally {
      setSavingSite(false)
    }
  }

  const updateClosedMessage = async (msg) => {
    setSiteConfig(prev => ({ ...prev, closedMessage: msg }))
    try {
      await fetch('/api/admin/site-config', {
        method: 'PUT',
        headers: authJsonHeaders(),
        body: JSON.stringify({ siteOpen: siteConfig.siteOpen, closedMessage: msg })
      })
    } catch {}
  }

  const canViewStats = hasPermission('system.view_stats') || hasPermission('admin.view_dashboard') || isSuperAdmin || user?.role === 'admin'
  const canViewTickets = hasPermission('tickets.view_all')
  const canViewAnnouncements = hasPermission('announcements.create') || hasPermission('announcements.edit') || hasPermission('announcements.delete')
  const canViewRules = hasPermission('rules.create') || hasPermission('rules.edit') || hasPermission('rules.delete')
  const canViewForum = hasPermission('forum.review') || hasPermission('forum.delete_all') || hasPermission('forum.pin') || hasPermission('forum.manage_categories')
  const canReviewPhotos = hasPermission('photos.review') || hasPermission('photos.view_pending')
  const canManageWatermark = hasPermission('system.watermark') || isSuperAdmin
  const canViewUsers = hasPermission('users.view_list')
  const canViewGroups = hasPermission('groups.view')
  const canViewPrivileges = isSuperAdmin || user?.role === 'admin'
  const canViewTitles = isSuperAdmin || user?.role === 'admin' || hasPermission('titles.create') || hasPermission('titles.edit') || hasPermission('titles.delete') || hasPermission('titles.grant') || hasPermission('titles.revoke')
  const canViewCategories = isSuperAdmin || user?.role === 'admin' || hasPermission('categories.create') || hasPermission('categories.edit') || hasPermission('categories.delete') || hasPermission('categories.manage_fields') || hasPermission('categories.reorder')
  const canViewDatabases = hasPermission('system.vehicle_db')
  const canViewRecycleBin = hasPermission('photos.recycle_bin')

  const menuItems = [
    { path: '/admin/stats', label: '数据总览', icon: <LayoutDashboard size={24} />, description: '查看平台数据概览与运行指标', color: '#6366f1', visible: canViewStats },
    { path: '/admin/review', label: '审核中心', icon: <Image size={24} />, description: '按分类通道审核用户上传的照片', color: '#10b981', visible: canReviewPhotos },
    { path: '/admin/tickets', label: '工单管理', icon: <MessageSquare size={24} />, description: '处理用户工单、回复问题、完结工单', color: '#f59e0b', visible: canViewTickets },
    { path: '/admin/announcements', label: '公告管理', icon: <Megaphone size={24} />, description: '发布、编辑和管理网站公告通知', color: '#8b5cf6', visible: canViewAnnouncements },
    { path: '/admin/rules', label: '规则管理', icon: <BookOpen size={24} />, description: '创建、编辑和管理网站规则', color: '#8b5cf6', visible: canViewRules },
    { path: '/admin/forum', label: '论坛管理', icon: <Globe2 size={24} />, description: '审核论坛帖子、管理置顶和精华内容', color: '#06b6d4', visible: canViewForum },
    { path: '/admin/photos', label: '照片管理', icon: <Image size={24} />, description: '查看和管理所有照片', color: '#14b8a6', visible: canReviewPhotos },
    { path: '/admin/watermark', label: '水印样式管理', icon: <Droplet size={24} />, description: '设置默认水印样式（文字、大小、位置）', color: '#06b6d4', visible: canManageWatermark },
    { path: '/admin/glass', label: '液态玻璃调参', icon: <Palette size={24} />, description: '自定义全站液态玻璃主题：背景光晕、玻璃白度、模糊强度、圆角等', color: '#8b5cf6', visible: isSuperAdmin },
    { path: '/admin/ai', label: 'AI 助手配置', icon: <Bot size={24} />, description: '接入 OpenAI 兼容服务，配置站内问答助手、每日额度与提示词', color: '#0ea5e9', visible: isSuperAdmin || user?.role === 'admin' },
    { path: '/admin/featured', label: '精选管理', icon: <Star size={24} />, description: '设置首页精选作品、排序与展示模式（经典/大图轮播）', color: '#f59e0b', visible: canReviewPhotos },
    { path: '/admin/user-management', label: '用户管理', icon: <Users size={24} />, description: '用户列表、用户组、称号库、特权管理（整合管理）', color: '#f59e0b', visible: canViewUsers },
    { path: '/admin/categories', label: '分类管理', icon: <Tag size={24} />, description: '管理图库分类标签、调整分类顺序', color: '#ec4899', visible: canViewCategories },
    { path: '/admin/databases', label: '数据库管理', icon: <Database size={24} />, description: '创建/编辑交通工具数据库及类别，审核照片时添加至数据库', color: '#6366f1', visible: canViewDatabases },
    { path: '/admin/recycle-bin', label: '回收站', icon: <Trash2 size={24} />, description: '恢复或永久删除已删除的照片（7天自动清理）', color: '#ef4444', visible: canViewRecycleBin }
  ]

  const visibleMenuItems = menuItems.filter(item => item.visible)

  return (
    <div style={{padding: '40px 20px', maxWidth: '1200px', margin: '0 auto'}}>
      <div style={{marginBottom: '30px', textAlign: 'center'}}>
        <div style={{fontSize: '48px', marginBottom: '8px'}}>
          <Crown size={48} color="#667eea" />
        </div>
        <h1 style={{fontSize: '32px', margin: '0 0 8px'}}>后台管理中心</h1>
        <p style={{opacity: 0.7, margin: 0}}>
          欢迎，{user?.username} [{isSuperAdmin ? '超级管理员' : user?.role === 'admin' ? '管理员' : '管理员'}]
        </p>
      </div>

      {/* 快速概览（小卡片） */}
      {summary && canViewStats && (
        <div className="glass-surface" style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '12px',
          marginBottom: '30px',
          padding: '16px',
          borderRadius: '12px',
          background: darkMode ? '#1f2937' : '#f9fafb'
        }}>
          <div style={{textAlign: 'center', padding: '8px'}}>
            <div style={{fontSize: '12px', opacity: 0.6, marginBottom: '4px'}}>摄影师数量</div>
            <div style={{fontSize: '20px', fontWeight: 'bold', color: '#3b82f6'}}>{summary.total_users}</div>
          </div>
          <div style={{textAlign: 'center', padding: '8px'}}>
            <div style={{fontSize: '12px', opacity: 0.6, marginBottom: '4px'}}>照片总数</div>
            <div style={{fontSize: '20px', fontWeight: 'bold', color: '#8b5cf6'}}>{summary.total_photos}</div>
          </div>
          <div style={{textAlign: 'center', padding: '8px'}}>
            <div style={{fontSize: '12px', opacity: 0.6, marginBottom: '4px'}}>待审核</div>
            <div style={{fontSize: '20px', fontWeight: 'bold', color: '#f59e0b'}}>{summary.pending_photos}</div>
          </div>
          <div style={{textAlign: 'center', padding: '8px'}}>
            <div style={{fontSize: '12px', opacity: 0.6, marginBottom: '4px'}}>已通过</div>
            <div style={{fontSize: '20px', fontWeight: 'bold', color: '#10b981'}}>{summary.approved_photos}</div>
          </div>
        </div>
      )}

      {/* 网站开关控制面板 - 仅系统账号可见 */}
      {user?.role === 'system' && (
        <>
          <div className="glass-surface" style={{
            marginBottom: '30px',
            padding: '20px',
            borderRadius: '12px',
            background: darkMode ? '#1f2937' : '#ffffff',
            border: `1px solid ${siteConfig.siteOpen ? (darkMode ? '#065f46' : '#a7f3d0') : (darkMode ? '#7f1d1d' : '#fecaca')}`,
            display: 'flex',
            alignItems: 'center',
            gap: '16px',
            flexWrap: 'wrap'
          }}>
        <div style={{
          width: '48px',
          height: '48px',
          borderRadius: '12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: siteConfig.siteOpen
            ? (darkMode ? '#064e3b' : '#ecfdf5')
            : (darkMode ? '#7f1d1d' : '#fef2f2'),
          color: siteConfig.siteOpen ? '#10b981' : '#ef4444',
          flexShrink: 0
        }}>
          <Power size={24} />
        </div>
        <div style={{ flex: 1, minWidth: '200px' }}>
          <div style={{ fontWeight: '600', fontSize: '16px', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            网站状态
            <span style={{
              fontSize: '12px',
              padding: '2px 8px',
              borderRadius: '10px',
              background: siteConfig.siteOpen
                ? (darkMode ? '#064e3b' : '#d1fae5')
                : (darkMode ? '#7f1d1d' : '#fee2e2'),
              color: siteConfig.siteOpen ? '#10b981' : '#ef4444',
              fontWeight: '500'
            }}>
              {siteConfig.siteOpen ? '运行中' : '已关闭'}
            </span>
          </div>
          <div style={{ fontSize: '13px', opacity: 0.7, marginBottom: '8px' }}>
            {siteConfig.siteOpen
              ? '网站正常开放，所有用户可以访问'
              : '网站已关闭，普通用户将看到维护页面'
            }
          </div>
          <input
            type="text"
            value={siteConfig.closedMessage}
            onChange={e => setSiteConfig(prev => ({ ...prev, closedMessage: e.target.value }))}
            onBlur={e => updateClosedMessage(e.target.value)}
            placeholder="关闭时显示的提示文字"
            style={{
              width: '100%',
              padding: '8px 12px',
              borderRadius: '8px',
              border: `1px solid ${darkMode ? '#374151' : '#d1d5db'}`,
              background: darkMode ? '#374151' : '#f9fafb',
              color: 'inherit',
              fontSize: '13px',
              outline: 'none'
            }}
          />
        </div>
        <button
          onClick={toggleSite}
          disabled={savingSite}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 20px',
            borderRadius: '10px',
            border: 'none',
            background: siteConfig.siteOpen
              ? 'linear-gradient(135deg, #ef4444, #dc2626)'
              : 'linear-gradient(135deg, #10b981, #059669)',
            color: '#fff',
            fontSize: '14px',
            fontWeight: '600',
            cursor: savingSite ? 'not-allowed' : 'pointer',
            opacity: savingSite ? 0.7 : 1,
            transition: 'all 0.2s',
            flexShrink: 0
          }}
        >
          {siteConfig.siteOpen ? <ToggleLeft size={20} /> : <ToggleRight size={20} />}
          {savingSite ? '处理中...' : (siteConfig.siteOpen ? '关闭网站' : '开启网站')}
        </button>
      </div>

      {siteMsg && (
        <div style={{
          marginBottom: '20px',
          padding: '10px 16px',
          borderRadius: '8px',
          background: siteMsg.type === 'success' ? (darkMode ? '#064e3b' : '#ecfdf5') : (darkMode ? '#7f1d1d' : '#fef2f2'),
          color: siteMsg.type === 'success' ? '#10b981' : '#ef4444',
          fontSize: '13px'
        }}>
          {siteMsg.text}
        </div>
      )}
        </>
      )}

      {/* 功能模块入口卡片 */}
      <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px'}}>
        {visibleMenuItems.map((item, i) => {
          return (
            <Link
              key={i}
              to={item.path}
              className="glass-surface"
              style={{
                display: 'block',
                padding: '24px',
                borderRadius: '16px',
                background: darkMode ? '#1f2937' : '#ffffff',
                border: `1px solid ${darkMode ? '#374151' : '#e5e7eb'}`,
                textDecoration: 'none',
                color: 'inherit',
                transition: 'all 0.2s',
                position: 'relative',
                overflow: 'hidden'
              }}
              onMouseOver={e => {
                e.currentTarget.style.transform = 'translateY(-4px)'
                e.currentTarget.style.boxShadow = '0 8px 20px rgba(0,0,0,0.08)'
              }}
              onMouseOut={e => {
                e.currentTarget.style.transform = 'translateY(0)'
                e.currentTarget.style.boxShadow = 'none'
              }}
            >
              <div style={{
                width: '56px',
                height: '56px',
                borderRadius: '14px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                marginBottom: '16px',
                background: `linear-gradient(135deg, ${item.color} 0%, #764ba2 100%)`
              }}>
                {item.icon}
              </div>
              <h3 style={{fontSize: '18px', margin: '0 0 8px 0'}}>{item.label}</h3>
              <p style={{fontSize: '14px', opacity: 0.6, margin: 0, lineHeight: 1.5}}>{item.description}</p>
            </Link>
          )
        })}
      </div>

      {visibleMenuItems.length === 0 && (
        <div className="glass-surface" style={{
          textAlign: 'center',
          padding: '60px 20px',
          borderRadius: '16px',
          background: darkMode ? '#1f2937' : '#f9fafb'
        }}>
          <Shield size={48} style={{ opacity: 0.3, marginBottom: '16px' }} />
          <p style={{ opacity: 0.6, margin: 0 }}>您目前没有可用的管理功能</p>
        </div>
      )}
    </div>
  )
}

export default AdminDashboard
