// 读取缩放后的像素即可判断输出是否需要透明通道。
export function hasTransparentPixels(data: Uint8ClampedArray): boolean {
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 255) return true
  }
  return false
}

export function encodeCanvas(encode: (type: string, quality?: number) => string, transparent: boolean): string {
  if (!transparent) return encode('image/jpeg', 0.82)
  const result = encode('image/webp', 0.82)
  // 不支持 WebP 的浏览器通常已经返回 PNG，避免重复编码。
  return /^data:image\/(?:webp|png)[;,]/.test(result) ? result : encode('image/png')
}

// 头像和奖品图存入 IndexedDB 前压缩。
export function compressImageToDataUrl(file: File, maxEdge = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      const scale = Math.min(1, maxEdge / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.width * scale))
      canvas.height = Math.max(1, Math.round(img.height * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('canvas 不可用'))
        return
      }
      try {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        // 若浏览器无法读取像素，优先保留可能存在的透明背景。
        let transparent = true
        try {
          transparent = hasTransparentPixels(ctx.getImageData(0, 0, canvas.width, canvas.height).data)
        } catch { /* 仍可尝试编码 */ }
        resolve(encodeCanvas((type, quality) => canvas.toDataURL(type, quality), transparent))
      } catch {
        reject(new Error('图片压缩失败'))
      }
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('图片解码失败'))
    }
    img.src = url
  })
}
