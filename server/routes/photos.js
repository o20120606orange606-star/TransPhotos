import express from 'express'
import multer from 'multer'
import path from 'path'
import { fileURLToPath } from 'url'
import fs from 'fs'
import db from '../database.js'
import { authMiddleware } from '../middleware/auth.js'
import { processImage, addCustomWatermark } from '../utils/imageProcessor.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const uploadDir = path.join(__dirname, '../../uploads/photos')
const tempDir = path.join(__dirname, '../../uploads/temp')

if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true })
if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true })

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, tempDir),
  filename: (req, file, cb) => cb(null, `${Date.now()}_${file.originalname}`)
})

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
    if (allowed.includes(file.mimetype)) cb(null, true)
    else cb(new Error('只支持 JPG、PNG、WebP 格式图片'))
  }
})

const router = express.Router()

router.post('/', authMiddleware, upload.array('photos', 10), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: '请上传照片' })
    }

    const results = []

    for (const file of req.files) {
      const { category_id, title, description, registration, aircraft_type, airport } = req.body

      const processed = await processImage(file.path, uploadDir, 'TransPhotos')
      const relativePath = path.relative(path.join(__dirname, '../../uploads'), processed.processed)
      const thumbRelativePath = path.relative(path.join(__dirname, '../../uploads'), processed.thumbnail)

      const result = db.prepare(
        'INSERT INTO photos (title, description, registration, aircraft_type, airport, image_path, thumbnail_path, category_id, user_id, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(
        title || file.originalname,
        description || '',
        registration || '',
        aircraft_type || '',
        airport || '',
        relativePath,
        thumbRelativePath,
        category_id || null,
        req.user.id,
        'pending'
      )

      results.push({
        id: result.lastInsertRowid,
        ...req.body
      })

      try { fs.unlinkSync(file.path) } catch (e) {}
    }

    res.json({ success: true, message: '照片已提交，等待审核', photos: results })
  } catch (error) {
    console.error('上传错误:', error)
    res.status(500).json({ error: error.message || '上传失败' })
  }
})

router.post('/watermark', authMiddleware, upload.single('photo'), async (req, res) => {
  try {
    const { text, position, opacity, size } = req.body

    const outputPath = path.join(uploadDir, `watermark_${Date.now()}.jpg`)
    await addCustomWatermark(req.file.path, outputPath, {
      text: text || 'TransPhotos',
      position: position || 'bottom-right',
      opacity: parseFloat(opacity) || 0.5,
      size: size || 'medium'
    })

    const relativePath = path.relative(path.join(__dirname, '../../uploads'), outputPath)
    res.json({ success: true, image_url: `/uploads/${relativePath}` })
  } catch (error) {
    console.error('水印处理错误:', error)
    res.status(500).json({ error: '水印处理失败' })
  }
})

router.get('/', (req, res) => {
  const { category, page = 1, limit = 24, sort = 'new' } = req.query
  const offset = (page - 1) * limit

  let query = `
    SELECT p.*, u.username, u.avatar as user_avatar, c.name as category_name
    FROM photos p
    JOIN users u ON p.user_id = u.id
    LEFT JOIN categories c ON p.category_id = c.id
    WHERE p.status = 'approved'
  `
  const params = []

  if (category && category !== 'all') {
    query += ' AND p.category_id = ?'
    params.push(category)
  }

  const sortMap = {
    'new': 'ORDER BY p.created_at DESC',
    'popular': 'ORDER BY p.likes DESC',
    'views': 'ORDER BY p.views DESC'
  }
  query += ' ' + (sortMap[sort] || sortMap.new)
  query += ' LIMIT ? OFFSET ?'
  params.push(parseInt(limit), parseInt(offset))

  const photos = db.prepare(query).all(...params)

  const total = db.prepare(
    `SELECT COUNT(*) as count FROM photos WHERE status = 'approved'`
  ).get()

  photos.forEach(photo => {
    if (photo.image_path) {
      photo.image_url = `/uploads/${photo.image_path}`
    }
    if (photo.thumbnail_path) {
      photo.thumbnail_url = `/uploads/${photo.thumbnail_path}`
    }
  })

  res.json({ success: true, photos, total: total.count })
})

