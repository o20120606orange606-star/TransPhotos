import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const target = path.join(__dirname, 'index.js')
let src = fs.readFileSync(target, 'utf-8')

// 1) groups.json 读取
src = src.replace(
  "let users = readJSON('users.json', [])\nlet photos = readJSON('photos.json', [])",
  "let users = readJSON('users.json', [])\nlet groups = readJSON('groups.json', [])\nlet photos = readJSON('photos.json', [])"
)

// 2) 初始化 groups 默认数据 - 在 categories 强制刷新之后
const groupsInit = `
// 用户组：若无数据则初始化默认用户组
if (groups.length === 0) {
  groups = [
    { id: 1, name: '普通用户', description: '默认用户组，可浏览和上传', color: '#6366f1', sort_order: 1, permissions: { can_view_photos: true, can_upload_photos: true, can_like: true, can_comment: true, can_edit_profile: true }, created_at: new Date().toISOString() },
    { id: 2, name: '摄影师', description: '经验丰富的摄影师，享有更多社区权限', color: '#f59e0b', sort_order: 2, permissions: { can_view_photos: true, can_upload_photos: true, can_like: true, can_comment: true, can_edit_profile: true, can_skip_moderation: false }, created_at: new Date().toISOString() },
    { id: 3, name: '内容审核员', description: '可审核和管理内容', color: '#10b981', sort_order: 3, permissions: { can_view_photos: true, can_upload_photos: true, can_review_photos: true, can_delete_photos: true, can_view_users: true }, created_at: new Date().toISOString() },
    { id: 4, name: 'VIP 会员', description: 'VIP 会员，免审核直接发布', color: '#8b5cf6', sort_order: 4, permissions: { can_view_photos: true, can_upload_photos: true, can_like: true, can_comment: true, can_edit_profile: true, can_skip_moderation: true }, created_at: new Date().toISOString() }
  ]
  writeJSON('groups.json', groups)
}
`
src = src.replace(
  "writeJSON('categories.json', categories)\n",
  "writeJSON('categories.json', categories)\n" + groupsInit
)

// 3) saveData 添加 groups 写入
src = src.replace(
  "const saveData = () => {\n  writeJSON('users.json', users)\n  writeJSON('photos.json', photos)\n  writeJSON('categories.json', categories)\n  writeJSON('titles.json', titles)",
  "const saveData = () => {\n  writeJSON('users.json', users)\n  writeJSON('groups.json', groups)\n  writeJSON('photos.json', photos)\n  writeJSON('categories.json', categories)\n  writeJSON('titles.json', titles)"
)

// 4) authMiddleware 自动解封逻辑
src = src.replace(
  "    const decoded = jwt.verify(token, JWT_SECRET)\n    const user = users.find(u => u.id === decoded.id)\n    if (!user || user.status === 'banned') return res.status(403).json({ error: '账户已禁用' })",
  "    const decoded = jwt.verify(token, JWT_SECRET)\n    const user = users.find(u => u.id === decoded.id)\n    // 自动解封：如果封禁时间已到，自动恢复为 active\n    if (user && user.status === 'banned' && user.ban_expires_at && new Date(user.ban_expires_at) < new Date()) {\n      user.status = 'active'\n      user.ban_expires_at = null\n    }\n    if (!user || user.status === 'banned') return res.status(403).json({ error: '账户已禁用' })"
)

