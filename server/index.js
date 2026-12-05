import dotenv from 'dotenv'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
dotenv.config({ path: path.join(__dirname, '../.env') })

process.on('uncaughtException', (err) => {
  console.error('[FATAL] 未捕获的异常:', err.message)
  console.error(err.stack)
})

process.on('unhandledRejection', (reason, promise) => {
  console.error('[FATAL] 未处理的Promise拒绝:', reason)
  if (reason?.stack) console.error(reason.stack)
})

import express from 'express'
import cors from 'cors'
import fs from 'fs'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import multer from 'multer'
import sharp from 'sharp'
// 限制sharp内存使用 - 防止OOM
sharp.cache({ memory: 50, items: 10, files: 5 })
sharp.concurrency(1)
import ffmpeg from 'fluent-ffmpeg'
import ffmpegStatic from 'ffmpeg-static'
import systemRouter, { initializeSystem, getSiteConfig } from './routes/system.js'
import { createForumRouter } from './routes/forum.js'
import { registerAIRoutes } from './routes/ai.js'
import { initMailer, sendVerificationCode, sendEmailChangeCode, mailEnabled } from './services/mailer.js'
import { setupSecurity } from './middleware/security.js'

if (ffmpegStatic) {
  ffmpeg.setFfmpegPath(ffmpegStatic)
}

const app = express()
const PORT = process.env.PORT || 3002
const JWT_SECRET = "transphotos-secret-key-for-development"

const DATA_DIR = path.join(__dirname, '../data')
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true })

const UPLOAD_DIR = path.join(__dirname, '../uploads/photos')
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true })

const VIDEO_DIR = path.join(__dirname, '../uploads/videos')
if (!fs.existsSync(VIDEO_DIR)) fs.mkdirSync(VIDEO_DIR, { recursive: true })

const AVATAR_DIR = path.join(__dirname, '../uploads/avatars')
if (!fs.existsSync(AVATAR_DIR)) fs.mkdirSync(AVATAR_DIR, { recursive: true })

const TICKET_DIR = path.join(__dirname, '../uploads/tickets')
if (!fs.existsSync(TICKET_DIR)) fs.mkdirSync(TICKET_DIR, { recursive: true })

const ANNOUNCEMENT_DIR = path.join(__dirname, '../uploads/announcements')
if (!fs.existsSync(ANNOUNCEMENT_DIR)) fs.mkdirSync(ANNOUNCEMENT_DIR, { recursive: true })

const FORUM_DIR = path.join(__dirname, '../uploads/forum')
if (!fs.existsSync(FORUM_DIR)) fs.mkdirSync(FORUM_DIR, { recursive: true })

const RULES_DIR = path.join(__dirname, '../uploads/rules')
if (!fs.existsSync(RULES_DIR)) fs.mkdirSync(RULES_DIR, { recursive: true })

// 视频压缩任务队列
let compressionTasks = []
let isProcessingCompression = false

// 添加压缩任务
function addCompressionTask(photoId, quality) {
  const existingTask = compressionTasks.find(t => t.photoId === photoId && t.status === 'pending')
  if (existingTask) return existingTask

  const task = {
    id: Date.now() + '_' + Math.random().toString(36).substr(2, 9),
    photoId: photoId,
    quality: quality,
    status: 'pending', // pending, processing, completed, failed
    progress: 0,
    error: null,
    createdAt: new Date().toISOString(),
    startedAt: null,
    completedAt: null
  }
  compressionTasks.push(task)
  processCompressionQueue()
  return task
}

// 获取压缩任务状态
function getCompressionTask(photoId) {
  return compressionTasks.find(t => t.photoId === photoId)
}

// 获取所有压缩任务
function getAllCompressionTasks() {
  return [...compressionTasks].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
}

// ========== 审核后台媒体处理队列 ==========
// 审核通过后立即返回，水印/压缩在后台串行执行，管理员可继续审核下一张。
// 串行执行 + 单任务缓存可以显著降低峰值内存，避免连续审核导致 OOM(502)。
const mediaJobs = new Map()
const mediaJobQueue = []
let isMediaWorkerRunning = false

function getMediaJob(photoId) {
  return mediaJobs.get(photoId) || null
}

function enqueueMediaJob(photo, opts) {
  const needWatermark = !!opts.watermark
  const needImageCompress = !!opts.compressImage
  const needVideoCompress = !!opts.compressVideo
  if (!needWatermark && !needImageCompress && !needVideoCompress) return null

  const existing = mediaJobs.get(photo.id)
  if (existing && (existing.status === 'queued' || existing.status === 'processing')) return existing

  const job = {
    id: 'media_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
    photoId: photo.id,
    watermark: opts.watermark || null,
    compressImage: needImageCompress,
    compressVideo: needVideoCompress,
    imageQuality: opts.imageQuality,
    maxWidth: opts.maxWidth,
    maxHeight: opts.maxHeight,
    videoQuality: opts.videoQuality,
    status: 'queued',
    progress: 0,
    error: null,
    createdAt: new Date().toISOString(),
    startedAt: null,
    finishedAt: null
  }
  mediaJobs.set(photo.id, job)
  mediaJobQueue.push(job)
  processMediaQueue()
  return job
}

function finishMediaJob(job, status, error) {
  job.status = status
  job.error = error || null
  job.finishedAt = new Date().toISOString()
  if (status === 'done') job.progress = 100
}

async function processMediaQueue() {
  if (isMediaWorkerRunning) return
  isMediaWorkerRunning = true

  while (mediaJobQueue.length > 0) {
    const job = mediaJobQueue.shift()
    const photo = photos.find(p => p.id === job.photoId)
    if (!photo) {
      finishMediaJob(job, 'failed', '照片不存在')
      continue
    }

    job.status = 'processing'
    job.startedAt = new Date().toISOString()
    let handedOffToVideoQueue = false

    try {
      // 1) 绘制水印（仅当照片本身还没有水印时）
      if (job.watermark && !photo.watermark_applied && photo.image_path) {
        job.progress = 20
        await withMediaSlot(async () => {
          await addWatermarkToPhoto(photo.image_path, job.watermark)
        })
        photo.watermark = job.watermark
        photo.watermark_applied = true
        photo.watermark_applied_at = new Date().toISOString()
        saveData()
      }

      // 2) 图片压缩
      if (job.compressImage && photo.media_type !== 'video' && photo.image_path) {
        job.progress = 60
        await withMediaSlot(async () => {
            const quality = job.imageQuality || 80
            const maxWidth = job.maxWidth || 3000
            const maxHeight = job.maxHeight || 3000

            const imagePath = path.join(__dirname, '..', photo.image_path)
            let sharpImg = sharp(imagePath)
            const metadata = await sharpImg.metadata()

            let resizeNeeded = false
            let resizeWidth = metadata.width
            let resizeHeight = metadata.height

            if (metadata.width > maxWidth) {
              resizeWidth = maxWidth
              resizeHeight = Math.round(metadata.height * (maxWidth / metadata.width))
              resizeNeeded = true
            }
            if (resizeHeight > maxHeight) {
              resizeHeight = maxHeight
              resizeWidth = Math.round(resizeWidth * (maxHeight / resizeHeight))
              resizeNeeded = true
            }

            if (resizeNeeded) {
              sharpImg = sharpImg.resize(resizeWidth, resizeHeight, { fit: 'inside', withoutEnlargement: true })
            }

            const compressedFilename = `compressed_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.jpg`
            const compressedPath = path.join(UPLOAD_DIR, compressedFilename)

            await sharpImg
              .jpeg({ quality: Math.max(10, Math.min(100, quality)), progressive: true })
              .toFile(compressedPath)

            const compressedStat = fs.statSync(compressedPath)
            const originalSize = photo.file_size || fs.statSync(imagePath).size

            try { fs.unlinkSync(imagePath) } catch (e) {}

            photo.image_path = `/uploads/photos/${compressedFilename}`
            photo.thumbnail_path = `/uploads/photos/${compressedFilename}`
            photo.compressed = true
            photo.compression_quality = quality
            photo.original_file_size = originalSize
            photo.file_size = compressedStat.size
        })
        saveData()
      }

      // 2.5) 生成/更新缩略图（使用处理后的最终图片，保证水印、压缩结果一致）
      if (photo.media_type !== 'video' && photo.image_path) {
        try {
          await generatePhotoThumbnail(photo)
        } catch (e) {
          console.error(`[缩略图] 照片 ${photo.id} 生成失败:`, e.message)
        }
      }

      // 3) 视频压缩交给现有压缩队列（负责更新照片信息与清除处理标记）
      if (job.compressVideo && photo.media_type === 'video') {
        job.progress = 40
        addCompressionTask(photo.id, job.videoQuality || 'medium')
        handedOffToVideoQueue = true
      }

      finishMediaJob(job, 'done')
      console.log(`[审核后台] 照片 ${photo.id} 处理完成`)
    } catch (e) {
      finishMediaJob(job, 'failed', e.message)
      console.error(`[审核后台] 照片 ${job.photoId} 处理失败:`, e.message)
      // 处理失败也尽量补一张缩略图，至少保证列表页不必加载原图
      if (photo && photo.media_type !== 'video' && photo.image_path) {
        generatePhotoThumbnail(photo).catch(err => {
          console.error(`[缩略图] 照片 ${photo.id} 生成失败:`, err.message)
        })
      }
    } finally {
      if (!handedOffToVideoQueue) photo.media_processing = false
      saveData()
    }
  }

  isMediaWorkerRunning = false
}

// 处理压缩队列
async function processCompressionQueue() {
  if (isProcessingCompression) return
  if (compressionTasks.filter(t => t.status === 'pending').length === 0) return

  isProcessingCompression = true

  while (true) {
    const task = compressionTasks.find(t => t.status === 'pending')
    if (!task) break

    try {
      task.status = 'processing'
      task.startedAt = new Date().toISOString()
      task.progress = 0

      const photo = photos.find(p => p.id === task.photoId)
      if (!photo) {
        task.status = 'failed'
        task.error = '照片不存在'
        task.completedAt = new Date().toISOString()
        continue
      }

      const uploadConfig = getSiteConfig().upload || {}
      const videoPath = path.join(__dirname, '..', photo.image_path)
      const originalSize = photo.file_size || fs.statSync(videoPath).size
      const compressedFilename = `compressed_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.mp4`
      const compressedPath = path.join(VIDEO_DIR, compressedFilename)

      const qualitySettings = {
        low: { crf: 30, preset: 'veryfast', resolution: '480' },
        medium: { crf: 26, preset: 'medium', resolution: '720' },
        high: { crf: 23, preset: 'slow', resolution: '1080' }
      }
      const settings = qualitySettings[task.quality] || qualitySettings.medium

      console.log(`[视频压缩] 开始处理任务 ${task.id}: ${photo.title || photo.id}`)

      await new Promise((resolve, reject) => {
        ffmpeg(videoPath)
          .videoCodec('libx264')
          .audioCodec('aac')
          .audioBitrate('128k')
          .outputOption('-crf', settings.crf)
          .outputOption('-preset', settings.preset)
          .outputOption('-movflags', '+faststart')
          .outputOption('-vf', `scale=-2:${settings.resolution}`)
          .on('end', resolve)
          .on('error', (err) => reject(err))
          .on('progress', (progress) => {
            if (progress.percent) {
              task.progress = Math.min(99, Math.round(progress.percent))
            }
          })
          .save(compressedPath)
      })

      const compressedStat = fs.statSync(compressedPath)

      try {
        fs.unlinkSync(videoPath)
      } catch (e) {
        console.error('[视频压缩] 删除原文件失败:', e.message)
      }

      photo.image_path = `/uploads/videos/${compressedFilename}`
      photo.thumbnail_path = `/uploads/videos/${compressedFilename}`
      photo.compressed = true
      photo.compression_quality = task.quality
      photo.original_file_size = originalSize
      photo.file_size = compressedStat.size
      photo.media_processing = false

      saveData()

      task.status = 'completed'
      task.progress = 100
      task.completedAt = new Date().toISOString()

      console.log(`[视频压缩] 任务 ${task.id} 完成，压缩率: ${((1 - compressedStat.size / originalSize) * 100).toFixed(1)}%`)

    } catch (e) {
      task.status = 'failed'
      task.error = e.message
      task.completedAt = new Date().toISOString()
      const photo = photos.find(p => p.id === task.photoId)
      if (photo) { photo.media_processing = false; saveData() }
      console.error(`[视频压缩] 任务 ${task.id} 失败:`, e.message)
    }
  }

  isProcessingCompression = false
}

// multer 文件上传配置（必须在路由前定义）
const photoStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (file.mimetype.startsWith('video/')) {
      cb(null, VIDEO_DIR)
    } else {
      cb(null, UPLOAD_DIR)
    }
  },
  filename: (req, file, cb) => {
    const safeName = file.originalname.replace(/[^\w\.\-\u4e00-\u9fa5]/g, '_')
    cb(null, `${Date.now()}_${Math.random().toString(36).substring(2, 8)}_${safeName}`)
  }
})
const upload = multer({ 
  storage: photoStorage, 
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedImageTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']
    const allowedVideoTypes = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-matroska', 'video/avi', 'video/x-msvideo', 'video/quicktime']
    if (allowedImageTypes.includes(file.mimetype) || allowedVideoTypes.includes(file.mimetype)) {
      cb(null, true)
    } else {
      cb(new Error('不支持的文件格式：' + file.mimetype))
    }
  }
})

const avatarStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, AVATAR_DIR),
  filename: (req, file, cb) => cb(null, `${Date.now()}_${file.originalname}`)
})
const uploadAvatar = multer({ storage: avatarStorage, limits: { fileSize: 5 * 1024 * 1024 } })

const ticketStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, TICKET_DIR),
  filename: (req, file, cb) => cb(null, `${Date.now()}_${Math.random().toString(36).substring(2, 8)}_${file.originalname}`)
})
const uploadTicket = multer({ storage: ticketStorage, limits: { fileSize: 10 * 1024 * 1024 } })

const announcementStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, ANNOUNCEMENT_DIR),
  filename: (req, file, cb) => cb(null, `${Date.now()}_${Math.random().toString(36).substring(2, 8)}_${file.originalname}`)
})
const uploadAnnouncement = multer({ storage: announcementStorage, limits: { fileSize: 200 * 1024 * 1024 } })

const forumStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, FORUM_DIR),
  filename: (req, file, cb) => cb(null, `${Date.now()}_${Math.random().toString(36).substring(2, 8)}_${file.originalname}`)
})
const uploadForum = multer({ storage: forumStorage, limits: { fileSize: 200 * 1024 * 1024 } })

const rulesStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, RULES_DIR),
  filename: (req, file, cb) => cb(null, `${Date.now()}_${Math.random().toString(36).substring(2, 8)}_${file.originalname}`)
})
const uploadRules = multer({ storage: rulesStorage, limits: { fileSize: 500 * 1024 * 1024 } })

const readJSON = (file, defaultVal) => {
  const p = path.join(DATA_DIR, file)
  if (!fs.existsSync(p)) return defaultVal
  try { return JSON.parse(fs.readFileSync(p, 'utf-8')) } catch { return defaultVal }
}
const writeJSON = (file, data) => {
  const filePath = path.join(DATA_DIR, file)
  const tmpPath = filePath + '.tmp'
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2))
    fs.renameSync(tmpPath, filePath)
  } catch (err) {
    console.error(`[ERROR] 写入 ${file} 失败:`, err.message)
    if (fs.existsSync(tmpPath)) {
      try { fs.unlinkSync(tmpPath) } catch {}
    }
  }
}

// 异步路由兜底：捕获 Promise 拒绝并交给全局错误中间件，避免进程因未处理拒绝而异常
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)

// 同一照片的审核互斥锁：连续快速点击时只允许一个请求处理，避免并发压缩 / 删除文件竞争
const reviewLocks = new Map()

// 媒体处理闸门：限制同时进行的 sharp 压缩数量，避免连续审核多张原图导致内存暴涨被系统杀掉（表现为 502）
const mediaGate = { active: 0, max: 2, waiting: [] }
function acquireMediaSlot() {
  if (mediaGate.active < mediaGate.max) {
    mediaGate.active++
    return Promise.resolve()
  }
  return new Promise(resolve => mediaGate.waiting.push(resolve))
}
function releaseMediaSlot() {
  const next = mediaGate.waiting.shift()
  if (next) {
    // 槽位直接移交给下一个等待者，active 保持不变
    next()
  } else {
    mediaGate.active = Math.max(0, mediaGate.active - 1)
  }
}
async function withMediaSlot(fn) {
  await acquireMediaSlot()
  try { return await fn() } finally { releaseMediaSlot() }
}

let users = readJSON('users.json', [])
let groups = readJSON('groups.json', [])
let databases = readJSON('vehicle_databases.json', [])
let dbCategories = readJSON('db_categories.json', [])
let dbEntries = readJSON('db_entries.json', [])
let photos = readJSON('photos.json', [])
let categories = readJSON('categories.json', [])
let titles = readJSON('titles.json', [])
let comments = readJSON('comments.json', [])  // 评论: {id, photo_id, user_id, username, text, created_at}
let follows = readJSON('follows.json', [])   // 关注: {id, follower_id, following_id, created_at}
let likes = readJSON('likes.json', [])       // 点赞: {id, user_id, photo_id, created_at}
let tickets = readJSON('tickets.json', [])     // 工单: {id, ticket_no, type, title, content, user_id, status, replies, attachments, created_at, updated_at, closed_at}
let announcements = readJSON('announcements.json', []) // 公告: {id, title, content(HTML), images[], created_by, created_at, updated_at}
let forumPosts = readJSON('forum_posts.json', [])     // 论坛帖子
let forumComments = readJSON('forum_comments.json', []) // 论坛评论
let notifications = readJSON('notifications.json', []) // 系统通知
let rules = readJSON('rules.json', []) // 规则
let privateMessages = readJSON('private_messages.json', []) // 私信
let captchas = {}
let verificationCodes = readJSON('verification_codes.json', {})

// 清理过期验证码
function cleanupExpiredCodes() {
  const now = Date.now()
  let changed = false
  Object.keys(verificationCodes).forEach(key => {
    if (verificationCodes[key].expires < now) {
      delete verificationCodes[key]
      changed = true
    }
  })
  if (changed) writeJSON('verification_codes.json', verificationCodes)
}
// 启动时清理一次
cleanupExpiredCodes()
// 每10分钟清理一次
setInterval(cleanupExpiredCodes, 10 * 60 * 1000)

// 水印配置（默认值 + 从 watermark.json 持久化加载）
// fontSize 是百分比（占图片宽度的百分比，如 5 表示 5%）
const DEFAULT_WATERMARK_CONFIG = {
  text: 'TransPhotos',
  fontSize: 5,
  opacity: 0.75,         // 不透明度提升到 75%，让水印更清晰可见
  rotation: -30,
  color: '#ffffff',
  x: 50,
  y: 50,
  shadow: true,          // 是否启用阴影
  shadowOpacity: 0.6,    // 阴影透明度提升到 60%，增强水印立体感
  shadowSize: 3          // 阴影大小系数 (1-5，越大越粗)
}
let watermarkConfig = { ...DEFAULT_WATERMARK_CONFIG, ...(readJSON('watermark.json', DEFAULT_WATERMARK_CONFIG) || {}) }
// 迁移旧配置：旧版本 fontSize 是像素值（如 36），新版本是百分比（如 5）
// 若 fontSize > 15，视为旧像素格式，按 1000px 宽的图转换为百分比
if (watermarkConfig.fontSize > 15) {
  watermarkConfig.fontSize = Math.round((watermarkConfig.fontSize / 1000) * 1000) / 10
  console.log('[水印] 已迁移旧配置：fontSize 从像素改为百分比', watermarkConfig.fontSize + '%')
}
// 初次启动如果没有 watermark.json 文件，持久化一份默认配置
try {
  const watermarkPath = path.join(DATA_DIR, 'watermark.json')
  if (!fs.existsSync(watermarkPath)) {
    writeJSON('watermark.json', watermarkConfig)
  }
} catch (e) {
  // 忽略写入失败，内存中仍使用默认配置
}

// ========== 水印绘制函数 ==========
// 将水印文字（带旋转/透明度/颜色/位置）绘制到图片上，覆盖原文件
// 返回 Promise，成功时 resolve 新图片路径
const addWatermarkToPhoto = async (imageUrl, wmConfig) => {
  let imgWidth = 1920, imgHeight = 1080, svgWidth = 100, svgHeight = 50, left = 0, top = 0
  try {
    if (!imageUrl || !wmConfig) return imageUrl

    // 1. 解析文件路径（image_url 是类似 "/uploads/photos/xxx.png" 的相对 URL）
    let relativePath = imageUrl
    if (relativePath.startsWith('/uploads/')) {
      relativePath = relativePath.substring(1)
    }
    const absolutePath = path.join(__dirname, '..', relativePath)

    if (!fs.existsSync(absolutePath)) {
      console.error('[水印] 图片文件不存在:', absolutePath)
      return imageUrl
    }

    // 2. 获取图片信息
    const metadata = await sharp(absolutePath).metadata()
    imgWidth = metadata.width || 1920
    imgHeight = metadata.height || 1080

    // 3. 解析水印配置
    const text = String(wmConfig.text || 'TransPhotos').trim() || 'TransPhotos'
    // fontSize 现在是百分比（占图片宽度的百分比，如 5 表示 5%）
    // 兼容旧格式：如果 > 15，认为是像素值，按 1000px 宽的图转换为百分比
    let fontSizePercent = parseFloat(wmConfig.fontSize) || 5
    if (fontSizePercent > 15) {
      fontSizePercent = (fontSizePercent / 1000) * 100
    }
    // 按原图宽度计算实际像素字号
    const fontSize = Math.max(12, Math.round(imgWidth * fontSizePercent / 100))
    const opacity = Math.max(0.05, Math.min(1, parseFloat(wmConfig.opacity) || 0.4))
    const rotation = parseInt(wmConfig.rotation) || 0
    const color = wmConfig.color || '#ffffff'

    // 位置百分比 → 像素（x% 表示图片宽度的 x% 处，y% 同理）
    const posX = (parseFloat(wmConfig.x) || 50) / 100 * imgWidth
    const posY = (parseFloat(wmConfig.y) || 50) / 100 * imgHeight

    // 4. 创建 SVG 水印（使用 SVG filter 实现与 CSS text-shadow 一致的模糊阴影）
    const approxTextWidth = text.length * fontSize * 0.7
    const approxTextHeight = fontSize * 1.4

    // shadowSize 1-5 → 按字号比例计算阴影参数
    const shadowEnabled = wmConfig.shadow !== false
    const shadowOpacityVal = shadowEnabled ? Math.max(0, Math.min(1, parseFloat(wmConfig.shadowOpacity) || 0.5)) : 0
    const shadowSizeVal = shadowEnabled ? Math.max(0, Math.min(10, parseFloat(wmConfig.shadowSize) || 2)) : 0

    // 阴影参数（与前端 WatermarkEditor 保持一致）
    // shadowOffset = 字号 × shadowSize × 3%
    // shadowBlur = 字号 × shadowSize × 4%
    const shadowOffset = shadowEnabled ? Math.max(1, Math.round(fontSize * shadowSizeVal * 0.03)) : 0
    const shadowBlur = shadowEnabled ? Math.max(1, Math.round(fontSize * shadowSizeVal * 0.04)) : 0

    // 画布大小（padding 需容纳阴影+旋转外扩）
    const shadowPadding = shadowEnabled ? (shadowOffset + shadowBlur * 2) : fontSize * 0.15
    const basePadding = Math.max(approxTextWidth, approxTextHeight) * 0.25
    const padding = Math.max(basePadding, shadowPadding)
    // ⚠️ Sharp 硬性约束：合成图不能超过底图尺寸
    svgWidth = Math.min(imgWidth, Math.ceil(approxTextWidth + padding * 2))
    svgHeight = Math.min(imgHeight, Math.ceil(approxTextHeight + padding * 2))

    const textX = svgWidth / 2
    const textY = svgHeight / 2

    // 构建 SVG
    let svgContent
    if (shadowEnabled && shadowOpacityVal > 0 && shadowSizeVal > 0) {
      // SVG filter = CSS text-shadow
      // feGaussianBlur(blur) → feOffset(offset) → feFuncA(shadow alpha) → feMerge(text+shadow)
      const filterId = 'wmS'
      svgContent = `<svg xmlns="http://www.w3.org/2000/svg" width="${svgWidth}" height="${svgHeight}"><defs><filter id="${filterId}" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur in="SourceAlpha" stdDeviation="${shadowBlur}"/><feOffset dx="${shadowOffset}" dy="${shadowOffset}"/><feComponentTransfer><feFuncA type="linear" slope="${shadowOpacityVal}"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><text x="${textX}" y="${textY}" text-anchor="middle" dominant-baseline="middle" font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="bold" fill="${color}" fill-opacity="${opacity}" filter="url(#${filterId})" transform="rotate(${rotation} ${textX} ${textY})">${escapeXml(text)}</text></svg>`
    } else {
      // 无阴影：纯文字 + fill-opacity（等价于 CSS opacity）
      svgContent = `<svg xmlns="http://www.w3.org/2000/svg" width="${svgWidth}" height="${svgHeight}"><text x="${textX}" y="${textY}" text-anchor="middle" dominant-baseline="middle" font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="bold" fill="${color}" fill-opacity="${opacity}" transform="rotate(${rotation} ${textX} ${textY})">${escapeXml(text)}</text></svg>`
    }

    // 5. 计算水印位置（确保整个水印画布在图片范围内，避免超出）
    left = Math.round(posX - svgWidth / 2)
    top = Math.round(posY - svgHeight / 2)
    left = Math.max(0, Math.min(left, imgWidth - svgWidth))
    top = Math.max(0, Math.min(top, imgHeight - svgHeight))

    // 6. 两步合成：SVG → 透明 PNG Buffer → 合成到原图（更兼容 SVG filter）
    //    注：不传 density，让 Sharp 按 SVG 的 width/height 像素单位精确渲染
    let overlayBuffer = await sharp(Buffer.from(svgContent))
      .png()
      .toBuffer()

    // 6b. 安全兜底：检测 overlay 实际尺寸，若超过底图则等比缩小
    const overlayMeta = await sharp(overlayBuffer).metadata()
    const ow = overlayMeta.width || svgWidth
    const oh = overlayMeta.height || svgHeight
    const maxW = imgWidth - left
    const maxH = imgHeight - top
    if (ow > maxW || oh > maxH) {
      const scale = Math.min(maxW / ow, maxH / oh, 1)
      overlayBuffer = await sharp(overlayBuffer)
        .resize(Math.floor(ow * scale), Math.floor(oh * scale), { fit: 'fill', kernel: 'lanczos3' })
        .png()
        .toBuffer()
    }

    // 7. 生成临时文件名并合成到原图
    const ext = path.extname(absolutePath) || '.png'
    const tmpPath = absolutePath.replace(ext, `_wm_${Date.now()}${ext}`)

    await sharp(absolutePath)
      .composite([{
        input: overlayBuffer,
        left: left,
        top: top,
        gravity: 'northwest'
      }])
      .toFile(tmpPath)

    // 8. 确认临时文件存在再替换
    if (!fs.existsSync(tmpPath)) {
      throw new Error('临时文件未生成')
    }

    // 9. 稳妥的文件替换：优先 rename（不读入内存，避免大图占用大量内存）
    try {
      fs.renameSync(tmpPath, absolutePath)
    } catch (e) {
      // Windows 上目标文件存在时 rename 可能失败，改用流式复制再删除
      try {
        fs.copyFileSync(tmpPath, absolutePath)
        fs.unlinkSync(tmpPath)
      } catch (e2) {
        console.error('[水印] 文件替换失败:', e2.message)
      }
    }

    console.log(`[水印] 成功: ${imageUrl} (${imgWidth}x${imgHeight}, size=${fontSizePercent}%→${fontSize}px, svg=${svgWidth}x${svgHeight}, pos=${left},${top})`)
    return imageUrl
  } catch (err) {
    console.error(`[水印] 绘制失败 [${imgWidth}x${imgHeight}, svg=${svgWidth}x${svgHeight}, left=${left}, top=${top}]:`, err.message)
    return imageUrl
  }
}

// XML 转义工具函数
function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

// ========== 媒体缓存版本（解决「打了水印却迟迟显示旧图」） ==========
// 图片加水印是「原地覆盖同名文件」，而 /uploads 允许浏览器缓存 1 小时，
// 因此浏览器会继续显示旧图（未加水印/旧水印）。
// 方案：给图片 URL 附加版本号（?v=），版本取水印应用时间/审核时间。
// 一旦审核通过（写水印）版本变化 → URL 变化 → 浏览器立刻拉取最新图片。
function mediaCacheVersion(p) {
  const stamp = p.watermark_applied_at || p.reviewed_at || p.updated_at || p.created_at || ''
  const t = stamp ? new Date(stamp).getTime() : 0
  return Number.isFinite(t) && t > 0 ? t : 0
}

