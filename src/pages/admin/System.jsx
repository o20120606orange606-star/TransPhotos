import { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Folder, File, FileText, Image, Code, ChevronRight, ChevronDown, ArrowLeft,
  Upload, Trash2, Edit3, Save, X, FolderPlus, HardDrive, Package, RefreshCw,
  AlertTriangle, CheckCircle, Home, Settings, Database, UploadCloud, LogOut, ArrowLeftCircle,
  Users, UserPlus, Shield, Crown, User, Key, Ban, Power, ToggleLeft, ToggleRight, Globe,
  Download, Mail, Send
} from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'
import './System.css'

function getFileIcon(name, isDirectory) {
  if (isDirectory) return <Folder size={18} className="icon-folder" />
  const ext = name.split('.').pop()?.toLowerCase()
  if (['js', 'jsx', 'ts', 'tsx', 'json', 'css', 'html', 'py', 'java', 'go', 'rs', 'vue'].includes(ext)) return <Code size={18} className="icon-code" />
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'ico', 'bmp'].includes(ext)) return <Image size={18} className="icon-image" />
  if (['md', 'txt', 'log', 'env', 'yml', 'yaml', 'ini', 'conf'].includes(ext)) return <FileText size={18} className="icon-text" />
  return <File size={18} className="icon-file" />
}