// 5) 分类重排 API - 放在 delete /api/categories/:id 之后
const categoriesReorder = `

// 分类顺序调整
app.post('/api/categories/reorder', authMiddleware, superAdminMiddleware, (req, res) => {
  const { orders } = req.body || {}
  if (!Array.isArray(orders)) return res.status(400).json({ error: 'orders 必须是数组' })
  orders.forEach(({ id, sort_order }) => {
    const cat = categories.find(c => c.id === parseInt(id))
    if (cat) cat.sort_order = typeof sort_order === 'number' ? sort_order : parseInt(sort_order) || 0
  })
  categories.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
  writeJSON('categories.json', categories)
  res.json({ success: true, categories })
})

// 单条分类上移/下移
app.post('/api/categories/:id/move', authMiddleware, superAdminMiddleware, (req, res) => {
  const { direction } = req.body || {}
  const id = parseInt(req.params.id)
  const idx = categories.findIndex(c => c.id === id)
  if (idx === -1) return res.status(404).json({ error: '分类不存在' })
  const sorted = [...categories].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
  const sIdx = sorted.findIndex(c => c.id === id)
  if (direction === 'up' && sIdx > 0) {
    const tmp = sorted[sIdx].sort_order
    sorted[sIdx].sort_order = sorted[sIdx - 1].sort_order
    sorted[sIdx - 1].sort_order = tmp
  } else if (direction === 'down' && sIdx < sorted.length - 1) {
    const tmp = sorted[sIdx].sort_order
    sorted[sIdx].sort_order = sorted[sIdx + 1].sort_order
    sorted[sIdx + 1].sort_order = tmp
  }
  writeJSON('categories.json', categories)
  res.json({ success: true, categories })
})

`
src = src.replace(
  "app.delete('/api/categories/:id', authMiddleware, superAdminMiddleware, (req, res) => {\n  categories = categories.filter(c => c.id !== parseInt(req.params.id)); saveData(); res.json({ success: true })\n})",
  "app.delete('/api/categories/:id', authMiddleware, superAdminMiddleware, (req, res) => {\n  categories = categories.filter(c => c.id !== parseInt(req.params.id)); saveData(); res.json({ success: true })\n})" + categoriesReorder
)

// 6) 更新 GET /api/admin/users 返回新字段
src = src.replace(
  "app.get('/api/admin/users', authMiddleware, superAdminMiddleware, (req, res) => {\n  const result = users.map(u => ({\n    id: u.id,\n    username: u.username,\n    email: u.email,\n    role: u.role,\n    status: u.status,\n    titles: enrichUserTitles(u),\n    displayed_titles: enrichUserTitles({ titles: u.displayed_titles }),\n    avatar: u.avatar || '',\n    name: u.name || u.username,\n    bio: u.bio || '',\n    location: u.location || '',\n    created_at: u.created_at,\n    photo_count: photos.filter(p => p.user_id === u.id).length\n  }))\n  res.json({ success: true, users: result })\n})",
  "app.get('/api/admin/users', authMiddleware, superAdminMiddleware, (req, res) => {\n  const result = users.map(u => ({\n    id: u.id,\n    username: u.username,\n    email: u.email,\n    role: u.role,\n    status: u.status,\n    ban_expires_at: u.ban_expires_at || null,\n    ban_reason: u.ban_reason || '',\n    group_ids: u.group_ids || [],\n    permissions: u.permissions || {},\n    titles: enrichUserTitles(u),\n    displayed_titles: enrichUserTitles({ titles: u.displayed_titles }),\n    avatar: u.avatar || '',\n    name: u.name || u.username,\n    bio: u.bio || '',\n    location: u.location || '',\n    created_at: u.created_at,\n    photo_count: photos.filter(p => p.user_id === u.id).length\n  }))\n  res.json({ success: true, users: result })\n})"
)