function bustMediaUrl(url, v) {
  if (!url || typeof url !== 'string') return url
  if (/[?&]v=/.test(url)) return url
  if (!v) return url
  return `${url}${url.includes('?') ? '&' : '?'}v=${v}`
}

// 返回带缓存版本的图片副本：image_url / thumbnail_url 附加 ?v=，image_path 保持原样
// （image_path 保持干净，供下载、后台保存等按路径操作使用）
function withMediaCache(p) {
  const v = mediaCacheVersion(p)
  const rawImg = p.image_url || p.image_path || p.photo_path || ''
  const rawThumb = p.thumbnail_url || p.thumbnail_path || rawImg
  return {
    ...p,
    image_url: bustMediaUrl(rawImg, v),
    thumbnail_url: bustMediaUrl(rawThumb, v)
  }
}

// ========== 缩略图 ==========
// 服务器带宽/磁盘较慢时，列表页直接加载原图会非常慢。
// 审核通过后（及压缩完成后）生成一张宽 800 的 JPEG 缩略图，
// 图库、精选照片设置、AI 引用等场景统一使用 thumbnail_url。
async function generatePhotoThumbnail(photo) {
  if (!photo || photo.media_type === 'video' || !photo.image_path) return null
  const srcRel = photo.image_path
  if (!srcRel.startsWith('/uploads/')) return null
  const srcAbs = path.join(__dirname, '..', srcRel.replace(/^\//, ''))
  if (!fs.existsSync(srcAbs)) return null

  const filename = `thumb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`
  const outAbs = path.join(UPLOAD_DIR, filename)
  const oldThumb = photo.thumbnail_path

  await withMediaSlot(async () => {
    await sharp(srcAbs, { failOn: 'none' })
      .rotate()
      .resize({ width: 800, withoutEnlargement: true })
      .jpeg({ quality: 72, progressive: true })
      .toFile(outAbs)
  })

  photo.thumbnail_path = `/uploads/photos/${filename}`
  photo.thumbnail_generated_at = new Date().toISOString()
  // 清理旧缩略图文件（仅删除我们自己生成的 thumb_ 文件，避免误删原图）
  if (oldThumb && oldThumb !== srcRel && /^\/uploads\/photos\/thumb_/.test(oldThumb)) {
    try { fs.unlinkSync(path.join(__dirname, '..', oldThumb.replace(/^\//, ''))) } catch (e) { /* ignore */ }
  }
  saveData()
  return photo.thumbnail_path
}

// 启动后为历史已通过照片补生成缩略图（串行 + 限速，避免拖慢正常请求）
let thumbnailBackfillRunning = false
async function backfillThumbnails(limit = 500) {
  if (thumbnailBackfillRunning) return
  thumbnailBackfillRunning = true
  try {
    const targets = photos
      .filter(p => p.status === 'approved' && p.media_type !== 'video' && p.image_path)
      .filter(p => !p.thumbnail_path || p.thumbnail_path === p.image_path)
      .slice(0, limit)
    if (targets.length) console.log(`[缩略图] 开始为 ${targets.length} 张历史照片补生成缩略图`)
    for (const p of targets) {
      if (p.status !== 'approved') continue
      try {
        await generatePhotoThumbnail(p)
      } catch (e) {
        console.error(`[缩略图] 补生成失败 ${p.id}:`, e.message)
      }
      await new Promise(r => setTimeout(r, 400))
    }
    if (targets.length) console.log(`[缩略图] 补生成完成 ${targets.length} 张`)
  } finally {
    thumbnailBackfillRunning = false
  }
}

// （机场功能已移除，保留 airports 变量声明以兼容）
let airports = readJSON('airports.json', [])
// （机场功能已移除，不再强制刷新 airports.json）

// 称号库：若无数据则初始化默认称号
if (titles.length === 0) {
  titles = [
    { id: 1, name: '超级管理员', icon: '👑', description: '平台最高权限管理者', bg_color: '#fef3c7', text_color: '#92400e', border_color: '#f59e0b', sort_order: 1, created_at: new Date().toISOString() },
    { id: 2, name: '内容审核员', icon: '🛡️', description: '负责内容审核与维护', bg_color: '#dbeafe', text_color: '#1e40af', border_color: '#3b82f6', sort_order: 2, created_at: new Date().toISOString() },
    { id: 3, name: '交通工具摄影爱好者', icon: '🚗', description: '热爱交通工具摄影的活跃用户', bg_color: '#ede9fe', text_color: '#7c3aed', border_color: '#8b5cf6', sort_order: 3, created_at: new Date().toISOString() },
    { id: 4, name: '初级摄影师', icon: '📷', description: '上传作品满 5 张', bg_color: '#ecfdf5', text_color: '#047857', border_color: '#10b981', sort_order: 4, created_at: new Date().toISOString() },
    { id: 5, name: '进阶摄影师', icon: '🎯', description: '上传作品满 20 张', bg_color: '#fff7ed', text_color: '#c2410c', border_color: '#f97316', sort_order: 5, created_at: new Date().toISOString() },
    { id: 6, name: '资深摄影师', icon: '🌟', description: '上传作品满 50 张', bg_color: '#fdf2f8', text_color: '#be185d', border_color: '#ec4899', sort_order: 6, created_at: new Date().toISOString() },
    { id: 7, name: '铁路观察员', icon: '🚆', description: '对铁路交通有深刻洞察', bg_color: '#e0f2fe', text_color: '#0369a1', border_color: '#0ea5e9', sort_order: 7, created_at: new Date().toISOString() },
    { id: 8, name: '追车大神', icon: '🔥', description: '社区公认的追车达人', bg_color: '#fee2e2', text_color: '#b91c1c', border_color: '#ef4444', sort_order: 8, created_at: new Date().toISOString() },
    { id: 9, name: '公路猎人', icon: '🗺️', description: '走访超过 20 个地点', bg_color: '#ecfeff', text_color: '#155e75', border_color: '#06b6d4', sort_order: 9, created_at: new Date().toISOString() },
    { id: 10, name: '星耀创作者', icon: '⭐', description: '获得超过 100 个点赞', bg_color: '#fef9c3', text_color: '#a16207', border_color: '#eab308', sort_order: 10, created_at: new Date().toISOString() }
  ]
  writeJSON('titles.json', titles)
}

// 初始化分类数据（仅在categories为空或缺少必要字段时初始化默认数据，保留自定义字段和二级分类）
const DEFAULT_CATEGORIES = [
  { id: 1, name: '汽车', icon: 'car', color: '#f97316', sort_order: 1 },
  { id: 2, name: '火车/地铁', icon: 'train', color: '#eab308', sort_order: 2 },
  { id: 3, name: '飞机', icon: 'plane', color: '#3b82f6', sort_order: 3 },
  { id: 4, name: '船舶', icon: 'ship', color: '#0ea5e9', sort_order: 4 },
  { id: 5, name: '摩托车', icon: 'bike', color: '#ef4444', sort_order: 5 },
  { id: 6, name: '特种车辆', icon: 'truck', color: '#8b5cf6', sort_order: 6 },
  { id: 7, name: '夜景', icon: 'moon', color: '#6366f1', sort_order: 7 },
  { id: 8, name: '风光', icon: 'sun', color: '#f59e0b', sort_order: 8 },
  { id: 9, name: '其他', icon: 'tag', color: '#64748b', sort_order: 9 }
]

// 迁移现有分类数据，确保每个分类都有parent_id和fields字段
const needsMigration = categories.length > 0 && categories.some(c => c.parent_id === undefined || c.fields === undefined)
if (needsMigration) {
  const defaultFields = {
    1: [
      { key: 'brand', label: '品牌', type: 'text', required: false, placeholder: '如：大众、丰田' },
      { key: 'model', label: '型号', type: 'text', required: false, placeholder: '如：ID.3、卡罗拉' },
      { key: 'plate', label: '车牌号', type: 'text', required: false, placeholder: '如：沪A·12345' }
    ],
    2: [
      { key: 'train_number', label: '车次/车号', type: 'text', required: false, placeholder: '如：G1234、CR400AF-2001' },
      { key: 'line', label: '线路', type: 'text', required: false, placeholder: '如：京沪高铁、上海地铁1号线' },
      { key: 'model', label: '车型', type: 'text', required: false, placeholder: '如：复兴号CR400AF、和谐号' }
    ],
    3: [
      { key: 'flight_number', label: '航班号', type: 'text', required: false, placeholder: '如：MU5101、CA1234' },
      { key: 'airline', label: '航空公司', type: 'text', required: false, placeholder: '如：中国东方航空' },
      { key: 'aircraft_model', label: '机型', type: 'text', required: false, placeholder: '如：波音787-9、空客A350' },
      { key: 'registration', label: '注册号', type: 'text', required: false, placeholder: '如：B-1234' }
    ],
    4: [
      { key: 'ship_name', label: '船名', type: 'text', required: false, placeholder: '如：雪龙2号' },
      { key: 'ship_type', label: '船舶类型', type: 'text', required: false, placeholder: '如：集装箱船、邮轮' }
    ],
    5: [
      { key: 'brand', label: '品牌', type: 'text', required: false, placeholder: '如：本田、雅马哈' },
      { key: 'model', label: '型号', type: 'text', required: false, placeholder: '如：CB400、R1' }
    ],
    6: [
      { key: 'vehicle_type', label: '车辆类型', type: 'text', required: false, placeholder: '如：消防车、工程车' }
    ]
  }
  categories = categories.map(c => ({
    ...c,
    parent_id: c.parent_id ?? null,
    fields: c.fields ?? (defaultFields[c.id] || []),
    sort_order: c.sort_order || c.id
  }))
  writeJSON('categories.json', categories)
  console.log('[分类] 已迁移分类数据，添加parent_id和fields字段')
}

// 如果分类为空，初始化默认分类
if (categories.length === 0) {
  categories = DEFAULT_CATEGORIES.map(c => ({
    ...c,
    parent_id: null,
    fields: []
  }))
  writeJSON('categories.json', categories)
  console.log('[分类] 已初始化默认分类数据')
}

// ==================== 权限系统定义 ====================
// 权限按模块分类，细粒度控制
const PERMISSION_CATEGORIES = [
  {
    id: 'admin',
    name: '🔐 后台访问',
    description: '管理后台访问权限',
    permissions: [
      { key: 'admin.access', label: '访问管理后台', description: '可以进入网站管理后台', dangerous: true },
      { key: 'admin.view_dashboard', label: '查看仪表盘', description: '查看后台仪表盘和统计数据' },
    ]
  },
  {
    id: 'photos',
    name: '📷 照片管理',
    description: '与照片相关的所有操作权限',
    permissions: [
      { key: 'photos.view', label: '查看照片', description: '查看所有公开照片' },
      { key: 'photos.upload', label: '上传照片', description: '上传新的摄影作品' },
      { key: 'photos.upload_video', label: '上传视频', description: '上传视频作品（VIP特权）', vip: true },
      { key: 'photos.edit_own', label: '编辑自己的照片', description: '编辑自己上传的照片信息' },
      { key: 'photos.delete_own', label: '删除自己的照片', description: '删除自己上传的照片' },
      { key: 'photos.edit_all', label: '编辑所有照片', description: '编辑任意用户的照片信息', dangerous: true },
      { key: 'photos.delete_all', label: '删除所有照片', description: '删除任意用户的照片', dangerous: true },
      { key: 'photos.review', label: '审核照片', description: '审核待发布的照片' },
      { key: 'photos.review_random', label: '自由选择审核', description: '可以随意选择照片审核，无需按队列顺序' },
      { key: 'photos.skip_moderation', label: '免审核发布', description: '上传照片无需审核直接发布' },
      { key: 'photos.view_pending', label: '查看待审核照片', description: '查看审核队列中的照片' },
      { key: 'photos.recycle_bin', label: '访问回收站', description: '查看和恢复回收站中的照片' },
      { key: 'photos.batch_manage', label: '批量管理照片', description: '批量审核、删除、分类照片' }
    ]
  },
  {
    id: 'interaction',
    name: '💬 社交互动',
    description: '点赞、评论、关注等社交功能',
    permissions: [
      { key: 'interaction.like', label: '点赞照片', description: '为照片点赞/取消点赞' },
      { key: 'interaction.comment', label: '发表评论', description: '在照片下发表评论' },
      { key: 'interaction.comment_delete_own', label: '删除自己的评论', description: '删除自己发表的评论' },
      { key: 'interaction.comment_delete_all', label: '删除所有评论', description: '删除任意用户的评论', dangerous: true },
      { key: 'interaction.comment_moderate', label: '审核评论', description: '审核和隐藏不当评论' },
      { key: 'interaction.follow', label: '关注用户', description: '关注/取消关注其他摄影师' },
      { key: 'interaction.report', label: '举报内容', description: '举报不当内容' },
      { key: 'interaction.view_followers', label: '查看关注列表', description: '查看粉丝和关注的用户' }
    ]
  },
  {
    id: 'user',
    name: '👤 用户个人',
    description: '个人资料和账户相关权限',
    permissions: [
      { key: 'user.profile_edit', label: '编辑个人资料', description: '修改自己的昵称、头像、简介等' },
      { key: 'user.avatar_upload', label: '上传头像', description: '上传和更换个人头像' },
      { key: 'user.password_change', label: '修改密码', description: '修改自己的账户密码' },
      { key: 'user.title_select', label: '选择显示称号', description: '选择要展示的称号' },
      { key: 'user.view_others', label: '查看他人主页', description: '查看其他用户的个人主页' }
    ]
  },
  {
    id: 'users_admin',
    name: '⚙️ 用户管理',
    description: '管理用户账户（管理员功能）',
    permissions: [
      { key: 'users.view_list', label: '查看用户列表', description: '查看所有用户列表' },
      { key: 'users.view_detail', label: '查看用户详情', description: '查看用户的详细信息' },
      { key: 'users.ban', label: '封禁/解封用户', description: '临时或永久封禁用户账户', dangerous: true },
      { key: 'users.edit_role', label: '修改用户角色', description: '修改用户的角色和权限组', dangerous: true },
      { key: 'users.edit_profile', label: '编辑用户资料', description: '编辑任意用户的个人资料', dangerous: true },
      { key: 'users.delete', label: '删除用户', description: '永久删除用户账户', dangerous: true },
      { key: 'users.manage_groups', label: '管理用户组', description: '将用户加入或移出用户组' }
    ]
  },
  {
    id: 'categories',
    name: '🏷️ 分类管理',
    description: '管理照片分类和标签',
    permissions: [
      { key: 'categories.view', label: '查看分类', description: '查看所有分类' },
      { key: 'categories.create', label: '创建分类', description: '创建新的一级/二级分类' },
      { key: 'categories.edit', label: '编辑分类', description: '编辑分类名称、图标、颜色' },
      { key: 'categories.delete', label: '删除分类', description: '删除现有分类', dangerous: true },
      { key: 'categories.manage_fields', label: '管理自定义字段', description: '配置分类的自定义字段' },
      { key: 'categories.reorder', label: '排序分类', description: '调整分类显示顺序' }
    ]
  },
  {
    id: 'groups',
    name: '🔐 权限组管理',
    description: '管理用户权限组（超级管理员）',
    permissions: [
      { key: 'groups.view', label: '查看权限组', description: '查看所有权限组' },
      { key: 'groups.create', label: '创建权限组', description: '创建新的权限组' },
      { key: 'groups.edit', label: '编辑权限组', description: '编辑权限组名称和权限', dangerous: true },
      { key: 'groups.delete', label: '删除权限组', description: '删除权限组', dangerous: true },
      { key: 'groups.assign', label: '分配权限组', description: '为用户分配权限组' }
    ]
  },
  {
    id: 'titles',
    name: '🏆 称号管理',
    description: '管理用户称号系统',
    permissions: [
      { key: 'titles.view', label: '查看称号', description: '查看所有可用称号' },
      { key: 'titles.create', label: '创建称号', description: '创建新的用户称号' },
      { key: 'titles.edit', label: '编辑称号', description: '编辑称号名称和样式' },
      { key: 'titles.delete', label: '删除称号', description: '删除现有称号', dangerous: true },
      { key: 'titles.grant', label: '授予称号', description: '为用户授予称号', dangerous: true },
      { key: 'titles.revoke', label: '撤销称号', description: '撤销用户的称号', dangerous: true }
    ]
  },
  {
    id: 'system',
    name: '🛠️ 系统设置',
    description: '网站系统配置和维护',
    permissions: [
      { key: 'system.settings_view', label: '查看系统设置', description: '查看网站配置' },
      { key: 'system.settings_edit', label: '修改系统设置', description: '修改网站配置', dangerous: true },
      { key: 'system.watermark', label: '水印设置', description: '配置照片水印' },
      { key: 'system.view_stats', label: '查看数据统计', description: '查看网站统计数据' },
      { key: 'system.view_logs', label: '查看操作日志', description: '查看系统日志' },
      { key: 'system.database', label: '数据库管理', description: '管理数据库备份', dangerous: true },
      { key: 'system.vehicle_db', label: '车型数据库', description: '管理交通工具数据库' }
    ]
  },
  {
    id: 'tickets',
    name: '🎫 工单系统',
    description: '用户工单与客服支持',
    permissions: [
      { key: 'tickets.create', label: '提交工单', description: '提交新的工单（所有登录用户默认）' },
      { key: 'tickets.view_own', label: '查看自己的工单', description: '查看自己提交的工单' },
      { key: 'tickets.reply_own', label: '回复自己的工单', description: '在自己的工单下追加回复' },
      { key: 'tickets.view_all', label: '查看所有工单', description: '查看所有用户的工单（管理员）' },
      { key: 'tickets.reply_all', label: '回复所有工单', description: '回复任意用户的工单' },
      { key: 'tickets.close', label: '完结工单', description: '将工单标记为已完结' },
      { key: 'tickets.delete', label: '删除工单', description: '删除工单记录', dangerous: true },
      { key: 'tickets.assign', label: '分配工单', description: '将工单分配给其他管理员' }
    ]
  },
  {
    id: 'announcements',
    name: '📢 公告系统',
    description: '网站公告与通知管理',
    permissions: [
      { key: 'announcements.view', label: '查看公告', description: '查看已发布的公告（所有用户默认）' },
      { key: 'announcements.create', label: '发布公告', description: '创建并发布新公告' },
      { key: 'announcements.edit', label: '编辑公告', description: '编辑已有公告' },
      { key: 'announcements.delete', label: '删除公告', description: '删除公告', dangerous: true }
    ]
  },
  {
    id: 'rules',
    name: '📋 规则管理',
    description: '网站规则与制度管理',
    permissions: [
      { key: 'rules.view', label: '查看规则', description: '查看已发布的规则（所有用户默认）' },
      { key: 'rules.create', label: '创建规则', description: '创建并发布新规则' },
      { key: 'rules.edit', label: '编辑规则', description: '编辑已有规则' },
      { key: 'rules.delete', label: '删除规则', description: '删除规则', dangerous: true }
    ]
  },
  {
    id: 'forum',
    name: '🌐 论坛社区',
    description: '交通工具爱好者论坛',
    permissions: [
      { key: 'forum.view', label: '查看论坛', description: '浏览论坛帖子和评论（所有用户默认）' },
      { key: 'forum.post', label: '发布帖子', description: '发布新的论坛帖子' },
      { key: 'forum.comment', label: '发表评论', description: '在帖子下发表评论' },
      { key: 'forum.edit_own', label: '编辑自己的帖子', description: '编辑自己发布的帖子' },
      { key: 'forum.delete_own', label: '删除自己的帖子', description: '删除自己发布的帖子和评论' },
      { key: 'forum.skip_moderation', label: '发帖免审核', description: '发布帖子无需审核直接发布' },
      { key: 'forum.review', label: '审核帖子', description: '审核待发布的帖子和评论' },
      { key: 'forum.delete_all', label: '删除所有帖子', description: '删除任意用户的帖子和评论', dangerous: true },
      { key: 'forum.pin', label: '置顶帖子', description: '置顶和加精帖子' },
      { key: 'forum.manage_categories', label: '管理板块', description: '管理论坛交通工具分类' }
    ]
  }
]

// 获取扁平化的权限列表（用于API返回）
const ALL_PERMISSIONS = PERMISSION_CATEGORIES.flatMap(cat => 
  cat.permissions.map(p => ({ ...p, category: cat.id, category_name: cat.name }))
)

// 默认角色权限映射
const ROLE_PERMISSIONS = {
  superadmin: Object.fromEntries(ALL_PERMISSIONS.map(p => [p.key, true])),
  admin: {
    'admin.access': true, 'admin.view_dashboard': true,
    'photos.view': true, 'photos.upload': true, 'photos.edit_own': true, 'photos.delete_own': true,
    'photos.edit_all': true, 'photos.delete_all': true, 'photos.review': true, 'photos.view_pending': true,
    'photos.recycle_bin': true, 'photos.batch_manage': true,
    'interaction.like': true, 'interaction.comment': true, 'interaction.comment_delete_own': true,
    'interaction.comment_delete_all': true, 'interaction.comment_moderate': true, 'interaction.follow': true,
    'interaction.report': true, 'interaction.view_followers': true,
    'user.profile_edit': true, 'user.avatar_upload': true, 'user.password_change': true,
    'user.title_select': true, 'user.view_others': true,
    'users.view_list': true, 'users.view_detail': true, 'users.ban': true, 'users.edit_profile': true,
    'users.manage_groups': true,
    'categories.view': true, 'categories.create': true, 'categories.edit': true,
    'categories.manage_fields': true, 'categories.reorder': true,
    'groups.view': true, 'groups.assign': true,
    'titles.view': true, 'titles.grant': true, 'titles.revoke': true,
    'system.settings_view': true, 'system.watermark': true, 'system.view_stats': true,
    'system.view_logs': true, 'system.vehicle_db': true,
    'tickets.create': true, 'tickets.view_own': true, 'tickets.reply_own': true,
    'tickets.view_all': true, 'tickets.reply_all': true, 'tickets.close': true,
    'tickets.delete': true, 'tickets.assign': true,
    'announcements.view': true, 'announcements.create': true, 'announcements.edit': true, 'announcements.delete': true,
    'rules.view': true, 'rules.create': true, 'rules.edit': true, 'rules.delete': true,
    'forum.view': true, 'forum.post': true, 'forum.comment': true, 'forum.edit_own': true, 'forum.delete_own': true,
    'forum.skip_moderation': true, 'forum.review': true, 'forum.delete_all': true, 'forum.pin': true, 'forum.manage_categories': true
  },
  photographer: {
    'photos.view': true, 'photos.upload': true, 'photos.edit_own': true, 'photos.delete_own': true,
    'interaction.like': true, 'interaction.comment': true, 'interaction.comment_delete_own': true,
    'interaction.follow': true, 'interaction.report': true, 'interaction.view_followers': true,
    'user.profile_edit': true, 'user.avatar_upload': true, 'user.password_change': true,
    'user.title_select': true, 'user.view_others': true,
    'titles.view': true,
    'tickets.create': true, 'tickets.view_own': true, 'tickets.reply_own': true,
    'announcements.view': true,
    'rules.view': true,
    'forum.view': true, 'forum.post': true, 'forum.comment': true, 'forum.edit_own': true, 'forum.delete_own': true
  },
  user: {
    'photos.view': true, 'photos.upload': true, 'photos.edit_own': true, 'photos.delete_own': true,
    'interaction.like': true, 'interaction.comment': true, 'interaction.comment_delete_own': true,
    'interaction.follow': true, 'interaction.report': true, 'interaction.view_followers': true,
    'user.profile_edit': true, 'user.avatar_upload': true, 'user.password_change': true,
    'user.title_select': true, 'user.view_others': true,
    'titles.view': true,
    'tickets.create': true, 'tickets.view_own': true, 'tickets.reply_own': true,
    'announcements.view': true,
    'rules.view': true,
    'forum.view': true, 'forum.post': true, 'forum.comment': true, 'forum.edit_own': true, 'forum.delete_own': true
  }
}

// 检查用户是否拥有指定权限（权限完全由用户组决定，个人权限可覆盖）
function hasPermission(user, permKey) {
  if (!user) return false
  // 超级管理员拥有所有权限
  if (user.role === 'superadmin') return true
  // 获取用户组的权限（合并所有用户组）
  let groupPerms = {}
  if (user.group_ids && Array.isArray(user.group_ids)) {
    user.group_ids.forEach(gid => {
      const g = groups.find(grp => grp.id === gid)
      if (g && g.permissions) {
        Object.assign(groupPerms, g.permissions)
      }
    })
  }
  // 用户个人的权限覆盖（优先级最高）
  const userPerms = user.permissions || {}
  // 个人权限显式拒绝
  if (userPerms[permKey] === false) return false
  // 个人权限显式允许
  if (userPerms[permKey] === true) return true
  // 用户组权限
  if (groupPerms[permKey] === false) return false
  if (groupPerms[permKey] === true) return true
  // 角色默认权限（兜底）
  const rolePerms = ROLE_PERMISSIONS[user.role]
  if (rolePerms && rolePerms[permKey] === true) return true
  return false
}

// 创建权限检查中间件
function requirePermission(permKey) {
  return (req, res, next) => {
    if (!hasPermission(req.user, permKey)) {
      return res.status(403).json({ error: `权限不足：需要「${ALL_PERMISSIONS.find(p => p.key === permKey)?.label || permKey}」权限` })
    }
    next()
  }
}

// 用户组：若无数据则初始化默认用户组（新的细粒度权限）
if (groups.length === 0 || !groups.some(g => g.permissions && Object.keys(g.permissions).some(k => k.includes('.')))) {
  // 需要迁移或初始化用户组
  groups = [
    { 
      id: 1, name: '普通用户', description: '新注册用户默认组，基础浏览和上传权限', color: '#6366f1', sort_order: 1,
      permissions: { ...ROLE_PERMISSIONS.user },
      is_system: true, created_at: new Date().toISOString()
    },
    { 
      id: 2, name: '摄影师', description: '注册用户默认组，可上传作品和社区互动', color: '#f59e0b', sort_order: 2,
      permissions: { ...ROLE_PERMISSIONS.photographer },
      is_system: true, created_at: new Date().toISOString()
    },
    { 
      id: 3, name: '内容审核员', description: '负责内容审核，可管理照片和评论', color: '#10b981', sort_order: 3,
      permissions: {
        ...ROLE_PERMISSIONS.photographer,
        'photos.review': true, 'photos.edit_all': true, 'photos.delete_all': true,
        'photos.view_pending': true, 'photos.recycle_bin': true, 'photos.batch_manage': true,
        'interaction.comment_delete_all': true, 'interaction.comment_moderate': true,
        'users.view_list': true, 'categories.edit': true
      },
      is_system: true, created_at: new Date().toISOString()
    },
    { 
      id: 4, name: 'VIP 会员', description: 'VIP会员，上传免审核，享有更多权益', color: '#8b5cf6', sort_order: 4,
      permissions: {
        ...ROLE_PERMISSIONS.photographer,
        'photos.skip_moderation': true,
        'photos.upload_video': true
      },
      is_system: false, created_at: new Date().toISOString()
    },
    { 
      id: 5, name: '管理员', description: '系统管理员，可管理用户和分类', color: '#ef4444', sort_order: 5,
      permissions: { ...ROLE_PERMISSIONS.admin },
      is_system: true, created_at: new Date().toISOString()
    }
  ]
  writeJSON('groups.json', groups)
  console.log('[权限] 已初始化细粒度权限用户组')
} else {
  // 迁移现有用户组，确保有is_system标记，并合并新添加的权限
  groups = groups.map(g => {
    let perms = { ...(g.permissions || {}) }
    // 系统用户组自动合并对应角色的最新权限（确保新增权限可用）
    if (g.is_system || g.id <= 5) {
      const roleMap = { 1: 'user', 2: 'photographer', 5: 'admin' }
      const roleKey = roleMap[g.id]
      if (roleKey && ROLE_PERMISSIONS[roleKey]) {
        perms = { ...ROLE_PERMISSIONS[roleKey], ...perms }
      }
      // 内容审核员(id=3)特殊处理
      if (g.id === 3) {
        perms = { ...ROLE_PERMISSIONS.photographer, ...perms,
          'photos.review': true, 'photos.edit_all': true, 'photos.delete_all': true,
          'photos.view_pending': true, 'photos.recycle_bin': true, 'photos.batch_manage': true,
          'interaction.comment_delete_all': true, 'interaction.comment_moderate': true,
          'users.view_list': true, 'categories.edit': true,
          'tickets.view_all': true, 'tickets.reply_all': true
        }
      }
    }
    return {
      ...g,
      is_system: g.is_system ?? g.id <= 5,
      permissions: perms
    }
  })
  writeJSON('groups.json', groups)
}

// （机场功能已移除，不再维护 airports.json 强制刷新）

// 把旧的 title(字符串) 统一转换为 titles(数组) — 向后兼容
const normalizeTitles = (u) => {
  if (Array.isArray(u.titles)) return u.titles
  if (u.title) return [u.title]
  return []
}

if (users.length === 0) {
  users = [
    { id: 1, username: 'superadmin', email: 'admin@transphotos.com', password: bcrypt.hashSync('admin123', 10), role: 'superadmin', titles: [1], displayed_titles: [1], status: 'active', created_at: new Date().toISOString() },
    { id: 2, username: 'admin', email: 'admin2@transphotos.com', password: bcrypt.hashSync('admin123', 10), role: 'admin', titles: [2], displayed_titles: [2], status: 'active', created_at: new Date().toISOString() },
    { id: 3, username: 'system', email: 'system@transphotos.local', password: bcrypt.hashSync('system123', 10), role: 'system', titles: [], displayed_titles: [], status: 'active', created_at: new Date().toISOString() }
  ]
  writeJSON('users.json', users)
  console.log('✨ 默认账户已创建:')
  console.log('   超级管理员: superadmin / admin123')
  console.log('   管理员: admin / admin123')
  console.log('   系统账号: system / system123')
} else {
  // 确保系统账号存在
  const sysUser = users.find(u => u.username === 'system')
  if (!sysUser) {
    const maxId = users.reduce((m, u) => Math.max(m, u.id || 0), 0)
    users.push({
      id: maxId + 1,
      username: 'system',
      email: 'system@transphotos.local',
      password: bcrypt.hashSync('system123', 10),
      role: 'system',
      titles: [],
      displayed_titles: [],
      status: 'active',
      created_at: new Date().toISOString()
    })
    writeJSON('users.json', users)
    console.log('✨ 系统账号已创建: system / system123')
  }
}

// 工具函数：把用户 titles(数字 ID 数组 或 字符串数组) 转成完整对象数组
// 同时兼容旧数据：如果 user.titles 是字符串数组，尝试在称号库中按名字匹配
const enrichUserTitles = (user) => {
  const raw = user.titles || []
  if (!Array.isArray(raw) || raw.length === 0) return []
  const normalized = raw.map(t => {
    if (typeof t === 'number') return t
    if (typeof t === 'string' && /^\d+$/.test(t.trim())) return parseInt(t)
    // 旧格式字符串：按名称反查 ID
    const hit = titles.find(x => x.name === t)
    return hit ? hit.id : null
  }).filter(t => t !== null)
  // 去重并按 sort_order 排序
  const uniqIds = [...new Set(normalized)]
  return uniqIds
    .map(id => titles.find(t => t.id === id))
    .filter(Boolean)
    .sort((a, b) => (a.sort_order || 99) - (b.sort_order || 99))
}

let saveTimer = null
let savePending = false

const saveData = () => {
  savePending = true
  if (saveTimer) return
  saveTimer = setTimeout(() => {
    doSaveData()
  }, 500)
}

const doSaveData = () => {
  saveTimer = null
  if (!savePending) return
  savePending = false
  try {
    writeJSON('users.json', users)
    writeJSON('groups.json', groups)
    writeJSON('vehicle_databases.json', databases)
    writeJSON('db_categories.json', dbCategories)
    writeJSON('db_entries.json', dbEntries)
    writeJSON('photos.json', photos)
    writeJSON('categories.json', categories)
    writeJSON('titles.json', titles)
    writeJSON('comments.json', comments)
    writeJSON('follows.json', follows)
    writeJSON('likes.json', likes)
    writeJSON('tickets.json', tickets)
    writeJSON('announcements.json', announcements)
    writeJSON('rules.json', rules)
    writeJSON('forum_posts.json', forumPosts)
    writeJSON('forum_comments.json', forumComments)
    writeJSON('notifications.json', notifications)
    writeJSON('private_messages.json', privateMessages)
    writeJSON('watermark.json', watermarkConfig)
  } catch (err) {
    console.error('[ERROR] 保存数据失败:', err.message)
  }
}

// ==================== 消息通知系统 ====================
function createNotification(userId, type, senderId, content, relatedId = null) {
  const notification = {
    id: Date.now() + Math.floor(Math.random() * 1000),
    user_id: userId,
    type,
    sender_id: senderId,
    content,
    related_id: relatedId,
    is_read: false,
    created_at: new Date().toISOString()
  }
  notifications.push(notification)
  saveData()
  return notification
}

const NOTIFICATION_TYPES = {
  like_photo: { icon: '❤️', label: '赞了你的作品' },
  comment_photo: { icon: '💬', label: '评论了你的作品' },
  reply_comment: { icon: '↩️', label: '回复了你的评论' },
  like_post: { icon: '❤️', label: '赞了你的帖子' },
  comment_post: { icon: '💬', label: '评论了你的帖子' },
  like_comment: { icon: '❤️', label: '赞了你的评论' },
  forum_mention: { icon: '📣', label: '在帖子中提到了你' },
  follow: { icon: '👤', label: '关注了你' },
  system: { icon: '🔔', label: '系统通知' }
}

// ==================== 工单系统 ====================
const TICKET_TYPES = [
  { key: 'report', name: '举报投诉', icon: '🚨', color: '#ef4444', description: '举报违规内容或用户行为' },
  { key: 'appeal', name: '照片申诉', icon: '⚖️', color: '#f59e0b', description: '对照片审核结果或删除进行申诉' },
  { key: 'suggestion', name: '网站建议', icon: '💡', color: '#10b981', description: 'Bug反馈与功能建议' },
  { key: 'other', name: '其它', icon: '📝', color: '#6366f1', description: '其他问题咨询' }
]

const TICKET_STATUSES = [
  { key: 'open', name: '待处理', color: '#ef4444' },
  { key: 'replied', name: '已回复', color: '#f59e0b' },
  { key: 'closed', name: '已完结', color: '#10b981' }
]

const TICKET_RETENTION_DAYS = 30
const TICKET_RETENTION_MS = TICKET_RETENTION_DAYS * 24 * 60 * 60 * 1000

// 生成工单编号：TK-YYYYMMDD-XXXX
function generateTicketNo() {
  const now = new Date()
  const dateStr = now.getFullYear().toString() + 
    (now.getMonth() + 1).toString().padStart(2, '0') + 
    now.getDate().toString().padStart(2, '0')
  const todayTickets = tickets.filter(t => t.ticket_no && t.ticket_no.startsWith(`TK-${dateStr}`))
  const seq = (todayTickets.length + 1).toString().padStart(4, '0')
  return `TK-${dateStr}-${seq}`
}

// 清理超过30天的已完结工单
function cleanupExpiredTickets() {
  const now = Date.now()
  let deletedCount = 0
  tickets = tickets.filter(t => {
    if (t.status === 'closed' && t.closed_at) {
      const closedTime = new Date(t.closed_at).getTime()
      if (now - closedTime > TICKET_RETENTION_MS) {
        deletedCount++
        // 删除工单附件
        if (t.attachments && Array.isArray(t.attachments)) {
          t.attachments.forEach(att => {
            try {
              const fp = path.join(__dirname, '..', att.path)
              if (fs.existsSync(fp)) fs.unlinkSync(fp)
            } catch(e) { /* ignore */ }
          })
        }
        // 删除回复中的附件
        if (t.replies && Array.isArray(t.replies)) {
          t.replies.forEach(r => {
            if (r.attachments) {
              r.attachments.forEach(att => {
                try {
                  const fp = path.join(__dirname, '..', att.path)
                  if (fs.existsSync(fp)) fs.unlinkSync(fp)
                } catch(e) { /* ignore */ }
              })
            }
          })
        }
        return false
      }
    }
    return true
  })
  if (deletedCount > 0) {
    saveData()
    console.log(`[工单] 已清理 ${deletedCount} 条超过${TICKET_RETENTION_DAYS}天的已完结工单`)
  }
  return deletedCount
}

// 每小时清理一次过期工单
setInterval(cleanupExpiredTickets, 60 * 60 * 1000)
// 启动时也清理一次
cleanupExpiredTickets()

// 静态文件服务放在最前面，避免被中间件拦截
// 注意：maxAge 设为 1 小时，配合 ETag/Last-Modified 实现缓存验证
// 避免浏览器缓存过久导致水印更新后看不到新图片
app.use('/uploads', express.static(path.join(__dirname, '../uploads'), {
  maxAge: '1h',
  etag: true,
  lastModified: true,
  fallthrough: true,
  setHeaders: (res, path) => {
    // 不设置 immutable，让浏览器可以通过 ETag 验证更新
    res.setHeader('Cache-Control', 'public, max-age=3600, must-revalidate')
  }
}))

// 修复：文件不存在时返回404，而不是继续往下传递导致请求超时
app.use('/uploads', (req, res) => {
  res.status(404).json({ error: 'File not found' })
})

app.use(cors({
  maxAge: 86400
}))
app.use(express.json({ limit: '50mb' }))
app.use(express.urlencoded({ extended: true, limit: '50mb' }))
setupSecurity(app)

// 强制HTTPS重定向中间件
// 当检测到请求是通过HTTP（非HTTPS）到达时，重定向到HTTPS
app.use((req, res, next) => {
  // 只对非API请求进行重定向（API请求由前端控制）
  // 通过X-Forwarded-Proto头判断（由Nginx或隧道代理设置）
  const proto = req.headers['x-forwarded-proto'] || req.headers['x-forwarded-protocol']
  if (proto && proto.toLowerCase() === 'http') {
    // 如果是API请求，返回错误提示而非重定向
    if (req.path.startsWith('/api/')) {
      return res.status(403).json({
        success: false,
        error: '请使用 HTTPS 安全连接访问 API',
        message: '请使用HTTPS安全连接访问API',
        code: 'HTTPS_REQUIRED'
      })
    }
    // 非API请求，重定向到HTTPS
    const host = req.headers['host'] || 'transphotos.cc.cd'
    return res.redirect(301, `https://${host}${req.url}`)
  }
  next()
})

app.use((req, res, next) => {
  res.setTimeout(600000, () => {
    console.log('[超时] 请求超时:', req.method, req.url)
  })
  req.setTimeout(600000)
  next()
})

app.get('/robots.txt', (req, res) => {
  res.type('text/plain')
  res.send(`User-agent: *
Allow: /
Disallow: /admin/
Disallow: /api/admin/
Disallow: /api/user/
Disallow: /api/tickets/
Disallow: /api/upload/
Disallow: /api/auth/
Sitemap: /sitemap.xml
`)
})

// 站点状态公共API（无需认证）
app.get('/api/site-status', (req, res) => {
  try {
    const cfg = readJSON('site_config.json', { siteOpen: true, closedMessage: '欢迎来到Transphotos，网站尚未开启，请耐心等待！' })
    res.json({ success: true, siteOpen: cfg.siteOpen !== false, closedMessage: cfg.closedMessage || '欢迎来到Transphotos，网站尚未开启，请耐心等待！' })
  } catch {
    res.json({ success: true, siteOpen: true, closedMessage: '' })
  }
})

// ============== 全局活跃状态追踪中间件 ==============
// 追踪所有已登录用户的在线状态（不仅限于需要认证的请求）
// 这是"在线管理员"统计的评判模块
const trackActivity = (req, res, next) => {
  const token = req.headers.authorization?.replace('Bearer ', '')
  if (token) {
    try {
      const decoded = jwt.verify(token, JWT_SECRET)
      const user = users.find(u => u.id === decoded.id)
      if (user && user.status !== 'banned') {
        // 更新用户最后活跃时间
        user.last_active_at = new Date().toISOString()
      }
    } catch {
      // token 无效，忽略
    }
  }
  next()
}
app.use(trackActivity)

// 在线状态评判函数：判断用户是否在线（最近 5 分钟内有活动）
const isUserOnline = (user) => {
  if (!user || !user.last_active_at) return false
  const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString()
  return user.last_active_at >= fiveMinutesAgo
}

const authMiddleware = (req, res, next) => {
  const token = req.headers.authorization?.replace('Bearer ', '')
  if (!token) return res.status(401).json({ error: '未登录' })
  try {
    const decoded = jwt.verify(token, JWT_SECRET)
    const user = users.find(u => u.id === decoded.id)
    if (!user) return res.status(401).json({ error: '用户不存在' })
    // 自动解封：如果封禁时间已到，自动恢复为 active
    if (user.status === 'banned' && user.ban_expires_at && new Date(user.ban_expires_at) < new Date()) {
      user.status = 'active'
      user.ban_expires_at = null
      user.ban_reason = ''
    }
    // 封禁用户不能访问需要登录的接口（工单等特殊接口除外，使用 authMiddlewareAllowBanned）
    if (user.status === 'banned') {
      return res.status(403).json({
        error: '账户已被封禁',
        banned: true,
        ban_reason: user.ban_reason || '',
        ban_expires_at: user.ban_expires_at || null
      })
    }
    user.last_active_at = new Date().toISOString()
    req.user = user
    next()
  } catch {
    res.status(401).json({ error: '登录已过期' })
  }
}

const authMiddlewareAllowBanned = (req, res, next) => {
  const token = req.headers.authorization?.replace('Bearer ', '')
  if (!token) return res.status(401).json({ error: '未登录' })
  try {
    const decoded = jwt.verify(token, JWT_SECRET)
    const user = users.find(u => u.id === decoded.id)
    if (!user) return res.status(401).json({ error: '用户不存在' })
    // 自动解封：如果封禁时间已到，自动恢复为 active
    if (user.status === 'banned' && user.ban_expires_at && new Date(user.ban_expires_at) < new Date()) {
      user.status = 'active'
      user.ban_expires_at = null
      user.ban_reason = ''
    }
    user.last_active_at = new Date().toISOString()
    req.user = user
    next()
  } catch {
    res.status(401).json({ error: '登录已过期' })
  }
}

// 注意：categories.view 是"查看分类"权限，仅控制分类的可见性
// 它不应被用作管理员权限判断，因此不包含在此列表中
const ADMIN_PERMISSION_KEYS = [
  'admin.access', 'admin.view_dashboard',
  'photos.review', 'photos.edit_all', 'photos.delete_all', 'photos.view_pending', 'photos.recycle_bin', 'photos.batch_manage',
  'users.view_list', 'users.view_detail', 'users.ban', 'users.edit_role', 'users.edit_profile', 'users.delete', 'users.manage_groups',
  'categories.create', 'categories.edit', 'categories.delete', 'categories.manage_fields', 'categories.reorder',
  'groups.view', 'groups.create', 'groups.edit', 'groups.delete', 'groups.assign',
  'titles.create', 'titles.edit', 'titles.delete', 'titles.grant', 'titles.revoke',
  'system.settings_view', 'system.settings_edit', 'system.watermark', 'system.view_stats', 'system.view_logs', 'system.database', 'system.vehicle_db',
  'tickets.view_all', 'tickets.reply_all', 'tickets.close', 'tickets.delete', 'tickets.assign',
  'announcements.create', 'announcements.edit', 'announcements.delete',
  'rules.create', 'rules.edit', 'rules.delete',
  'forum.review', 'forum.delete_all', 'forum.pin', 'forum.manage_categories'
]

const adminMiddleware = (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: '未登录' })
  if (req.user.role === 'admin' || req.user.role === 'superadmin') return next()
  const hasAnyAdminPerm = ADMIN_PERMISSION_KEYS.some(key => hasPermission(req.user, key))
  if (hasAnyAdminPerm) return next()
  return res.status(403).json({ error: '需要管理员权限' })
}

const superAdminMiddleware = (req, res, next) => {
  if (!req.user || req.user.role !== 'superadmin')
    return res.status(403).json({ error: '需要超级管理员权限' })
  next()
}

const notBannedMiddleware = (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: '未登录' })
  if (req.user.status === 'banned') {
    return res.status(403).json({
      error: '账户已被封禁',
      banned: true,
      ban_reason: req.user.ban_reason || '',
      ban_expires_at: req.user.ban_expires_at || null
    })
  }
  next()
}

// 可选认证中间件：如果有token则解析，没有则继续（不强制登录）
const optionalAuthMiddleware = (req, res, next) => {
  const token = req.headers.authorization?.replace('Bearer ', '')
  if (token) {
    try {
      const decoded = jwt.verify(token, JWT_SECRET)
      const user = users.find(u => u.id === decoded.id)
      if (user) {
        // 自动解封：如果封禁时间已到，自动恢复为 active
        if (user.status === 'banned' && user.ban_expires_at && new Date(user.ban_expires_at) < new Date()) {
          user.status = 'active'
          user.ban_expires_at = null
          user.ban_reason = ''
        }
        user.last_active_at = new Date().toISOString()
        req.user = user
      }
    } catch {
      // token无效则忽略，继续作为未登录用户
    }
  }
  next()
}

// ========== 照片访问冷却机制 ==========
// 防止用户刷访问量：同一用户（或IP）访问同一照片，10分钟内只增加1次访问量
const PHOTO_VIEW_COOLDOWN = 10 * 60 * 1000 // 10分钟，单位毫秒
const photoViewLog = new Map() // key: `${photoId}_${userIdOrIp}`, value: lastViewTimestamp

const getViewKey = (photoId, req) => {
  const userIdentifier = req.user ? `user_${req.user.id}` : `ip_${req.ip || req.connection.remoteAddress || 'unknown'}`
  return `${photoId}_${userIdentifier}`
}

const canIncrementViews = (photoId, req) => {
  const key = getViewKey(photoId, req)
  const lastView = photoViewLog.get(key)
  if (!lastView) return true
  return (Date.now() - lastView) > PHOTO_VIEW_COOLDOWN
}

const recordView = (photoId, req) => {
  const key = getViewKey(photoId, req)
  photoViewLog.set(key, Date.now())
}

// 定期清理过期的访问记录（每分钟清理一次超过10分钟的记录）
setInterval(() => {
  const now = Date.now()
  for (const [key, value] of photoViewLog.entries()) {
    if (now - value > PHOTO_VIEW_COOLDOWN) {
      photoViewLog.delete(key)
    }
  }
}, 60 * 1000)

app.get('/api/health', (req, res) => res.json({ status: 'ok', message: "TransPhotos API is running" }))

app.post('/api/auth/captcha', (req, res) => {
  const a = Math.floor(Math.random() * 20) + 1
  const b = Math.floor(Math.random() * 20) + 1
  const ops = ['+', '-', '×']
  const op = ops[Math.floor(Math.random() * ops.length)]
  let answer
  if (op === '+') answer = a + b
  else if (op === '-') answer = a - b
  else answer = a * b
  const id = Math.random().toString(36).substring(2, 15)
  captchas[id] = { answer: answer.toString(), verified: false, expires: Date.now() + 5 * 60 * 1000 }
  res.json({
    success: true,
    captcha: { id, question: `${a} ${op} ${b} = ?`, expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString() }
  })
})

app.post('/api/auth/captcha/verify', (req, res) => {
  const { id, answer } = req.body
  if (!captchas[id]) return res.status(400).json({ success: false, error: '验证已过期，请刷新' })
  if (captchas[id].verified) return res.status(400).json({ success: false, error: '验证码已使用，请刷新' })
  if (Date.now() > captchas[id].expires) return res.status(400).json({ success: false, error: '验证已过期，请刷新' })
  if (captchas[id].answer === answer.toString().trim()) {
    captchas[id].verified = true
    setTimeout(() => delete captchas[id], 30000)
    res.json({ success: true, message: '验证成功' })
  } else {
    res.status(400).json({ success: false, error: '答案错误，请重新计算' })
  }
})

app.post('/api/auth/send-code', async (req, res) => {
  const { email, captcha_id } = req.body
  if (!email) return res.status(400).json({ error: '请填写邮箱' })
  if (users.find(u => u.email === email)) return res.status(400).json({ error: '该邮箱已被注册' })
  const code = Math.floor(100000 + Math.random() * 900000).toString()
  verificationCodes[email] = { code, expires: Date.now() + 10 * 60 * 1000 }
  writeJSON('verification_codes.json', verificationCodes)
  
  try {
    const result = await sendVerificationCode(email, code)
    if (result.success) {
      if (result.devMode) {
        console.log(`\n📧 [验证码] ${email}: ${code}\n`)
        res.json({ success: true, message: `验证码已发送 (开发模式: ${code})` })
      } else {
        res.json({ success: true, message: '验证码已发送，请查收邮箱' })
      }
    } else {
      res.status(500).json({ error: '验证码发送失败，请稍后重试' })
    }
  } catch (err) {
    console.error('发送验证码失败:', err)
    res.status(500).json({ error: '验证码发送失败，请稍后重试' })
  }
})

app.post('/api/auth/register', (req, res) => {
  const { username, email, password, code } = req.body
  if (!username || !email || !password || !code) return res.status(400).json({ error: '请填写完整信息' })
  if (username.length < 3) return res.status(400).json({ error: '用户名至少3个字符' })
  if (password.length < 6) return res.status(400).json({ error: '密码至少6个字符' })
  if (!verificationCodes[email] || verificationCodes[email].code !== code || verificationCodes[email].expires < Date.now())
    return res.status(400).json({ error: '验证码错误或已过期' })
  if (users.find(u => u.username === username)) return res.status(400).json({ error: '用户名已存在' })
  if (users.find(u => u.email === email)) return res.status(400).json({ error: '邮箱已被注册' })
  delete verificationCodes[email]
  writeJSON('verification_codes.json', verificationCodes)
  // 新用户默认角色为photographer，自动加入"摄影师"用户组（id=2）
  const user = { 
    id: Date.now(), username, email, password: bcrypt.hashSync(password, 10), 
    role: 'photographer', 
    group_ids: [2], // 自动加入摄影师组
    permissions: {}, // 个人权限覆盖
    titles: [], displayed_titles: [], 
    status: 'active', created_at: new Date().toISOString(), last_active_at: new Date().toISOString() 
  }
  users.push(user)
  saveData()
  
  const userPerms = {}
  ALL_PERMISSIONS.forEach(p => {
    userPerms[p.key] = hasPermission(user, p.key)
  })
  
  const token = jwt.sign({ id: user.id, username: user.username, role: user.role }, JWT_SECRET, { expiresIn: '7d' })
  res.json({ success: true, token, user: { id: user.id, username: user.username, email: user.email, role: user.role, group_ids: user.group_ids, titles: [], displayed_titles: [], permissions: userPerms } })
})

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body
  const user = users.find(u => u.username === username || u.email === username)
  if (!user || !bcrypt.compareSync(password, user.password)) return res.status(401).json({ error: '用户名或密码错误' })
  
  // 自动解封：如果封禁时间已到，自动恢复为 active
  if (user.status === 'banned' && user.ban_expires_at && new Date(user.ban_expires_at) < new Date()) {
    user.status = 'active'
    user.ban_expires_at = null
    user.ban_reason = ''
  }
  
  user.last_active_at = new Date().toISOString()
  saveData()
  
  const userPerms = {}
  ALL_PERMISSIONS.forEach(p => {
    userPerms[p.key] = hasPermission(user, p.key)
  })
  
  const token = jwt.sign({ id: user.id, username: user.username, role: user.role }, JWT_SECRET, { expiresIn: '7d' })
  res.json({ 
    success: true, 
    token, 
    user: { 
      id: user.id, 
      username: user.username, 
      email: user.email, 
      role: user.role, 
      status: user.status,
      ban_reason: user.ban_reason || '',
      ban_expires_at: user.ban_expires_at || null,
      titles: enrichUserTitles(user), 
      displayed_titles: enrichUserTitles({ titles: user.displayed_titles }), 
      avatar: user.avatar, 
      permissions: userPerms 
    } 
  })
})

