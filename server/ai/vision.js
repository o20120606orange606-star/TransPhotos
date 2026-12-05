import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PROJECT_ROOT = path.join(__dirname, '../..')

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|avif)$/i
const MAX_LONG_EDGE = 1280
const MAX_BASE64_BYTES = 3 * 1024 * 1024

const resolveLocalPath = (value) => {
  const clean = String(value || '').split('?')[0].trim()
  if (!clean) return null
  if (!clean.startsWith('/uploads/')) return null
  return path.join(PROJECT_ROOT, clean)
}

/**
 * 把照片读取并压缩成 data URL，供视觉模型直接看画面。
 * 返回 { type:'image_url', image_url:{ url } }，失败返回 null。
 */
export async function buildPhotoImagePart(photo) {
  const candidates = [photo?.thumbnail_path, photo?.image_path]
    .map(resolveLocalPath)
    .filter(Boolean)
    .filter(p => IMAGE_EXT.test(p) && fs.existsSync(p))

  if (!candidates.length) return null

  for (const file of candidates) {
    try {
      const buf = await sharp(file)
        .rotate()
        .resize({ width: MAX_LONG_EDGE, height: MAX_LONG_EDGE, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 82 })
        .toBuffer()

      if (buf.length * 1.37 > MAX_BASE64_BYTES) continue

      return {
        type: 'image_url',
        image_url: { url: `data:image/jpeg;base64,${buf.toString('base64')}` }
      }
    } catch (err) {
      console.warn('[AI] 照片转视觉输入失败:', path.basename(file), err.message)
    }
  }
  return null
}