// 7) 扩展用户管理 API - 放在 DELETE /api/admin/users/:id 之前
const userAdminApi = `
// 搜索用户
app.get('/api/admin/users/search', authMiddleware, superAdminMiddleware, (req, res) => {
  const { q } = req.query
  const keyword = (q || '').toString().toLowerCase().trim()
  const result = users.filter(u => !keyword || u.username.toLowerCase().includes(keyword) || (u.email || '').toLowerCase().includes(keyword)).map(u => ({
    id: u.id, username: u.username, email: u.email, role: u.role, status: u.status, ban_expires_at: u.ban_expires_at || null, ban_reason: u.ban_reason || '', group_ids: u.group_ids || [], permissions: u.permissions || {}, titles: enrichUserTitles(u), avatar: u.avatar || '', bio: u.bio || '', created_at: u.created_at, photo_count: photos.filter(p => p.user_id === u.id).length
  }))
  res.json({ success: true, users: result })
})

// 获取单个用户详情（含密码字段屏蔽，但保留用于前端查看的元信息）
app.get('/api/admin/users/:id/detail', authMiddleware, superAdminMiddleware, (req, res) => {
  const u = users.find(x => x.id === parseInt(req.params.id))
  if (!u) return res.status(404).json({ error: '用户不存在' })
  res.json({ success: true, user: {
    id: u.id, username: u.username, email: u.email, role: u.role, status: u.status,
    ban_expires_at: u.ban_expires_at || null, ban_reason: u.ban_reason || '',
    group_ids: u.group_ids || [], permissions: u.permissions || {},
    titles: u.titles || [], displayed_titles: u.displayed_titles || [],
    avatar: u.avatar || '', name: u.name || u.username, bio: u.bio || '',
    location: u.location || '', created_at: u.created_at,
    password_exists: !!u.password, photo_count: photos.filter(p => p.user_id === u.id).length
  } })
})

// 更新用户（更细粒度字段：用户名、权限、用户组等）
app.put('/api/admin/users/:id/update', authMiddleware, superAdminMiddleware, (req, res) => {
  const user = users.find(u => u.id === parseInt(req.params.id))
  if (!user) return res.status(404).json({ error: '用户不存在' })
  const allowed = ['username', 'email', 'name', 'bio', 'location', 'avatar', 'role', 'permissions', 'group_ids', 'titles', 'displayed_titles']
  for (const k of allowed) {
    if (req.body[k] !== undefined) user[k] = req.body[k]
  }
  // 用户名去重校验
  if (req.body.username) {
    const dup = users.find(u => u.id !== user.id && u.username === req.body.username)
    if (dup) return res.status(400).json({ error: '该用户名已被使用' })
  }
  writeJSON('users.json', users)
  res.json({ success: true, user: { ...user, password: undefined } })
})

// 修改用户密码
app.post('/api/admin/users/:id/password', authMiddleware, superAdminMiddleware, (req, res) => {
  const user = users.find(u => u.id === parseInt(req.params.id))
  if (!user) return res.status(404).json({ error: '用户不存在' })
  const { new_password } = req.body
  if (!new_password || new_password.length < 6) return res.status(400).json({ error: '密码至少 6 位' })
  user.password = bcrypt.hashSync(new_password, 10)
  writeJSON('users.json', users)
  res.json({ success: true })
})

// 查看用户密码（返回密码是否存在 + 哈希长度信息，但出于安全不返回明文）
app.get('/api/admin/users/:id/password', authMiddleware, superAdminMiddleware, (req, res) => {
  const user = users.find(u => u.id === parseInt(req.params.id))
  if (!user) return res.status(404).json({ error: '用户不存在' })
  res.json({ success: true, password_exists: !!user.password, password_hash_length: user.password ? user.password.length : 0 })
})

// 封禁（支持时间）
app.post('/api/admin/users/:id/ban-with-duration', authMiddleware, superAdminMiddleware, (req, res) => {
  const user = users.find(u => u.id === parseInt(req.params.id))
  if (!user) return res.status(404).json({ error: '用户不存在' })
  const { reason, duration_hours, permanent } = req.body
  user.status = 'banned'
  user.ban_reason = reason || ''
  if (permanent) {
    user.ban_expires_at = null
  } else if (duration_hours && duration_hours > 0) {
    const exp = new Date()
    exp.setHours(exp.getHours() + parseInt(duration_hours))
    user.ban_expires_at = exp.toISOString()
  } else {
    user.ban_expires_at = null
  }
  user.banned_at = new Date().toISOString()
  writeJSON('users.json', users)
  res.json({ success: true })
})

`
src = src.replace(
  "app.delete('/api/admin/users/:id', authMiddleware, superAdminMiddleware, (req, res) => {\n  if (parseInt(req.params.id) === req.user.id) return res.status(400).json({ error: '不能删除自己' })\n  users = users.filter(u => u.id !== parseInt(req.params.id))\n  photos = photos.filter(p => p.user_id !== parseInt(req.params.id))\n  saveData(); res.json({ success: true })\n})",
  userAdminApi + "app.delete('/api/admin/users/:id', authMiddleware, superAdminMiddleware, (req, res) => {\n  if (parseInt(req.params.id) === req.user.id) return res.status(400).json({ error: '不能删除自己' })\n  users = users.filter(u => u.id !== parseInt(req.params.id))\n  photos = photos.filter(p => p.user_id !== parseInt(req.params.id))\n  saveData(); res.json({ success: true })\n})"
)