app.get('/api/auth/me', authMiddlewareAllowBanned, (req, res) => {
  const user = req.user
  const photoCount = photos.filter(p => p.username === user.username && p.status === 'approved').length
  const totalLikes = photos.filter(p => p.username === user.username).reduce((s, p) => s + (p.likes || 0), 0)
  
  const userPerms = {}
  ALL_PERMISSIONS.forEach(p => {
    userPerms[p.key] = hasPermission(user, p.key)
  })
  
  res.json({
    success: true,
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      status: user.status,
      ban_reason: user.ban_reason || '',
      ban_expires_at: user.ban_expires_at || null,
      titles: enrichUserTitles(user),
      displayed_titles: enrichUserTitles({ titles: user.displayed_titles }),
      avatar: user.avatar || '',
      name: user.name || user.username,
      bio: user.bio || '',
      location: user.location || '',
      created_at: user.created_at,
      photo_count: photoCount,
      total_likes: totalLikes,
      followers: user.followers || 0,
      following: user.following || 0,
      permissions: userPerms
    }
  })
})

// ==================== 用户资料相关接口 ====================

// 更新用户资料（名称、简介、所在地 —— 头衔由管理员管理）
app.put('/api/user/profile', authMiddleware, (req, res) => {
  const idx = users.findIndex(u => u.id === req.user.id)
  if (idx < 0) return res.status(404).json({ error: '用户不存在' })
  const allowed = ['name', 'bio', 'location']
  const updates = {}
  allowed.forEach(k => {
    if (req.body[k] !== undefined) updates[k] = String(req.body[k]).slice(0, 200)
  })
  users[idx] = { ...users[idx], ...updates }
  saveData()
  res.json({ success: true, user: users[idx] })
})

// 用户自己管理"佩戴"的称号（只能选择已获得称号的子集）
app.put('/api/user/displayed-titles', authMiddleware, (req, res) => {
  const idx = users.findIndex(u => u.id === req.user.id)
  if (idx < 0) return res.status(404).json({ error: '用户不存在' })
  const rawIds = Array.isArray(req.body.title_ids) ? req.body.title_ids.map(x => parseInt(x)).filter(x => x) : []
  // 确保是已获得称号的子集
  const obtained = (Array.isArray(users[idx].titles) ? users[idx].titles : [])
    .map(t => typeof t === 'number' ? t : (typeof t === 'string' && /^\d+$/.test(t.trim()) ? parseInt(t) : null))
    .filter(x => x !== null)
  const validIds = rawIds.filter(id => obtained.includes(id))
  users[idx].displayed_titles = validIds
  saveData()
  res.json({ success: true, displayed_titles: enrichUserTitles({ titles: validIds }) })
})

// 上传头像
app.post('/api/user/avatar', authMiddleware, uploadAvatar.single('avatar'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: '请选择图片' })
  const idx = users.findIndex(u => u.id === req.user.id)
  if (idx < 0) return res.status(404).json({ error: '用户不存在' })
  const avatarPath = `/uploads/avatars/${req.file.filename}`
  users[idx] = { ...users[idx], avatar: avatarPath }
  saveData()
  res.json({ success: true, avatar: avatarPath })
})

// 更改密码
app.put('/api/user/password', authMiddleware, (req, res) => {
  const { currentPassword, newPassword } = req.body
  if (!currentPassword || !newPassword) return res.status(400).json({ error: '请填写完整信息' })
  if (newPassword.length < 6) return res.status(400).json({ error: '新密码至少6个字符' })
  const idx = users.findIndex(u => u.id === req.user.id)
  if (idx < 0) return res.status(404).json({ error: '用户不存在' })
  if (!bcrypt.compareSync(currentPassword, users[idx].password))
    return res.status(400).json({ error: '原密码错误' })
  users[idx] = { ...users[idx], password: bcrypt.hashSync(newPassword, 10) }
  saveData()
  res.json({ success: true, message: '密码更改成功' })
})

// 发送邮箱绑定验证码
app.post('/api/user/email/send-code', authMiddleware, async (req, res) => {
  const { email } = req.body
  if (!email) return res.status(400).json({ error: '请填写邮箱' })
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: '邮箱格式不正确' })
  if (users.find(u => u.email === email && u.id !== req.user.id))
    return res.status(400).json({ error: '该邮箱已被其他账户使用' })
  const code = Math.floor(100000 + Math.random() * 900000).toString()
  verificationCodes[`change-email:${req.user.id}`] = { email, code, expires: Date.now() + 10 * 60 * 1000 }
  writeJSON('verification_codes.json', verificationCodes)
  
  try {
    const result = await sendEmailChangeCode(email, code)
    if (result.success) {
      if (result.devMode) {
        console.log(`\n📧 [更改邮箱] ${email}: ${code}\n`)
        res.json({ success: true, message: `验证码已发送 (开发模式: ${code})` })
      } else {
        res.json({ success: true, message: '验证码已发送，请查收邮箱' })
      }
    } else {
      res.status(500).json({ error: '验证码发送失败，请稍后重试' })
    }
  } catch (err) {
    console.error('发送验证码失败:', err)
    res.status(500).json({ error: '验证码发送失败，请稍后重试' })
  }
})

