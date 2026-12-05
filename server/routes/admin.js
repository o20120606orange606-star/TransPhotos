import express from 'express'
import db from '../database.js'
import { authMiddleware, adminMiddleware, superAdminMiddleware } from '../middleware/auth.js'

const router = express.Router()

router.get('/stats', authMiddleware, adminMiddleware, (req, res) => {
  const stats = {
    total_users: db.prepare("SELECT COUNT(*) as count FROM users").get().count,
    total_photos: db.prepare("SELECT COUNT(*) as count FROM photos").get().count,
    pending_photos: db.prepare("SELECT COUNT(*) as count FROM photos WHERE status = 'pending'").get().count,
    approved_photos: db.prepare("SELECT COUNT(*) as count FROM photos WHERE status = 'approved'").get().count,
    total_likes: db.prepare("SELECT SUM(likes) as count FROM photos").get().count || 0
  }

  res.json({ success: true, stats })
})

router.get('/pending-photos', authMiddleware, adminMiddleware, (req, res) => {
  const { page = 1, limit = 20 } = req.query
  const offset = (page - 1) * limit

  const photos = db.prepare(`
    SELECT p.*, u.username, u.email, c.name as category_name
    FROM photos p
    JOIN users u ON p.user_id = u.id
    LEFT JOIN categories c ON p.category_id = c.id
    WHERE p.status = 'pending'
    ORDER BY p.created_at DESC
    LIMIT ? OFFSET ?
  `).all(limit, offset)

  photos.forEach(photo => {
    if (photo.image_path) photo.image_url = `/uploads/${photo.image_path}`
    if (photo.thumbnail_path) photo.thumbnail_url = `/uploads/${photo.thumbnail_path}`
  })

  res.json({ success: true, photos })
})

router.post('/photos/:id/approve', authMiddleware, adminMiddleware, (req, res) => {
  const photo = db.prepare('SELECT * FROM photos WHERE id = ?').get(req.params.id)
  if (!photo) return res.status(404).json({ error: '照片不存在' })

  db.prepare("UPDATE photos SET status = 'approved', reviewed_by = ?, reviewed_at = ? WHERE id = ?").run(
    req.user.id,
    new Date().toISOString(),
    req.params.id
  )

  res.json({ success: true })
})

router.post('/photos/:id/reject', authMiddleware, adminMiddleware, (req, res) => {
  const { reason } = req.body
  const photo = db.prepare('SELECT * FROM photos WHERE id = ?').get(req.params.id)
  if (!photo) return res.status(404).json({ error: '照片不存在' })

  db.prepare("UPDATE photos SET status = 'rejected', reviewed_by = ?, reviewed_at = ? WHERE id = ?").run(
    req.user.id,
    new Date().toISOString(),
    req.params.id
  )

  res.json({ success: true, reason })
})

router.delete('/photos/:id', authMiddleware, adminMiddleware, (req, res) => {
  db.prepare('DELETE FROM photos WHERE id = ?').run(req.params.id)
  db.prepare('DELETE FROM likes WHERE photo_id = ?').run(req.params.id)
  db.prepare('DELETE FROM comments WHERE photo_id = ?').run(req.params.id)
  res.json({ success: true })
})

router.get('/users', authMiddleware, superAdminMiddleware, (req, res) => {
  const users = db.prepare(`
    SELECT id, username, email, role, title, status, created_at,
    (SELECT COUNT(*) FROM photos WHERE user_id = users.id) as photo_count,
    (SELECT COUNT(*) FROM likes WHERE user_id = users.id) as like_count
    FROM users
    ORDER BY created_at DESC
  `).all()

  res.json({ success: true, users })
})

router.put('/users/:id', authMiddleware, superAdminMiddleware, (req, res) => {
  const { username, email, title, role, status } = req.body
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id)

  if (!user) return res.status(404).json({ error: '用户不存在' })

  if (username && username !== user.username) {
    const existing = db.prepare('SELECT id FROM users WHERE username = ? AND id != ?').get(username, req.params.id)
    if (existing) return res.status(400).json({ error: '用户名已存在' })
  }

  db.prepare('UPDATE users SET username = ?, email = ?, title = ?, role = ?, status = ? WHERE id = ?').run(
    username || user.username,
    email || user.email,
    title !== undefined ? title : user.title,
    role || user.role,
    status || user.status,
    req.params.id
  )

  const updated = db.prepare('SELECT id, username, email, role, title, status FROM users WHERE id = ?').get(req.params.id)
  res.json({ success: true, user: updated })
})

router.post('/users/:id/ban', authMiddleware, superAdminMiddleware, (req, res) => {
  const { reason } = req.body
  db.prepare("UPDATE users SET status = 'banned' WHERE id = ?").run(req.params.id)
  res.json({ success: true, message: '用户已被踢出' })
})

router.post('/users/:id/unban', authMiddleware, superAdminMiddleware, (req, res) => {
  db.prepare("UPDATE users SET status = 'active' WHERE id = ?").run(req.params.id)
  res.json({ success: true })
})

router.post('/users/:id/role', authMiddleware, superAdminMiddleware, (req, res) => {
  const { role } = req.body
  if (!['user', 'admin', 'superadmin'].includes(role)) {
    return res.status(400).json({ error: '无效的角色' })
  }

  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, req.params.id)
  res.json({ success: true, message: `角色已更新为: ${role}` })
})

router.post('/users/:id/title', authMiddleware, superAdminMiddleware, (req, res) => {
  const { title } = req.body
  db.prepare('UPDATE users SET title = ? WHERE id = ?').run(title || '', req.params.id)
  res.json({ success: true })
})

router.delete('/users/:id', authMiddleware, superAdminMiddleware, (req, res) => {
  if (parseInt(req.params.id) === req.user.id) {
    return res.status(400).json({ error: '不能删除自己' })
  }

  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id)
  db.prepare('DELETE FROM photos WHERE user_id = ?').run(req.params.id)
  db.prepare('DELETE FROM likes WHERE user_id = ?').run(req.params.id)
  db.prepare('DELETE FROM comments WHERE user_id = ?').run(req.params.id)

  res.json({ success: true })
})

router.get('/all-photos', authMiddleware, adminMiddleware, (req, res) => {
  const { page = 1, limit = 50, status, search } = req.query
  const offset = (page - 1) * limit

  let query = `
    SELECT p.*, u.username, u.email, c.name as category_name
    FROM photos p
    JOIN users u ON p.user_id = u.id
    LEFT JOIN categories c ON p.category_id = c.id
    WHERE 1=1
  `
  const params = []

  if (status && status !== 'all') {
    query += ' AND p.status = ?'
    params.push(status)
  }

  if (search) {
    query += ' AND (p.title LIKE ? OR p.registration LIKE ? OR u.username LIKE ?)'
    params.push(`%${search}%`, `%${search}%`, `%${search}%`)
  }

  query += ' ORDER BY p.created_at DESC LIMIT ? OFFSET ?'
  params.push(parseInt(limit), parseInt(offset))

  const photos = db.prepare(query).all(...params)

  photos.forEach(photo => {
    if (photo.image_path) photo.image_url = `/uploads/${photo.image_path}`
  })

  res.json({ success: true, photos })
})

export default router