router.get('/pending', authMiddleware, (req, res) => {
  if (req.user.role !== 'admin' && req.user.role !== 'superadmin') {
    return res.status(403).json({ error: '无权限' })
  }

  const photos = db.prepare(`
    SELECT p.*, u.username, u.email, c.name as category_name
    FROM photos p
    JOIN users u ON p.user_id = u.id
    LEFT JOIN categories c ON p.category_id = c.id
    WHERE p.status = 'pending'
    ORDER BY p.created_at DESC
  `).all()

  photos.forEach(photo => {
    if (photo.image_path) {
      photo.image_url = `/uploads/${photo.image_path}`
    }
  })

  res.json({ success: true, photos })
})

router.get('/:id', (req, res) => {
  const photo = db.prepare(`
    SELECT p.*, u.username, u.avatar as user_avatar, u.title as user_title, c.name as category_name
    FROM photos p
    JOIN users u ON p.user_id = u.id
    LEFT JOIN categories c ON p.category_id = c.id
    WHERE p.id = ?
  `).get(req.params.id)

  if (!photo) return res.status(404).json({ error: '照片不存在' })
  if (photo.status === 'pending' || photo.status === 'rejected') {
    if (!req.user || (req.user.id !== photo.user_id && req.user.role !== 'admin' && req.user.role !== 'superadmin')) {
      return res.status(403).json({ error: '无权限查看' })
    }
  }

  if (photo.image_path) photo.image_url = `/uploads/${photo.image_path}`
  if (photo.thumbnail_path) photo.thumbnail_url = `/uploads/${photo.thumbnail_path}`

  db.prepare('UPDATE photos SET views = views + 1 WHERE id = ?').run(req.params.id)

  const comments = db.prepare(`
    SELECT c.*, u.username, u.avatar
    FROM comments c
    JOIN users u ON c.user_id = u.id
    WHERE c.photo_id = ?
    ORDER BY c.created_at DESC
  `).all(req.params.id)

  res.json({ success: true, photo, comments })
})

router.post('/:id/like', authMiddleware, (req, res) => {
  const existing = db.prepare('SELECT * FROM likes WHERE user_id = ? AND photo_id = ?').get(req.user.id, req.params.id)

  if (existing) {
    db.prepare('DELETE FROM likes WHERE user_id = ? AND photo_id = ?').run(req.user.id, req.params.id)
    db.prepare('UPDATE photos SET likes = likes - 1 WHERE id = ?').run(req.params.id)
    res.json({ success: true, liked: false })
  } else {
    db.prepare('INSERT INTO likes (user_id, photo_id) VALUES (?, ?)').run(req.user.id, req.params.id)
    db.prepare('UPDATE photos SET likes = likes + 1 WHERE id = ?').run(req.params.id)
    res.json({ success: true, liked: true })
  }
})

router.post('/:id/comment', authMiddleware, (req, res) => {
  const { content } = req.body
  if (!content) return res.status(400).json({ error: '评论内容不能为空' })

  const result = db.prepare('INSERT INTO comments (user_id, photo_id, content) VALUES (?, ?, ?)').run(req.user.id, req.params.id, content)
  const comment = db.prepare('SELECT c.*, u.username, u.avatar FROM comments c JOIN users u ON c.user_id = u.id WHERE c.id = ?').get(result.lastInsertRowid)

  res.json({ success: true, comment })
})

router.get('/user/:userId', (req, res) => {
  const photos = db.prepare(`
    SELECT p.*, c.name as category_name
    FROM photos p
    LEFT JOIN categories c ON p.category_id = c.id
    WHERE p.user_id = ? AND p.status = 'approved'
    ORDER BY p.created_at DESC
  `).all(req.params.userId)

  photos.forEach(photo => {
    if (photo.image_path) photo.image_url = `/uploads/${photo.image_path}`
    if (photo.thumbnail_path) photo.thumbnail_url = `/uploads/${photo.thumbnail_path}`
  })

  res.json({ success: true, photos })
})

router.delete('/:id', authMiddleware, (req, res) => {
  const photo = db.prepare('SELECT * FROM photos WHERE id = ?').get(req.params.id)
  if (!photo) return res.status(404).json({ error: '照片不存在' })

  if (photo.user_id !== req.user.id && req.user.role !== 'superadmin') {
    return res.status(403).json({ error: '无权限删除' })
  }

  db.prepare('DELETE FROM photos WHERE id = ?').run(req.params.id)
  res.json({ success: true })
})

export default router