// 确认更改邮箱
app.put('/api/user/email', authMiddleware, (req, res) => {
  const { email, code } = req.body
  if (!email || !code) return res.status(400).json({ error: '请填写邮箱和验证码' })
  const key = `change-email:${req.user.id}`
  const rec = verificationCodes[key]
  if (!rec || rec.code !== code || rec.expires < Date.now() || rec.email !== email)
    return res.status(400).json({ error: '验证码错误或已过期' })
  const idx = users.findIndex(u => u.id === req.user.id)
  if (idx < 0) return res.status(404).json({ error: '用户不存在' })
  if (users.find(u => u.email === email && u.id !== req.user.id))
    return res.status(400).json({ error: '该邮箱已被其他账户使用' })
  users[idx] = { ...users[idx], email }
  delete verificationCodes[key]
  writeJSON('verification_codes.json', verificationCodes)
  saveData()
  res.json({ success: true, message: '邮箱更改成功', email })
})

// 注销账号
app.delete('/api/user/account', authMiddleware, (req, res) => {
  const { password } = req.body
  if (!password) return res.status(400).json({ error: '请输入密码确认' })
  const idx = users.findIndex(u => u.id === req.user.id)
  if (idx < 0) return res.status(404).json({ error: '用户不存在' })
  if (!bcrypt.compareSync(password, users[idx].password))
    return res.status(400).json({ error: '密码错误' })
  users[idx] = { ...users[idx], status: 'banned' }
  saveData()
  res.json({ success: true, message: '账号已注销' })
})

// 获取当前用户的作品列表
app.get('/api/user/photos', authMiddleware, (req, res) => {
  const pendingPhotos = photos.filter(p => p.status === 'pending').sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
  
  const getQueuePosition = (photo) => {
    if (photo.status !== 'pending') return null
    const position = pendingPhotos.findIndex(p => p.id === photo.id)
    return {
      position: position >= 0 ? position + 1 : null,
      ahead_count: position >= 0 ? position : 0
    }
  }
  
  const userPhotos = photos
    .filter(p => p.username === req.user.username && p.status !== 'deleted')
    .map(p => ({
      ...p,
      category_name: (categories.find(c => c.id === p.category_id) || {}).name || '',
      queue_info: getQueuePosition(p)
    }))
    .sort((a, b) => new Date(b.created_at || b.id) - new Date(a.created_at || a.id))
  res.json({ success: true, photos: userPhotos })
})

// ==================== END 用户资料相关接口 ====================

// ==================== 分类系统 API（支持二级分类 + 自定义字段） ====================

// 辅助函数：获取分类及其子分类，带照片数量统计
const enrichCategory = (cat, allCategories) => {
  const children = allCategories
    .filter(c => c.parent_id === cat.id)
    .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
    .map(child => ({
      ...child,
      photo_count: photos.filter(p => p.subcategory_id === child.id && p.status === 'approved').length
    }))
  return {
    ...cat,
    fields: cat.fields || [],
    children,
    photo_count: photos.filter(p => p.category_id === cat.id && p.status === 'approved').length
  }
}

// 获取所有分类（树形结构，包含子分类）
app.get('/api/categories', (req, res) => {
  const parentCats = categories
    .filter(c => !c.parent_id)
    .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
    .map(c => enrichCategory(c, categories))
  res.json({ success: true, categories: parentCats })
})

// 获取扁平分类列表（用于管理界面）
app.get('/api/categories/all', (req, res) => {
  const all = categories.map(c => ({
    ...c,
    fields: c.fields || [],
    parent_name: c.parent_id ? (categories.find(p => p.id === c.parent_id)?.name || '') : null,
    photo_count: photos.filter(p => (p.category_id === c.id || p.subcategory_id === c.id) && p.status === 'approved').length
  }))
  res.json({ success: true, categories: all })
})

// 创建分类（一级或二级）
app.post('/api/categories', authMiddleware, superAdminMiddleware, (req, res) => {
  const { name, description, icon, color, parent_id, sort_order } = req.body
  if (!name || !name.trim()) return res.status(400).json({ error: '分类名称不能为空' })
  const cat = {
    id: Date.now(),
    name: name.trim(),
    description: description || '',
    icon: icon || 'tag',
    color: color || '#667eea',
    parent_id: parent_id || null,
    sort_order: sort_order || (categories.filter(c => c.parent_id === (parent_id || null)).length + 1),
    fields: []
  }
  categories.push(cat)
  saveData()
  res.json({ success: true, category: cat })
})

// 更新分类
app.put('/api/categories/:id', authMiddleware, superAdminMiddleware, (req, res) => {
  const id = parseInt(req.params.id)
  const idx = categories.findIndex(c => c.id === id)
  if (idx < 0) return res.status(404).json({ error: '分类不存在' })
  const allowedFields = ['name', 'description', 'icon', 'color', 'parent_id', 'sort_order', 'fields']
  const update = {}
  allowedFields.forEach(key => {
    if (req.body[key] !== undefined) update[key] = req.body[key]
  })
  categories[idx] = { ...categories[idx], ...update, fields: update.fields || categories[idx].fields || [] }
  saveData()
  res.json({ success: true, category: categories[idx] })
})

// 更新分类自定义字段
app.put('/api/categories/:id/fields', authMiddleware, superAdminMiddleware, (req, res) => {
  const id = parseInt(req.params.id)
  const idx = categories.findIndex(c => c.id === id)
  if (idx < 0) return res.status(404).json({ error: '分类不存在' })
  const { fields } = req.body
  if (!Array.isArray(fields)) return res.status(400).json({ error: 'fields必须是数组' })
  categories[idx].fields = fields.map(f => ({
    key: f.key || '',
    label: f.label || f.key || '',
    type: f.type || 'text',
    required: !!f.required,
    placeholder: f.placeholder || '',
    options: f.options || []
  })).filter(f => f.key && f.label)
  saveData()
  res.json({ success: true, category: categories[idx] })
})

// 删除分类
app.delete('/api/categories/:id', authMiddleware, superAdminMiddleware, (req, res) => {
  const id = parseInt(req.params.id)
  const hasChildren = categories.some(c => c.parent_id === id)
  if (hasChildren) return res.status(400).json({ error: '请先删除该分类下的子分类' })
  const hasPhotos = photos.some(p => p.category_id === id || p.subcategory_id === id)
  if (hasPhotos) return res.status(400).json({ error: '该分类下存在照片，无法删除' })
  categories = categories.filter(c => c.id !== id)
  saveData()
  res.json({ success: true })
})

// 分类顺序调整
app.post('/api/categories/reorder', authMiddleware, superAdminMiddleware, (req, res) => {
  const { orders } = req.body || {}
  if (!Array.isArray(orders)) return res.status(400).json({ error: 'orders 必须是数组' })
  orders.forEach(({ id, sort_order }) => {
    const cat = categories.find(c => c.id === parseInt(id))
    if (cat) cat.sort_order = typeof sort_order === 'number' ? sort_order : parseInt(sort_order) || 0
  })
  saveData()
  res.json({ success: true, categories })
})

// 单条分类上移/下移（同级内排序）
app.post('/api/categories/:id/move', authMiddleware, superAdminMiddleware, (req, res) => {
  const { direction } = req.body || {}
  const id = parseInt(req.params.id)
  const cat = categories.find(c => c.id === id)
  if (!cat) return res.status(404).json({ error: '分类不存在' })
  const parentId = cat.parent_id || null
  const siblings = categories
    .filter(c => (c.parent_id || null) === parentId)
    .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
  const sIdx = siblings.findIndex(c => c.id === id)
  if (direction === 'up' && sIdx > 0) {
    const tmp = siblings[sIdx].sort_order
    siblings[sIdx].sort_order = siblings[sIdx - 1].sort_order
    siblings[sIdx - 1].sort_order = tmp
  } else if (direction === 'down' && sIdx < siblings.length - 1) {
    const tmp = siblings[sIdx].sort_order
    siblings[sIdx].sort_order = siblings[sIdx + 1].sort_order
    siblings[sIdx + 1].sort_order = tmp
  }
  writeJSON('categories.json', categories)
  res.json({ success: true, categories })
})








