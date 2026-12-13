import { it, expect, vi } from 'vitest'
import { encodeCanvas, hasTransparentPixels } from './image-utils'

it('只检查透明通道，包括最后一个半透明像素', () => {
  expect(hasTransparentPixels(new Uint8ClampedArray([0, 1, 2, 255, 4, 0, 6, 254]))).toBe(true)
  expect(hasTransparentPixels(new Uint8ClampedArray([0, 0, 0, 0]))).toBe(true)
})
it('不透明和空图均无需透明通道', () => {
  expect(hasTransparentPixels(new Uint8ClampedArray([0, 0, 0, 255]))).toBe(false)
  expect(hasTransparentPixels(new Uint8ClampedArray())).toBe(false)
})
it('不透明图片仍使用原有 JPEG 质量', () => {
  const encode = vi.fn(() => 'data:image/jpeg;base64,AA')
  expect(encodeCanvas(encode, false)).toBe('data:image/jpeg;base64,AA')
  expect(encode).toHaveBeenCalledWith('image/jpeg', 0.82)
})
it.each(['webp', 'png'])('带透明的图片接受 %s，无需重复编码', type => {
  const encode = vi.fn(() => 'data:image/' + type + ';base64,AA')
  expect(encodeCanvas(encode, true)).toBe('data:image/' + type + ';base64,AA')
  expect(encode).toHaveBeenCalledWith('image/webp', 0.82)
  expect(encode).toHaveBeenCalledTimes(1)
})
it('编码器没有给出支持透明的格式时退回 PNG', () => {
  const encode = vi.fn().mockReturnValueOnce('data:,').mockReturnValue('data:image/png;base64,AA')
  expect(encodeCanvas(encode, true)).toBe('data:image/png;base64,AA')
  expect(encode).toHaveBeenLastCalledWith('image/png')
})