// 8) 用户组 CRUD 和权限清单 - 放在 app.listen 之前
const groupsApi = `

// ========== 用户组 CRUD ==========
// 列表
app.get('/api/admin/groups', authMiddleware, superAdminMiddleware, (req, res) => {
  const sorted = [...groups].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
  const withCount = sorted.map(g => ({ ...g, user_count: users.filter(u => (u.group_ids || []).includes(g.id)).length }))
  res.json({ success: true, groups: withCount })
})

// 创建
app.post('/api/admin/groups', authMiddleware, superAdminMiddleware, (req, res) => {
  const { name, description, color, permissions, sort_order } = req.body
  if (!name || !name.trim()) return res.status(400).json({ error: '用户组名称不能为空' })
  const newGroup = {
    id: Date.now(),
    name: name.trim(),
    description: description || '',
    color: color || '#6366f1',
    permissions: permissions || {},
    sort_order: sort_order || groups.length + 1,
    created_at: new Date().toISOString()
  }
  groups.push(newGroup)
  writeJSON('groups.json', groups)
  res.json({ success: true, group: newGroup })
})

// 更新
app.put('/api/admin/groups/:id', authMiddleware, superAdminMiddleware, (req, res) => {
  const g = groups.find(x => x.id === parseInt(req.params.id))
  if (!g) return res.status(404).json({ error: '用户组不存在' })
  const { name, description, color, permissions, sort_order } = req.body
  if (name !== undefined) g.name = name
  if (description !== undefined) g.description = description
  if (color !== undefined) g.color = color
  if (permissions !== undefined) g.permissions = permissions
  if (sort_order !== undefined) g.sort_order = sort_order
  writeJSON('groups.json', groups)
  res.json({ success: true, group: g })
})

// 删除
app.delete('/api/admin/groups/:id', authMiddleware, superAdminMiddleware, (req, res) => {
  const id = parseInt(req.params.id)
  if (!groups.find(g => g.id === id)) return res.status(404).json({ error: '用户组不存在' })
  groups = groups.filter(g => g.id !== id)
  users.forEach(u => { if (u.group_ids) u.group_ids = u.group_ids.filter(x => x !== id) })
  writeJSON('groups.json', groups)
  writeJSON('users.json', users)
  res.json({ success: true })
})

// 重排
app.post('/api/admin/groups/reorder', authMiddleware, superAdminMiddleware, (req, res) => {
  const { orders } = req.body || {}
  if (!Array.isArray(orders)) return res.status(400).json({ error: 'orders 必须是数组' })
  orders.forEach(({ id, sort_order }) => {
    const g = groups.find(x => x.id === parseInt(id))
    if (g) g.sort_order = typeof sort_order === 'number' ? sort_order : parseInt(sort_order) || 0
  })
  groups.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
  writeJSON('groups.json', groups)
  res.json({ success: true, groups })
})

// 权限定义清单（给前端用）
app.get('/api/admin/permissions/spec', authMiddleware, superAdminMiddleware, (req, res) => {
  res.json({ success: true, permissions: [
    { key: 'can_view_photos', label: '查看照片' },
    { key: 'can_upload_photos', label: '上传照片' },
    { key: 'can_review_photos', label: '审核照片' },
    { key: 'can_delete_photos', label: '删除任意照片' },
    { key: 'can_like', label: '点赞' },
    { key: 'can_comment', label: '评论' },
    { key: 'can_edit_profile', label: '编辑个人资料' },
    { key: 'can_skip_moderation', label: '免审核直接发布' },
    { key: 'can_view_users', label: '查看用户列表' },
    { key: 'can_manage_users', label: '管理用户（封禁/解封）' },
    { key: 'can_manage_groups', label: '管理用户组' },
    { key: 'can_manage_categories', label: '管理分类' },
    { key: 'can_manage_titles', label: '管理称号' }
  ] })
})

`
src = src.replace(
  "app.listen(PORT, () => {",
  groupsApi + "app.listen(PORT, () => {"
)

fs.writeFileSync(target, src, 'utf-8')
console.log('补丁应用完成')