app.post('/api/photos', authMiddleware, (req, res, next) => {
  res.setTimeout(600000, () => {
    console.log('[上传超时] 照片上传超时:', req.user?.username)
  })
  next()
}, upload.array('photos', 20), async (req, res) => {
  try {
    const files = req.files || []
    if (files.length === 0) return res.status(400).json({ error: '请上传照片' })
    if (!req.body.title || !req.body.title.trim()) return res.status(400).json({ error: '请填写照片标题' })
    
    const siteConfig = readJSON('site_config.json', {})
    const uploadConfig = siteConfig.upload || {}
    const maxImageSize = (uploadConfig.maxImageSizeMB || 20) * 1024 * 1024
    const maxVideoSize = (uploadConfig.maxVideoSizeMB || 500) * 1024 * 1024
    const maxFiles = uploadConfig.maxFilesPerUpload || 10
    
    if (files.length > maxFiles) {
      files.forEach(f => {
        try { fs.unlinkSync(f.path) } catch(e) {}
      })
      return res.status(400).json({ error: `最多只能上传 ${maxFiles} 个文件` })
    }
    
    const canUploadVideo = hasPermission(req.user, 'photos.upload_video')
    const hasVideo = files.some(f => f.mimetype.startsWith('video/'))
    if (hasVideo && !canUploadVideo) {
      files.forEach(f => {
        try { fs.unlinkSync(f.path) } catch(e) {}
      })
      return res.status(403).json({ error: '您没有上传视频的权限' })
    }
    
    for (const file of files) {
      const isVideo = file.mimetype.startsWith('video/')
      if (isVideo && file.size > maxVideoSize) {
        files.forEach(f => {
          try { fs.unlinkSync(f.path) } catch(e) {}
        })
        return res.status(400).json({ error: `视频文件大小不能超过 ${uploadConfig.maxVideoSizeMB || 500}MB` })
      }
      if (!isVideo && file.size > maxImageSize) {
        files.forEach(f => {
          try { fs.unlinkSync(f.path) } catch(e) {}
        })
        return res.status(400).json({ error: `图片文件大小不能超过 ${uploadConfig.maxImageSizeMB || 20}MB` })
      }
    }
    
    const compressionQuality = req.body.compression_quality ? parseInt(req.body.compression_quality) : null
    const videoCompressionQuality = req.body.video_compression_quality || null
    const enableCompression = uploadConfig.imageCompression?.enabled !== false
    
    // 强制要求选择分类
    const categoryId = req.body.category_id ? parseInt(req.body.category_id) : null
    if (!categoryId) {
      // 清理已上传的文件
      const files = req.files || []
      files.forEach(f => { try { fs.unlinkSync(f.path) } catch(e) {} })
      return res.status(400).json({ error: '请选择照片分类' })
    }
    const subcategoryId = req.body.subcategory_id ? parseInt(req.body.subcategory_id) : null
    let customFields = {}
    try {
      customFields = req.body.custom_fields ? JSON.parse(req.body.custom_fields) : {}
    } catch(e) { customFields = {} }
    const result = []
    const hasPriority = false

    // 每张照片的水印配置：前端可提交 `watermark_default`（统一水印）或 `watermarks`（按索引映射）
    // 用户选择「自己打水印」时提交该参数，后端统一绘制，保证输出质量一致
    let uploadWatermark = null
    try {
      if (req.body.watermark_config) {
        const parsed = JSON.parse(req.body.watermark_config)
        if (parsed && typeof parsed === 'object' && parsed.text) {
          uploadWatermark = parsed
        }
      }
    } catch (e) { uploadWatermark = null }
    let perFileWatermarks = {}
    try {
      const parsed = req.body.watermarks ? JSON.parse(req.body.watermarks) : {}
      perFileWatermarks = (parsed && typeof parsed === 'object') ? parsed : {}
    } catch (e) { perFileWatermarks = {} }

    for (const [idx, file] of files.entries()) {
      const isVideo = file.mimetype.startsWith('video/')
      let finalPath = isVideo 
        ? `/uploads/videos/${file.filename}` 
        : `/uploads/photos/${file.filename}`

      // 确定该照片使用的水印配置：优先按索引匹配 → 其次统一配置 → 最后全局 autoWatermark
      const fileWm = (perFileWatermarks && perFileWatermarks[idx] && perFileWatermarks[idx].text)
        ? perFileWatermarks[idx]
        : uploadWatermark

      // 打水印（仅图片）：用户自行选择打水印时，直接在此绘制；否则仅在开启 autoWatermark 时绘制
      let wmApplied = false
      if (!isVideo && fileWm) {
        try {
          console.log(`[水印] 正在为 ${file.filename} 添加水印...`)
          await addWatermarkToPhoto(finalPath, fileWm)
          console.log(`[水印] ✅ ${file.filename} 水印处理完成`)
          wmApplied = true
          const absolutePath = path.join(__dirname, '..', finalPath.replace(/^\//, ''))
          if (fs.existsSync(absolutePath)) {
            file.size = fs.statSync(absolutePath).size
          }
        } catch (wmErr) {
          console.error(`[水印] ❌ ${file.filename} 水印处理失败:`, wmErr.message)
        }
      } else if (!isVideo && uploadConfig.autoWatermark === true) {
        try {
          console.log(`[水印] 正在为 ${file.filename} 添加水印...`)
          await addWatermarkToPhoto(finalPath, watermarkConfig)
          console.log(`[水印] ✅ ${file.filename} 水印处理完成`)
          wmApplied = true
          const absolutePath = path.join(__dirname, '..', finalPath.replace(/^\//, ''))
          if (fs.existsSync(absolutePath)) {
            file.size = fs.statSync(absolutePath).size
          }
        } catch (wmErr) {
          console.error(`[水印] ❌ ${file.filename} 水印处理失败:`, wmErr.message)
        }
      }

      const photo = {
        id: Date.now() + Math.random(),
        title: req.body.title.trim(),
        description: req.body.description || '',
        registration: req.body.registration || '',
        airline: req.body.airline || '',
        aircraft_type: req.body.aircraftType || req.body.aircraft_type || '',
        location: req.body.location || '',
        camera: req.body.camera || '',
        lens: req.body.lens || '',
        settings: req.body.settings || '',
        date: req.body.date || new Date().toISOString().slice(0, 10),
        image_path: finalPath,
        thumbnail_path: finalPath,
        file_size: file.size,
        category_id: categoryId,
        subcategory_id: subcategoryId,
        custom_fields: customFields,
        vehicle_type: req.body.vehicle_type || '',
        media_type: isVideo ? 'video' : 'photo',
        vehicle_details: (() => { try { return req.body.vehicle_details ? JSON.parse(req.body.vehicle_details) : null } catch(e) { return null } })(),
        user_id: req.user.id,
        username: req.user.username,
        status: 'pending',
        likes: 0,
        views: 0,
        watermark: wmApplied ? (fileWm || watermarkConfig) : null,
        watermark_applied: wmApplied,
        watermark_applied_at: wmApplied ? new Date().toISOString() : null,
        created_at: new Date().toISOString()
      }
      photos.push(photo)
      result.push(photo)
    }
    saveData()
    console.log(`[上传成功] 用户 ${req.user.username} 上传了 ${files.length} 个文件`)
    res.json({ success: true, message: '作品已提交，等待审核', photos: result })
  } catch (err) {
    console.error('[上传失败]', err.message)
    const files = req.files || []
    files.forEach(f => {
      try { fs.unlinkSync(f.path) } catch(e) {}
    })
    res.status(500).json({ error: '上传失败：' + err.message })
  }
})

app.post('/api/photos/watermark', authMiddleware, upload.single('photo'), (req, res) => {
  if (req.file) res.json({ success: true, image_url: `/uploads/photos/${req.file.filename}` })
  else res.status(400).json({ error: '上传失败' })
})

// 简单单图上传（用于封面、头像等）
app.post('/api/upload/photo', authMiddleware, adminMiddleware, upload.single('photo'), (req, res) => {
  if (req.file) {
    res.json({ 
      success: true, 
      url: `/uploads/photos/${req.file.filename}`,
      path: `/uploads/photos/${req.file.filename}`,
      filename: req.file.filename,
      size: req.file.size
    })
  } else {
    res.status(400).json({ error: '上传失败' })
  }
})

// 获取上传排队状态
app.get('/api/photos/queue/status', authMiddleware, (req, res) => {
  const pendingPhotos = photos.filter(p => p.status === 'pending')
  const normalQueue = [...pendingPhotos].sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
  
  const myPhotos = pendingPhotos.filter(p => p.user_id === req.user.id).sort((a, b) => new Date(a.created_at) - new Date(b.created_at))

  const normalWaitTime = normalQueue.length * 5

  res.json({
    success: true,
    total_pending: pendingPhotos.length,
    queue_count: normalQueue.length,
    estimated_wait: normalWaitTime,
    // 只返回自己的排队照片基本信息，不暴露全局队列中的具体位次
    my_pending_photos: myPhotos
  })
})

app.get('/api/photos', (req, res) => {
  const { sort = 'latest', search = '', search_field = 'all', category, subcategory } = req.query
  let approved = photos.filter(p => p.status === 'approved')

  // 分类筛选（支持一级分类和二级分类）
  if (category && category !== 'all') {
    const catId = parseInt(category)
    if (!isNaN(catId)) {
      const childIds = categories.filter(c => c.parent_id === catId).map(c => c.id)
      approved = approved.filter(p => p.category_id === catId || childIds.includes(p.subcategory_id))
    }
  }
  if (subcategory && subcategory !== 'all') {
    const subId = parseInt(subcategory)
    if (!isNaN(subId)) {
      approved = approved.filter(p => p.subcategory_id === subId)
    }
  }

  // 搜索过滤 - 使用模糊匹配 + 按分数排序
  if (search && search.trim()) {
    const keyword = search.trim()

    // 给每个照片打匹配分数，筛选分数>0的结果
    const withScore = approved.map(p => {
      const photographer = users.find(u => u.id === p.user_id)
      const photographerName = photographer ? (photographer.name || photographer.username || '') : ''

      // 搜索自定义字段内容
      let customFieldText = ''
      if (p.custom_fields && typeof p.custom_fields === 'object') {
        customFieldText = Object.values(p.custom_fields).filter(Boolean).join(' ')
      }

      let score = 0
      if (search_field === 'title') {
        score = fuzzyMatch(p.title || '', keyword)
      } else if (search_field === 'registration') {
        score = fuzzyMatch(p.registration || '', keyword)
      } else if (search_field === 'photographer') {
        score = fuzzyMatch(photographerName, keyword)
      } else {
        // all - 搜索所有字段，取最高分数
        score = Math.max(
          fuzzyMatch(p.title || '', keyword),
          fuzzyMatch(p.registration || '', keyword),
          fuzzyMatch(photographerName, keyword),
          fuzzyMatch(customFieldText, keyword)
        )
      }
      return { photo: p, score }
    }).filter(x => x.score > 0)
     .sort((a, b) => b.score - a.score)

    approved = withScore.map(x => x.photo)
  }

  // 排序
  let sorted = [...approved]
  switch (sort) {
    case 'views':
      sorted.sort((a, b) => (b.views || 0) - (a.views || 0))
      break
    case 'likes':
      sorted.sort((a, b) => (b.likes || 0) - (a.likes || 0))
      break
    case 'comprehensive':
      sorted.sort((a, b) => {
        const scoreA = (a.views || 0) * 0.3 + (a.likes || 0) * 2 + (new Date(a.created_at || a.id).getTime() / 100000000000) * 0.2
        const scoreB = (b.views || 0) * 0.3 + (b.likes || 0) * 2 + (new Date(b.created_at || b.id).getTime() / 100000000000) * 0.2
        return scoreB - scoreA
      })
      break
    case 'latest':
    default:
      sorted.sort((a, b) => new Date(b.created_at || b.id) - new Date(a.created_at || a.id))
  }

  const enriched = sorted.map(p => {
    const cat = categories.find(c => c.id === p.category_id)
    const subcat = p.subcategory_id ? categories.find(c => c.id === p.subcategory_id) : null
    return withMediaCache({
      ...p,
      category_name: cat?.name || '',
      subcategory_name: subcat?.name || '',
      category: cat ? { id: cat.id, name: cat.name, color: cat.color, icon: cat.icon } : null,
      subcategory: subcat ? { id: subcat.id, name: subcat.name, color: subcat.color, icon: subcat.icon } : null
    })
  })

  // 支持 limit 参数（限制返回数量）
  let finalPhotos = enriched
  if (req.query.limit) {
    const lim = parseInt(req.query.limit)
    if (!isNaN(lim) && lim > 0) {
      finalPhotos = enriched.slice(0, lim)
    }
  }

  res.json({ success: true, photos: finalPhotos, total: enriched.length })
})

// 最近通过审核的照片（公开接口，用于主页「最近通过」动态）
app.get('/api/photos/recent-approved', (req, res) => {
  const lim = parseInt(req.query.limit)
  const limit = Number.isFinite(lim) && lim > 0 ? Math.min(lim, 20) : 6
  const recent = photos
    .filter(p => p.status === 'approved')
    .sort((a, b) => new Date(b.reviewed_at || b.created_at || 0) - new Date(a.reviewed_at || a.created_at || 0))
    .slice(0, limit)
    .map(p => {
      const owner = users.find(u => u.id === p.user_id)
      const reviewer = p.reviewed_by ? users.find(u => u.id === p.reviewed_by) : null
      return {
        ...withMediaCache(p),
        photographer_name: owner ? (owner.name || owner.username || '匿名摄影师') : (p.username || '匿名摄影师'),
        reviewer_name: reviewer ? (reviewer.name || reviewer.username || '审核员') : '审核员'
      }
    })
  res.json({ success: true, photos: recent })
})

app.get('/api/photos/pending', authMiddleware, adminMiddleware, (req, res) => {
  const pending = photos.filter(p => p.status === 'pending')
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .map(p => withMediaCache(p))
  res.json({ success: true, photos: pending })
})

app.get('/api/photos/:id', optionalAuthMiddleware, (req, res) => {
  const photo = photos.find(p => p.id === parseFloat(req.params.id))
  if (!photo) return res.status(404).json({ error: '照片不存在' })
  // 已删除的照片普通用户不可见
  if (photo.status === 'deleted') {
    const isAdmin = req.user && (req.user.role === 'admin' || req.user.role === 'superadmin')
    if (!isAdmin) return res.status(404).json({ error: '照片不存在' })
  }

  // 检查是否应该增加访问次数（10分钟内同一用户/IP只增加1次）
  const shouldIncrement = canIncrementViews(photo.id, req)
  if (shouldIncrement) {
    photo.views = (photo.views || 0) + 1
    recordView(photo.id, req)
    saveData()
  }

  // 组装额外信息
  const photographer = users.find(u => u.id === photo.user_id)
  const category = categories.find(c => c.id === photo.category_id)
  const subcategory = photo.subcategory_id ? categories.find(c => c.id === photo.subcategory_id) : null
  const categoryFields = category?.fields || []
  const subcategoryFields = subcategory?.fields || []
  const photoComments = comments.filter(c => c.photo_id === photo.id)
  const isLiked = req.user ? likes.some(l => l.user_id === req.user.id && l.photo_id === photo.id) : false
  const enriched = withMediaCache({
    ...photo,
    category_name: category ? category.name : '',
    subcategory_name: subcategory ? subcategory.name : '',
    category: category ? { id: category.id, name: category.name, color: category.color, icon: category.icon } : null,
    subcategory: subcategory ? { id: subcategory.id, name: subcategory.name, color: subcategory.color, icon: subcategory.icon } : null,
    category_fields: categoryFields,
    is_liked: isLiked,
    photographer: photographer ? {
      id: photographer.id,
      username: photographer.username,
      name: photographer.name || photographer.username,
      avatar: photographer.avatar || '',
      titles: enrichUserTitles(photographer),
      photo_count: photos.filter(p => p.user_id === photographer.id && p.status === 'approved').length,
      followers: follows.filter(f => f.following_id === photographer.id).length
    } : null,
    comment_count: photoComments.length,
    comments: photoComments.slice(0, 50)
  })
  res.json({ success: true, photo: enriched })
})

app.post('/api/photos/:id/like', authMiddleware, (req, res) => {
  const photoId = parseFloat(req.params.id)
  const photo = photos.find(p => p.id === photoId)
  if (!photo) return res.status(404).json({ error: '照片不存在' })
  const userId = req.user.id
  const existingLike = likes.find(l => l.user_id === userId && l.photo_id === photoId)
  if (existingLike) {
    likes = likes.filter(l => !(l.user_id === userId && l.photo_id === photoId))
    photo.likes = Math.max(0, (photo.likes || 0) - 1)
    saveData()
    return res.json({ success: true, liked: false, likes: photo.likes })
  } else {
    likes.push({ id: Date.now(), user_id: userId, photo_id: photoId, created_at: new Date().toISOString() })
    photo.likes = (photo.likes || 0) + 1
    saveData()
    if (photo.user_id !== userId) {
      const liker = users.find(u => u.id === userId)
      const likerName = liker ? (liker.nickname || liker.name || liker.username) : '有人'
      createNotification(photo.user_id, 'like_photo', userId, `${likerName} 赞了你的作品「${photo.title || '照片'}」`, photoId)
    }
    return res.json({ success: true, liked: true, likes: photo.likes })
  }
})

app.delete('/api/photos/:id', authMiddleware, (req, res) => {
  const photo = photos.find(p => p.id === parseFloat(req.params.id))
  if (!photo) return res.status(404).json({ error: '照片不存在' })
  const isAdmin = req.user.role === 'admin' || req.user.role === 'superadmin'
  if (photo.user_id !== req.user.id && !isAdmin) return res.status(403).json({ error: '无权限' })
  photo._original_status = photo.status
  photo.status = 'deleted'
  photo.deleted_at = new Date().toISOString()
  photo.deleted_by = req.user.id
  saveData()
  res.json({ success: true, message: '已移至回收站，7天内可恢复' })
})

app.get('/api/admin/stats', authMiddleware, adminMiddleware, requirePermission('system.view_stats'), (req, res) => {
  res.json({
    success: true,
    stats: {
      total_users: users.length,
      total_photos: photos.length,
      pending_photos: photos.filter(p => p.status === 'pending').length,
      approved_photos: photos.filter(p => p.status === 'approved').length,
      total_likes: photos.reduce((sum, p) => sum + (p.likes || 0), 0)
    }
  })
})

// ========== 精选作品管理 API ==========
// 精选状态存于 photos 数组对象的 featured / featured_order 字段
// 精选展示模式（classic 小卡片 / hero 大照片轮播）存于 site_config.json 的 featuredDisplay

const reindexFeaturedOrder = () => {
  // 按 featured_order 归一化，去重、保证连续
  const featured = photos.filter(p => p.featured && p.status !== 'deleted')
    .sort((a, b) => (a.featured_order || 0) - (b.featured_order || 0) || new Date(a.created_at) - new Date(b.created_at))
  featured.forEach((p, i) => { p.featured_order = i + 1 })
  return featured
}

// 公开接口：返回精选照片（按顺序），供前台展示
app.get('/api/featured', (req, res) => {
  const displayMode = (getSiteConfig().featuredDisplay) || 'classic'
  const featured = reindexFeaturedOrder()
  const result = featured.map(p => {
    const owner = users.find(u => u.id === p.user_id)
    return withMediaCache({
      ...p,
      image_path: p.image_path || p.image_url || p.photo_path || '',
      template: 'image_url',
      username: p.username || (owner ? (owner.nickname || owner.name || owner.username) : '未命名用户'),
      user_avatar: owner ? (owner.avatar || '') : '',
      title: p.title || '未命名作品',
      category_name: (p.category_id ? (categories.find(c => c.id === p.category_id)?.name || '') : ''),
      watermark_text: p.watermark_text || ''
    })
  })
  res.json({ success: true, displayMode, photos: result })
})

// 管理员接口：获取所有照片 + 精选状态 + 当前展示模式
app.get('/api/admin/featured', authMiddleware, adminMiddleware, (req, res) => {
  const all = photos
    .filter(p => p.status !== 'deleted')
    .map(p => {
      const owner = users.find(u => u.id === p.user_id)
      return withMediaCache({
        ...p,
        image_path: p.image_path || p.image_url || p.photo_path || '',
        username: p.username || (owner ? (owner.nickname || owner.name || owner.username) : '未命名用户'),
        title: p.title || '未命名作品'
      })
    })
  // 精选在前
  all.sort((a, b) => {
    if (!!a.featured !== !!b.featured) return a.featured ? -1 : 1
    return (a.featured_order || 0) - (b.featured_order || 0)
  })
  res.json({
    success: true,
    photos: all,
    displayMode: getSiteConfig().featuredDisplay || 'classic'
  })
})

// 管理员：设置某张照片为精选/取消精选
app.post('/api/admin/photos/:id/featured', authMiddleware, adminMiddleware, requirePermission('photos.review'), async (req, res) => {
  const photoId = parseFloat(req.params.id)
  const photo = photos.find(p => p.id === photoId)
  if (!photo) return res.status(404).json({ success: false, error: '照片不存在' })

  const { featured } = req.body
  const isFeatured = featured === true

  photo.featured = isFeatured
  if (isFeatured) {
    const maxOrder = photos.filter(p => p.featured).reduce((m, p) => Math.max(m, p.featured_order || 0), 0)
    if (!photo.featured_order) photo.featured_order = maxOrder + 1
  } else {
    photo.featured_order = 0
  }
  reindexFeaturedOrder()
  saveData()
  res.json({ success: true, featured: isFeatured, photoId, order: photo.featured_order || 0 })
})

// 管理员：批量调整/设置精选顺序（body: { ids: [..] 按目标顺序 }）
app.post('/api/admin/featured/reorder', authMiddleware, adminMiddleware, requirePermission('photos.review'), (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids.map(Number) : []
  const wanted = new Set(ids)
  // 先取消不在 ids 里的精选标记
  photos.forEach(p => {
    if (p.featured && !wanted.has(Number(p.id))) {
      p.featured = false
      p.featured_order = 0
    }
  })
  ids.forEach((id, idx) => {
    const p = photos.find(x => Number(x.id) === Number(id))
    if (p && p.status !== 'deleted') {
      p.featured = true
      p.featured_order = idx + 1
    }
  })
  reindexFeaturedOrder()
  saveData()
  res.json({ success: true, photos: photos.filter(p => p.featured && p.status !== 'deleted').map(p => Number(p.id)) })
})

// 管理员：保存精选展示模式（classic 经典卡片 / hero 大照片轮播）
app.put('/api/admin/featured/display', authMiddleware, adminMiddleware, requirePermission('photos.review'), (req, res) => {
  const mode = req.body.displayMode === 'hero' ? 'hero' : 'classic'
  const cfg = readJSON('site_config.json', {})
  cfg.featuredDisplay = mode
  writeJSON('site_config.json', cfg)
  res.json({ success: true, displayMode: mode })
})

// ===== 液态玻璃外观配置（存于 site_config.json 的 glassConfig） =====
const DEFAULT_GLASS_CONFIG = {
  bgColor: '#e6ebff',
  accent1: '#6366f1', accent1Opacity: 0.60,
  accent2: '#a855f7', accent2Opacity: 0.52,
  accent3: '#ec4899', accent3Opacity: 0.48,
  accent4: '#0ea5e9', accent4Opacity: 0.52,
  accent5: '#fb923c', accent5Opacity: 0.30,
  accent6: '#2dd4bf', accent6Opacity: 0.32,
  cardOpacity: 0.38,
  secondaryOpacity: 0.24,
  surfaceOpacity: 0.36,
  borderOpacity: 0.30,
  blur: 28,
  saturate: 1.9,
  radius: 20,
  shadow: 0.10
}
const hexToRgba = (hex, alpha) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim())
  if (!m) return `rgba(255, 255, 255, ${alpha})`
  const n = parseInt(m[1], 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}
const clamp01 = v => Math.min(1, Math.max(0, Number(v) || 0))
const getGlassConfig = () => ({ ...DEFAULT_GLASS_CONFIG, ...(readJSON('site_config.json', {}).glassConfig || {}) })
const buildGlassCssVars = (g) => {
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
  return vars
}

// 公开接口：所有访客（包括未登录）都要应用玻璃外观
app.get('/api/glass-config', (req, res) => {
  res.json({ success: true, config: getGlassConfig() })
})

// 管理员：读取玻璃外观配置
app.get('/api/admin/glass-config', authMiddleware, adminMiddleware, (req, res) => {
  res.json({ success: true, config: getGlassConfig() })
})

// 超级管理员：保存玻璃外观配置（白名单过滤 + 数值钳制）
app.post('/api/admin/glass-config', authMiddleware, superAdminMiddleware, (req, res) => {
  const incoming = req.body && typeof req.body === 'object' ? req.body : {}
  const g = getGlassConfig()
  const colorKeys = ['bgColor', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6']
  const opacityKeys = ['accent1Opacity', 'accent2Opacity', 'accent3Opacity', 'accent4Opacity', 'accent5Opacity', 'accent6Opacity', 'cardOpacity', 'secondaryOpacity', 'surfaceOpacity', 'borderOpacity', 'shadow']
  colorKeys.forEach(k => {
    if (typeof incoming[k] === 'string' && /^#?[0-9a-f]{6}$/i.test(incoming[k].trim())) g[k] = '#' + incoming[k].trim().replace('#', '')
  })
  opacityKeys.forEach(k => {
    if (incoming[k] !== undefined && incoming[k] !== null) g[k] = clamp01(incoming[k])
  })
  if (incoming.blur !== undefined && incoming.blur !== null) g.blur = Math.min(60, Math.max(0, Number(incoming.blur) || 0))
  if (incoming.saturate !== undefined && incoming.saturate !== null) g.saturate = Math.min(4, Math.max(0.5, Number(incoming.saturate) || 1))
  if (incoming.radius !== undefined && incoming.radius !== null) g.radius = Math.min(40, Math.max(0, Number(incoming.radius) || 0))
  const cfg = readJSON('site_config.json', {})
  cfg.glassConfig = g
  writeJSON('site_config.json', cfg)
  res.json({ success: true, config: g })
})

// ===== AI 助手（站内问答 + 工具调用）=====
registerAIRoutes(app, {
  authMiddleware,
  adminMiddleware,
  superAdminMiddleware,
  snapshot: () => ({
    photos,
    users,
    categories,
    airports,
    rules,
    tickets,
    databases,
    dbEntries,
    siteConfig: getSiteConfig()
  })
})

app.get('/api/admin/all-photos', authMiddleware, adminMiddleware, (req, res) => {
  const canView = hasPermission(req.user, 'photos.view_pending') || hasPermission(req.user, 'photos.review') || hasPermission(req.user, 'photos.edit_all') || hasPermission(req.user, 'photos.delete_all')
  if (!canView) return res.status(403).json({ error: '无权限查看照片列表' })
  const { status, search } = req.query
  let result = [...photos]
  if (status && status !== 'all') result = result.filter(p => p.status === status)
  if (search) result = result.filter(p => p.title?.includes(search) || p.registration?.includes(search) || p.username?.includes(search))
  
  if (status === 'pending' || !status || status === 'all') {
    const pending = result.filter(p => p.status === 'pending').sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    const others = result.filter(p => p.status !== 'pending')
    result = [...pending, ...others]
  }
  
  const enriched = result.map(p => {
    const owner = users.find(u => u.id === p.user_id)
    // 缓存破坏：根据水印应用时间或审核时间生成版本号
    // 加水印后时间戳会变化，浏览器会立即重新加载图片
    return withMediaCache({
      ...p,
      image_path: p.image_path || p.image_url || p.photo_path || '',
      username: p.username || (owner ? owner.username : ''),
      email: p.email || (owner ? owner.email : ''),
      registration: p.registration || '',
      description: p.description || '',
      title: p.title || ''
    })
  })
  res.json({ success: true, photos: enriched })
})

// 获取当前审核员可以审核的分类列表
app.get('/api/review/categories', authMiddleware, adminMiddleware, requirePermission('photos.review'), (req, res) => {
  const user = req.user
  const allCategories = categories.filter(c => !c.parent_id)
  
  let allowedCategories = allCategories
  if (user.role !== 'superadmin' && user.role !== 'admin') {
    const allowedIds = user.review_categories || []
    if (allowedIds.length > 0) {
      allowedCategories = allCategories.filter(c => allowedIds.includes(c.id))
    }
  }
  
  const categoriesWithCount = allowedCategories.map(cat => {
    let catPhotos
    if (cat.id === 9) {
      catPhotos = photos.filter(p => 
        p.status === 'pending' && 
        (p.category_id === cat.id || p.subcategory_id === cat.id || p.category_id === null || p.category_id === undefined)
      )
    } else {
      catPhotos = photos.filter(p => 
        p.status === 'pending' && 
        (p.category_id === cat.id || p.subcategory_id === cat.id)
      )
    }
    return {
      ...cat,
      pending_count: catPhotos.length,
      normal_count: catPhotos.length
    }
  })
  
  res.json({
    success: true,
    categories: categoriesWithCount,
    can_review_random: hasPermission(user, 'photos.review_random') || user.role === 'superadmin' || user.role === 'admin'
  })
})

// 按分类获取待审核照片列表（按队列顺序）
app.get('/api/review/queue/:categoryId', authMiddleware, adminMiddleware, requirePermission('photos.review'), (req, res) => {
  const user = req.user
  const categoryId = parseInt(req.params.categoryId)
  
  if (user.role !== 'superadmin' && user.role !== 'admin') {
    const allowedIds = user.review_categories || []
    if (allowedIds.length > 0 && !allowedIds.includes(categoryId)) {
      return res.status(403).json({ error: '你没有该分类的审核权限' })
    }
  }
  
  let pendingPhotos = photos.filter(p => 
    p.status === 'pending' && 
    (p.category_id === categoryId || p.subcategory_id === categoryId || 
     (categoryId === 9 && (p.category_id === null || p.category_id === undefined)))
  )
  
  const orderedPhotos = pendingPhotos
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    .map((p, idx) => {
      const owner = users.find(u => u.id === p.user_id)
      return withMediaCache({
        ...p,
        image_path: p.image_path || p.image_url || p.photo_path || '',
        username: p.username || (owner ? owner.username : ''),
        queue_position: idx + 1,
        category_name: (categories.find(c => c.id === p.category_id) || {}).name || ''
      })
    })
  
  res.json({
    success: true,
    photos: orderedPhotos,
    total_count: orderedPhotos.length,
    normal_count: orderedPhotos.length,
    can_review_random: hasPermission(user, 'photos.review_random') || user.role === 'superadmin' || user.role === 'admin'
  })
})

// 获取下一张待审核照片（按队列顺序）
app.get('/api/review/next/:categoryId', authMiddleware, adminMiddleware, requirePermission('photos.review'), (req, res) => {
  const user = req.user
  const categoryId = parseInt(req.params.categoryId)
  const currentId = req.query.current_id ? parseFloat(req.query.current_id) : null
  
  if (user.role !== 'superadmin' && user.role !== 'admin') {
    const allowedIds = user.review_categories || []
    if (allowedIds.length > 0 && !allowedIds.includes(categoryId)) {
      return res.status(403).json({ error: '你没有该分类的审核权限' })
    }
  }
  
  let pendingPhotos = photos.filter(p => 
    p.status === 'pending' && 
    (p.category_id === categoryId || p.subcategory_id === categoryId || 
     (categoryId === 9 && (p.category_id === null || p.category_id === undefined)))
  )
  
  const orderedPhotos = [...pendingPhotos].sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
  
  let nextPhoto = null
  let nextIndex = 0
  
  if (currentId) {
    const currentIndex = orderedPhotos.findIndex(p => p.id === currentId)
    if (currentIndex >= 0 && currentIndex < orderedPhotos.length - 1) {
      nextIndex = currentIndex + 1
      nextPhoto = orderedPhotos[nextIndex]
    } else if (currentIndex < 0 && orderedPhotos.length > 0) {
      nextIndex = 0
      nextPhoto = orderedPhotos[nextIndex]
    }
  } else {
    nextPhoto = orderedPhotos[0] || null
  }
  
  if (nextPhoto) {
    const owner = users.find(u => u.id === nextPhoto.user_id)
    nextPhoto = withMediaCache({
      ...nextPhoto,
      image_path: nextPhoto.image_path || nextPhoto.image_url || nextPhoto.photo_path || '',
      username: nextPhoto.username || (owner ? owner.username : ''),
      queue_position: nextIndex + 1,
      total_queue: orderedPhotos.length,
      category_name: (categories.find(c => c.id === nextPhoto.category_id) || {}).name || ''
    })
  }
  
  res.json({
    success: true,
    photo: nextPhoto,
    total_count: orderedPhotos.length,
    remaining_count: nextPhoto ? orderedPhotos.length - nextIndex - 1 : 0
  })
})

// 管理员设置用户可审核的分类
app.post('/api/admin/users/:id/review-categories', authMiddleware, adminMiddleware, (req, res) => {
  const userId = parseInt(req.params.id)
  const { category_ids } = req.body
  const user = users.find(u => u.id === userId)
  
  if (!user) return res.status(404).json({ error: '用户不存在' })
  
  user.review_categories = Array.isArray(category_ids) ? category_ids : []
  saveData()
  
  res.json({
    success: true,
    review_categories: user.review_categories
  })
})

// 获取用户可审核的分类（管理员查看）
app.get('/api/admin/users/:id/review-categories', authMiddleware, adminMiddleware, (req, res) => {
  const userId = parseInt(req.params.id)
  const user = users.find(u => u.id === userId)
  
  if (!user) return res.status(404).json({ error: '用户不存在' })
  
  const allCategories = categories.filter(c => !c.parent_id)
  
  res.json({
    success: true,
    review_categories: user.review_categories || [],
    all_categories: allCategories
  })
})

// 保存用户特权
app.post('/api/admin/users/:id/privileges', authMiddleware, adminMiddleware, (req, res) => {
  const userId = parseInt(req.params.id)
  const { can_upload_video, skip_moderation, custom_privileges } = req.body
  const user = users.find(u => u.id === userId)
  
  if (!user) return res.status(404).json({ error: '用户不存在' })
  
  // 更新权限
  if (!user.permissions) user.permissions = {}
  
  if (can_upload_video !== undefined) {
    user.permissions['photos.upload_video'] = !!can_upload_video
  }
  if (skip_moderation !== undefined) {
    user.permissions['photos.skip_moderation'] = !!skip_moderation
  }
  
  // 自定义特权
  if (custom_privileges !== undefined) {
    user.custom_privileges = custom_privileges
  }
  
  saveData()
  
  res.json({
    success: true,
    message: '特权已更新',
    permissions: user.permissions
  })
})

// 水印配置接口 - 获取当前水印配置（需要管理员权限）
app.get('/api/admin/watermark/config', authMiddleware, adminMiddleware, (req, res) => {
  res.json({ success: true, config: { ...watermarkConfig } })
})

// 水印配置接口 - 保存水印配置（需要超级管理员权限）
app.post('/api/admin/watermark/config', authMiddleware, superAdminMiddleware, (req, res) => {
  const allowedKeys = ['text', 'fontSize', 'opacity', 'rotation', 'color', 'x', 'y', 'shadow', 'shadowOpacity', 'shadowSize']
  const incoming = req.body && typeof req.body === 'object' ? req.body : {}
  // 过滤非法字段并做简单校验
  const newConfig = {}
  allowedKeys.forEach(k => {
    if (incoming[k] !== undefined && incoming[k] !== null) newConfig[k] = incoming[k]
  })
  // 数字字段类型修正（fontSize 可能是百分比的小数）
  // 注意：只修正用户实际发送的字段，未发送的字段保持原值
  if ('fontSize' in newConfig && typeof newConfig.fontSize !== 'number') newConfig.fontSize = parseFloat(newConfig.fontSize) || DEFAULT_WATERMARK_CONFIG.fontSize
  if ('opacity' in newConfig && typeof newConfig.opacity !== 'number') newConfig.opacity = parseFloat(newConfig.opacity) || DEFAULT_WATERMARK_CONFIG.opacity
  if ('rotation' in newConfig && typeof newConfig.rotation !== 'number') newConfig.rotation = parseInt(newConfig.rotation) || 0
  if ('x' in newConfig && typeof newConfig.x !== 'number') newConfig.x = parseFloat(newConfig.x) || DEFAULT_WATERMARK_CONFIG.x
  if ('y' in newConfig && typeof newConfig.y !== 'number') newConfig.y = parseFloat(newConfig.y) || DEFAULT_WATERMARK_CONFIG.y
  // 阴影参数类型修正
  if ('shadow' in newConfig && typeof newConfig.shadow !== 'boolean') newConfig.shadow = newConfig.shadow === true || newConfig.shadow === 'true'
  if ('shadowOpacity' in newConfig && typeof newConfig.shadowOpacity !== 'number') newConfig.shadowOpacity = parseFloat(newConfig.shadowOpacity) || DEFAULT_WATERMARK_CONFIG.shadowOpacity
  if ('shadowSize' in newConfig && typeof newConfig.shadowSize !== 'number') newConfig.shadowSize = parseFloat(newConfig.shadowSize) || DEFAULT_WATERMARK_CONFIG.shadowSize
  // 文本/颜色字段必须是字符串
  if ('text' in newConfig && typeof newConfig.text !== 'string') newConfig.text = DEFAULT_WATERMARK_CONFIG.text
  if ('color' in newConfig && typeof newConfig.color !== 'string') newConfig.color = DEFAULT_WATERMARK_CONFIG.color
  watermarkConfig = { ...DEFAULT_WATERMARK_CONFIG, ...watermarkConfig, ...newConfig }
  saveData()
  res.json({ success: true, config: { ...watermarkConfig } })
})

// 照片审核详情接口 - 获取单张照片的完整信息（用于审核页面）
app.get('/api/admin/photos/:id/detail', authMiddleware, adminMiddleware, (req, res) => {
  const canView = hasPermission(req.user, 'photos.view_pending') || hasPermission(req.user, 'photos.review') || hasPermission(req.user, 'photos.edit_all') || hasPermission(req.user, 'photos.delete_all')
  if (!canView) return res.status(403).json({ error: '无权限查看照片详情' })
  const photo = photos.find(p => p.id === parseFloat(req.params.id))
  if (!photo) return res.status(404).json({ success: false, error: '照片不存在' })
  const owner = users.find(u => u.id === photo.user_id)
  res.json({
    success: true,
    photo: withMediaCache({
      ...photo,
      image_path: photo.image_path || photo.image_url || photo.photo_path || '',
      title: photo.title || '',
      description: photo.description || '',
      registration: photo.registration || '',
      airline: photo.airline || '',
      location: photo.location || '',
      vehicle_type: photo.vehicle_type || '',
      vehicle_details: photo.vehicle_details || null,
      user: owner
        ? {
            id: owner.id,
            username: owner.username,
            email: owner.email,
            name: owner.name || owner.username,
            avatar: owner.avatar || '',
            role: owner.role,
            created_at: owner.created_at
          }
        : { username: photo.username || '', email: photo.email || '' },
      metadata: {
        ...(photo.metadata || {}),
        likes: photo.likes || 0,
        views: photo.views || 0,
        comments_count: (comments || []).filter(c => c.photo_id === photo.id).length,
        created_at: photo.created_at || '',
        updated_at: photo.updated_at || '',
        reviewed_by: photo.reviewed_by,
        reviewed_at: photo.reviewed_at,
        status: photo.status,
        watermark: photo.watermark || null
      }
    })
  })
})

app.post('/api/admin/photos/:id/approve', authMiddleware, adminMiddleware, requirePermission('photos.review'), asyncHandler(async (req, res) => {
  const photoId = parseFloat(req.params.id)
  const lockKey = 'photo:' + photoId
  if (reviewLocks.has(lockKey)) {
    return res.status(409).json({ success: false, error: '该照片正在处理中（水印/压缩需要一点时间），请勿重复点击' })
  }
  const photo = photos.find(p => p.id === photoId)
  if (!photo) return res.status(404).json({ error: '照片不存在' })
  reviewLocks.set(lockKey, Date.now())

  try {
  const isSuperAdmin = req.user.role === 'superadmin'
  const watermark = req.body && req.body.watermark && typeof req.body.watermark === 'object' ? req.body.watermark : null
  const skipWatermark = req.body && req.body.skip_watermark === true
  const isVideo = photo.media_type === 'video'
  // 用户上传时已自行打过水印 → 管理员不再叠加，避免双重水印
  const alreadyWatermarked = photo.watermark_applied === true && !isVideo

  // 确定最终要绘制的水印配置（已打水印则为 null）
  let finalWatermark = null
  if (!alreadyWatermarked && !isVideo) {
    if (watermark) {
      finalWatermark = { ...watermark }
    } else if (!skipWatermark) {
      finalWatermark = photo.watermark ? { ...photo.watermark } : { ...watermarkConfig }
    }
  }

  // 只有 pending 状态的照片会变更为 approved
  if (photo.status === 'pending') {
    photo.status = 'approved'
    photo.reviewed_by = req.user.id
    photo.reviewed_at = new Date().toISOString()
  }

  // 仅记录水印配置，实际绘制放到后台队列
  if (finalWatermark) {
    photo.watermark = finalWatermark
  } else if (isSuperAdmin && skipWatermark && !alreadyWatermarked) {
    photo.watermark = null
    photo.watermark_applied = false
  } else if (isVideo) {
    photo.watermark = null
    photo.watermark_applied = false
  }

  // 压缩参数（在入队时确定，避免后台执行时配置被改动）
  const uploadConfig = getSiteConfig().upload || {}
  const imageCompressionEnabled = uploadConfig.imageCompression?.enabled !== false
  const videoCompressionEnabled = uploadConfig.videoCompression?.enabled === true
  const compressionQuality = req.body?.compression_quality ? parseInt(req.body.compression_quality) : null
  const videoCompressionQuality = req.body?.video_compression_quality || null
  const doCompress = req.body?.compress === true

  const job = enqueueMediaJob(photo, {
    watermark: finalWatermark,
    compressImage: doCompress && !isVideo && imageCompressionEnabled,
    imageQuality: compressionQuality || uploadConfig.imageCompression?.defaultQuality || 80,
    maxWidth: uploadConfig.imageCompression?.maxWidth || 3000,
    maxHeight: uploadConfig.imageCompression?.maxHeight || 3000,
    compressVideo: doCompress && isVideo && videoCompressionEnabled,
    videoQuality: ['low', 'medium', 'high'].includes(videoCompressionQuality)
      ? videoCompressionQuality
      : (uploadConfig.videoCompression?.defaultQuality || 'medium')
  })

  if (job) photo.media_processing = true
  else photo.media_processing = false

  saveData()
  // 无后台媒体任务时（无需水印/压缩），审核通过后立即异步生成缩略图
  if (!job && photo.media_type !== 'video' && photo.image_path) {
    generatePhotoThumbnail(photo).catch(e => {
      console.error(`[缩略图] 照片 ${photo.id} 生成失败:`, e.message)
    })
  }
  // 立即响应，水印/压缩在后台串行处理，管理员可以直接审核下一张
  res.json({ success: true, photo, processing: !!job })
  } catch (e) {
    console.error('[审核] 通过照片失败:', e.message, e.stack)
    if (!res.headersSent) {
      res.status(500).json({ success: false, error: '审核处理失败：' + e.message })
    }
  } finally {
    reviewLocks.delete(lockKey)
  }
}))

app.post('/api/admin/photos/:id/reject', authMiddleware, adminMiddleware, requirePermission('photos.review'), (req, res) => {
  const { reason } = req.body
  if (!reason || !reason.trim()) {
    return res.status(400).json({ error: '请填写拒绝理由' })
  }
  const photo = photos.find(p => p.id === parseFloat(req.params.id))
  if (!photo) return res.status(404).json({ error: '照片不存在' })
  photo.status = 'rejected'
  photo.reject_reason = reason.trim()
  photo.reviewed_by = req.user.id
  photo.reviewed_at = new Date().toISOString()
  saveData()
  res.json({ success: true, message: '已拒绝' })
})

// 获取单个照片的压缩任务状态
app.get('/api/admin/photos/:id/compression-status', authMiddleware, adminMiddleware, (req, res) => {
  const photoId = parseFloat(req.params.id)
  const task = getCompressionTask(photoId)
  const photo = photos.find(p => p.id === photoId)

  if (!photo) return res.status(404).json({ success: false, error: '照片不存在' })

  if (task) {
    res.json({
      success: true,
      task: {
        id: task.id,
        photoId: task.photoId,
        quality: task.quality,
        status: task.status,
        progress: task.progress,
        error: task.error,
        createdAt: task.createdAt,
        startedAt: task.startedAt,
        completedAt: task.completedAt
      },
      photo: {
        id: photo.id,
        compressed: photo.compressed || false,
        media_processing: photo.media_processing === true,
        file_size: photo.file_size,
        original_file_size: photo.original_file_size || null,
        compression_quality: photo.compression_quality || null
      },
      mediaJob: getMediaJob(photoId)
    })
  } else if (photo.compressed) {
    res.json({
      success: true,
      task: null,
      photo: {
        id: photo.id,
        compressed: true,
        media_processing: photo.media_processing === true,
        file_size: photo.file_size,
        original_file_size: photo.original_file_size,
        compression_quality: photo.compression_quality
      },
      mediaJob: getMediaJob(photoId)
    })
  } else {
    res.json({
      success: true,
      task: null,
      photo: {
        id: photo.id,
        compressed: false,
        media_processing: photo.media_processing === true,
        file_size: photo.file_size
      },
      mediaJob: getMediaJob(photoId)
    })
  }
})

// 获取所有压缩任务列表
app.get('/api/admin/compression-tasks', authMiddleware, adminMiddleware, (req, res) => {
  const tasks = getAllCompressionTasks().map(task => {
    const photo = photos.find(p => p.id === task.photoId)
    return {
      ...task,
      photoTitle: photo?.title || '',
      photoThumbnail: photo?.image_path || photo?.thumbnail_path || ''
    }
  })
  res.json({ success: true, tasks })
})

app.get('/api/admin/users', authMiddleware, adminMiddleware, (req, res) => {
  const { role, status, group_id, q, reviewer } = req.query
  let filtered = [...users]
  if (role) filtered = filtered.filter(u => u.role === role)
  if (status) filtered = filtered.filter(u => u.status === status)
  if (group_id) filtered = filtered.filter(u => (u.group_ids || []).includes(parseInt(group_id)))
  if (q) {
    const keyword = q.toString().toLowerCase().trim()
    filtered = filtered.filter(u => u.username.toLowerCase().includes(keyword) || (u.email || '').toLowerCase().includes(keyword))
  }
  if (reviewer === 'true') {
    filtered = filtered.filter(u => 
      u.role === 'superadmin' || u.role === 'admin' || 
      hasPermission(u, 'photos.review')
    )
  }
  
  const result = filtered.map(u => ({
    id: u.id,
    username: u.username,
    email: u.email,
    role: u.role,
    status: u.status,
    ban_expires_at: u.ban_expires_at || null,
    ban_reason: u.ban_reason || '',
    group_ids: u.group_ids || [],
    permissions: u.permissions || {},
    titles: enrichUserTitles(u),
    displayed_titles: enrichUserTitles({ titles: u.displayed_titles }),
    avatar: u.avatar || '',
    name: u.name || u.username,
    bio: u.bio || '',
    location: u.location || '',
    review_categories: u.review_categories || [],
    created_at: u.created_at,
    photo_count: photos.filter(p => p.user_id === u.id).length
  }))
  res.json({ success: true, users: result })
})

app.put('/api/admin/users/:id', authMiddleware, adminMiddleware, (req, res) => {
  const user = users.find(u => u.id === parseInt(req.params.id))
  if (!user) return res.status(404).json({ error: '用户不存在' })
  Object.assign(user, req.body); saveData()
  res.json({ success: true, user: { ...user, password: undefined } })
})

app.post('/api/admin/users/:id/ban', authMiddleware, superAdminMiddleware, (req, res) => {
  const user = users.find(u => u.id === parseInt(req.params.id))
  if (user) { user.status = 'banned'; saveData() }
  res.json({ success: true })
})

app.post('/api/admin/users/:id/unban', authMiddleware, superAdminMiddleware, (req, res) => {
  const user = users.find(u => u.id === parseInt(req.params.id))
  if (user) { user.status = 'active'; saveData() }
  res.json({ success: true })
})

app.post('/api/admin/users/:id/role', authMiddleware, superAdminMiddleware, (req, res) => {
  const user = users.find(u => u.id === parseInt(req.params.id))
  if (!user) return res.status(404).json({ error: '用户不存在' })
  user.role = req.body.role || 'photographer'; saveData(); res.json({ success: true })
})

app.post('/api/admin/users/:id/titles/grant', authMiddleware, superAdminMiddleware, (req, res) => {
  const user = users.find(u => u.id === parseInt(req.params.id))
  if (!user) return res.status(404).json({ error: '用户不存在' })
  const titleId = parseInt(req.body.title_id)
  if (!titleId) return res.status(400).json({ error: 'title_id 必须是数字' })
  if (!titles.find(t => t.id === titleId)) return res.status(400).json({ error: '该称号不存在于称号库' })
  const raw = Array.isArray(user.titles) ? user.titles : []
  const currentIds = raw.map(t => {
    if (typeof t === 'number') return t
    if (typeof t === 'string' && /^\d+$/.test(t.trim())) return parseInt(t)
    const hit = titles.find(x => x.name === t)
    return hit ? hit.id : null
  }).filter(x => x !== null)
  if (!currentIds.includes(titleId)) currentIds.push(titleId)
  user.titles = [...new Set(currentIds)]
  saveData()
  res.json({ success: true, titles: enrichUserTitles(user) })
})

app.post('/api/admin/users/:id/titles/revoke', authMiddleware, superAdminMiddleware, (req, res) => {
  const user = users.find(u => u.id === parseInt(req.params.id))
  if (!user) return res.status(404).json({ error: '用户不存在' })
  const titleId = parseInt(req.body.title_id)
  if (!titleId) return res.status(400).json({ error: 'title_id 必须是数字' })
  const raw = Array.isArray(user.titles) ? user.titles : []
  user.titles = raw.filter(t => {
    if (typeof t === 'number') return t !== titleId
    if (typeof t === 'string' && /^\d+$/.test(t.trim())) return parseInt(t) !== titleId
    return true
  })
  saveData()
  res.json({ success: true, titles: enrichUserTitles(user) })
})

// 一次性设置用户的所有称号（替换式）
app.put('/api/admin/users/:id/titles', authMiddleware, superAdminMiddleware, (req, res) => {
  const user = users.find(u => u.id === parseInt(req.params.id))
  if (!user) return res.status(404).json({ error: '用户不存在' })
  const ids = Array.isArray(req.body.title_ids)
    ? req.body.title_ids.map(x => parseInt(x)).filter(x => x && titles.find(t => t.id === x))
    : []
  user.titles = [...new Set(ids)]
  user.displayed_titles = [...new Set(ids)] // 默认新授予的称号都展示
  saveData()
  res.json({ success: true, titles: enrichUserTitles(user), displayed_titles: enrichUserTitles({ titles: user.displayed_titles }) })
})

// ========== 称号库 CRUD ==========
// 获取所有称号定义（公开）
app.get('/api/titles', (req, res) => {
  res.json({ success: true, titles: [...titles].sort((a, b) => (a.sort_order || 99) - (b.sort_order || 99)) })
})

// 创建新称号
app.post('/api/admin/titles', authMiddleware, superAdminMiddleware, (req, res) => {
  const { name, icon, description, bg_color, text_color, border_color, sort_order } = req.body || {}
  if (!name || !name.trim()) return res.status(400).json({ error: '称号名称不能为空' })
  const newTitle = {
    id: titles.length ? Math.max(...titles.map(t => t.id)) + 1 : 1,
    name: name.trim(),
    icon: icon || '🎖️',
    description: description || '',
    bg_color: bg_color || '#ede9fe',
    text_color: text_color || '#7c3aed',
    border_color: border_color || '#8b5cf6',
    sort_order: typeof sort_order === 'number' ? sort_order : (titles.length + 1) * 10,
    created_at: new Date().toISOString()
  }
  titles.push(newTitle)
  saveData()
  res.json({ success: true, title: newTitle })
})

// 更新称号
app.put('/api/admin/titles/:id', authMiddleware, superAdminMiddleware, (req, res) => {
  const t = titles.find(x => x.id === parseInt(req.params.id))
  if (!t) return res.status(404).json({ error: '称号不存在' })
  const fields = ['name', 'icon', 'description', 'bg_color', 'text_color', 'border_color', 'sort_order']
  for (const f of fields) if (req.body[f] !== undefined) t[f] = req.body[f]
  if (t.name) t.name = t.name.trim()
  saveData()
  res.json({ success: true, title: t })
})

// 删除称号（从所有用户身上一并移除）
app.delete('/api/admin/titles/:id', authMiddleware, superAdminMiddleware, (req, res) => {
  const id = parseInt(req.params.id)
  const t = titles.find(x => x.id === id)
  if (!t) return res.status(404).json({ error: '称号不存在' })
  titles = titles.filter(x => x.id !== id)
  users.forEach(u => {
    const raw = u.titles || []
    if (Array.isArray(raw)) {
      u.titles = raw.filter(x => {
        if (typeof x === 'number') return x !== id
        if (typeof x === 'string' && /^\d+$/.test(x.trim())) return parseInt(x) !== id
        return true
      })
    }
  })
  saveData()
  res.json({ success: true })
})

// 批量：给若干用户授予同一称号
app.post('/api/admin/titles/:id/grant-many', authMiddleware, superAdminMiddleware, (req, res) => {
  const titleId = parseInt(req.params.id)
  if (!titles.find(t => t.id === titleId)) return res.status(404).json({ error: '称号不存在' })
  const userIds = Array.isArray(req.body.user_ids) ? req.body.user_ids.map(x => parseInt(x)).filter(x => x) : []
  let updated = 0
  userIds.forEach(uid => {
    const u = users.find(x => x.id === uid)
    if (!u) return
    const raw = Array.isArray(u.titles) ? u.titles : []
    const currentIds = raw.map(t => {
      if (typeof t === 'number') return t
      if (typeof t === 'string' && /^\d+$/.test(t.trim())) return parseInt(t)
      const hit = titles.find(x => x.name === t)
      return hit ? hit.id : null
    }).filter(x => x !== null)
    if (!currentIds.includes(titleId)) {
      u.titles = [...new Set([...currentIds, titleId])]
      updated++
    }
  })
  saveData()
  res.json({ success: true, updated_users: updated })
})

// 批量：从若干用户收回同一称号
app.post('/api/admin/titles/:id/revoke-many', authMiddleware, superAdminMiddleware, (req, res) => {
  const titleId = parseInt(req.params.id)
  const userIds = Array.isArray(req.body.user_ids) ? req.body.user_ids.map(x => parseInt(x)).filter(x => x) : []
  let updated = 0
  userIds.forEach(uid => {
    const u = users.find(x => x.id === uid)
    if (!u) return
    const raw = Array.isArray(u.titles) ? u.titles : []
    u.titles = raw.filter(t => {
      if (typeof t === 'number') return t !== titleId
      if (typeof t === 'string' && /^\d+$/.test(t.trim())) return parseInt(t) !== titleId
      return true
    })
    updated++
  })
  saveData()
  res.json({ success: true, updated_users: updated })
})


// 搜索用户
app.get('/api/admin/users/search', authMiddleware, adminMiddleware, (req, res) => {
  const { q } = req.query
  const keyword = (q || '').toString().toLowerCase().trim()
  const result = users.filter(u => !keyword || u.username.toLowerCase().includes(keyword) || (u.email || '').toLowerCase().includes(keyword)).map(u => ({
    id: u.id, username: u.username, email: u.email, role: u.role, status: u.status, ban_expires_at: u.ban_expires_at || null, ban_reason: u.ban_reason || '', group_ids: u.group_ids || [], permissions: u.permissions || {}, titles: enrichUserTitles(u), avatar: u.avatar || '', bio: u.bio || '', created_at: u.created_at, photo_count: photos.filter(p => p.user_id === u.id).length
  }))
  res.json({ success: true, users: result })
})

// 获取用户所有有效权限
function getUserEffectivePermissions(user) {
  if (!user) return { permissions: {}, sources: {} }
  // 超级管理员拥有所有权限
  if (user.role === 'superadmin') {
    const allPerms = {}
    const sources = {}
    ALL_PERMISSIONS.forEach(p => {
      allPerms[p.key] = true
      sources[p.key] = 'superadmin'
    })
    return { permissions: allPerms, sources }
  }
  const rolePerms = ROLE_PERMISSIONS[user.role] || {}
  let groupPerms = {}
  const groupSources = {}
  if (user.group_ids && Array.isArray(user.group_ids)) {
    user.group_ids.forEach(gid => {
      const g = groups.find(grp => grp.id === gid)
      if (g && g.permissions) {
        Object.keys(g.permissions).forEach(key => {
          if (g.permissions[key] === true) {
            groupPerms[key] = true
            groupSources[key] = `group:${g.name}`
          }
        })
      }
    })
  }
  const userPerms = user.permissions || {}
  const effective = {}
  const sources = {}
  // 角色权限
  Object.keys(rolePerms).forEach(key => {
    if (rolePerms[key]) {
      effective[key] = true
      sources[key] = 'role'
    }
  })
  // 用户组权限（覆盖角色）
  Object.keys(groupPerms).forEach(key => {
    effective[key] = groupPerms[key]
    sources[key] = groupSources[key] || 'group'
  })
  // 个人权限（最高优先级，可显式拒绝）
  Object.keys(userPerms).forEach(key => {
    effective[key] = userPerms[key]
    sources[key] = 'user'
  })
  return { permissions: effective, sources }
}

// 获取单个用户详情
app.get('/api/admin/users/:id/detail', authMiddleware, adminMiddleware, (req, res) => {
  const u = users.find(x => x.id === parseInt(req.params.id))
  if (!u) return res.status(404).json({ error: '用户不存在' })
  const { permissions: effectivePerms, sources } = getUserEffectivePermissions(u)
  res.json({ success: true, user: {
    id: u.id, username: u.username, email: u.email, role: u.role, status: u.status,
    ban_expires_at: u.ban_expires_at || null, ban_reason: u.ban_reason || '',
    group_ids: u.group_ids || [], permissions: u.permissions || {},
    effective_permissions: effectivePerms, permission_sources: sources,
    titles: u.titles || [], displayed_titles: u.displayed_titles || [],
    avatar: u.avatar || '', name: u.name || u.username, bio: u.bio || '',
    location: u.location || '', created_at: u.created_at,
    password_exists: !!u.password, photo_count: photos.filter(p => p.user_id === u.id).length
  } })
})

// 更新用户（更细粒度字段）
app.put('/api/admin/users/:id/update', authMiddleware, adminMiddleware, (req, res) => {
  const user = users.find(u => u.id === parseInt(req.params.id))
  if (!user) return res.status(404).json({ error: '用户不存在' })
  const allowed = ['username', 'email', 'name', 'bio', 'location', 'avatar', 'role', 'permissions', 'group_ids', 'titles', 'displayed_titles']
  for (const k of allowed) {
    if (req.body[k] !== undefined) user[k] = req.body[k]
  }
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

// 查看用户密码（安全不返回明文）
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

app.delete('/api/admin/users/:id', authMiddleware, superAdminMiddleware, (req, res) => {
  if (parseInt(req.params.id) === req.user.id) return res.status(400).json({ error: '不能删除自己' })
  users = users.filter(u => u.id !== parseInt(req.params.id))
  photos = photos.filter(p => p.user_id !== parseInt(req.params.id))
  saveData(); res.json({ success: true })
})

// ==================== 照片评论接口 ====================
app.get('/api/photos/:id/comments', (req, res) => {
  const photoComments = comments
    .filter(c => c.photo_id === parseFloat(req.params.id))
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
  const enriched = photoComments.map(c => {
    const u = users.find(x => x.id === c.user_id)
    return { ...c, avatar: u ? (u.avatar || '') : '', name: u ? (u.name || u.username) : c.username }
  })
  res.json({ success: true, comments: enriched })
})

app.post('/api/photos/:id/comments', authMiddleware, (req, res) => {
  const text = (req.body.text || '').trim()
  if (!text) return res.status(400).json({ error: '评论内容不能为空' })
  if (text.length > 500) return res.status(400).json({ error: '评论不能超过500字' })
  const photo = photos.find(p => p.id === parseFloat(req.params.id))
  if (!photo) return res.status(404).json({ error: '照片不存在' })
  const comment = {
    id: Date.now(),
    photo_id: photo.id,
    user_id: req.user.id,
    username: req.user.username,
    text,
    created_at: new Date().toISOString()
  }
  comments.push(comment)
  saveData()
  if (photo.user_id !== req.user.id) {
    const commenter = users.find(u => u.id === req.user.id)
    const commenterName = commenter ? (commenter.nickname || commenter.name || commenter.username) : '有人'
    createNotification(photo.user_id, 'comment_photo', req.user.id, `${commenterName} 评论了你的作品「${photo.title || '照片'}」: "${text.length > 30 ? text.slice(0, 30) + '...' : text}"`, photo.id)
  }
  res.json({ success: true, comment: { ...comment, avatar: req.user.avatar || '', name: req.user.name || req.user.username } })
})

app.delete('/api/photos/:photoId/comments/:commentId', authMiddleware, (req, res) => {
  const c = comments.find(x => x.id === parseInt(req.params.commentId))
  if (!c) return res.status(404).json({ error: '评论不存在' })
  if (c.user_id !== req.user.id && req.user.role !== 'superadmin' && req.user.role !== 'admin') return res.status(403).json({ error: '无权限' })
  comments = comments.filter(x => x.id !== parseInt(req.params.commentId))
  saveData()
  res.json({ success: true })
})

// ==================== 关注接口 ====================
// 关注/取消关注切换
app.post('/api/users/:id/follow', authMiddleware, (req, res) => {
  const targetId = parseInt(req.params.id)
  if (targetId === req.user.id) return res.status(400).json({ error: '不能关注自己' })
  const target = users.find(u => u.id === targetId)
  if (!target) return res.status(404).json({ error: '用户不存在' })
  const existing = follows.find(f => f.follower_id === req.user.id && f.following_id === targetId)
  let isNowFollowing
  if (existing) {
    follows = follows.filter(f => !(f.follower_id === req.user.id && f.following_id === targetId))
    isNowFollowing = false
  } else {
    follows.push({ id: Date.now(), follower_id: req.user.id, following_id: targetId, created_at: new Date().toISOString() })
    isNowFollowing = true
    const follower = users.find(u => u.id === req.user.id)
    const followerName = follower ? (follower.nickname || follower.name || follower.username) : '有人'
    createNotification(targetId, 'follow', req.user.id, `${followerName} 关注了你`, req.user.id)
  }
  saveData()
  const followerCount = follows.filter(f => f.following_id === targetId).length
  res.json({ success: true, is_following: isNowFollowing, follower_count: followerCount })
})

// 判断当前用户是否已关注某人
app.get('/api/users/:id/follow-status', authMiddleware, (req, res) => {
  const targetId = parseInt(req.params.id)
  const isFollowing = follows.some(f => f.follower_id === req.user.id && f.following_id === targetId)
  const followerCount = follows.filter(f => f.following_id === targetId).length
  res.json({ success: true, is_following: isFollowing, follower_count: followerCount })
})

// 增强的模糊匹配算法 - 支持多种策略
// 1. 直接包含（最高优先级）
// 2. 字符顺序匹配（subsequence）- 允许中间有其他字符
// 3. 字符集重叠匹配 - 允许少量字符缺失（容错）
// 4. 倒序匹配 - 目标字符按顺序出现在搜索词中
// 返回：匹配分数（0 表示不匹配，分数越高匹配越好）
function fuzzyMatch(text, keyword) {
  if (!keyword || !text) return 0
  const t = String(text).toLowerCase()
  const k = keyword.toLowerCase()

  // 策略1：完全包含 - 最高分
  if (t.includes(k)) {
    return 100
  }

  // 策略2：前缀匹配
  if (t.startsWith(k)) {
    return 90
  }

  // 策略3：字符顺序匹配（subsequence）
  // 例如："adin" 可以匹配 "admin", "superadmin"
  let idx = 0
  let subseqSuccess = true
  let subseqSkipped = 0
  for (let i = 0; i < k.length; i++) {
    const found = t.indexOf(k[i], idx)
    if (found === -1) {
      subseqSuccess = false
      break
    }
    if (found > idx) subseqSkipped += (found - idx)
    idx = found + 1
  }
  if (subseqSuccess) {
    // 字符越连续分数越高
    const score = Math.max(50, 80 - subseqSkipped * 2)
    return Math.min(score, 80)
  }

  // 策略4：字符集重叠匹配（容错）
  // 允许搜索词中部分字符不出现在目标中（最多缺失 40% 的字符）
  let matchedChars = 0
  let usedPositions = {}
  for (let i = 0; i < k.length; i++) {
    // 找第一个未使用的匹配位置
    let found = -1
    for (let j = 0; j < t.length; j++) {
      if (!usedPositions[j] && t[j] === k[i]) {
        found = j
        break
      }
    }
    if (found !== -1) {
      usedPositions[found] = true
      matchedChars++
    }
  }
  const matchRatio = matchedChars / k.length
  if (matchRatio >= 0.5) {
    // 至少 50% 字符匹配才算成功
    return Math.floor(30 + matchRatio * 40)
  }

  // 策略5：反向匹配 - 目标字符串中的字符顺序出现在搜索词中
  // 例如：目标是 "admin"，搜索词是 "admn" 或者更长的词
  let reverseIdx = 0
  let reverseSuccess = true
  for (let i = 0; i < t.length; i++) {
    const found = k.indexOf(t[i], reverseIdx)
    if (found === -1) {
      reverseSuccess = false
      break
    }
    reverseIdx = found + 1
  }
  if (reverseSuccess && t.length >= 2) {
    return 25
  }

  return 0
}

// 判断是否匹配（只要分数>0 就算匹配）
function isFuzzyMatch(text, keyword) {
  return fuzzyMatch(text, keyword) > 0
}

// 搜索摄影师
app.get('/api/users/search', (req, res) => {
  const { q = '', limit = 10 } = req.query
  const keyword = String(q).trim()
  if (!keyword) {
    return res.json({ success: true, users: [], total: 0 })
  }
  // 用分数排序 - 更相关的排在前面
  const withScore = users.map(u => {
    const name = u.name || u.username || ''
    const uname = u.username || ''
    const score = Math.max(
      fuzzyMatch(name, keyword),
      fuzzyMatch(uname, keyword)
    )
    return { user: u, score }
  }).filter(x => x.score > 0)
   .sort((a, b) => b.score - a.score)

  const matched = withScore.map(x => x.user)
  const list = matched.slice(0, parseInt(limit) || 10).map(u => {
  const userPhotos = photos.filter(p => p.user_id === u.id && p.status === 'approved')
  return {
    id: u.id,
    username: u.username,
    name: u.name || u.username,
    avatar: u.avatar || '',
    bio: u.bio || '',
    location: u.location || '',
    photo_count: userPhotos.length,
    followers: follows.filter(f => f.following_id === u.id).length,
    total_likes: userPhotos.reduce((s, p) => s + (p.likes || 0), 0)
  }
})
  res.json({ success: true, users: list, total: matched.length })
})

// 获取指定用户的公开资料
app.get('/api/users/:id', (req, res) => {
  const targetId = parseInt(req.params.id)
  const targetUser = users.find(u => u.id === targetId)
  if (!targetUser) {
    return res.status(404).json({ success: false, error: '用户不存在' })
  }
  const userPhotos = photos.filter(p => p.user_id === targetId && p.status === 'approved')
  const userForumPosts = forumPosts.filter(p => p.user_id === targetId && p.status === 'approved')
  res.json({
    success: true,
    user: {
      id: targetUser.id,
      username: targetUser.username,
      name: targetUser.name || targetUser.username,
      avatar: targetUser.avatar || '',
      bio: targetUser.bio || '',
      location: targetUser.location || '',
      email: targetUser.email || '',
      created_at: targetUser.created_at,
      titles: enrichUserTitles(targetUser),
      displayed_titles: enrichUserTitles({ titles: targetUser.displayed_titles }),
      photo_count: userPhotos.length,
      forum_post_count: userForumPosts.length,
      followers: follows.filter(f => f.following_id === targetId).length,
      following: follows.filter(f => f.follower_id === targetId).length,
      total_likes: userPhotos.reduce((s, p) => s + (p.likes || 0), 0)
    }
  })
})

// 当前用户的关注列表
app.get('/api/user/following', authMiddleware, (req, res) => {
  const followingIds = follows.filter(f => f.follower_id === req.user.id).map(f => f.following_id)
  const list = users.filter(u => followingIds.includes(u.id)).map(u => ({
    id: u.id, username: u.username, name: u.name || u.username,
    avatar: u.avatar || '', bio: u.bio || '',
    titles: enrichUserTitles(u),
    photo_count: photos.filter(p => p.user_id === u.id && p.status === 'approved').length,
    followers: follows.filter(f => f.following_id === u.id).length
  }))
  res.json({ success: true, users: list, total: list.length })
})

// 当前用户的粉丝列表
app.get('/api/user/followers', authMiddleware, (req, res) => {
  const followerIds = follows.filter(f => f.following_id === req.user.id).map(f => f.follower_id)
  const list = users.filter(u => followerIds.includes(u.id)).map(u => ({
    id: u.id, username: u.username, name: u.name || u.username,
    avatar: u.avatar || '', bio: u.bio || '',
    titles: enrichUserTitles(u),
    photo_count: photos.filter(p => p.user_id === u.id && p.status === 'approved').length,
    followers: follows.filter(f => f.following_id === u.id).length,
    is_followed_back: follows.some(f => f.follower_id === req.user.id && f.following_id === u.id)
  }))
  res.json({ success: true, users: list, total: list.length })
})

// 获取指定摄影师的作品
app.get('/api/users/:id/photos', (req, res) => {
  const targetId = parseInt(req.params.id)
  const list = photos
    .filter(p => p.user_id === targetId && p.status === 'approved')
    .map(p => withMediaCache({ ...p, category_name: (categories.find(c => c.id === p.category_id) || {}).name || '' }))
    .sort((a, b) => new Date(b.created_at || b.id) - new Date(a.created_at || a.id))
  const photographer = users.find(u => u.id === targetId)
  if (!photographer) return res.status(404).json({ error: '用户不存在' })
  res.json({
    success: true,
    photos: list,
    photographer: {
      id: photographer.id, username: photographer.username,
      name: photographer.name || photographer.username,
      avatar: photographer.avatar || '', bio: photographer.bio || '',
      titles: enrichUserTitles(photographer),
      photo_count: list.length,
      follower_count: follows.filter(f => f.following_id === targetId).length
    }
  })
})

// ==================== 管理员：编辑/删除照片 ====================
app.put('/api/admin/photos/:id', authMiddleware, adminMiddleware, (req, res) => {
  const idx = photos.findIndex(p => p.id === parseFloat(req.params.id))
  if (idx < 0) return res.status(404).json({ error: '照片不存在' })
  const allowedFields = ['title', 'description', 'registration', 'airline', 'aircraft_type', 'location', 'camera', 'lens', 'settings', 'date', 'category_id', 'status', 'subcategory_id']
  const updates = {}
  for (const k of allowedFields) {
    if (req.body[k] !== undefined && req.body[k] !== null) updates[k] = req.body[k]
  }
  if (req.body.custom_fields && typeof req.body.custom_fields === 'object') {
    updates.custom_fields = req.body.custom_fields
  }
  if (req.body.vehicle_details && typeof req.body.vehicle_details === 'object') {
    updates.vehicle_details = req.body.vehicle_details
  }
  photos[idx] = { ...photos[idx], ...updates }
  saveData()
  res.json({ success: true, photo: photos[idx] })
})

app.delete('/api/admin/photos/:id', authMiddleware, adminMiddleware, (req, res) => {
  const id = parseFloat(req.params.id)
  const photo = photos.find(p => p.id === id)
  if (!photo) return res.status(404).json({ error: '照片不存在' })
  photo._original_status = photo.status
  photo.status = 'deleted'
  photo.deleted_at = new Date().toISOString()
  photo.deleted_by = req.user.id
  saveData()
  res.json({ success: true, message: '已移至回收站，7天内可恢复' })
})

// 审核照片
app.post('/api/admin/photos/:id/status', authMiddleware, adminMiddleware, (req, res) => {
  const idx = photos.findIndex(p => p.id === parseFloat(req.params.id))
  if (idx < 0) return res.status(404).json({ error: '照片不存在' })
  photos[idx].status = req.body.status || 'approved'
  saveData()
  res.json({ success: true, photo: photos[idx] })
})

// 批量处理照片
app.post('/api/admin/photos/batch', authMiddleware, requirePermission('photos.batch_manage'), (req, res) => {
  const { ids, action, reason, category_id } = req.body
  if (!Array.isArray(ids) || ids.length === 0) {
    return res.status(400).json({ error: '请选择要处理的照片' })
  }
  if (!['approve', 'reject', 'delete', 'category', 'pending'].includes(action)) {
    return res.status(400).json({ error: '无效的操作类型' })
  }
  if (action === 'category' && !category_id) {
    return res.status(400).json({ error: '请选择目标分类' })
  }
  if (action === 'category') {
    const catExists = categories.some(c => c.id === parseInt(category_id))
    if (!catExists) return res.status(400).json({ error: '分类不存在' })
  }
  
  let success = 0
  let fail = 0
  
  ids.forEach(idStr => {
    const id = parseFloat(idStr)
    const idx = photos.findIndex(p => p.id === id)
    if (idx < 0) { fail++; return }
    
    if (action === 'delete') {
      photos[idx]._original_status = photos[idx].status
      photos[idx].status = 'deleted'
      photos[idx].deleted_at = new Date().toISOString()
      photos[idx].deleted_by = req.user.id
      success++
    } else if (action === 'approve') {
      photos[idx].status = 'approved'
      photos[idx].reviewed_by = req.user.id
      photos[idx].reviewed_at = new Date().toISOString()
      success++
    } else if (action === 'reject') {
      photos[idx].status = 'rejected'
      photos[idx].reviewed_by = req.user.id
      photos[idx].reviewed_at = new Date().toISOString()
      if (reason) photos[idx].reject_reason = reason
      success++
    } else if (action === 'pending') {
      photos[idx].status = 'pending'
      photos[idx].reviewed_by = undefined
      photos[idx].reviewed_at = undefined
      photos[idx].reject_reason = undefined
      success++
    } else if (action === 'category') {
      photos[idx].category_id = parseInt(category_id)
      photos[idx].subcategory_id = null
      success++
    }
  })
  
  saveData()
  res.json({ success: true, message: `成功处理 ${success} 张照片${fail ? `，${fail} 张失败` : ''}`, processed: success, failed: fail })
})

// ==================== 统计接口（用于数据总览和首页指标）====================
app.get('/api/stats/summary', (req, res) => {
  const approvedPhotos = photos.filter(p => p.status === 'approved')
  const photographers = users.filter(u => u.role !== 'system')
  const allAdmins = users.filter(u => u.status === 'active' && (u.role === 'admin' || u.role === 'superadmin'))
  // 在线管理员：使用统一的 isUserOnline 评判函数（最近 5 分钟内有活动）
  const onlineAdmins = allAdmins.filter(a => isUserOnline(a))
  const today = new Date().toISOString().slice(0, 10)
  const approvedToday = photos.filter(p => p.status === 'approved' && (p.created_at || '').slice(0, 10) === today).length
  res.json({
    success: true,
    total_photos: approvedPhotos.length,
    total_photographers: photographers.length,
    online_admins: onlineAdmins.length,
    admin_list: allAdmins.map(a => ({ id: a.id, username: a.username, name: a.name || a.username, avatar: a.avatar || '', role: a.role, last_active: a.last_active_at, online: isUserOnline(a) })),
    today_approved: approvedToday,
    total_likes: approvedPhotos.reduce((s, p) => s + (p.likes || 0), 0),
    total_views: approvedPhotos.reduce((s, p) => s + (p.views || 0), 0)
  })
})

// ==================== 本次新增的功能说明 ====================
// 1) 水印配置（watermarkConfig）：
//    - 默认配置：{ text: 'TransPhotos', fontSize: 36, opacity: 0.4, rotation: -30,
//                 color: '#ffffff', position: 'center', x: 50, y: 50 }
//    - 通过 data/watermark.json 持久化（服务启动时加载，修改接口保存时落盘）
//
// 2) 新增接口：
//    - GET  /api/admin/watermark/config    -> 获取当前水印配置（需要管理员权限）
//    - POST /api/admin/watermark/config    -> 保存水印配置（需要超级管理员权限）
//    - GET  /api/admin/photos/:id/detail -> 获取单张照片的完整信息（图片URL、标题、描述、
//                                           注册号、航空公司、机场、用户信息、所有元数据）
//
// 3) 修改的接口：
//    - POST /api/admin/photos/:id/approve -> 支持接收 watermark 参数（水印配置）；
//      photo.status 为 pending 时通过后变为 approved，并记录审核人与审核时间；
//      有水印配置则保存到 photo.watermark 字段；
//      superAdmin 可选择不传水印参数（即不加水印直接通过）
//    - GET  /api/admin/all-photos         -> 确保返回每条记录的 image_url（图片路径）、
//      username/email/registration/description 等完整字段，保证前端图片可正常加载
//
// 4) 数据加载 / 保存：
//    - saveData() 已扩展为同时保存 watermark.json
//    - 启动时若 data/watermark.json 不存在则写入一份默认配置



// ========== 用户组 CRUD ==========
app.get('/api/admin/groups', authMiddleware, superAdminMiddleware, (req, res) => {
  const sorted = [...groups].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
  const withCount = sorted.map(g => ({ ...g, user_count: users.filter(u => (u.group_ids || []).includes(g.id)).length }))
  res.json({ success: true, groups: withCount })
})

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

app.delete('/api/admin/groups/:id', authMiddleware, superAdminMiddleware, (req, res) => {
  const id = parseInt(req.params.id)
  if (!groups.find(g => g.id === id)) return res.status(404).json({ error: '用户组不存在' })
  groups = groups.filter(g => g.id !== id)
  users.forEach(u => { if (u.group_ids) u.group_ids = u.group_ids.filter(x => x !== id) })
  writeJSON('groups.json', groups)
  writeJSON('users.json', users)
  res.json({ success: true })
})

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

app.get('/api/admin/permissions/spec', authMiddleware, adminMiddleware, (req, res) => {
  res.json({ 
    success: true, 
    categories: PERMISSION_CATEGORIES,
    permissions: ALL_PERMISSIONS
  })
})

// ==================== 回收站 API ====================
// 软删除功能：删除的照片移入回收站，7天后可恢复，之后自动永久删除

const RECYCLE_DAYS = 7
const RECYCLE_MS = RECYCLE_DAYS * 24 * 60 * 60 * 1000

// 清理过期照片（永久删除）
function cleanupExpiredPhotos() {
  const now = Date.now()
  let deletedCount = 0
  photos = photos.filter(p => {
    if (p.status === 'deleted' && p.deleted_at) {
      const deletedTime = new Date(p.deleted_at).getTime()
      if (now - deletedTime > RECYCLE_MS) {
        deletedCount++
        // 尝试删除图片文件
        try {
          if (p.image_path) {
            const filePath = path.join(__dirname, '..', p.image_path)
            if (fs.existsSync(filePath)) fs.unlinkSync(filePath)
          }
          if (p.image_paths && Array.isArray(p.image_paths)) {
            p.image_paths.forEach(ip => {
              const fp = path.join(__dirname, '..', ip)
              if (fs.existsSync(fp)) fs.unlinkSync(fp)
            })
          }
        } catch(e) { /* 忽略文件删除错误 */ }
        return false
      }
    }
    return true
  })
  if (deletedCount > 0) saveData()
  return deletedCount
}

// 获取回收站列表（管理员）
app.get('/api/admin/recycle-bin', authMiddleware, adminMiddleware, (req, res) => {
  // 先清理过期的
  cleanupExpiredPhotos()
  const deletedPhotos = photos
    .filter(p => p.status === 'deleted')
    .map(p => {
      const deletedAt = new Date(p.deleted_at).getTime()
      const remainingMs = RECYCLE_MS - (Date.now() - deletedAt)
      const remainingDays = Math.max(0, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)))
      const deleter = users.find(u => u.id === p.deleted_by)
      const uploader = users.find(u => u.id === p.user_id)
      return {
        id: p.id,
        title: p.title || '无标题',
        description: p.description || '',
        image_path: p.image_path,
        category_name: p.category_name || '',
        status: p.status,
        deleted_at: p.deleted_at,
        remaining_days: remainingDays,
        deleted_by: deleter ? deleter.username : '未知',
        uploader: uploader ? uploader.username : '未知',
        created_at: p.created_at
      }
    })
    .sort((a, b) => new Date(b.deleted_at) - new Date(a.deleted_at))
  res.json({ success: true, photos: deletedPhotos, total: deletedPhotos.length })
})

// 恢复照片
app.post('/api/admin/recycle-bin/:id/restore', authMiddleware, adminMiddleware, (req, res) => {
  const photo = photos.find(p => p.id === parseFloat(req.params.id))
  if (!photo) return res.status(404).json({ error: '照片不存在' })
  if (photo.status !== 'deleted') return res.status(400).json({ error: '该照片不在回收站中' })
  // 恢复为待审核状态（如果原来就是已通过的，可恢复为approved）
  const wasApproved = photo._original_status === 'approved'
  photo.status = wasApproved ? 'approved' : (photo._original_status || 'pending')
  delete photo.deleted_at
  delete photo.deleted_by
  delete photo._original_status
  saveData()
  res.json({ success: true, photo, message: '照片已恢复' })
})

// 永久删除单张照片
app.delete('/api/admin/recycle-bin/:id', authMiddleware, adminMiddleware, (req, res) => {
  const id = parseFloat(req.params.id)
  const photo = photos.find(p => p.id === id)
  if (!photo) return res.status(404).json({ error: '照片不存在' })
  // 删除图片文件
  try {
    if (photo.image_path) {
      const filePath = path.join(__dirname, '..', photo.image_path)
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath)
    }
    if (photo.image_paths && Array.isArray(photo.image_paths)) {
      photo.image_paths.forEach(ip => {
        const fp = path.join(__dirname, '..', ip)
        if (fs.existsSync(fp)) fs.unlinkSync(fp)
      })
    }
  } catch(e) { console.error('文件删除失败:', e) }
  // 从数据库移除
  photos = photos.filter(p => p.id !== id)
  saveData()
  res.json({ success: true, message: '已永久删除' })
})

// 立即清理所有过期照片（超过7天）
app.post('/api/admin/recycle-bin/cleanup', authMiddleware, adminMiddleware, (req, res) => {
  const count = cleanupExpiredPhotos()
  res.json({ success: true, cleaned_count: count })
})

// ==================== END 回收站 API ====================

// ==================== 数据库管理 API ====================

// 从现有分类自动同步创建数据库（管理员）
app.post('/api/admin/databases/sync-from-categories', authMiddleware, adminMiddleware, (req, res) => {
  let created = 0
  let existing = 0
  const palettes = ['#6366f1', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#06b6d4', '#3b82f6', '#ef4444', '#14b8a6', '#a855f7']
  categories.forEach((cat, i) => {
    const existingDb = databases.find(d => d.name === cat.name || (d.category_id && d.category_id === cat.id))
    if (existingDb) {
      existing++
      return
    }
    const id = Date.now() + i
    databases.push({
      id,
      name: cat.name,
      icon: cat.icon || 'database',
      color: palettes[i % palettes.length],
      description: cat.description || `根据分类「${cat.name}」自动生成的数据库`,
      vehicle_type_hint: '',
      sort_order: (databases.length + 1),
      category_id: cat.id,
      created_at: new Date().toISOString()
    })
    created++
  })
  saveData()
  res.json({ success: true, created, existing, total: databases.length })
})

// 数据库列表（所有用户可见）
app.get('/api/databases', (req, res) => {
  const list = databases.map(d => ({
    ...d,
    categories: dbCategories.filter(c => c.database_id === d.id).sort((a,b) => (a.sort_order || 0) - (b.sort_order || 0))
  })).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
  res.json({ success: true, databases: list })
})

// 创建数据库（仅管理员）
app.post('/api/admin/databases', authMiddleware, adminMiddleware, (req, res) => {
  const { name, icon, color, description, vehicle_type_hint, cover_image } = req.body
  if (!name || !name.trim()) return res.status(400).json({ error: '请输入数据库名称' })
  const id = Date.now()
  databases.push({
    id,
    name: name.trim(),
    icon: icon || 'database',
    color: color || '#6366f1',
    description: description || '',
    vehicle_type_hint: vehicle_type_hint || '',
    cover_image: cover_image || '',
    sort_order: databases.length + 1,
    created_at: new Date().toISOString()
  })
  saveData()
  res.json({ success: true, database: databases.find(d => d.id === id) })
})

// 更新数据库
app.put('/api/admin/databases/:id', authMiddleware, adminMiddleware, (req, res) => {
  const idx = databases.findIndex(d => d.id === parseInt(req.params.id))
  if (idx === -1) return res.status(404).json({ error: '数据库不存在' })
  Object.assign(databases[idx], req.body)
  saveData()
  res.json({ success: true, database: databases[idx] })
})

// 删除数据库（同时清理下属类别和条目）
app.delete('/api/admin/databases/:id', authMiddleware, adminMiddleware, (req, res) => {
  const id = parseInt(req.params.id)
  databases = databases.filter(d => d.id !== id)
  dbCategories = dbCategories.filter(c => c.database_id !== id)
  dbEntries = dbEntries.filter(e => e.database_id !== id)
  saveData()
  res.json({ success: true })
})

// 数据库下的类别管理（支持多层级）
app.get('/api/databases/:id/categories', (req, res) => {
  const dbId = parseInt(req.params.id)
  const parentId = req.query.parent_id ? parseInt(req.query.parent_id) : null
  let cats = dbCategories.filter(c => c.database_id === dbId)
  if (parentId !== undefined && parentId !== null) {
    cats = cats.filter(c => c.parent_id === parentId)
  } else {
    cats = cats.filter(c => !c.parent_id)
  }
  cats.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
  res.json({ success: true, categories: cats })
})

// 获取分类的完整树
app.get('/api/databases/:id/categories/tree', (req, res) => {
  const dbId = parseInt(req.params.id)
  const allCats = dbCategories.filter(c => c.database_id === dbId)
  
  const buildTree = (parentId = null) => {
    return allCats
      .filter(c => c.parent_id === parentId)
      .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
      .map(c => ({
        ...c,
        children: buildTree(c.id)
      }))
  }
  
  res.json({ success: true, tree: buildTree(null) })
})

// 获取分类路径（面包屑）
app.get('/api/db-categories/:id/path', (req, res) => {
  const id = parseInt(req.params.id)
  const path = []
  let current = dbCategories.find(c => c.id === id)
  while (current) {
    path.unshift({ id: current.id, name: current.name })
    current = current.parent_id ? dbCategories.find(c => c.id === current.parent_id) : null
  }
  const db = current ? null : databases.find(d => {
    const cat = dbCategories.find(c => c.id === id)
    return cat && d.id === cat.database_id
  })
  res.json({ success: true, path, database: db })
})

// 获取单个分类详情
app.get('/api/db-categories/:id', (req, res) => {
  const id = parseInt(req.params.id)
  const cat = dbCategories.find(c => c.id === id)
  if (!cat) return res.status(404).json({ error: '分类不存在' })
  res.json({ success: true, category: cat })
})

app.post('/api/admin/databases/:id/categories', authMiddleware, adminMiddleware, (req, res) => {
  const dbId = parseInt(req.params.id)
  if (!databases.find(d => d.id === dbId)) return res.status(404).json({ error: '数据库不存在' })
  const { name, color, icon, fields, parent_id, cover_image } = req.body
  if (!name || !name.trim()) return res.status(400).json({ error: '请输入类别名称' })
  
  // 验证 parent_id 是否有效
  let parentId = parent_id ? parseInt(parent_id) : null
  if (parentId && !dbCategories.find(c => c.id === parentId && c.database_id === dbId)) {
    return res.status(400).json({ error: '父分类不存在' })
  }
  
  const cat = {
    id: Date.now(),
    database_id: dbId,
    parent_id: parentId,
    name: name.trim(),
    icon: icon || 'tag',
    color: color || '#8b5cf6',
    cover_image: cover_image || '',
    fields: Array.isArray(fields) ? fields : [],
    sort_order: dbCategories.filter(c => c.database_id === dbId && c.parent_id === parentId).length + 1,
    created_at: new Date().toISOString()
  }
  dbCategories.push(cat)
  saveData()
  res.json({ success: true, category: cat })
})

app.put('/api/admin/db-categories/:id', authMiddleware, adminMiddleware, (req, res) => {
  const idx = dbCategories.findIndex(c => c.id === parseInt(req.params.id))
  if (idx === -1) return res.status(404).json({ error: '类别不存在' })
  
  // 防止将分类移到自己的子分类下
  if (req.body.parent_id !== undefined) {
    const newParentId = req.body.parent_id ? parseInt(req.body.parent_id) : null
    if (newParentId) {
      // 检查是否是自己的后代
      let checkId = newParentId
      while (checkId) {
        if (checkId === dbCategories[idx].id) {
          return res.status(400).json({ error: '不能将分类移到自己的子分类下' })
        }
        const parent = dbCategories.find(c => c.id === checkId)
        checkId = parent?.parent_id
      }
    }
  }
  
  Object.assign(dbCategories[idx], req.body)
  saveData()
  res.json({ success: true, category: dbCategories[idx] })
})

// 删除分类（同时删除所有子分类和条目）
app.delete('/api/admin/db-categories/:id', authMiddleware, adminMiddleware, (req, res) => {
  const id = parseInt(req.params.id)
  
  // 递归获取所有子分类ID
  const getAllChildIds = (parentId) => {
    const children = dbCategories.filter(c => c.parent_id === parentId)
    let ids = children.map(c => c.id)
    children.forEach(c => {
      ids = ids.concat(getAllChildIds(c.id))
    })
    return ids
  }
  
  const allIds = [id, ...getAllChildIds(id)]
  
  dbCategories = dbCategories.filter(c => !allIds.includes(c.id))
  dbEntries = dbEntries.filter(e => !allIds.includes(e.db_category_id))
  saveData()
  res.json({ success: true, deleted_count: allIds.length })
})

// 照片审核通过后添加到数据库条目（从 PhotoReview 调用）
app.post('/api/admin/databases/:id/add-photo', authMiddleware, adminMiddleware, (req, res) => {
  const dbId = parseInt(req.params.id)
  const { photo_id, db_category_id, vehicle_details } = req.body
  if (!databases.find(d => d.id === dbId)) return res.status(404).json({ error: '数据库不存在' })
  const photo = photos.find(p => p.id === parseFloat(photo_id))
  if (!photo) return res.status(404).json({ error: '照片不存在' })

  const entryId = Date.now()
  dbEntries.push({
    id: entryId,
    database_id: dbId,
    db_category_id: db_category_id ? parseInt(db_category_id) : null,
    photo_id: photo.id,
    type: photo.type || 'image',
    image_path: photo.image_path,
    video_path: photo.video_path || '',
    thumbnail_path: photo.thumbnail_path || photo.image_path || '',
    title: photo.title,
    description: photo.description || '',
    location: photo.location || '',
    vehicle_type: photo.vehicle_type || '',
    vehicle_details: vehicle_details || {},
    added_by: req.user?.username || 'admin',
    created_at: new Date().toISOString()
  })
  saveData()
  res.json({ success: true, entry: dbEntries.find(e => e.id === entryId) })
})

// 数据库条目列表
app.get('/api/databases/:id/entries', (req, res) => {
  const dbId = parseInt(req.params.id)
  const entries = dbEntries.filter(e => e.database_id === dbId).sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
  res.json({ success: true, entries })
})

app.delete('/api/admin/db-entries/:id', authMiddleware, adminMiddleware, (req, res) => {
  const id = parseInt(req.params.id)
  dbEntries = dbEntries.filter(e => e.id !== id)
  saveData()
  res.json({ success: true })
})

// 数据库详情（展示页面需要）
app.get('/api/databases/:id', (req, res) => {
  const db = databases.find(d => d.id === parseInt(req.params.id))
  if (!db) return res.status(404).json({ error: '数据库不存在' })
  const entries = dbEntries.filter(e => e.database_id === db.id).sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
  const cats = dbCategories.filter(c => c.database_id === db.id).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
  res.json({ success: true, database: db, categories: cats, entries, entry_count: entries.length })
})

// 数据库搜索
app.get('/api/databases/search', (req, res) => {
  const q = (req.query.q || '').toString().toLowerCase().trim()
  if (!q) return res.json({ success: true, databases: [], categories: [], entries: [] })

  // 搜索数据库
  const matchedDbs = databases.filter(d => 
    d.name.toLowerCase().includes(q) || 
    (d.description && d.description.toLowerCase().includes(q))
  ).map(d => ({ ...d, type: 'database' }))

  // 搜索分类
  const matchedCategories = dbCategories.filter(c => 
    c.name.toLowerCase().includes(q)
  ).map(c => {
    const db = databases.find(d => d.id === c.database_id)
    return { ...c, type: 'category', database_name: db?.name || '' }
  })

  // 搜索条目
  const matchedEntries = dbEntries.filter(e =>
    e.title.toLowerCase().includes(q) ||
    (e.description && e.description.toLowerCase().includes(q)) ||
    (e.location && e.location.toLowerCase().includes(q)) ||
    (e.vehicle_type && e.vehicle_type.toLowerCase().includes(q))
  ).map(e => {
    const db = databases.find(d => d.id === e.database_id)
    const cat = dbCategories.find(c => c.id === e.db_category_id)
    return { ...e, type: 'entry', database_name: db?.name || '', category_name: cat?.name || '' }
  })

  res.json({
    success: true,
    databases: matchedDbs,
    categories: matchedCategories,
    entries: matchedEntries,
    total: matchedDbs.length + matchedCategories.length + matchedEntries.length
  })
})

// ==================== END 数据库管理 API ====================

// ==================== 工单系统 API ====================

// 工单数辅助函数：丰富工单信息
function enrichTicket(ticket) {
  const user = users.find(u => u.id === ticket.user_id)
  const typeInfo = TICKET_TYPES.find(t => t.key === ticket.type)
  const statusInfo = TICKET_STATUSES.find(s => s.key === ticket.status)
  // 处理附件URL
  const attachments = (ticket.attachments || []).map(a => ({
    ...a,
    url: a.path || `/uploads/tickets/${a.filename}`
  }))
  // 处理回复中的用户信息和附件
  const replies = (ticket.replies || []).map(r => {
    const replyUser = users.find(u => u.id === r.user_id)
    const replyAttachments = (r.attachments || []).map(a => ({
      ...a,
      url: a.path || `/uploads/tickets/${a.filename}`
    }))
    return {
      ...r,
      user_name: replyUser ? (replyUser.name || replyUser.username) : '未知用户',
      user_nickname: replyUser ? (replyUser.nickname || replyUser.name || replyUser.username) : '未知用户',
      user_avatar: replyUser?.avatar ? (replyUser.avatar.startsWith('http') ? replyUser.avatar : (replyUser.avatar.startsWith('/uploads') ? replyUser.avatar : `/uploads/${replyUser.avatar}`)) : null,
      is_admin: replyUser && (replyUser.role === 'admin' || replyUser.role === 'superadmin'),
      attachments: replyAttachments
    }
  })
  return {
    ...ticket,
    user_name: user ? (user.name || user.username) : '未知用户',
    user_nickname: user ? (user.nickname || user.name || user.username) : '未知用户',
    user_avatar: user?.avatar ? (user.avatar.startsWith('http') ? user.avatar : (user.avatar.startsWith('/uploads') ? user.avatar : `/uploads/${user.avatar}`)) : null,
    user_role: user?.role,
    type_name: typeInfo?.name || ticket.type,
    type_icon: typeInfo?.icon || '📝',
    type_color: typeInfo?.color || '#6366f1',
    status_name: statusInfo?.name || ticket.status,
    status_color: statusInfo?.color || '#6366f1',
    attachments,
    replies
  }
}

// 获取工单类型列表（公开）
app.get('/api/tickets/types', authMiddlewareAllowBanned, (req, res) => {
  res.json({ success: true, types: TICKET_TYPES, statuses: TICKET_STATUSES })
})

// 工单/回复内联图片上传（登录用户可用）
app.post('/api/tickets/upload', authMiddlewareAllowBanned, uploadTicket.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: '请选择图片' })
  const imageUrl = `/uploads/tickets/${req.file.filename}`
  res.json({ success: true, url: imageUrl, filename: req.file.filename })
})

// 创建新工单
app.post('/api/tickets', authMiddlewareAllowBanned, requirePermission('tickets.create'), uploadTicket.array('attachments', 5), (req, res) => {
  const { type, title, content, related_photo_id } = req.body
  if (!type || !title || !content) {
    return res.status(400).json({ error: '请填写工单类型、标题和内容' })
  }
  if (!TICKET_TYPES.find(t => t.key === type)) {
    return res.status(400).json({ error: '无效的工单类型' })
  }
  // 处理附件
  const attachments = []
  if (req.files && req.files.length > 0) {
    req.files.forEach(f => {
      attachments.push({
        filename: f.filename,
        originalname: f.originalname,
        path: `/uploads/tickets/${f.filename}`,
        size: f.size,
        uploaded_at: new Date().toISOString()
      })
    })
  }
  const now = new Date().toISOString()
  const ticket = {
    id: Date.now(),
    ticket_no: generateTicketNo(),
    type,
    title: title.trim(),
    content: content.trim(),
    user_id: req.user.id,
    status: 'open',
    replies: [],
    attachments,
    related_photo_id: related_photo_id ? parseInt(related_photo_id) : null,
    created_at: now,
    updated_at: now,
    closed_at: null,
    closed_by: null
  }
  tickets.push(ticket)
  saveData()
  res.json({ success: true, ticket: enrichTicket(ticket), message: '工单提交成功' })
})

// 获取我的工单列表
app.get('/api/tickets/my', authMiddlewareAllowBanned, requirePermission('tickets.view_own'), (req, res) => {
  const { status, type, page = 1, page_size = 20 } = req.query
  let userTickets = tickets.filter(t => t.user_id === req.user.id)
  if (status && status !== 'all') {
    userTickets = userTickets.filter(t => t.status === status)
  }
  if (type && type !== 'all') {
    userTickets = userTickets.filter(t => t.type === type)
  }
  // 按更新时间倒序
  userTickets.sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at))
  const total = userTickets.length
  const start = (parseInt(page) - 1) * parseInt(page_size)
  const paged = userTickets.slice(start, start + parseInt(page_size))
  res.json({
    success: true,
    tickets: paged.map(enrichTicket),
    total,
    page: parseInt(page),
    page_size: parseInt(page_size),
    total_pages: Math.ceil(total / parseInt(page_size))
  })
})

