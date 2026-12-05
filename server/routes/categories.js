import express from 'express'
import db from '../database.js'
import { authMiddleware, superAdminMiddleware } from '../middleware/auth.js'

const router = express.Router()

router.get('/', (req, res) => {
  const categories = db.prepare('SELECT * FROM categories ORDER BY sort_order ASC, id ASC').all()
  categories.forEach(cat => {
    const count = db.prepare('SELECT COUNT(*) as count FROM photos WHERE category_id = ? AND status = ?').get(cat.id, 'approved')
    cat.photo_count = count.count
  })
  res.json({ success: true, categories })
})

router.post('/', authMiddleware, superAdminMiddleware, (req, res) => {
  const { name, description, icon, sort_order } = req.body
  if (!name) return res.status(400).json({ error: '名称不能为空' })

  const existing = db.prepare('SELECT id FROM categories WHERE name = ?').get(name)
  if (existing) return res.status(400).json({ error: '该分类已存在' })

  const result = db.prepare('INSERT INTO categories (name, description, icon, sort_order) VALUES (?, ?, ?, ?)').run(
    name, description || '', icon || 'tag', sort_order || 0
  )

  res.json({ success: true, category: { id: result.lastInsertRowid, name, description, icon, sort_order } })
})

router.put('/:id', authMiddleware, superAdminMiddleware, (req, res) => {
  const { name, description, icon, sort_order } = req.body
  const category = db.prepare('SELECT * FROM categories WHERE id = ?').get(req.params.id)
  if (!category) return res.status(404).json({ error: '分类不存在' })

  db.prepare('UPDATE categories SET name = ?, description = ?, icon = ?, sort_order = ? WHERE id = ?').run(
    name || category.name,
    description !== undefined ? description : category.description,
    icon || category.icon,
    sort_order !== undefined ? sort_order : category.sort_order,
    req.params.id
  )

  const updated = db.prepare('SELECT * FROM categories WHERE id = ?').get(req.params.id)
  res.json({ success: true, category: updated })
})

router.delete('/:id', authMiddleware, superAdminMiddleware, (req, res) => {
  db.prepare('DELETE FROM categories WHERE id = ?').run(req.params.id)
  db.prepare('UPDATE photos SET category_id = NULL WHERE category_id = ?').run(req.params.id)
  res.json({ success: true })
})

export default router