function formatSize(bytes) {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

function Breadcrumb({ path, onNavigate }) {
  const parts = path.split('/').filter(Boolean)
  return (
    <div className="sys-breadcrumb">
      <button onClick={() => onNavigate('')} title="根目录">
        <Home size={14} />
      </button>
      {parts.map((part, i) => {
        const fullPath = parts.slice(0, i + 1).join('/')
        return (
          <span key={i} className="sys-breadcrumb-item">
            <ChevronRight size={12} />
            <button onClick={() => onNavigate(fullPath)}>{part}</button>
          </span>
        )
      })}
    </div>
  )
}

function FileManager({ authHeaders, authJsonHeaders }) {
  const [currentPath, setCurrentPath] = useState('')
  const [items, setItems] = useState([])
  const [parentPath, setParentPath] = useState(null)
  const [loading, setLoading] = useState(true)
  const [selectedFile, setSelectedFile] = useState(null)
  const [editing, setEditing] = useState(false)
  const [editContent, setEditContent] = useState('')
  const [saving, setSaving] = useState(false)
  const [showNewDir, setShowNewDir] = useState(false)
  const [newDirName, setNewDirName] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState({ done: 0, total: 0 })
  const [dragOver, setDragOver] = useState(false)
  const [message, setMessage] = useState(null)
  const batchFileInputRef = useRef(null)

  const loadFiles = useCallback(async (dirPath) => {
    setLoading(true)
    try {
      const res = await fetch(`/api/system/files?path=${encodeURIComponent(dirPath)}`, { headers: authHeaders() })
      const data = await res.json()
      if (data.success) {
        setItems(data.items)
        setParentPath(data.parentPath)
        setCurrentPath(dirPath)
        setSelectedFile(null)
        setEditing(false)
      }
    } catch (e) {
      setMessage({ type: 'error', text: '加载失败: ' + e.message })
    } finally {
      setLoading(false)
    }
  }, [authHeaders])

  useEffect(() => { loadFiles('') }, [loadFiles])

  const showMsg = (text, type = 'info') => {
    setMessage({ text, type })
    setTimeout(() => setMessage(null), 3000)
  }

  const handleItemClick = (item) => {
    if (item.isDirectory) {
      loadFiles(item.path)
    } else {
      openFile(item)
    }
  }

  const openFile = async (item) => {
    setSelectedFile(item)
    setEditing(false)
    try {
      const res = await fetch(`/api/system/file/read?path=${encodeURIComponent(item.path)}`, { headers: authHeaders() })
      const data = await res.json()
      if (data.success) {
        if (data.type === 'text') {
          setEditContent(data.content)
          setSelectedFile({ ...item, fileContent: data.content, fileType: 'text', extension: data.extension })
        } else if (data.type === 'image') {
          setSelectedFile({ ...item, fileType: 'image', url: data.url })
        } else {
          setSelectedFile({ ...item, fileType: 'binary' })
        }
      }
    } catch (e) {
      showMsg('打开文件失败: ' + e.message, 'error')
    }
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const res = await fetch('/api/system/file/write', {
        method: 'POST',
        headers: authJsonHeaders(),
        body: JSON.stringify({ filePath: selectedFile.path, content: editContent })
      })
      const data = await res.json()
      if (data.success) {
        showMsg('文件保存成功', 'success')
        setEditing(false)
        setSelectedFile(prev => ({ ...prev, fileContent: editContent }))
        loadFiles(currentPath)
      } else {
        showMsg(data.error || '保存失败', 'error')
      }
    } catch (e) {
      showMsg('保存失败: ' + e.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (item) => {
    if (!confirm(`确定要删除 "${item.name}" 吗？此操作不可恢复！`)) return
    try {
      const res = await fetch(`/api/system/file?path=${encodeURIComponent(item.path)}`, {
        method: 'DELETE',
        headers: authHeaders()
      })
      const data = await res.json()
      if (data.success) {
        showMsg('删除成功', 'success')
        if (selectedFile && selectedFile.path === item.path) setSelectedFile(null)
        loadFiles(currentPath)
      } else {
        showMsg(data.error || '删除失败', 'error')
      }
    } catch (e) {
      showMsg('删除失败: ' + e.message, 'error')
    }
  }

  const handleBatchUpload = async (files) => {
    if (!files || files.length === 0) return
    const fileList = Array.from(files).filter(f => f.size > 0)
    if (fileList.length === 0) return

    setUploading(true)
    setUploadProgress({ done: 0, total: fileList.length })
    setShowUpload(false)
    let successCount = 0
    let failCount = 0

    try {
      const formData = new FormData()
      fileList.forEach(f => formData.append('files', f))
      formData.append('uploadDir', currentPath)

      const res = await fetch('/api/system/file/batch-upload', {
        method: 'POST',
        headers: authHeaders(),
        body: formData
      })
      const data = await res.json()
      if (data.success) {
        successCount = data.count
        showMsg(`成功上传 ${successCount} 个文件`, 'success')
        loadFiles(currentPath)
      } else {
        showMsg(data.error || '上传失败', 'error')
        failCount = fileList.length
      }
    } catch (e) {
      showMsg('上传失败: ' + e.message, 'error')
      failCount = fileList.length
    } finally {
      setUploading(false)
      setUploadProgress({ done: 0, total: 0 })
      if (batchFileInputRef.current) batchFileInputRef.current.value = ''
    }
  }

  const handleFileInputChange = (e) => {
    handleBatchUpload(e.target.files)
  }

  const handleDragOver = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setDragOver(true)
  }
  const handleDragLeave = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setDragOver(false)
  }
  const handleDrop = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setDragOver(false)
    handleBatchUpload(e.dataTransfer.files)
  }

  const handleCreateDir = async () => {
    if (!newDirName.trim()) return
    const dirPath = currentPath ? `${currentPath}/${newDirName.trim()}` : newDirName.trim()
    try {
      const res = await fetch('/api/system/dir/create', {
        method: 'POST',
        headers: authJsonHeaders(),
        body: JSON.stringify({ dirPath })
      })
      const data = await res.json()
      if (data.success) {
        showMsg('目录创建成功', 'success')
        setShowNewDir(false)
        setNewDirName('')
        loadFiles(currentPath)
      } else {
        showMsg(data.error || '创建失败', 'error')
      }
    } catch (e) {
      showMsg('创建失败: ' + e.message, 'error')
    }
  }

  return (
    <div className="sys-file-manager">
      <div className="sys-fm-toolbar">
        <Breadcrumb path={currentPath} onNavigate={loadFiles} />
        <div className="sys-fm-actions">
          <button onClick={() => loadFiles(currentPath)} title="刷新"><RefreshCw size={15} /></button>
          <button onClick={() => setShowNewDir(true)} title="新建文件夹"><FolderPlus size={15} /></button>
          <button onClick={() => batchFileInputRef.current?.click()} title="批量上传文件"><Upload size={15} /></button>
        </div>
        <input
          type="file" ref={batchFileInputRef} onChange={handleFileInputChange} multiple
          style={{ display: 'none' }}
        />
      </div>

      {uploading && (
        <div className="sys-upload-progress">
          <Upload size={16} className="spin" />
          <span>正在上传文件...</span>
        </div>
      )}

      {dragOver && (
        <div
          className="sys-drop-overlay"
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <Upload size={48} />
          <p>松开鼠标上传文件到当前目录</p>
        </div>
      )}

      {message && (
        <div className={`sys-msg sys-msg-${message.type}`}>
          {message.type === 'success' && <CheckCircle size={14} />}
          {message.type === 'error' && <AlertTriangle size={14} />}
          {message.text}
        </div>
      )}

      <div className="sys-fm-body"
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className="sys-fm-list">
          {loading ? (
            <div className="sys-loading"><div className="spinner"></div> 加载中...</div>
          ) : (
            <>
              {parentPath !== null && currentPath !== '' && (
                <div className="sys-file-item parent" onClick={() => loadFiles(parentPath)}>
                  <span className="sys-file-icon"><ArrowLeft size={18} /></span>
                  <span className="sys-file-name">..</span>
                </div>
              )}
              {items.map(item => (
                <div
                  key={item.path}
                  className={`sys-file-item ${selectedFile?.path === item.path ? 'active' : ''}`}
                  onClick={() => handleItemClick(item)}
                >
                  <span className="sys-file-icon">{getFileIcon(item.name, item.isDirectory)}</span>
                  <span className="sys-file-name">{item.name}</span>
                  <span className="sys-file-size">{item.sizeFormatted}</span>
                  <span className="sys-file-actions" onClick={e => e.stopPropagation()}>
                    <button
                      className="sys-action-btn del"
                      onClick={() => handleDelete(item)}
                      title="删除"
                    >
                      <Trash2 size={13} />
                    </button>
                  </span>
                </div>
              ))}
            </>
          )}
        </div>

        <div className="sys-fm-preview">
          {selectedFile ? (
            <div className="sys-file-viewer">
              <div className="sys-file-viewer-header">
                <span className="sys-file-viewer-name">{selectedFile.name}</span>
                <div>
                  {selectedFile.fileType === 'text' && !editing && (
                    <button className="sys-btn" onClick={() => setEditing(true)}><Edit3 size={13} /> 编辑</button>
                  )}
                  {editing && (
                    <>
                      <button className="sys-btn primary" onClick={handleSave} disabled={saving}>
                        {saving ? '保存中...' : <><Save size={13} /> 保存</>}
                      </button>
                      <button className="sys-btn" onClick={() => { setEditing(false); setEditContent(selectedFile.fileContent || '') }}>
                        <X size={13} /> 取消
                      </button>
                    </>
                  )}
                  <button className="sys-btn" onClick={() => setSelectedFile(null)}><X size={13} /></button>
                </div>
              </div>
              <div className="sys-file-viewer-body">
                {selectedFile.fileType === 'text' && (
                  editing ? (
                    <textarea
                      className="sys-code-editor"
                      value={editContent}
                      onChange={e => setEditContent(e.target.value)}
                      spellCheck={false}
                    />
                  ) : (
                    <pre className="sys-code-preview"><code>{selectedFile.fileContent}</code></pre>
                  )
                )}
                {selectedFile.fileType === 'image' && (
                  <div className="sys-image-preview">
                    <img src={selectedFile.url} alt={selectedFile.name} />
                  </div>
                )}
                {selectedFile.fileType === 'binary' && (
                  <div className="sys-binary-preview">
                    <File size={48} />
                    <p>二进制文件，无法在线预览</p>
                    <p className="sys-binary-info">大小: {selectedFile.sizeFormatted}</p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="sys-no-selection">
              <FileText size={40} />
              <p>选择文件查看内容</p>
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {showNewDir && (
          <motion.div
            className="sys-modal-overlay"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => { setShowNewDir(false); setNewDirName('') }}
          >
            <motion.div
              className="sys-modal"
              initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
              onClick={e => e.stopPropagation()}
            >
              <h3>新建文件夹</h3>
              <input
                type="text"
                className="sys-input"
                placeholder="文件夹名称"
                value={newDirName}
                onChange={e => setNewDirName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleCreateDir()}
                autoFocus
              />
              <div className="sys-modal-actions">
                <button className="sys-btn" onClick={() => { setShowNewDir(false); setNewDirName('') }}>取消</button>
                <button className="sys-btn primary" onClick={handleCreateDir}>创建</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function StoragePanel({ authHeaders }) {
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)

  const loadStats = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/system/storage', { headers: authHeaders() })
      const data = await res.json()
      if (data.success) setStats(data)
    } catch {}
    setLoading(false)
  }, [authHeaders])

  useEffect(() => { loadStats() }, [loadStats])

  if (loading) return <div className="sys-loading"><div className="spinner"></div> 加载中...</div>
  if (!stats) return <div className="sys-error">加载失败</div>

  const colors = ['#6366f1', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#3b82f6', '#ef4444', '#6b7280']

  return (
    <div className="sys-storage">
      <div className="sys-storage-header">
        <HardDrive size={20} />
        <div>
          <div className="sys-storage-total">{stats.totalSizeFormatted}</div>
          <div className="sys-storage-count">{stats.totalFiles} 个文件, {stats.totalDirs} 个文件夹</div>
        </div>
        <button className="sys-btn" onClick={loadStats} title="刷新"><RefreshCw size={14} /></button>
      </div>
      <div className="sys-storage-bar">
        {stats.breakdown.map((item, i) => (
          <div
            key={item.name}
            className="sys-storage-segment"
            style={{ width: item.percent + '%', background: colors[i % colors.length] }}
            title={`${item.name}: ${item.sizeFormatted} (${item.percent}%)`}
          />
        ))}
      </div>
      <div className="sys-storage-legend">
        {stats.breakdown.map((item, i) => (
          <div key={item.name} className="sys-legend-item">
            <span className="sys-legend-dot" style={{ background: colors[i % colors.length] }} />
            <span className="sys-legend-name">{item.name}</span>
            <span className="sys-legend-size">{item.sizeFormatted}</span>
            <span className="sys-legend-percent">{item.percent}%</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function UpgradePanel({ authHeaders }) {
  const [uploading, setUploading] = useState(false)
  const [task, setTask] = useState(null)
  const [status, setStatus] = useState('idle') // idle | uploading | running | completed | failed
  const fileRef = useRef(null)
  const pollRef = useRef(null)

  const loadTask = useCallback(async () => {
    try {
      const res = await fetch('/api/system/upgrade/task', { headers: authHeaders() })
      const data = await res.json()
      if (data.success && data.task) {
        setTask(data.task)
        setStatus(data.task.status)
      }
    } catch { /* 升级重启期间接口暂时不可用，忽略，继续轮询 */ }
  }, [authHeaders])

  useEffect(() => {
    loadTask()
    pollRef.current = setInterval(loadTask, 2000)
    return () => clearInterval(pollRef.current)
  }, [loadTask])

  const handleUpgrade = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.name.endsWith('.zip')) {
      alert('请上传zip格式的升级包')
      return
    }
    if (!confirm('升级将自动关闭网站，并在后台完成：备份代码 → 更新文件 → 迁移数据 → 重新开站。\n\n期间你可离开此页面，随时回来查看进度。确定继续吗？')) return

    setUploading(true)
    const formData = new FormData()
    formData.append('package', file)
    try {
      const res = await fetch('/api/system/upgrade', {
        method: 'POST',
        headers: { Authorization: authHeaders().Authorization },
        body: formData
      })
      const data = await res.json()
      if (!data.success) {
        alert(data.error || '升级启动失败')
        setStatus('idle')
      } else {
        setStatus('starting')
        alert(data.message || '升级已开始，网站将在几秒内进入维护模式')
        loadTask()
      }
    } catch (err) {
      alert('升级启动失败: ' + err.message)
      setStatus('idle')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const isRunning = status === 'running' || status === 'starting'
  const pct = task ? Math.max(0, Math.min(100, Math.round(task.progress || 0))) : 0

  return (
    <div className="sys-upgrade">
      <div className="sys-upgrade-header">
        <UploadCloud size={24} />
        <div>
          <h3>网站升级</h3>
          <p>上传升级包（zip格式），系统将自动关闭网站并在后台完成升级。完成后会重新开站。</p>
        </div>
      </div>

      {task && (
        <div className="sys-upgrade-status">
          <div className="sys-upgrade-status-head">
            <span className={`status-badge status-${task.status}`}>
              {task.status === 'running' ? '升级中' : task.status === 'completed' ? '升级完成' : task.status === 'failed' ? '升级失败' : '待处理'}
            </span>
            {task.stage && <span className="field-stage">当前阶段：<strong>{task.stage}</strong></span>}
            {task.packageInfo?.version && <span className="field-ver">目标版本：<code>v{task.packageInfo.version}</code></span>}
          </div>

          <div className="sys-progress">
            <div className="sys-progress-bar">
              <div className="sys-progress-fill" style={{ width: pct + '%' }} />
            </div>
            <div className="sys-progress-label">{pct}%</div>
          </div>

          {task.log && task.log.length > 0 && (
            <div className="sys-upgrade-log">
              {task.log.slice(-60).map((l, i) => (
                <div key={i} className={`log-line log-${l.level}`}>
                  <span className="log-time">[{new Date(l.time).toLocaleTimeString()}]</span>
                  <span className="log-msg">{l.msg}</span>
                </div>
              ))}
            </div>
          )}

          {task.status === 'failed' && task.error && (
            <div className="sys-upgrade-result error">
              <AlertTriangle size={20} />
              <div><h4>升级失败</h4><p>{task.error}</p></div>
            </div>
          )}

          {task.status === 'completed' && (
            <div className="sys-upgrade-result success">
              <CheckCircle size={20} />
              <div>
                <h4>升级完成！网站已重新开启</h4>
                <p>备份目录: <code>{task.backupDir}</code></p>
                {task.migration && (
                  <p className="sys-upgrade-tip">
                    数据迁移：{Object.keys(task.migration).filter(k => task.migration[k]?.added?.length).map(k =>
                      `${k} 新增 ${task.migration[k]?.added.join(', ')}`).join('；') || '无需变更'}
                  </p>
                )}
                {task.results?.overwritten?.length > 0 && (
                  <p><strong>已更新:</strong> {task.results.overwritten.join(', ')}</p>
                )}
                {task.results?.preserved?.length > 0 && (
                  <p><strong>已保留（数据目录）:</strong> {task.results.preserved.join(', ')}</p>
                )}
                {task.restartRequired && <p className="sys-upgrade-tip">代码已更新，请手动重启服务以应用新代码。</p>}
              </div>
            </div>
          )}
        </div>
      )}

      {!isRunning && status !== 'running' && (
        <div className="sys-upgrade-info">
          <h4><Database size={14} /> 受保护的数据目录（不会覆盖已有内容，仅自动补齐新字段）：</h4>
          <ul>
            <li><code>data/</code> - 用户数据、照片信息、评论等JSON数据（自动迁移新增字段并设默认值）</li>
            <li><code>uploads/</code> - 用户上传的照片、头像、附件</li>
          </ul>
          <h4><Package size={14} /> 将会被更新的文件：</h4>
          <ul>
            <li><code>src/</code> - 前端源代码</li>
            <li><code>server/</code> - 后端源代码（含数据迁移脚本）</li>
            <li><code>index.html</code>, <code>package.json</code>, <code>vite.config.js</code> 等根目录文件</li>
          </ul>
          <p className="sys-upgrade-note">
            <AlertTriangle size={14} />
            升级前系统会自动备份当前代码与数据。node_modules 将被跳过。
          </p>
        </div>
      )}

      <div className="sys-upgrade-upload">
        <input type="file" accept=".zip" ref={fileRef} onChange={handleUpgrade} style={{ display: 'none' }} />
        <button
          className="sys-btn primary large"
          onClick={() => fileRef.current?.click()}
          disabled={uploading || isRunning}
        >
          {uploading ? (
            <><RefreshCw size={16} className="spin" /> 上传中...</>
          ) : isRunning ? (
            <><RefreshCw size={16} className="spin" /> 升级进行中，可离开页面稍后再来...</>
          ) : (
            <><Upload size={16} /> 选择升级包上传</>
          )}
        </button>
        {status !== 'idle' && <button className="sys-btn" style={{ marginLeft: 12 }} onClick={loadTask}><RefreshCw size={14} /> 刷新进度</button>}
      </div>
    </div>
  )
}

function BackupManager({ authHeaders, authJsonHeaders }) {
  const [backups, setBackups] = useState([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [includeUploads, setIncludeUploads] = useState(true)
  const [result, setResult] = useState(null)
  const restoreFileRef = useRef(null)

  const loadBackups = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/system/backups', { headers: authJsonHeaders() })
      const data = await res.json()
      if (data.success) {
        setBackups(data.backups)
      }
    } catch (e) {
      console.error('加载备份列表失败:', e)
    } finally {
      setLoading(false)
    }
  }, [authJsonHeaders])

  useEffect(() => {
    loadBackups()
  }, [loadBackups])

  const handleCreateBackup = async () => {
    if (!confirm(`确定要创建数据备份吗？${includeUploads ? '将包含上传文件。' : '不包含上传文件。'}`)) return
    
    setCreating(true)
    setResult(null)
    try {
      const res = await fetch('/api/system/backups/create', {
        method: 'POST',
        headers: authJsonHeaders(),
        body: JSON.stringify({ includeUploads })
      })
      const data = await res.json()
      if (data.success) {
        setResult({ type: 'success', text: '备份创建成功！' })
        loadBackups()
      } else {
        setResult({ type: 'error', text: data.error || '创建失败' })
      }
    } catch (e) {
      setResult({ type: 'error', text: '创建失败: ' + e.message })
    } finally {
      setCreating(false)
    }
  }

  const handleDownload = async (filename) => {
    try {
      const res = await fetch(`/api/system/backups/${encodeURIComponent(filename)}/download`, {
        headers: authJsonHeaders()
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || '下载失败')
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (e) {
      alert('下载失败: ' + e.message)
    }
  }

  const handleDelete = async (filename) => {
    if (!confirm(`确定要删除备份 "${filename}" 吗？此操作不可撤销。`)) return
    
    try {
      const res = await fetch(`/api/system/backups/${encodeURIComponent(filename)}`, {
        method: 'DELETE',
        headers: authJsonHeaders()
      })
      const data = await res.json()
      if (data.success) {
        loadBackups()
      } else {
        alert(data.error || '删除失败')
      }
    } catch (e) {
      alert('删除失败: ' + e.message)
    }
  }

  const handleRestore = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.name.endsWith('.zip')) {
      alert('请上传zip格式的备份文件')
      return
    }
    if (!confirm('警告：恢复备份将覆盖当前所有数据！建议先创建当前数据的备份。确定继续吗？')) return
    if (!confirm('再次确认：此操作将覆盖所有数据，且无法撤销。确定继续吗？')) return

    setRestoring(true)
    setResult(null)
    const formData = new FormData()
    formData.append('backup', file)
    try {
      const res = await fetch('/api/system/backups/restore', {
        method: 'POST',
        headers: authHeaders(),
        body: formData
      })
      const data = await res.json()
      if (data.success) {
        setResult({ type: 'success', text: `恢复成功！共恢复 ${data.restored_count} 个文件。请刷新页面查看。` })
        loadBackups()
      } else {
        setResult({ type: 'error', text: data.error || '恢复失败' })
      }
    } catch (e) {
      setResult({ type: 'error', text: '恢复失败: ' + e.message })
    } finally {
      setRestoring(false)
      if (restoreFileRef.current) restoreFileRef.current.value = ''
    }
  }

  const formatDate = (dateStr) => {
    const d = new Date(dateStr)
    return d.toLocaleString('zh-CN')
  }

  return (
    <div className="sys-backup">
      <div className="sys-backup-actions">
        <div className="sys-backup-create">
          <h3><Database size={20} /> 创建数据备份</h3>
          <p className="sys-backup-desc">将网站所有数据（用户、照片、评论、工单、论坛等）打包为 ZIP 文件</p>
          <div className="sys-backup-options">
            <label className="sys-checkbox">
              <input
                type="checkbox"
                checked={includeUploads}
                onChange={e => setIncludeUploads(e.target.checked)}
                disabled={creating}
              />
              包含上传文件（照片、视频、附件等）
            </label>
          </div>
          <button
            className="sys-btn primary"
            onClick={handleCreateBackup}
            disabled={creating}
          >
            {creating ? (
              <><RefreshCw size={16} className="spin" /> 创建中...</>
            ) : (
              <><Package size={16} /> 创建备份</>
            )}
          </button>
        </div>

        <div className="sys-backup-restore">
          <h3><UploadCloud size={20} /> 恢复数据备份</h3>
          <p className="sys-backup-desc">上传之前的备份文件，恢复网站数据（将覆盖当前数据）</p>
          <div className="sys-backup-warning">
            <AlertTriangle size={16} />
            <span>警告：恢复操作将覆盖所有当前数据，请谨慎操作！</span>
          </div>
          <input
            type="file"
            accept=".zip"
            ref={restoreFileRef}
            onChange={handleRestore}
            style={{ display: 'none' }}
          />
          <button
            className="sys-btn danger"
            onClick={() => restoreFileRef.current?.click()}
            disabled={restoring}
          >
            {restoring ? (
              <><RefreshCw size={16} className="spin" /> 恢复中...</>
            ) : (
              <><Upload size={16} /> 上传并恢复</>
            )}
          </button>
        </div>
      </div>

      {result && (
        <div className={`sys-backup-result ${result.type}`}>
          {result.type === 'success' ? <CheckCircle size={20} /> : <AlertTriangle size={20} />}
          <span>{result.text}</span>
        </div>
      )}

      <div className="sys-backup-list">
        <h3>备份列表</h3>
        {loading ? (
          <div className="sys-loading"><div className="spinner"></div> 加载中...</div>
        ) : backups.length === 0 ? (
          <div className="sys-empty">
            <Package size={48} />
            <p>暂无备份文件</p>
          </div>
        ) : (
          <div className="sys-backup-items">
            {backups.map((backup, idx) => (
              <div key={idx} className="sys-backup-item">
                <div className="sys-backup-item-icon">
                  <Package size={32} />
                </div>
                <div className="sys-backup-item-info">
                  <div className="sys-backup-item-name">{backup.name}</div>
                  <div className="sys-backup-item-meta">
                    <span>{backup.sizeFormatted}</span>
                    <span>·</span>
                    <span>{formatDate(backup.created_at)}</span>
                  </div>
                </div>
                <div className="sys-backup-item-actions">
                  <button
                    className="sys-btn small"
                    onClick={() => handleDownload(backup.name)}
                  >
                    <Download size={14} /> 下载
                  </button>
                  <button
                    className="sys-btn small danger"
                    onClick={() => handleDelete(backup.name)}
                  >
                    <Trash2 size={14} /> 删除
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function UserManager({ authHeaders, authJsonHeaders }) {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [showAdd, setShowAdd] = useState(false)
  const [newUser, setNewUser] = useState({ username: '', password: '', email: '', role: 'user' })
  const [message, setMessage] = useState(null)
  const [resetPwdFor, setResetPwdFor] = useState(null)
  const [newPassword, setNewPassword] = useState('')

  const loadUsers = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/system/users', { headers: authHeaders() })
      const data = await res.json()
      if (data.success) setUsers(data.users)
    } catch {}
    setLoading(false)
  }, [authHeaders])

  useEffect(() => { loadUsers() }, [loadUsers])

  const showMsg = (text, type = 'info') => {
    setMessage({ text, type })
    setTimeout(() => setMessage(null), 3000)
  }

  const handleAddUser = async () => {
    if (!newUser.username || !newUser.password) { showMsg('用户名和密码必填', 'error'); return }
    try {
      const res = await fetch('/api/system/users', {
        method: 'POST', headers: authJsonHeaders(),
        body: JSON.stringify(newUser)
      })
      const data = await res.json()
      if (data.success) {
        showMsg('用户创建成功', 'success')
        setShowAdd(false)
        setNewUser({ username: '', password: '', email: '', role: 'user' })
        loadUsers()
      } else { showMsg(data.error || '创建失败', 'error') }
    } catch (e) { showMsg('创建失败: ' + e.message, 'error') }
  }

  const handleRoleChange = async (userId, newRole) => {
    try {
      const res = await fetch(`/api/system/users/${userId}/role`, {
        method: 'PUT', headers: authJsonHeaders(),
        body: JSON.stringify({ role: newRole })
      })
      const data = await res.json()
      if (data.success) {
        showMsg('角色已更新', 'success')
        loadUsers()
      } else { showMsg(data.error || '更新失败', 'error') }
    } catch (e) { showMsg('更新失败: ' + e.message, 'error') }
  }

  const handleStatusChange = async (userId, newStatus) => {
    try {
      const res = await fetch(`/api/system/users/${userId}/status`, {
        method: 'PUT', headers: authJsonHeaders(),
        body: JSON.stringify({ status: newStatus })
      })
      const data = await res.json()
      if (data.success) {
        showMsg('状态已更新', 'success')
        loadUsers()
      } else { showMsg(data.error || '更新失败', 'error') }
    } catch (e) { showMsg('更新失败: ' + e.message, 'error') }
  }

  const handleDelete = async (u) => {
    if (!confirm(`确定删除用户 "${u.username}" 吗？`)) return
    try {
      const res = await fetch(`/api/system/users/${u.id}`, {
        method: 'DELETE', headers: authHeaders()
      })
      const data = await res.json()
      if (data.success) { showMsg('用户已删除', 'success'); loadUsers() }
      else { showMsg(data.error || '删除失败', 'error') }
    } catch (e) { showMsg('删除失败: ' + e.message, 'error') }
  }

  const handleResetPwd = async () => {
    if (!newPassword || newPassword.length < 6) { showMsg('密码至少6位', 'error'); return }
    try {
      const res = await fetch(`/api/system/users/${resetPwdFor.id}/password`, {
        method: 'PUT', headers: authJsonHeaders(),
        body: JSON.stringify({ password: newPassword })
      })
      const data = await res.json()
      if (data.success) {
        showMsg('密码已重置', 'success')
        setResetPwdFor(null)
        setNewPassword('')
      } else { showMsg(data.error || '重置失败', 'error') }
    } catch (e) { showMsg('重置失败: ' + e.message, 'error') }
  }

  const roleLabels = {
    superadmin: { text: '超级管理员', color: '#8b5cf6', icon: <Crown size={12} /> },
    admin: { text: '管理员', color: '#3b82f6', icon: <Shield size={12} /> },
    system: { text: '系统', color: '#6366f1', icon: <Settings size={12} /> },
    user: { text: '普通用户', color: '#6b7280', icon: <User size={12} /> }
  }

  const statusLabels = {
    active: { text: '正常', color: '#10b981' },
    suspended: { text: '已暂停', color: '#f59e0b' },
    banned: { text: '已封禁', color: '#ef4444' }
  }

  return (
    <div className="sys-users">
      <div className="sys-users-toolbar">
        <h3><Users size={18} /> 用户管理</h3>
        <button className="sys-btn primary" onClick={() => setShowAdd(true)}>
          <UserPlus size={14} /> 添加用户
        </button>
      </div>

      {message && (
        <div className={`sys-msg sys-msg-${message.type}`}>
          {message.type === 'success' && <CheckCircle size={14} />}
          {message.type === 'error' && <AlertTriangle size={14} />}
          {message.text}
        </div>
      )}

      {loading ? (
        <div className="sys-loading"><div className="spinner"></div> 加载中...</div>
      ) : (
        <div className="sys-users-list">
          {users.map(u => {
            const rl = roleLabels[u.role] || roleLabels.user
            const sl = statusLabels[u.status] || statusLabels.active
            return (
              <div key={u.id} className="sys-user-row">
                <div className="sys-user-info">
                  <div className="sys-user-avatar">
                    {u.avatar ? <img src={u.avatar} alt="" /> : <User size={20} />}
                  </div>
                  <div>
                    <div className="sys-user-name">
                      {u.name}
                      <span className="sys-user-role" style={{ background: rl.color + '20', color: rl.color }}>
                        {rl.icon} {rl.text}
                      </span>
                    </div>
                    <div className="sys-user-meta">@{u.username} {u.email && ` · ${u.email}`}</div>
                    <div className="sys-user-status" style={{ color: sl.color }}>{sl.text}</div>
                  </div>
                </div>
                <div className="sys-user-actions">
                  {u.role !== 'system' && (
                    <>
                      <select
                        className="sys-select"
                        value={u.role}
                        onChange={e => handleRoleChange(u.id, e.target.value)}
                      >
                        <option value="user">普通用户</option>
                        <option value="admin">管理员</option>
                        <option value="superadmin">超级管理员</option>
                      </select>
                      <select
                        className="sys-select"
                        value={u.status}
                        onChange={e => handleStatusChange(u.id, e.target.value)}
                      >
                        <option value="active">正常</option>
                        <option value="suspended">暂停</option>
                        <option value="banned">封禁</option>
                      </select>
                      <button className="sys-action-btn" onClick={() => setResetPwdFor(u)} title="重置密码">
                        <Key size={13} />
                      </button>
                      <button className="sys-action-btn del" onClick={() => handleDelete(u)} title="删除用户">
                        <Trash2 size={13} />
                      </button>
                    </>
                  )}
                  {u.role === 'system' && <span className="sys-badge-locked">受保护</span>}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <AnimatePresence>
        {showAdd && (
          <motion.div className="sys-modal-overlay"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setShowAdd(false)}>
            <motion.div className="sys-modal"
              initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
              onClick={e => e.stopPropagation()}>
              <h3>添加用户</h3>
              <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <input type="text" className="sys-input" placeholder="用户名"
                  value={newUser.username} onChange={e => setNewUser(p => ({ ...p, username: e.target.value }))} />
                <input type="password" className="sys-input" placeholder="密码"
                  value={newUser.password} onChange={e => setNewUser(p => ({ ...p, password: e.target.value }))} />
                <input type="email" className="sys-input" placeholder="邮箱（可选）"
                  value={newUser.email} onChange={e => setNewUser(p => ({ ...p, email: e.target.value }))} />
                <select className="sys-input" value={newUser.role}
                  onChange={e => setNewUser(p => ({ ...p, role: e.target.value }))}>
                  <option value="user">普通用户</option>
                  <option value="admin">管理员</option>
                  <option value="superadmin">超级管理员</option>
                </select>
              </div>
              <div className="sys-modal-actions">
                <button className="sys-btn" onClick={() => setShowAdd(false)}>取消</button>
                <button className="sys-btn primary" onClick={handleAddUser}>创建</button>
              </div>
            </motion.div>
          </motion.div>
        )}
        {resetPwdFor && (
          <motion.div className="sys-modal-overlay"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => { setResetPwdFor(null); setNewPassword('') }}>
            <motion.div className="sys-modal"
              initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
              onClick={e => e.stopPropagation()}>
              <h3>重置密码 - {resetPwdFor.username}</h3>
              <input type="password" className="sys-input" placeholder="新密码（至少6位）" autoFocus
                value={newPassword} onChange={e => setNewPassword(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleResetPwd()} />
              <div className="sys-modal-actions">
                <button className="sys-btn" onClick={() => { setResetPwdFor(null); setNewPassword('') }}>取消</button>
                <button className="sys-btn primary" onClick={handleResetPwd}>确认重置</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function SiteControl({ authJsonHeaders }) {
  const [siteConfig, setSiteConfig] = useState({ siteOpen: true, closedMessage: '' })
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState(null)

  useEffect(() => {
    fetch('/api/admin/site-config', { headers: authJsonHeaders() })
      .then(r => r.json())
      .then(d => { if (d.success) setSiteConfig(d.config) })
      .catch(() => {})
  }, [authJsonHeaders])

  const toggle = async () => {
    setSaving(true)
    setMsg(null)
    try {
      const newOpen = !siteConfig.siteOpen
      const res = await fetch('/api/admin/site-config', {
        method: 'PUT', headers: authJsonHeaders(),
        body: JSON.stringify({ siteOpen: newOpen, closedMessage: siteConfig.closedMessage })
      })
      const d = await res.json()
      if (d.success) {
        setSiteConfig(p => ({ ...p, siteOpen: newOpen }))
        setMsg({ type: 'success', text: newOpen ? '网站已开启' : '网站已关闭！退出后普通用户将看到关闭页面，可通过右上角隐藏区域登录系统账号重新开启。' })
      } else { setMsg({ type: 'error', text: d.error || '操作失败' }) }
    } catch (e) { setMsg({ type: 'error', text: '操作失败: ' + e.message }) }
    setSaving(false)
  }

  const updateMsg = async (m) => {
    setSiteConfig(p => ({ ...p, closedMessage: m }))
    try {
      await fetch('/api/admin/site-config', {
        method: 'PUT', headers: authJsonHeaders(),
        body: JSON.stringify({ siteOpen: siteConfig.siteOpen, closedMessage: m })
      })
    } catch {}
  }

  return (
    <div className="sys-site-control">
      <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '20px' }}>
        <Globe size={20} /> 网站开关控制
      </h3>

      <div style={{
        padding: '30px',
        borderRadius: '12px',
        background: siteConfig.siteOpen ? 'rgba(16, 185, 129, 0.05)' : 'rgba(239, 68, 68, 0.05)',
        border: `2px solid ${siteConfig.siteOpen ? '#10b981' : '#ef4444'}`,
        textAlign: 'center'
      }}>
        <div style={{
          width: '80px', height: '80px', borderRadius: '50%',
          background: siteConfig.siteOpen
            ? 'linear-gradient(135deg, #10b981, #059669)'
            : 'linear-gradient(135deg, #ef4444, #dc2626)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: 'white', margin: '0 auto 20px'
        }}>
          <Power size={36} />
        </div>
        <div style={{ fontSize: '24px', fontWeight: '700', marginBottom: '8px' }}>
          {siteConfig.siteOpen ? '网站运行中' : '网站已关闭'}
        </div>
        <div style={{ fontSize: '14px', opacity: 0.7, marginBottom: '24px', maxWidth: '500px', margin: '0 auto 24px' }}>
          {siteConfig.siteOpen
            ? '所有用户可以正常访问网站。点击下方按钮关闭网站后，普通用户将看到维护提示页。'
            : '普通用户无法访问网站，仅可看到关闭提示页面。请在开启网站后再退出登录。'
          }
        </div>
        <button
          onClick={toggle}
          disabled={saving}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: '8px',
            padding: '12px 32px', borderRadius: '10px', border: 'none',
            background: siteConfig.siteOpen
              ? 'linear-gradient(135deg, #ef4444, #dc2626)'
              : 'linear-gradient(135deg, #10b981, #059669)',
            color: '#fff', fontSize: '16px', fontWeight: '600',
            cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1
          }}
        >
          {saving ? '处理中...' : (siteConfig.siteOpen ? <><ToggleLeft size={20} /> 关闭网站</> : <><ToggleRight size={20} /> 开启网站</>)}
        </button>
      </div>

      <div style={{ marginTop: '24px' }}>
        <label style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '14px' }}>
          关闭时显示的提示文字：
        </label>
        <textarea
          value={siteConfig.closedMessage}
          onChange={e => setSiteConfig(p => ({ ...p, closedMessage: e.target.value }))}
          onBlur={e => updateMsg(e.target.value)}
          placeholder="欢迎来到Transphotos，网站尚未开启，请耐心等待！"
          style={{
            width: '100%', minHeight: '80px', padding: '12px', borderRadius: '8px',
            border: '1px solid #d1d5db', fontSize: '14px', resize: 'vertical',
            fontFamily: 'inherit'
          }}
        />
      </div>

      {msg && (
        <div style={{
          marginTop: '16px', padding: '12px 16px', borderRadius: '8px',
          background: msg.type === 'success' ? '#ecfdf5' : '#fef2f2',
          color: msg.type === 'success' ? '#065f46' : '#991b1b',
          fontSize: '13px', border: `1px solid ${msg.type === 'success' ? '#a7f3d0' : '#fecaca'}`
        }}>
          {msg.text}
        </div>
      )}

      {!siteConfig.siteOpen && (
        <div style={{
          marginTop: '16px', padding: '12px 16px', borderRadius: '8px',
          background: '#fef3c7', color: '#92400e', fontSize: '13px',
          border: '1px solid #fcd34d'
        }}>
          <strong>提示：</strong>关闭网站后，可通过关闭页面右上角的隐藏区域（无任何可见标记）进入系统登录界面，使用系统账号登录后重新开启网站。
        </div>
      )}
    </div>
  )
}

function UploadSettingsPanel({ authJsonHeaders }) {
  const [config, setConfig] = useState(null)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState(null)

  useEffect(() => {
    fetch('/api/system/site-config', { headers: authJsonHeaders() })
      .then(r => r.json())
      .then(d => { if (d.success && d.config?.upload) setConfig(d.config.upload) })
      .catch(() => {})
  }, [authJsonHeaders])

  const showMsg = (text, type = 'success') => {
    setMsg({ text, type })
    setTimeout(() => setMsg(null), 3000)
  }

  const updateConfig = async (updates) => {
    setSaving(true)
    try {
      const newConfig = { ...config, ...updates }
      const res = await fetch('/api/system/site-config', {
        method: 'PUT',
        headers: authJsonHeaders(),
        body: JSON.stringify({ upload: newConfig })
      })
      const d = await res.json()
      if (d.success) {
        setConfig(d.config.upload)
        showMsg('设置已保存', 'success')
      } else {
        showMsg(d.error || '保存失败', 'error')
      }
    } catch (e) {
      showMsg('保存失败: ' + e.message, 'error')
    }
    setSaving(false)
  }

  const updateImageCompression = (updates) => {
    updateConfig({
      imageCompression: { ...config.imageCompression, ...updates }
    })
  }

  if (!config) {
    return (
      <div style={{ padding: '40px', textAlign: 'center', opacity: 0.6 }}>
        <div className="spinner" style={{ margin: '0 auto 16px' }}></div>
        加载中...
      </div>
    )
  }

  return (
    <div className="sys-upload-settings">
      <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '24px' }}>
        <Upload size={20} /> 上传设置
      </h3>

      {msg && (
        <div style={{
          marginBottom: '20px', padding: '12px 16px', borderRadius: '8px',
          background: msg.type === 'success' ? '#ecfdf5' : '#fef2f2',
          color: msg.type === 'success' ? '#065f46' : '#991b1b',
          fontSize: '14px', border: `1px solid ${msg.type === 'success' ? '#a7f3d0' : '#fecaca'}`
        }}>
          {msg.text}
        </div>
      )}

      <div className="sys-security-section">
        <h4><HardDrive size={16} /> 文件大小限制</h4>
        <div className="sys-settings-grid">
          <div className="sys-setting-item">
            <label>单张图片最大大小 (MB)</label>
            <input
              type="number"
              min="1"
              max="500"
              value={config.maxImageSizeMB || 20}
              onChange={e => setConfig({ ...config, maxImageSizeMB: parseInt(e.target.value) || 20 })}
              onBlur={e => updateConfig({ maxImageSizeMB: parseInt(e.target.value) || 20 })}
              disabled={saving}
              className="sys-input"
            />
          </div>
          <div className="sys-setting-item">
            <label>单个视频最大大小 (MB)</label>
            <input
              type="number"
              min="1"
              max="1000"
              value={config.maxVideoSizeMB || 100}
              onChange={e => setConfig({ ...config, maxVideoSizeMB: parseInt(e.target.value) || 100 })}
              onBlur={e => updateConfig({ maxVideoSizeMB: parseInt(e.target.value) || 100 })}
              disabled={saving}
              className="sys-input"
            />
          </div>
          <div className="sys-setting-item">
            <label>每次最多上传文件数</label>
            <input
              type="number"
              min="1"
              max="100"
              value={config.maxFilesPerUpload || 10}
              onChange={e => setConfig({ ...config, maxFilesPerUpload: parseInt(e.target.value) || 10 })}
              onBlur={e => updateConfig({ maxFilesPerUpload: parseInt(e.target.value) || 10 })}
              disabled={saving}
              className="sys-input"
            />
          </div>
        </div>
      </div>

      <div className="sys-security-section">
        <div className="sys-security-section-header">
          <h4><Image size={16} /> 图片压缩</h4>
          <button
            className={`sys-toggle ${config.imageCompression?.enabled ? 'on' : 'off'}`}
            onClick={() => updateImageCompression({ enabled: !config.imageCompression?.enabled })}
            disabled={saving}
          >
            {config.imageCompression?.enabled ? <ToggleRight size={24} /> : <ToggleLeft size={24} />}
            <span>{config.imageCompression?.enabled ? '已开启' : '已关闭'}</span>
          </button>
        </div>
        <p className="sys-section-desc">
          开启后，上传的图片将自动压缩，只保留压缩后的图片以节省存储空间
        </p>

        {config.imageCompression?.enabled && (
          <div className="sys-settings-grid">
            <div className="sys-setting-item">
              <label>默认压缩质量 (1-100)</label>
              <input
                type="number"
                min="10"
                max="100"
                value={config.imageCompression?.defaultQuality || 80}
                onChange={e => {
                  const val = parseInt(e.target.value) || 80
                  setConfig({
                    ...config,
                    imageCompression: { ...config.imageCompression, defaultQuality: val }
                  })
                }}
                onBlur={e => {
                  const val = parseInt(e.target.value) || 80
                  updateImageCompression({ defaultQuality: val })
                }}
                disabled={saving}
                className="sys-input"
              />
            </div>
            <div className="sys-setting-item">
              <label>最大宽度 (像素)</label>
              <input
                type="number"
                min="500"
                max="10000"
                step="100"
                value={config.imageCompression?.maxWidth || 3000}
                onChange={e => {
                  const val = parseInt(e.target.value) || 3000
                  setConfig({
                    ...config,
                    imageCompression: { ...config.imageCompression, maxWidth: val }
                  })
                }}
                onBlur={e => {
                  const val = parseInt(e.target.value) || 3000
                  updateImageCompression({ maxWidth: val })
                }}
                disabled={saving}
                className="sys-input"
              />
            </div>
            <div className="sys-setting-item">
              <label>最大高度 (像素)</label>
              <input
                type="number"
                min="500"
                max="10000"
                step="100"
                value={config.imageCompression?.maxHeight || 3000}
                onChange={e => {
                  const val = parseInt(e.target.value) || 3000
                  setConfig({
                    ...config,
                    imageCompression: { ...config.imageCompression, maxHeight: val }
                  })
                }}
                onBlur={e => {
                  const val = parseInt(e.target.value) || 3000
                  updateImageCompression({ maxHeight: val })
                }}
                disabled={saving}
                className="sys-input"
              />
            </div>
            <div className="sys-setting-item">
              <label>允许用户自定义压缩质量</label>
              <button
                className={`sys-toggle ${config.imageCompression?.allowUserSelect ? 'on' : 'off'}`}
                onClick={() => updateImageCompression({ allowUserSelect: !config.imageCompression?.allowUserSelect })}
                disabled={saving}
              >
                {config.imageCompression?.allowUserSelect ? <ToggleRight size={24} /> : <ToggleLeft size={24} />}
                <span>{config.imageCompression?.allowUserSelect ? '允许' : '不允许'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="sys-security-section">
        <div className="sys-security-section-header">
          <h4><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg> 视频压缩</h4>
          <button
            className={`sys-toggle ${config.videoCompression?.enabled ? 'on' : 'off'}`}
            onClick={() => updateConfig({
              videoCompression: { ...config.videoCompression, enabled: !config.videoCompression?.enabled }
            })}
            disabled={saving}
          >
            {config.videoCompression?.enabled ? <ToggleRight size={24} /> : <ToggleLeft size={24} />}
            <span>{config.videoCompression?.enabled ? '已开启' : '已关闭'}</span>
          </button>
        </div>
        <p className="sys-section-desc">
          开启后，上传的视频将自动压缩，只保留压缩后的视频以节省存储空间
        </p>

        {config.videoCompression?.enabled && (
          <div className="sys-settings-grid">
            <div className="sys-setting-item">
              <label>默认压缩质量</label>
              <select
                value={config.videoCompression?.defaultQuality || 'medium'}
                onChange={e => updateConfig({
                  videoCompression: { ...config.videoCompression, defaultQuality: e.target.value }
                })}
                disabled={saving}
                className="sys-input"
                style={{ cursor: 'pointer' }}
              >
                <option value="low">省空间（480p，文件小）</option>
                <option value="medium">标准（720p，推荐）</option>
                <option value="high">高质量（1080p，文件大）</option>
              </select>
            </div>
            <div className="sys-setting-item">
              <label>允许用户自定义压缩质量</label>
              <button
                className={`sys-toggle ${config.videoCompression?.allowUserSelect ? 'on' : 'off'}`}
                onClick={() => updateConfig({
                  videoCompression: { ...config.videoCompression, allowUserSelect: !config.videoCompression?.allowUserSelect }
                })}
                disabled={saving}
              >
                {config.videoCompression?.allowUserSelect ? <ToggleRight size={24} /> : <ToggleLeft size={24} />}
                <span>{config.videoCompression?.allowUserSelect ? '允许' : '不允许'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function SecuritySettings({ authJsonHeaders }) {
  const [config, setConfig] = useState(null)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState(null)

  useEffect(() => {
    fetch('/api/system/security-config', { headers: authJsonHeaders() })
      .then(r => r.json())
      .then(d => { if (d.success) setConfig(d.config) })
      .catch(() => {})
  }, [authJsonHeaders])

  const showMsg = (text, type = 'info') => {
    setMsg({ text, type })
    setTimeout(() => setMsg(null), 3000)
  }

  const updateConfig = async (updates) => {
    setSaving(true)
    try {
      const newConfig = { ...config, ...updates }
      const res = await fetch('/api/system/security-config', {
        method: 'PUT',
        headers: authJsonHeaders(),
        body: JSON.stringify(newConfig)
      })
      const d = await res.json()
      if (d.success) {
        setConfig(d.config)
        showMsg('设置已保存', 'success')
      } else {
        showMsg(d.error || '保存失败', 'error')
      }
    } catch (e) {
      showMsg('保存失败: ' + e.message, 'error')
    }
    setSaving(false)
  }

  const updateNested = (section, key, value) => {
    const newSection = { ...config[section], [key]: value }
    if (section === 'rateLimit' && key === 'strictness' && value !== 'custom') {
      const presets = getRateLimitPresets(value)
      Object.assign(newSection, presets)
    }
    updateConfig({ [section]: newSection })
  }

  const getRateLimitPresets = (strictness) => {
    const base = {
      apiMaxRequests: 100, apiWindowMs: 900000,
      authMaxRequests: 10, authWindowMs: 900000,
      uploadMaxRequests: 30, uploadWindowMs: 3600000,
      sendCodeMaxRequests: 5, sendCodeWindowMs: 3600000
    }
    const mult = strictness === 'low' ? 2 : strictness === 'high' ? 0.5 : 1
    return {
      apiMaxRequests: Math.max(1, Math.floor(base.apiMaxRequests * mult)),
      apiWindowMs: base.apiWindowMs,
      authMaxRequests: Math.max(1, Math.floor(base.authMaxRequests * mult)),
      authWindowMs: base.authWindowMs,
      uploadMaxRequests: Math.max(1, Math.floor(base.uploadMaxRequests * mult)),
      uploadWindowMs: base.uploadWindowMs,
      sendCodeMaxRequests: Math.max(1, Math.floor(base.sendCodeMaxRequests * mult)),
      sendCodeWindowMs: base.sendCodeWindowMs
    }
  }

  if (!config) return <div className="sys-loading"><div className="spinner"></div> 加载中...</div>

  const mainEnabled = config.enabled !== false

  const strictnessOptions = [
    { value: 'low', label: '宽松', color: '#10b981' },
    { value: 'medium', label: '中等', color: '#f59e0b' },
    { value: 'high', label: '严格', color: '#ef4444' },
    { value: 'custom', label: '自定义', color: '#6366f1' }
  ]

  const StrictnessButtons = ({ section, config, updateNested, saving, disabled }) => (
    <div className="sys-strictness-select">
      {strictnessOptions.map(opt => {
        const isActive = config?.strictness === opt.value
        return (
          <button
            key={opt.value}
            className={`sys-strictness-btn ${isActive ? 'active' : ''}`}
            style={{
              borderColor: isActive ? opt.color : '#d1d5db',
              color: isActive ? 'white' : '#6b7280',
              backgroundColor: isActive ? opt.color : 'white',
              opacity: disabled ? 0.5 : 1,
              cursor: disabled ? 'not-allowed' : 'pointer'
            }}
            onClick={() => !disabled && updateNested(section, 'strictness', opt.value)}
            disabled={saving || disabled}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )

  return (
    <div className="sys-security">
      <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '20px' }}>
        <Shield size={20} /> 安全设置
      </h3>

      {msg && (
        <div style={{
          marginBottom: '16px', padding: '12px 16px', borderRadius: '8px',
          background: msg.type === 'success' ? '#ecfdf5' : '#fef2f2',
          color: msg.type === 'success' ? '#065f46' : '#991b1b',
          fontSize: '13px', border: `1px solid ${msg.type === 'success' ? '#a7f3d0' : '#fecaca'}`
        }}>
          {msg.text}
        </div>
      )}

      <div className="sys-security-section">
        <div className="sys-security-section-header">
          <h4>总开关</h4>
          <button
            className={`sys-toggle ${config.enabled ? 'on' : 'off'}`}
            onClick={() => updateConfig({ enabled: !config.enabled })}
            disabled={saving}
          >
            {config.enabled ? <ToggleRight size={24} /> : <ToggleLeft size={24} />}
            <span>{config.enabled ? '已开启' : '已关闭'}</span>
          </button>
        </div>
        <p className="sys-security-desc">启用后所有安全防护功能生效，关闭后网站将不受保护</p>
      </div>

      <div className={`sys-security-section ${!mainEnabled ? 'disabled' : ''}`} style={{ opacity: mainEnabled ? 1 : 0.5, pointerEvents: mainEnabled ? 'auto' : 'none' }}>
        <div className="sys-security-section-header">
          <h4>请求速率限制</h4>
          <button
            className={`sys-toggle ${config.rateLimit?.enabled ? 'on' : 'off'}`}
            onClick={() => updateNested('rateLimit', 'enabled', !config.rateLimit?.enabled)}
            disabled={saving}
          >
            {config.rateLimit?.enabled ? <ToggleRight size={24} /> : <ToggleLeft size={24} />}
          </button>
        </div>
        <p className="sys-security-desc">限制单位时间内的请求次数，防止暴力破解和爬虫</p>
        
        <div className="sys-security-row">
          <span>严格程度</span>
          <StrictnessButtons
            section="rateLimit"
            config={config.rateLimit}
            updateNested={updateNested}
            saving={saving}
            disabled={!mainEnabled}
          />
        </div>

        <div className="sys-security-stats">
          <div className="sys-stat-item">
            <span className="sys-stat-label">API限制</span>
            {config.rateLimit?.strictness === 'custom' ? (
              <div className="sys-custom-input">
                <input
                  type="number"
                  min="1"
                  value={config.rateLimit?.apiMaxRequests || 100}
                  onChange={e => updateNested('rateLimit', 'apiMaxRequests', parseInt(e.target.value) || 100)}
                  disabled={saving}
                />
                <span>次/</span>
                <input
                  type="number"
                  min="1"
                  value={Math.floor((config.rateLimit?.apiWindowMs || 900000) / 60000)}
                  onChange={e => updateNested('rateLimit', 'apiWindowMs', (parseInt(e.target.value) || 15) * 60000)}
                  disabled={saving}
                />
                <span>分钟</span>
              </div>
            ) : (
              <span className="sys-stat-value">{config.rateLimit?.apiMaxRequests || 100}次/{Math.floor((config.rateLimit?.apiWindowMs || 900000) / 60000)}分钟</span>
            )}
          </div>
          <div className="sys-stat-item">
            <span className="sys-stat-label">登录注册</span>
            {config.rateLimit?.strictness === 'custom' ? (
              <div className="sys-custom-input">
                <input
                  type="number"
                  min="1"
                  value={config.rateLimit?.authMaxRequests || 10}
                  onChange={e => updateNested('rateLimit', 'authMaxRequests', parseInt(e.target.value) || 10)}
                  disabled={saving}
                />
                <span>次/</span>
                <input
                  type="number"
                  min="1"
                  value={Math.floor((config.rateLimit?.authWindowMs || 900000) / 60000)}
                  onChange={e => updateNested('rateLimit', 'authWindowMs', (parseInt(e.target.value) || 15) * 60000)}
                  disabled={saving}
                />
                <span>分钟</span>
              </div>
            ) : (
              <span className="sys-stat-value">{config.rateLimit?.authMaxRequests || 10}次/{Math.floor((config.rateLimit?.authWindowMs || 900000) / 60000)}分钟</span>
            )}
          </div>
          <div className="sys-stat-item">
            <span className="sys-stat-label">验证码</span>
            {config.rateLimit?.strictness === 'custom' ? (
              <div className="sys-custom-input">
                <input
                  type="number"
                  min="1"
                  value={config.rateLimit?.sendCodeMaxRequests || 5}
                  onChange={e => updateNested('rateLimit', 'sendCodeMaxRequests', parseInt(e.target.value) || 5)}
                  disabled={saving}
                />
                <span>次/</span>
                <input
                  type="number"
                  min="1"
                  value={Math.floor((config.rateLimit?.sendCodeWindowMs || 3600000) / 60000)}
                  onChange={e => updateNested('rateLimit', 'sendCodeWindowMs', (parseInt(e.target.value) || 60) * 60000)}
                  disabled={saving}
                />
                <span>分钟</span>
              </div>
            ) : (
              <span className="sys-stat-value">{config.rateLimit?.sendCodeMaxRequests || 5}次/{Math.floor((config.rateLimit?.sendCodeWindowMs || 3600000) / 60000)}分钟</span>
            )}
          </div>
          <div className="sys-stat-item">
            <span className="sys-stat-label">上传限制</span>
            {config.rateLimit?.strictness === 'custom' ? (
              <div className="sys-custom-input">
                <input
                  type="number"
                  min="1"
                  value={config.rateLimit?.uploadMaxRequests || 30}
                  onChange={e => updateNested('rateLimit', 'uploadMaxRequests', parseInt(e.target.value) || 30)}
                  disabled={saving}
                />
                <span>次/</span>
                <input
                  type="number"
                  min="1"
                  value={Math.floor((config.rateLimit?.uploadWindowMs || 3600000) / 60000)}
                  onChange={e => updateNested('rateLimit', 'uploadWindowMs', (parseInt(e.target.value) || 60) * 60000)}
                  disabled={saving}
                />
                <span>分钟</span>
              </div>
            ) : (
              <span className="sys-stat-value">{config.rateLimit?.uploadMaxRequests || 30}次/{Math.floor((config.rateLimit?.uploadWindowMs || 3600000) / 60000)}分钟</span>
            )}
          </div>
        </div>
      </div>

      <div className={`sys-security-section ${!mainEnabled ? 'disabled' : ''}`} style={{ opacity: mainEnabled ? 1 : 0.5, pointerEvents: mainEnabled ? 'auto' : 'none' }}>
        <div className="sys-security-section-header">
          <h4>反爬虫防护</h4>
          <button
            className={`sys-toggle ${config.antiCrawler?.enabled ? 'on' : 'off'}`}
            onClick={() => updateNested('antiCrawler', 'enabled', !config.antiCrawler?.enabled)}
            disabled={saving}
          >
            {config.antiCrawler?.enabled ? <ToggleRight size={24} /> : <ToggleLeft size={24} />}
          </button>
        </div>
        <p className="sys-security-desc">识别并拦截爬虫工具和恶意扫描</p>
        
        <div className="sys-security-row">
          <span>严格程度</span>
          <StrictnessButtons
            section="antiCrawler"
            config={config.antiCrawler}
            updateNested={updateNested}
            saving={saving}
            disabled={!mainEnabled}
          />
        </div>

        <div className="sys-security-checkboxes">
          <label className="sys-checkbox">
            <input
              type="checkbox"
              checked={config.antiCrawler?.blockEmptyUA !== false}
              onChange={e => updateNested('antiCrawler', 'blockEmptyUA', e.target.checked)}
              disabled={saving}
            />
            拦截空User-Agent请求
          </label>
          <label className="sys-checkbox">
            <input
              type="checkbox"
              checked={config.antiCrawler?.blockSuspiciousPaths !== false}
              onChange={e => updateNested('antiCrawler', 'blockSuspiciousPaths', e.target.checked)}
              disabled={saving}
            />
            拦截敏感路径扫描
          </label>
        </div>
      </div>

      <div className={`sys-security-section ${!mainEnabled ? 'disabled' : ''}`} style={{ opacity: mainEnabled ? 1 : 0.5, pointerEvents: mainEnabled ? 'auto' : 'none' }}>
        <div className="sys-security-section-header">
          <h4>XSS防护</h4>
          <button
            className={`sys-toggle ${config.xssProtection?.enabled ? 'on' : 'off'}`}
            onClick={() => updateNested('xssProtection', 'enabled', !config.xssProtection?.enabled)}
            disabled={saving}
          >
            {config.xssProtection?.enabled ? <ToggleRight size={24} /> : <ToggleLeft size={24} />}
          </button>
        </div>
        <p className="sys-security-desc">过滤用户输入中的恶意脚本代码</p>
        
        <div className="sys-security-row">
          <span>严格程度</span>
          <StrictnessButtons
            section="xssProtection"
            config={config.xssProtection}
            updateNested={updateNested}
            saving={saving}
            disabled={!mainEnabled}
          />
        </div>
      </div>

      <div className={`sys-security-section ${!mainEnabled ? 'disabled' : ''}`} style={{ opacity: mainEnabled ? 1 : 0.5, pointerEvents: mainEnabled ? 'auto' : 'none' }}>
        <div className="sys-security-section-header">
          <h4>安全响应头</h4>
          <button
            className={`sys-toggle ${config.securityHeaders?.enabled ? 'on' : 'off'}`}
            onClick={() => updateNested('securityHeaders', 'enabled', !config.securityHeaders?.enabled)}
            disabled={saving}
          >
            {config.securityHeaders?.enabled ? <ToggleRight size={24} /> : <ToggleLeft size={24} />}
          </button>
        </div>
        <p className="sys-security-desc">添加安全相关的HTTP响应头</p>
        
        <div className="sys-security-checkboxes">
          <label className="sys-checkbox">
            <input
              type="checkbox"
              checked={config.securityHeaders?.csp !== false}
              onChange={e => updateNested('securityHeaders', 'csp', e.target.checked)}
              disabled={saving}
            />
            内容安全策略 (CSP)
          </label>
          <label className="sys-checkbox">
            <input
              type="checkbox"
              checked={config.securityHeaders?.hsts !== false}
              onChange={e => updateNested('securityHeaders', 'hsts', e.target.checked)}
              disabled={saving}
            />
            强制HTTPS (HSTS)
          </label>
          <label className="sys-checkbox">
            <input
              type="checkbox"
              checked={config.securityHeaders?.frameguard !== false}
              onChange={e => updateNested('securityHeaders', 'frameguard', e.target.checked)}
              disabled={saving}
            />
            点击劫持防护
          </label>
        </div>
      </div>
    </div>
  )
}

function MailSettings({ authJsonHeaders }) {
  const [config, setConfig] = useState(null)
  const [form, setForm] = useState({ host: '', port: '465', secure: true, user: '', pass: '', from: '' })
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testTo, setTestTo] = useState('')
  const [msg, setMsg] = useState(null)

  useEffect(() => {
    fetch('/api/system/mail-config', { headers: authJsonHeaders() })
      .then(r => r.json())
      .then(d => {
        if (d.success && d.config) {
          setConfig(d.config)
          setForm({
            host: d.config.host || '',
            port: String(d.config.port || 465),
            secure: d.config.secure !== false,
            user: d.config.user || '',
            pass: '',
            from: d.config.from || ''
          })
        }
      })
      .catch(() => setMsg({ type: 'error', text: '读取邮件配置失败' }))
  }, [authJsonHeaders])

  const showMsg = (text, type = 'success') => {
    setMsg({ text, type })
    setTimeout(() => setMsg(null), 6000)
  }

  const setField = (key, value) => setForm(f => ({ ...f, [key]: value }))

  const applyPreset = (preset) => {
    setForm(f => ({ ...f, host: preset.host, port: String(preset.port), secure: preset.secure }))
    showMsg(`已填入 ${preset.name} 的服务器参数，请补全账号密码后保存`, 'success')
  }

  const save = async () => {
    setSaving(true)
    try {
      const res = await fetch('/api/system/mail-config', {
        method: 'PUT',
        headers: authJsonHeaders(),
        body: JSON.stringify({
          host: form.host.trim(),
          port: parseInt(form.port) || 465,
          secure: form.secure,
          user: form.user.trim(),
          pass: form.pass,
          from: form.from.trim()
        })
      })
      const d = await res.json()
      if (d.success) {
        setConfig(d.config)
        setForm(f => ({ ...f, pass: '' }))
        showMsg(d.message || '配置已保存', d.verified ? 'success' : 'error')
      } else {
        showMsg(d.error || '保存失败', 'error')
      }
    } catch (e) {
      showMsg('保存失败: ' + e.message, 'error')
    }
    setSaving(false)
  }

  const sendTest = async () => {
    if (!testTo.trim()) { showMsg('请先填写测试收件邮箱', 'error'); return }
    setTesting(true)
    try {
      const res = await fetch('/api/system/mail-test', {
        method: 'POST',
        headers: authJsonHeaders(),
        body: JSON.stringify({
          to: testTo.trim(),
          host: form.host.trim(),
          port: parseInt(form.port) || 465,
          secure: form.secure,
          user: form.user.trim(),
          pass: form.pass,
          from: form.from.trim()
        })
      })
      const d = await res.json()
      showMsg(d.message || d.error || '测试完成', d.success ? 'success' : 'error')
    } catch (e) {
      showMsg('测试失败: ' + e.message, 'error')
    }
    setTesting(false)
  }

  if (!config) return <div className="sys-loading"><div className="spinner"></div> 加载中...</div>

  const presets = [
    { name: 'QQ邮箱', host: 'smtp.qq.com', port: 465, secure: true },
    { name: '网易163', host: 'smtp.163.com', port: 465, secure: true },
    { name: 'Gmail', host: 'smtp.gmail.com', port: 587, secure: false }
  ]

  return (
    <div className="sys-mail-settings">
      <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '20px' }}>
        <Mail size={20} /> 邮箱 / SMTP 设置
      </h3>

      <div style={{
        display: 'flex', alignItems: 'center', gap: '10px', padding: '14px 16px', borderRadius: '10px', marginBottom: '20px',
        background: config.enabled ? 'rgba(16,185,129,0.08)' : 'rgba(245,158,11,0.1)',
        border: `1px solid ${config.enabled ? '#10b981' : '#f59e0b'}`,
        fontSize: '13px'
      }}>
        {config.enabled ? <CheckCircle size={18} style={{ color: '#10b981' }} /> : <AlertTriangle size={18} style={{ color: '#f59e0b' }} />}
        <span>
          {config.enabled
            ? '邮件服务已启用，SMTP 连接正常。'
            : '邮件服务未连接：注册/改邮箱的验证码只会打印到服务器控制台，不会真正发送。'}
        </span>
      </div>

      {msg && (
        <div style={{
          marginBottom: '20px', padding: '12px 16px', borderRadius: '8px',
          background: msg.type === 'success' ? '#ecfdf5' : '#fef2f2',
          color: msg.type === 'success' ? '#065f46' : '#991b1b',
          fontSize: '14px', border: `1px solid ${msg.type === 'success' ? '#a7f3d0' : '#fecaca'}`
        }}>
          {msg.text}
        </div>
      )}

      <div className="sys-security-section">
        <div className="sys-security-section-header">
          <h4><Mail size={16} /> SMTP 服务器</h4>
          <span style={{ fontSize: '12px', opacity: 0.65 }}>
            {config.source === 'file' ? '配置来自后台设置' : '当前读取自 .env'}
          </span>
        </div>
        <p className="sys-section-desc">
          修改后立即生效，无需重启服务。密码留空表示保持当前密码不变（保存后不会再回显明文）。
        </p>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '12px' }}>
          {presets.map(p => (
            <button key={p.name} className="sys-btn small" onClick={() => applyPreset(p)} disabled={saving}>
              {p.name}
            </button>
          ))}
        </div>

        <div className="sys-settings-grid">
          <div className="sys-setting-item">
            <label>SMTP 服务器</label>
            <input
              className="sys-input"
              placeholder="例如 smtp.qq.com"
              value={form.host}
              onChange={e => setField('host', e.target.value)}
              disabled={saving}
            />
          </div>
          <div className="sys-setting-item">
            <label>端口</label>
            <input
              className="sys-input"
              type="number"
              min="1"
              max="65535"
              value={form.port}
              onChange={e => setField('port', e.target.value)}
              disabled={saving}
            />
          </div>
          <div className="sys-setting-item">
            <label>加密方式</label>
            <select
              className="sys-input"
              value={form.secure ? 'ssl' : 'tls'}
              onChange={e => setField('secure', e.target.value === 'ssl')}
              disabled={saving}
            >
              <option value="ssl">SSL / TLS（常用 465）</option>
              <option value="tls">STARTTLS（常用 587）</option>
            </select>
          </div>
          <div className="sys-setting-item">
            <label>SMTP 账号（完整邮箱）</label>
            <input
              className="sys-input"
              placeholder="例如 you@qq.com"
              value={form.user}
              onChange={e => setField('user', e.target.value)}
              disabled={saving}
            />
          </div>
          <div className="sys-setting-item">
            <label>SMTP 密码 / 授权码</label>
            <input
              className="sys-input"
              type="password"
              placeholder={config.passSet ? '已设置，留空表示不修改' : '请输入邮箱授权码'}
              value={form.pass}
              onChange={e => setField('pass', e.target.value)}
              disabled={saving}
            />
          </div>
          <div className="sys-setting-item">
            <label>发件人地址（可选）</label>
            <input
              className="sys-input"
              placeholder="默认与 SMTP 账号相同"
              value={form.from}
              onChange={e => setField('from', e.target.value)}
              disabled={saving}
            />
          </div>
        </div>

        <div style={{ marginTop: '18px' }}>
          <button className="sys-btn primary" onClick={save} disabled={saving}>
            {saving ? '保存并检测中...' : '保存配置并测试连接'}
          </button>
        </div>
      </div>

      <div className="sys-security-section">
        <div className="sys-security-section-header">
          <h4><Send size={16} /> 发送测试邮件</h4>
        </div>
        <p className="sys-section-desc">
          使用当前表单中的参数发送一封测试邮件（未保存也会使用当前填写值）。
        </p>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginTop: '14px', flexWrap: 'wrap' }}>
          <input
            className="sys-input"
            style={{ flex: 1, minWidth: '240px', marginTop: 0 }}
            placeholder="测试收件邮箱"
            value={testTo}
            onChange={e => setTestTo(e.target.value)}
            disabled={testing}
          />
          <button className="sys-btn" onClick={sendTest} disabled={testing}>
            {testing ? '发送中...' : '发送测试邮件'}
          </button>
        </div>
      </div>
    </div>
  )
}

function ChangePasswordModal({ isOpen, onClose, authJsonHeaders }) {
  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (isOpen) {
      setOldPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setError('')
    }
  }, [isOpen])

  const handleSubmit = async () => {
    setError('')
    if (!oldPassword) return setError('请输入旧密码')
    if (!newPassword || newPassword.length < 6) return setError('新密码至少6位')
    if (newPassword !== confirmPassword) return setError('两次密码不一致')
    
    setLoading(true)
    try {
      const res = await fetch('/api/system/change-password', {
        method: 'PUT',
        headers: authJsonHeaders(),
        body: JSON.stringify({ oldPassword, newPassword })
      })
      const d = await res.json()
      if (d.success) {
        alert('密码修改成功')
        onClose()
      } else {
        setError(d.error || '修改失败')
      }
    } catch (e) {
      setError('修改失败: ' + e.message)
    }
    setLoading(false)
  }

  if (!isOpen) return null

  return (
    <motion.div className="sys-modal-overlay"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onClick={onClose}>
      <motion.div className="sys-modal"
        initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
        onClick={e => e.stopPropagation()}>
        <h3>修改系统密码</h3>
        <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <input
            type="password" className="sys-input" placeholder="旧密码" autoFocus
            value={oldPassword} onChange={e => setOldPassword(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSubmit()}
          />
          <input
            type="password" className="sys-input" placeholder="新密码（至少6位）"
            value={newPassword} onChange={e => setNewPassword(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSubmit()}
          />
          <input
            type="password" className="sys-input" placeholder="确认新密码"
            value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSubmit()}
          />
          {error && <div style={{ color: '#ef4444', fontSize: '13px' }}>{error}</div>}
        </div>
        <div className="sys-modal-actions">
          <button className="sys-btn" onClick={onClose}>取消</button>
          <button className="sys-btn primary" onClick={handleSubmit} disabled={loading}>
            {loading ? '修改中...' : '确认修改'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  )
}

export default function System({ darkMode }) {
  const { authHeaders, authJsonHeaders, logout, user } = useAuth()
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState('files')
  const [showChangePassword, setShowChangePassword] = useState(false)

  const handleLogout = async () => {
    logout()
    try {
      const res = await fetch('/api/site-status')
      const data = await res.json()
      if (data.success && !data.siteOpen) {
        window.location.href = '/system-login'
      } else {
        window.location.href = '/login'
      }
    } catch {
      window.location.href = '/login'
    }
  }

  return (
    <div className={`system-page ${darkMode ? 'dark' : ''}`}>
      <div className="sys-header">
        <Settings size={22} />
        <h1>系统管理</h1>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: '8px', alignItems: 'center' }}>
          <button className="sys-back-btn" onClick={() => setShowChangePassword(true)} title="修改密码">
            <Key size={16} /> 修改密码
          </button>
          {user?.role !== 'system' && (
            <button className="sys-back-btn" onClick={() => navigate('/admin')} title="返回管理后台">
              <ArrowLeftCircle size={16} /> 返回后台
            </button>
          )}
          {user?.role === 'system' && (
            <button className="sys-logout-btn" onClick={handleLogout} title="退出登录">
              <LogOut size={16} /> 退出
            </button>
          )}
        </div>
      </div>

      <div className="sys-tabs">
        <button
          className={`sys-tab ${activeTab === 'site' ? 'active' : ''}`}
          onClick={() => setActiveTab('site')}
        >
          <Globe size={16} /> 网站控制
        </button>
        <button
          className={`sys-tab ${activeTab === 'upload' ? 'active' : ''}`}
          onClick={() => setActiveTab('upload')}
        >
          <Upload size={16} /> 上传设置
        </button>
        <button
          className={`sys-tab ${activeTab === 'security' ? 'active' : ''}`}
          onClick={() => setActiveTab('security')}
        >
          <Shield size={16} /> 安全设置
        </button>
        <button
          className={`sys-tab ${activeTab === 'mail' ? 'active' : ''}`}
          onClick={() => setActiveTab('mail')}
        >
          <Mail size={16} /> 邮箱设置
        </button>
        <button
          className={`sys-tab ${activeTab === 'files' ? 'active' : ''}`}
          onClick={() => setActiveTab('files')}
        >
          <Folder size={16} /> 文件管理
        </button>
        <button
          className={`sys-tab ${activeTab === 'storage' ? 'active' : ''}`}
          onClick={() => setActiveTab('storage')}
        >
          <HardDrive size={16} /> 存储统计
        </button>
        <button
          className={`sys-tab ${activeTab === 'users' ? 'active' : ''}`}
          onClick={() => setActiveTab('users')}
        >
          <Users size={16} /> 用户管理
        </button>
        <button
          className={`sys-tab ${activeTab === 'upgrade' ? 'active' : ''}`}
          onClick={() => setActiveTab('upgrade')}
        >
          <Package size={16} /> 系统升级
        </button>
        <button
          className={`sys-tab ${activeTab === 'backup' ? 'active' : ''}`}
          onClick={() => setActiveTab('backup')}
        >
          <Database size={16} /> 数据备份
        </button>
      </div>

      <div className="sys-content">
        <AnimatePresence mode="wait">
          {activeTab === 'site' && (
            <motion.div key="site" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
              <SiteControl authJsonHeaders={authJsonHeaders} />
            </motion.div>
          )}
          {activeTab === 'upload' && (
            <motion.div key="upload" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
              <UploadSettingsPanel authJsonHeaders={authJsonHeaders} />
            </motion.div>
          )}
          {activeTab === 'security' && (
            <motion.div key="security" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
              <SecuritySettings authJsonHeaders={authJsonHeaders} />
            </motion.div>
          )}
          {activeTab === 'mail' && (
            <motion.div key="mail" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
              <MailSettings authJsonHeaders={authJsonHeaders} />
            </motion.div>
          )}
          {activeTab === 'files' && (
            <motion.div key="files" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
              <FileManager authHeaders={authHeaders} authJsonHeaders={authJsonHeaders} />
            </motion.div>
          )}
          {activeTab === 'storage' && (
            <motion.div key="storage" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
              <StoragePanel authHeaders={authHeaders} />
            </motion.div>
          )}
          {activeTab === 'users' && (
            <motion.div key="users" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
              <UserManager authHeaders={authHeaders} authJsonHeaders={authJsonHeaders} />
            </motion.div>
          )}
          {activeTab === 'upgrade' && (
            <motion.div key="upgrade" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
              <UpgradePanel authHeaders={authHeaders} />
            </motion.div>
          )}
          {activeTab === 'backup' && (
            <motion.div key="backup" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
              <BackupManager authHeaders={authHeaders} authJsonHeaders={authJsonHeaders} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        <ChangePasswordModal
          isOpen={showChangePassword}
          onClose={() => setShowChangePassword(false)}
          authJsonHeaders={authJsonHeaders}
        />
      </AnimatePresence>
    </div>
  )
}