// 获取所有工单（管理员）
app.get('/api/admin/tickets', authMiddleware, requirePermission('tickets.view_all'), (req, res) => {
  cleanupExpiredTickets()
  const { status, type, page = 1, page_size = 20, search } = req.query
  let filtered = [...tickets]
  if (status && status !== 'all') {
    filtered = filtered.filter(t => t.status === status)
  }
  if (type && type !== 'all') {
    filtered = filtered.filter(t => t.type === type)
  }
  if (search) {
    const q = search.toLowerCase()
    filtered = filtered.filter(t => 
      t.ticket_no.toLowerCase().includes(q) ||
      t.title.toLowerCase().includes(q) ||
      t.content.toLowerCase().includes(q) ||
      (t.user_name && t.user_name.toLowerCase().includes(q))
    )
  }
  // 待处理优先，然后按更新时间倒序
  filtered.sort((a, b) => {
    if (a.status === 'open' && b.status !== 'open') return -1
    if (b.status === 'open' && a.status !== 'open') return 1
    return new Date(b.updated_at) - new Date(a.updated_at)
  })
  const total = filtered.length
  const start = (parseInt(page) - 1) * parseInt(page_size)
  const paged = filtered.slice(start, start + parseInt(page_size))
  // 统计
  const stats = {
    total: tickets.length,
    open: tickets.filter(t => t.status === 'open').length,
    replied: tickets.filter(t => t.status === 'replied').length,
    closed: tickets.filter(t => t.status === 'closed').length
  }
  res.json({
    success: true,
    tickets: paged.map(enrichTicket),
    total,
    stats,
    page: parseInt(page),
    page_size: parseInt(page_size),
    total_pages: Math.ceil(total / parseInt(page_size))
  })
})

