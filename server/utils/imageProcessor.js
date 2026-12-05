import sharp from 'sharp'
import fs from 'fs'
import path from 'path'

// 画质优先：水印质量去将就照片质量，而不是让照片将就水印/文件大小
// 参考图实测：原图约 q100 高码率，重编码到低质量 JPEG 会让大图缩水、细节损失。
// 因此起手用最高质量 + 4:4:4 色度采样（几乎无损，非水印区仅极个别像素 ±3/255）。
const START_QUALITY = 100
// 色度采样 4:4:4：保留全部色彩细节，避免 4:2:0 的下采样损失
const CHROMA_SUBSAMPLING = '4:4:4'
// 质量下限：即便超大文件需要缓和降质，也绝不低于 88（依旧高保真，远胜旧 62/30）
const MIN_QUALITY = 88
// 兜底阈值：仅当输出仍超过该大值时，才以「从 100 起逐级 100→96→92→88」的温和方式适度降质
const SOFT_SIZE_LIMIT = 30 * 1024 * 1024
// 仅当原图宽度超过该值才做保护性缩小（≈超宽全景图兜底），远高于旧 1920
const MAX_EDGE = 5000

export async function processImage(inputPath, outputDir, watermarkText = 'TransPhotos') {
  const processedPath = path.join(outputDir, `processed_${Date.now()}.jpg`)
  const thumbnailPath = path.join(outputDir, `thumb_${Date.now()}.jpg`)

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true })
  }

  let outputBuffer = null

  // 读取原图元数据
  const srcMetadata = await sharp(inputPath).metadata()
  const srcWidth = srcMetadata.width || 0
  const srcHeight = srcMetadata.height || 0

  const watermarkBuffer = await createWatermark(watermarkText)
  const watermarkWidth = Math.min(300, (srcWidth || 1000) * 0.25)
  const watermarkResized = await sharp(watermarkBuffer)
    .resize({ width: watermarkWidth })
    .toBuffer()

  // 计算是否需要保护性缩小：仅当照片超大时才缩（尽量保留原分辨率）
  const needsDownscale = srcWidth > MAX_EDGE
  let resizeEdge = null
  if (needsDownscale) {
    resizeEdge = MAX_EDGE
  }

  // 画质优先：从 q100 + 4:4:4 起手（几乎无损）。仅当输出仍超过 SOFT_SIZE_LIMIT
  // （极罕见超大图）时才以柔和步长上行式调整，且不低于 MIN_QUALITY。
  let quality = START_QUALITY
  while (quality >= MIN_QUALITY) {
    try {
      let pipeline = sharp(inputPath)
        .rotate()
        .jpeg({ quality, chromaSubsampling: CHROMA_SUBSAMPLING })

      if (needsDownscale) {
        pipeline = pipeline.resize({ width: resizeEdge, withoutEnlargement: true })
      }

      outputBuffer = await pipeline
        .composite([{
          input: watermarkResized,
          gravity: 'southeast',
          blend: 'over'
        }])
        .toBuffer()

      // 常规图上通常首轮即保留完整画质；仅超大文件需要时才逐级温和降质
      if (outputBuffer.length <= SOFT_SIZE_LIMIT || quality === MIN_QUALITY) {
        break
      }
      quality = Math.max(MIN_QUALITY, quality - 4)
    } catch (e) {
      console.error('图片处理错误:', e)
      throw e
    }
  }

  await fs.promises.writeFile(processedPath, outputBuffer)

  await sharp(processedPath)
    .resize({ width: 400, height: 300, fit: 'cover' })
    .jpeg({ quality: 70 })
    .toFile(thumbnailPath)

  return {
    processed: processedPath,
    thumbnail: thumbnailPath,
    size: outputBuffer.length
  }
}

async function createWatermark(text) {
  const width = 400
  const height = 100

  const svg = `
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <filter id="blur">
          <feGaussianBlur in="SourceGraphic" stdDeviation="1"/>
        </filter>
      </defs>
      <text x="50%" y="50%" 
            text-anchor="middle" 
            dominant-baseline="middle" 
            font-family="Arial, sans-serif" 
            font-size="40" 
            font-weight="bold" 
            fill="white" 
            opacity="0.5"
            filter="url(#blur)">
        ${text}
      </text>
      <text x="50%" y="50%" 
            text-anchor="middle" 
            dominant-baseline="middle" 
            font-family="Arial, sans-serif" 
            font-size="40" 
            font-weight="bold" 
            fill="white" 
            opacity="0.7">
        ${text}
      </text>
    </svg>
  `

  return Buffer.from(svg)
}

export async function addCustomWatermark(inputPath, outputPath, options) {
  const {
    text = 'TransPhotos',
    position = 'bottom-right',
    opacity = 0.5,
    size = 'medium'
  } = options

  const sizeMap = { small: 24, medium: 40, large: 60 }
  const fontSize = sizeMap[size] || 40

  const gravity = {
    'top-left': 'northwest',
    'top-right': 'northeast',
    'bottom-left': 'southwest',
    'bottom-right': 'southeast',
    'center': 'center'
  }[position] || 'southeast'

  const width = fontSize * text.length * 1.2
  const height = fontSize * 2

  const svg = `
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="${width}" height="${height}" fill="rgba(0,0,0,0.3)"/>
      <text x="50%" y="50%" 
            text-anchor="middle" 
            dominant-baseline="middle" 
            font-family="Arial, sans-serif" 
            font-size="${fontSize}" 
            font-weight="bold" 
            fill="white" 
            opacity="${opacity}">
        ${text}
      </text>
    </svg>
  `

  const watermarkBuffer = Buffer.from(svg)

  await sharp(inputPath)
    .composite([{
      input: watermarkBuffer,
      gravity: gravity
    }])
    .toFile(outputPath)

  return outputPath
}