// 获取工单详情
app.get('/api/tickets/:id', authMiddlewareAllowBanned, (req, res) => {
  const id = parseInt(req.params.id)
  const ticket = tickets.find(t => t.id === id)
  if (!ticket) return res.status(404).json({ error: '工单不存在' })
  // 权限检查：工单创建者或管理员可查看
  const canViewAll = hasPermission(req.user, 'tickets.view_all')
  if (ticket.user_id !== req.user.id && !canViewAll) {
    return res.status(403).json({ error: '无权查看此工单' })
  }
  res.json({ success: true, ticket: enrichTicket(ticket) })
})

// 回复工单
app.post('/api/tickets/:id/replies', authMiddlewareAllowBanned, uploadTicket.array('attachments', 5), (req, res) => {
  const id = parseInt(req.params.id)
  const ticket = tickets.find(t => t.id === id)
  if (!ticket) return res.status(404).json({ error: '工单不存在' })
  if (ticket.status === 'closed') return res.status(400).json({ error: '工单已完结，无法回复' })
  const { content } = req.body
  if (!content || !content.trim()) return res.status(400).json({ error: '请输入回复内容' })
  // 权限检查：创建者可以回复自己的工单，管理员可以回复所有工单
  const isOwner = ticket.user_id === req.user.id
  const canReplyAll = hasPermission(req.user, 'tickets.reply_all')
  const canReplyOwn = hasPermission(req.user, 'tickets.reply_own')
  if (!isOwner && !canReplyAll) {
    return res.status(403).json({ error: '无权回复此工单' })
  }
  if (isOwner && !canReplyOwn && !canReplyAll) {
    return res.status(403).json({ error: '无权回复此工单' })
  }
  // 处理附件
  const attachments = []
  if (req.files && req.files.length > 0) {
    req.files.forEach(f => {
      attachments.push({
        filename: f.filename,
        originalname: f.originalname,
        path: `/uploads/tickets/${f.filename}`,
        size: f.size,
        uploaded_at: new Date().toISOString()
      })
    })
  }
  const isAdmin = req.user.role === 'admin' || req.user.role === 'superadmin'
  const reply = {
    id: Date.now(),
    user_id: req.user.id,
    content: content.trim(),
    attachments,
    is_admin_reply: isAdmin && !isOwner,
    created_at: new Date().toISOString()
  }
  if (!ticket.replies) ticket.replies = []
  ticket.replies.push(reply)
  ticket.updated_at = new Date().toISOString()
  // 如果是管理员回复，状态变为已回复
  if (isAdmin && !isOwner) {
    ticket.status = 'replied'
  } else if (isOwner) {
    // 用户回复后，如果状态是已回复，则重新变为待处理（等待管理员再次回复）
    if (ticket.status === 'replied') {
      ticket.status = 'open'
    }
  }
  saveData()
  res.json({ success: true, ticket: enrichTicket(ticket), message: '回复成功' })
})

// 完结工单（仅管理员）
app.post('/api/tickets/:id/close', authMiddlewareAllowBanned, requirePermission('tickets.close'), (req, res) => {
  const id = parseInt(req.params.id)
  const ticket = tickets.find(t => t.id === id)
  if (!ticket) return res.status(404).json({ error: '工单不存在' })
  if (ticket.status === 'closed') return res.status(400).json({ error: '工单已完结' })
  const { close_note } = req.body
  const now = new Date().toISOString()
  ticket.status = 'closed'
  ticket.closed_at = now
  ticket.closed_by = req.user.id
  ticket.updated_at = now
  if (close_note) {
    // 添加完结回复
    if (!ticket.replies) ticket.replies = []
    ticket.replies.push({
      id: Date.now(),
      user_id: req.user.id,
      content: `[工单完结] ${close_note}`,
      attachments: [],
      is_admin_reply: true,
      is_close_note: true,
      created_at: now
    })
  }
  saveData()
  res.json({ success: true, ticket: enrichTicket(ticket), message: '工单已完结' })
})

// 重新打开工单
app.post('/api/tickets/:id/reopen', authMiddlewareAllowBanned, (req, res) => {
  const id = parseInt(req.params.id)
  const ticket = tickets.find(t => t.id === id)
  if (!ticket) return res.status(404).json({ error: '工单不存在' })
  const isOwner = ticket.user_id === req.user.id
  const isAdmin = hasPermission(req.user, 'tickets.close')
  if (!isOwner && !isAdmin) return res.status(403).json({ error: '无权操作' })
  if (ticket.status !== 'closed') return res.status(400).json({ error: '工单未完结' })
  // 只有完结后7天内可以重新打开
  if (ticket.closed_at && (Date.now() - new Date(ticket.closed_at).getTime()) > 7 * 24 * 60 * 60 * 1000) {
    return res.status(400).json({ error: '工单已完结超过7天，无法重新打开，请提交新工单' })
  }
  ticket.status = 'open'
  ticket.closed_at = null
  ticket.closed_by = null
  ticket.updated_at = new Date().toISOString()
  saveData()
  res.json({ success: true, ticket: enrichTicket(ticket), message: '工单已重新打开' })
})

// 删除工单（管理员）
app.delete('/api/admin/tickets/:id', authMiddleware, requirePermission('tickets.delete'), (req, res) => {
  const id = parseInt(req.params.id)
  const ticket = tickets.find(t => t.id === id)
  if (!ticket) return res.status(404).json({ error: '工单不存在' })
  // 删除附件
  if (ticket.attachments) {
    ticket.attachments.forEach(att => {
      try {
        const fp = path.join(__dirname, '..', att.path)
        if (fs.existsSync(fp)) fs.unlinkSync(fp)
      } catch(e) {}
    })
  }
  if (ticket.replies) {
    ticket.replies.forEach(r => {
      if (r.attachments) {
        r.attachments.forEach(att => {
          try {
            const fp = path.join(__dirname, '..', att.path)
            if (fs.existsSync(fp)) fs.unlinkSync(fp)
          } catch(e) {}
        })
      }
    })
  }
  tickets = tickets.filter(t => t.id !== id)
  saveData()
  res.json({ success: true, message: '工单已删除' })
})

// 批量更新工单状态（管理员）
app.post('/api/admin/tickets/batch/status', authMiddleware, requirePermission('tickets.close'), (req, res) => {
  const { ids, status } = req.body
  if (!Array.isArray(ids) || ids.length === 0) {
    return res.status(400).json({ error: '请选择要操作的工单' })
  }
  if (!['open', 'replied', 'closed'].includes(status)) {
    return res.status(400).json({ error: '无效的状态' })
  }
  const ticketIds = ids.map(id => parseInt(id)).filter(id => !isNaN(id))
  const now = new Date().toISOString()
  let updated = 0
  ticketIds.forEach(id => {
    const ticket = tickets.find(t => t.id === id)
    if (ticket) {
      ticket.status = status
      ticket.updated_at = now
      if (status === 'closed') {
        ticket.closed_at = now
        ticket.closed_by = req.user.id
      } else {
        ticket.closed_at = null
        ticket.closed_by = null
      }
      updated++
    }
  })
  saveData()
  res.json({ success: true, message: `已更新 ${updated} 个工单状态`, updated })
})

// 批量删除工单（管理员）
app.post('/api/admin/tickets/batch/delete', authMiddleware, requirePermission('tickets.delete'), (req, res) => {
  const { ids } = req.body
  if (!Array.isArray(ids) || ids.length === 0) {
    return res.status(400).json({ error: '请选择要删除的工单' })
  }
  const ticketIds = ids.map(id => parseInt(id)).filter(id => !isNaN(id))
  let deleted = 0
  // 先删除附件文件
  ticketIds.forEach(id => {
    const ticket = tickets.find(t => t.id === id)
    if (ticket) {
      if (ticket.attachments) {
        ticket.attachments.forEach(att => {
          try {
            const fp = path.join(__dirname, '..', att.path)
            if (fs.existsSync(fp)) fs.unlinkSync(fp)
          } catch(e) {}
        })
      }
      if (ticket.replies) {
        ticket.replies.forEach(r => {
          if (r.attachments) {
            r.attachments.forEach(att => {
              try {
                const fp = path.join(__dirname, '..', att.path)
                if (fs.existsSync(fp)) fs.unlinkSync(fp)
              } catch(e) {}
            })
          }
        })
      }
      deleted++
    }
  })
  // 批量过滤删除
  tickets = tickets.filter(t => !ticketIds.includes(t.id))
  saveData()
  res.json({ success: true, message: `已删除 ${deleted} 个工单`, deleted })
})

// 获取工单统计（管理员）
app.get('/api/admin/tickets/stats', authMiddleware, requirePermission('tickets.view_all'), (req, res) => {
  cleanupExpiredTickets()
  const stats = {
    total: tickets.length,
    open: tickets.filter(t => t.status === 'open').length,
    replied: tickets.filter(t => t.status === 'replied').length,
    closed: tickets.filter(t => t.status === 'closed').length,
    by_type: {}
  }
  TICKET_TYPES.forEach(t => {
    stats.by_type[t.key] = {
      name: t.name,
      icon: t.icon,
      color: t.color,
      total: tickets.filter(tk => tk.type === t.key).length,
      open: tickets.filter(tk => tk.type === t.key && tk.status === 'open').length
    }
  })
  res.json({ success: true, stats })
})

// ==================== END 工单系统 API ====================

// ==================== 公告系统 API ====================

function enrichAnnouncement(ann) {
  const creator = users.find(u => u.id === ann.created_by)
  return {
    ...ann,
    creator_name: creator ? (creator.nickname || creator.name || creator.username) : '管理员',
    images: ann.images || []
  }
}

// 公告图片上传（管理员）
app.post('/api/admin/announcements/upload', authMiddleware, requirePermission('announcements.create'), uploadAnnouncement.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: '请选择图片' })
  const imageUrl = `/uploads/announcements/${req.file.filename}`
  res.json({ success: true, url: imageUrl, filename: req.file.filename })
})

// 获取公告列表（公开，所有人可见）
app.get('/api/announcements', (req, res) => {
  const published = [...announcements]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
  res.json({ success: true, announcements: published.map(enrichAnnouncement) })
})

// 获取最新公告（用于弹窗）
app.get('/api/announcements/latest', (req, res) => {
  const latest = [...announcements]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0]
  if (!latest) return res.json({ success: true, announcement: null })
  res.json({ success: true, announcement: enrichAnnouncement(latest) })
})

// 获取所有公告（管理员）
app.get('/api/admin/announcements', authMiddleware, requirePermission('announcements.edit'), (req, res) => {
  const all = [...announcements].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
  res.json({ success: true, announcements: all.map(enrichAnnouncement) })
})

// 创建公告（管理员）
app.post('/api/admin/announcements', authMiddleware, requirePermission('announcements.create'), uploadAnnouncement.array('images', 9), (req, res) => {
  const { title, content, image_urls } = req.body
  if (!title || !title.trim()) return res.status(400).json({ error: '请输入公告标题' })
  if (!content || !content.trim()) return res.status(400).json({ error: '请输入公告内容' })

  const images = []
  if (image_urls) {
    try {
      const urls = JSON.parse(image_urls)
      urls.forEach(u => {
        images.push({
          filename: u.filename || u.path.split('/').pop(),
          originalname: u.originalname || u.path.split('/').pop(),
          path: u.path,
          size: u.size || 0
        })
      })
    } catch(e) {}
  }
  if (req.files && req.files.length > 0) {
    req.files.forEach(f => {
      images.push({
        filename: f.filename,
        originalname: f.originalname,
        path: `/uploads/announcements/${f.filename}`,
        size: f.size
      })
    })
  }

  const now = new Date().toISOString()
  const ann = {
    id: Date.now(),
    title: title.trim(),
    content: content,
    images,
    created_by: req.user.id,
    created_at: now,
    updated_at: now
  }
  announcements.push(ann)
  saveData()
  res.json({ success: true, announcement: enrichAnnouncement(ann), message: '公告已发布' })
})

// 编辑公告（管理员）
app.put('/api/admin/announcements/:id', authMiddleware, requirePermission('announcements.edit'), uploadAnnouncement.array('images', 9), (req, res) => {
  const id = parseInt(req.params.id)
  const ann = announcements.find(a => a.id === id)
  if (!ann) return res.status(404).json({ error: '公告不存在' })

  const { title, content, image_urls } = req.body
  if (title !== undefined) {
    if (!title.trim()) return res.status(400).json({ error: '标题不能为空' })
    ann.title = title.trim()
  }
  if (content !== undefined) {
    if (!content.trim()) return res.status(400).json({ error: '内容不能为空' })
    ann.content = content
  }

  if (image_urls) {
    try {
      const newImageList = JSON.parse(image_urls)
      const newPaths = new Set(newImageList.map(img => img.path))
      if (ann.images) {
        ann.images.forEach(img => {
          if (!newPaths.has(img.path)) {
            try {
              const fp = path.join(__dirname, '..', img.path)
              if (fs.existsSync(fp)) fs.unlinkSync(fp)
            } catch(e) {}
          }
        })
      }
      const images = newImageList.map(u => ({
        filename: u.filename || u.path.split('/').pop(),
        originalname: u.originalname || u.path.split('/').pop(),
        path: u.path,
        size: u.size || 0
      }))
      if (req.files && req.files.length > 0) {
        req.files.forEach(f => {
          const p = `/uploads/announcements/${f.filename}`
          if (!images.find(img => img.path === p)) {
            images.push({
              filename: f.filename,
              originalname: f.originalname,
              path: p,
              size: f.size
            })
          }
        })
      }
      ann.images = images
    } catch(e) {}
  } else {
    if (req.files && req.files.length > 0) {
      if (!ann.images) ann.images = []
      req.files.forEach(f => {
        ann.images.push({
          filename: f.filename,
          originalname: f.originalname,
          path: `/uploads/announcements/${f.filename}`,
          size: f.size
        })
      })
    }
  }

  ann.updated_at = new Date().toISOString()
  saveData()
  res.json({ success: true, announcement: enrichAnnouncement(ann), message: '公告已更新' })
})

// 删除公告（管理员）
app.delete('/api/admin/announcements/:id', authMiddleware, requirePermission('announcements.delete'), (req, res) => {
  const id = parseInt(req.params.id)
  const idx = announcements.findIndex(a => a.id === id)
  if (idx === -1) return res.status(404).json({ error: '公告不存在' })
  const ann = announcements[idx]
  if (ann.images && ann.images.length > 0) {
    ann.images.forEach(img => {
      try {
        const fp = path.join(__dirname, '..', img.path)
        if (fs.existsSync(fp)) fs.unlinkSync(fp)
      } catch(e) {}
    })
  }
  announcements.splice(idx, 1)
  saveData()
  res.json({ success: true, message: '公告已删除' })
})

// ==================== END 公告系统 API ====================

// ==================== 规则系统 API ====================

function getFileType(mimetype) {
  if (mimetype.startsWith('image/')) return 'image'
  if (mimetype.startsWith('video/')) return 'video'
  return 'file'
}

function enrichRule(rule) {
  const creator = users.find(u => u.id === rule.created_by)
  return {
    ...rule,
    creator_name: creator ? (creator.nickname || creator.name || creator.username) : '管理员',
    files: rule.files || [],
    view_count: rule.view_count || 0
  }
}

app.post('/api/admin/rules/upload', authMiddleware, requirePermission('rules.create'), uploadRules.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: '请选择文件' })
  const fileUrl = `/uploads/rules/${req.file.filename}`
  const fileType = getFileType(req.file.mimetype)
  res.json({ success: true, url: fileUrl, filename: req.file.originalname, size: req.file.size, type: fileType })
})

app.get('/api/rules', (req, res) => {
  const { category } = req.query
  let list = [...rules]
  if (category) {
    list = list.filter(r => r.category === category)
  }
  list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
  res.json({ success: true, rules: list.map(enrichRule) })
})

app.get('/api/rules/:id', (req, res) => {
  const id = parseInt(req.params.id)
  const rule = rules.find(r => r.id === id)
  if (!rule) return res.status(404).json({ error: '规则不存在' })
  rule.view_count = (rule.view_count || 0) + 1
  saveData()
  res.json({ success: true, rule: enrichRule(rule) })
})

app.get('/api/admin/rules', authMiddleware, requirePermission('rules.edit'), (req, res) => {
  const all = [...rules].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
  res.json({ success: true, rules: all.map(enrichRule) })
})

app.post('/api/admin/rules', authMiddleware, requirePermission('rules.create'), uploadRules.array('files', 20), (req, res) => {
  const { title, content, category, file_list } = req.body
  if (!title || !title.trim()) return res.status(400).json({ error: '请输入规则标题' })
  if (!content || !content.trim()) return res.status(400).json({ error: '请输入规则内容' })

  const files = []
  if (file_list) {
    try {
      const list = JSON.parse(file_list)
      list.forEach(f => {
        files.push({
          filename: f.filename || f.path.split('/').pop(),
          path: f.path,
          size: f.size || 0,
          type: f.type || 'file'
        })
      })
    } catch(e) {}
  }
  if (req.files && req.files.length > 0) {
    req.files.forEach(f => {
      files.push({
        filename: f.originalname,
        path: `/uploads/rules/${f.filename}`,
        size: f.size,
        type: getFileType(f.mimetype)
      })
    })
  }

  const now = new Date().toISOString()
  const rule = {
    id: Date.now(),
    title: title.trim(),
    content: content,
    category: category || '用户规则',
    files,
    created_by: req.user.id,
    created_at: now,
    updated_at: now,
    view_count: 0
  }
  rules.push(rule)
  saveData()
  res.json({ success: true, rule: enrichRule(rule), message: '规则已发布' })
})

app.put('/api/admin/rules/:id', authMiddleware, requirePermission('rules.edit'), uploadRules.array('files', 20), (req, res) => {
  const id = parseInt(req.params.id)
  const rule = rules.find(r => r.id === id)
  if (!rule) return res.status(404).json({ error: '规则不存在' })

  const { title, content, category, file_list } = req.body
  if (title !== undefined) {
    if (!title.trim()) return res.status(400).json({ error: '标题不能为空' })
    rule.title = title.trim()
  }
  if (content !== undefined) {
    if (!content.trim()) return res.status(400).json({ error: '内容不能为空' })
    rule.content = content
  }
  if (category !== undefined) {
    rule.category = category
  }

  if (file_list) {
    try {
      const newFileList = JSON.parse(file_list)
      const newPaths = new Set(newFileList.map(f => f.path))
      if (rule.files) {
        rule.files.forEach(f => {
          if (!newPaths.has(f.path)) {
            try {
              const fp = path.join(__dirname, '..', f.path)
              if (fs.existsSync(fp)) fs.unlinkSync(fp)
            } catch(e) {}
          }
        })
      }
      const files = newFileList.map(f => ({
        filename: f.filename || f.path.split('/').pop(),
        path: f.path,
        size: f.size || 0,
        type: f.type || 'file'
      }))
      if (req.files && req.files.length > 0) {
        req.files.forEach(f => {
          const p = `/uploads/rules/${f.filename}`
          if (!files.find(file => file.path === p)) {
            files.push({
              filename: f.originalname,
              path: p,
              size: f.size,
              type: getFileType(f.mimetype)
            })
          }
        })
      }
      rule.files = files
    } catch(e) {}
  } else {
    if (req.files && req.files.length > 0) {
      if (!rule.files) rule.files = []
      req.files.forEach(f => {
        rule.files.push({
          filename: f.originalname,
          path: `/uploads/rules/${f.filename}`,
          size: f.size,
          type: getFileType(f.mimetype)
        })
      })
    }
  }

  rule.updated_at = new Date().toISOString()
  saveData()
  res.json({ success: true, rule: enrichRule(rule), message: '规则已更新' })
})

app.delete('/api/admin/rules/:id', authMiddleware, requirePermission('rules.delete'), (req, res) => {
  const id = parseInt(req.params.id)
  const idx = rules.findIndex(r => r.id === id)
  if (idx === -1) return res.status(404).json({ error: '规则不存在' })
  const rule = rules[idx]
  if (rule.files && rule.files.length > 0) {
    rule.files.forEach(f => {
      try {
        const fp = path.join(__dirname, '..', f.path)
        if (fs.existsSync(fp)) fs.unlinkSync(fp)
      } catch(e) {}
    })
  }
  rules.splice(idx, 1)
  saveData()
  res.json({ success: true, message: '规则已删除' })
})

// ==================== END 规则系统 API ====================


// ==================== 消息通知 API ====================

// 获取未读消息总数（通知 + 私信）
app.get('/api/messages/unread-count', authMiddleware, (req, res) => {
  const unreadNotifications = notifications.filter(n => n.user_id === req.user.id && !n.is_read).length
  const unreadMessages = privateMessages.filter(m => m.receiver_id === req.user.id && !m.is_read).length
  res.json({
    success: true,
    unread_notifications: unreadNotifications,
    unread_messages: unreadMessages,
    total_unread: unreadNotifications + unreadMessages
  })
})

// 获取系统通知列表
app.get('/api/notifications', authMiddleware, (req, res) => {
  const page = parseInt(req.query.page) || 1
  const pageSize = parseInt(req.query.page_size) || 20
  let userNotifs = notifications
    .filter(n => n.user_id === req.user.id)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))

  const total = userNotifs.length
  const start = (page - 1) * pageSize
  const paged = userNotifs.slice(start, start + pageSize).map(n => {
    const sender = users.find(u => u.id === n.sender_id)
    const typeInfo = NOTIFICATION_TYPES[n.type] || NOTIFICATION_TYPES.system
    return {
      ...n,
      sender_name: sender ? (sender.nickname || sender.name || sender.username) : null,
      sender_avatar: sender?.avatar || null,
      type_icon: typeInfo.icon,
      type_label: typeInfo.label
    }
  })

  res.json({
    success: true,
    notifications: paged,
    total,
    page,
    page_size: pageSize,
    total_pages: Math.ceil(total / pageSize)
  })
})

// 标记通知为已读
app.post('/api/notifications/:id/read', authMiddleware, (req, res) => {
  const id = parseInt(req.params.id)
  const notif = notifications.find(n => n.id === id && n.user_id === req.user.id)
  if (!notif) return res.status(404).json({ error: '通知不存在' })
  notif.is_read = true
  saveData()
  res.json({ success: true })
})

// 标记所有通知为已读
app.post('/api/notifications/read-all', authMiddleware, (req, res) => {
  notifications.forEach(n => {
    if (n.user_id === req.user.id) n.is_read = true
  })
  saveData()
  res.json({ success: true })
})

// 获取私信会话列表
app.get('/api/messages/conversations', authMiddleware, (req, res) => {
  const myId = req.user.id
  const conversationMap = new Map()

  privateMessages.forEach(m => {
    if (m.sender_id !== myId && m.receiver_id !== myId) return
    const otherId = m.sender_id === myId ? m.receiver_id : m.sender_id
    const existing = conversationMap.get(otherId)
    if (!existing || new Date(m.created_at) > new Date(existing.last_message.created_at)) {
      const otherUser = users.find(u => u.id === otherId)
      if (!otherUser) return
      conversationMap.set(otherId, {
        user_id: otherId,
        username: otherUser.username,
        name: otherUser.nickname || otherUser.name || otherUser.username,
        avatar: otherUser.avatar || null,
        last_message: m,
        unread_count: privateMessages.filter(msg => msg.sender_id === otherId && msg.receiver_id === myId && !msg.is_read).length
      })
    }
  })

  const conversations = Array.from(conversationMap.values())
    .sort((a, b) => new Date(b.last_message.created_at) - new Date(a.last_message.created_at))

  res.json({ success: true, conversations })
})

// 获取与某用户的私信记录
app.get('/api/messages/:userId', authMiddleware, (req, res) => {
  const otherId = parseInt(req.params.userId)
  const myId = req.user.id
  const otherUser = users.find(u => u.id === otherId)
  if (!otherUser) return res.status(404).json({ error: '用户不存在' })

  const messages = privateMessages
    .filter(m =>
      (m.sender_id === myId && m.receiver_id === otherId) ||
      (m.sender_id === otherId && m.receiver_id === myId)
    )
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))

  privateMessages.forEach(m => {
    if (m.sender_id === otherId && m.receiver_id === myId && !m.is_read) {
      m.is_read = true
    }
  })
  saveData()

  res.json({
    success: true,
    messages,
    other_user: {
      id: otherUser.id,
      username: otherUser.username,
      name: otherUser.nickname || otherUser.name || otherUser.username,
      avatar: otherUser.avatar || null
    }
  })
})

// 发送私信
app.post('/api/messages/send', authMiddleware, (req, res) => {
  const { receiver_id, content } = req.body
  if (!receiver_id || !content || !content.trim()) {
    return res.status(400).json({ error: '接收者和内容不能为空' })
  }
  const receiverId = parseInt(receiver_id)
  const receiver = users.find(u => u.id === receiverId)
  if (!receiver) return res.status(404).json({ error: '接收用户不存在' })
  if (receiverId === req.user.id) return res.status(400).json({ error: '不能给自己发消息' })

  const message = {
    id: Date.now() + Math.floor(Math.random() * 1000),
    sender_id: req.user.id,
    receiver_id: receiverId,
    content: content.trim(),
    is_read: false,
    created_at: new Date().toISOString()
  }
  privateMessages.push(message)
  saveData()

  const sender = users.find(u => u.id === req.user.id)
  res.json({
    success: true,
    message: {
      ...message,
      sender_name: sender ? (sender.nickname || sender.name || sender.username) : req.user.username
    }
  })
})

// 管理员发送系统通知
app.post('/api/admin/notifications/send', authMiddleware, adminMiddleware, (req, res) => {
  const { target_type, user_id, content } = req.body
  if (!content || !content.trim()) {
    return res.status(400).json({ error: '通知内容不能为空' })
  }
  if (!target_type || !['all', 'single'].includes(target_type)) {
    return res.status(400).json({ error: '目标类型无效' })
  }

  const now = new Date().toISOString()
  let targetUsers = []
  if (target_type === 'all') {
    targetUsers = users.filter(u => u.status !== 'banned')
  } else if (target_type === 'single') {
    const uid = parseInt(user_id)
    const target = users.find(u => u.id === uid && u.status !== 'banned')
    if (!target) return res.status(404).json({ error: '目标用户不存在' })
    targetUsers = [target]
  }

  const sentNotifs = []
  targetUsers.forEach(u => {
    const notif = {
      id: Date.now() + Math.floor(Math.random() * 1000) + u.id,
      user_id: u.id,
      type: 'system',
      sender_id: req.user.id,
      content: content.trim(),
      related_id: null,
      is_read: false,
      created_at: now
    }
    notifications.push(notif)
    sentNotifs.push(notif)
  })
  saveData()

  res.json({
    success: true,
    message: `已向 ${targetUsers.length} 位用户发送系统通知`,
    sent_count: targetUsers.length
  })
})

// ==================== END 消息通知 API ====================

// 服务器启动后，自动清理过期的回收站照片（延迟1秒执行，避免启动时冲突）
setTimeout(() => {
  try {
    const cleaned = cleanupExpiredPhotos()
    if (cleaned > 0) console.log(`🗑️  回收站: 已清理 ${cleaned} 张过期照片`)
  } catch(e) { console.error('回收站清理失败:', e) }
}, 1000)

// 每小时自动检查一次过期照片
setInterval(() => {
  try {
    const cleaned = cleanupExpiredPhotos()
    if (cleaned > 0) console.log(`🗑️  回收站: 已自动清理 ${cleaned} 张过期照片`)
  } catch(e) { console.error('定时清理失败:', e) }
}, 60 * 60 * 1000)

// 系统管理路由（文件管理、存储统计、系统升级）
initializeSystem({ users, writeJSON })
// 公开的站点配置接口（无需登录）
app.get('/api/system/site-config', (req, res) => {
  res.json({ success: true, config: getSiteConfig() })
})
app.use('/api/system', authMiddleware, systemRouter)

// 论坛路由（重构版，独立文件维护）
app.use('/api', createForumRouter({
  getPosts: () => forumPosts,
  setPosts: (next) => { forumPosts = next },
  getComments: () => forumComments,
  setComments: (next) => { forumComments = next },
  getUsers: () => users,
  getCategories: () => categories,
  saveData,
  authMiddleware,
  adminMiddleware,
  requirePermission,
  hasPermission,
  uploadForum,
  createNotification,
  fuzzyMatch,
  verifyToken: (token) => jwt.verify(token, JWT_SECRET)
}))

// 管理员网站设置API（开关网站）
app.get('/api/admin/site-config', authMiddleware, (req, res) => {
  if (req.user.role !== 'system') return res.status(403).json({ error: '无权限' })
  try {
    const cfg = readJSON('site_config.json', { siteOpen: true, closedMessage: '欢迎来到Transphotos，网站尚未开启，请耐心等待！' })
    res.json({ success: true, config: cfg })
  } catch (e) {
    res.status(500).json({ error: e.message })
  }
})
app.put('/api/admin/site-config', authMiddleware, (req, res) => {
  if (req.user.role !== 'system') return res.status(403).json({ error: '仅系统账号可操作网站开关' })
  try {
    const { siteOpen, closedMessage } = req.body
    writeJSON('site_config.json', { siteOpen: !!siteOpen, closedMessage: closedMessage || '欢迎来到Transphotos，网站尚未开启，请耐心等待！' })
    res.json({ success: true })
  } catch (e) {
    res.status(500).json({ error: e.message })
  }
})

// 全局错误处理中间件
app.use((err, req, res, next) => {
  console.error('[全局错误]', err.message, err.name)
  
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: '文件过大，超出大小限制' })
  }
  if (err.code === 'LIMIT_FILE_COUNT') {
    return res.status(400).json({ error: '上传文件数量超出限制' })
  }
  if (err.code === 'LIMIT_UNEXPECTED_FILE') {
    return res.status(400).json({ error: '上传字段名不匹配' })
  }
  if (err.message && err.message.includes('不支持的文件格式')) {
    return res.status(400).json({ error: err.message })
  }
  
  if (res.headersSent) {
    return next(err)
  }
  res.status(500).json({ error: err.message || '服务器内部错误' })
})

// 生产环境静态文件服务
const distPath = path.join(__dirname, '../dist')
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath, {
    setHeaders(res, filePath) {
      // HTML 入口禁用缓存，assets 带 hash 可长期缓存
      if (filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-cache')
      }
    }
  }))
  app.get('*', (req, res) => {
    // 未匹配到的 /api 请求必须返回 JSON 404，否则请求会一直挂起导致前端无限转圈
    if (req.path.startsWith('/api')) {
      return res.status(404).json({ success: false, error: '接口不存在' })
    }
    if (req.path.startsWith('/uploads')) {
      return res.status(404).json({ success: false, error: 'File not found' })
    }
    res.setHeader('Cache-Control', 'no-cache')
    res.sendFile(path.join(distPath, 'index.html'))
  })
}

async function startServer() {
  await initMailer()

  // 启动时运行数据 Schema 迁移（幂等：仅为缺失字段补默认值，不影响原设置）
  try {
    const { runSchemaMigration } = await import('./migrations/schema.js')
    const mig = runSchemaMigration(true, (msg) => console.log(msg))
    console.log('[Schema迁移] 版本', mig.version, mig.changed ? '（已补齐缺失字段）' : '（无变更）')
  } catch (e) {
    console.error('[Schema迁移] 失败:', e.message)
  }

  // 中断恢复：上次升级可能因进程被杀而中断（站点处于维护态），启动时检测并重开
  try {
    const stPath = path.join(DATA_DIR, 'upgrade_status.json')
    if (fs.existsSync(stPath)) {
      const st = JSON.parse(fs.readFileSync(stPath, 'utf-8'))
      if (st && st.status === 'running') {
        st.status = 'failed'
        st.error = '升级进程中断（服务重启），未能完成'
        st.finishedAt = new Date().toISOString()
        st.progress = 0
        fs.writeFileSync(stPath, JSON.stringify(st, null, 2))
        // 重开站点，避免用户被锁在维护页
        const cfgPath = path.join(DATA_DIR, 'site_config.json')
        let cfg = {}
        try { cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) } catch {}
        if (cfg.siteOpen === false) {
          cfg.siteOpen = true
          fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2))
          console.log('[升级恢复] 检测到中断的升级，已重开网站')
        }
      }
    }
  } catch (e) {
    console.error('[升级恢复] 失败:', e.message)
  }

  app.listen(PORT, () => {
    console.log(`\n========================================`)
    console.log(`🚀 TransPhotos 后端服务已启动: http://localhost:${PORT}`)
    console.log(`📁 数据目录: ${DATA_DIR}`)
    console.log(`📁 上传目录: ${UPLOAD_DIR}`)
    console.log(`========================================\n`)
  })

  // 服务稳定后再补生成历史照片缩略图，避免与启动初始化抢资源
  setTimeout(() => { backfillThumbnails() }, 15000)

  setInterval(() => {
    const mem = process.memoryUsage()
    const mb = bytes => (bytes / 1024 / 1024).toFixed(1) + 'MB'
    const rssMB = mem.rss / 1024 / 1024
    console.log(`[MEMORY] RSS: ${mb(mem.rss)} | Heap: ${mb(mem.heapUsed)}/${mb(mem.heapTotal)}`)
    // 当RSS超过800MB时，清理sharp缓存并尝试GC
    if (rssMB > 800) {
      try {
        sharp.cache({ memory: 20, items: 5, files: 2 })
        console.log(`[MEMORY] 🧹 清理sharp缓存 (RSS=${rssMB.toFixed(0)}MB)`)
        if (global.gc) {
          global.gc()
          const after = process.memoryUsage()
          console.log(`[MEMORY] 📉 GC后: RSS=${mb(after.rss)} | Heap=${mb(after.heapUsed)}/${mb(after.heapTotal)}`)
        }
      } catch (e) {
        console.error('[MEMORY] 清理缓存失败:', e.message)
      }
    }
  }, 60000)

  setInterval(() => {
    if (savePending) {
      doSaveData()
      console.log('[INFO] 定期自动保存数据完成')
    }
  }, 30000)

  const gracefulShutdown = (signal) => {
    console.log(`\n[INFO] 收到 ${signal} 信号，正在优雅关闭...`)
    if (savePending) doSaveData()
    setTimeout(() => {
      console.log('[INFO] 服务器已关闭')
      process.exit(0)
    }, 1000)
  }

  process.on('SIGINT', () => gracefulShutdown('SIGINT'))
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'))
}

startServer()
