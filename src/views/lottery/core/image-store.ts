// IndexedDB 图片仓：上传的图片二进制（dataURL）存这里，配置只存 `idb:<id>` 引用。
// 把大体积图片移出 localStorage，避免配置/进度因超过 ~5MB 配额而静默写入失败。

import { createKeyValueStore } from './idb-kv'

const DB_NAME = 'lottery-images'
const STORE = 'images'
const REF_PREFIX = 'idb:'

const withStore = createKeyValueStore(DB_NAME, STORE)

// 是否为 idb 引用（区别于 http URL、data URL、空）；类型守卫，便于 filter 后窄化为 string
export function isImageRef(s: string | undefined | null): s is string {
  return typeof s === 'string' && s.startsWith(REF_PREFIX)
}

// 生成唯一图片 id。crypto.randomUUID 仅在 secure context（HTTPS/localhost）+ 较新浏览器可用，
// file:// 或老浏览器下降级（图片 id 只需唯一，不需要密码学强度）。
function genImageId(): string {
  const c = globalThis.crypto
  if (c?.randomUUID) {
    return c.randomUUID()
  }
  if (c?.getRandomValues) {
    const a = new Uint8Array(16)
    c.getRandomValues(a)
    return Array.from(a, b => b.toString(16).padStart(2, '0')).join('')
  }
  return `${Date.now().toString(16)}-${Math.floor(Math.random() * 0xffffffff).toString(16)}`
}

// 存入一张图片，返回它的 `idb:<id>` 引用
export async function putImage(dataUrl: string): Promise<string> {
  const ref = REF_PREFIX + genImageId()
  await withStore('readwrite', store => store.put(dataUrl, ref))
  return ref
}

// 单事务批量存入多张图片，返回与输入同序的 `idb:<id>` 引用数组（大名单头像一次落盘，避免数百次独立事务）。
export async function putManyImages(dataUrls: string[]): Promise<string[]> {
  if (dataUrls.length === 0) return []
  const refs = dataUrls.map(() => REF_PREFIX + genImageId())
  await withStore.transaction('readwrite', store => {
    dataUrls.forEach((dataUrl, i) => {
      store.put(dataUrl, refs[i])
    })
  })
  return refs
}

// 按引用取回 dataURL，取不到（非引用 / 不存在）返回 null
export async function getImage(ref: string): Promise<string | null> {
  if (!isImageRef(ref)) {
    return null
  }
  const v = await withStore<string | undefined>('readonly', store => store.get(ref))
  return v ?? null
}

// 单事务批量取回：跳过非引用，缺失的不放进结果
export async function getManyImages(refs: string[]): Promise<Map<string, string>> {
  const uniqueRefs = [...new Set(refs.filter(isImageRef))]
  if (uniqueRefs.length === 0) {
    return new Map()
  }
  return withStore.transaction('readonly', store => {
    const map = new Map<string, string>()
    for (const ref of uniqueRefs) {
      const req = store.get(ref)
      req.onsuccess = () => {
        if (typeof req.result === 'string') {
          map.set(ref, req.result)
        }
      }
    }
    return map
  })
}

export async function deleteImage(ref: string): Promise<void> {
  if (!isImageRef(ref)) {
    return void 0
  }
  await withStore('readwrite', store => store.delete(ref))
}

// 出厂清理也要覆盖配置不再引用的图片，无需先逐条读取。
export function clearImages(): Promise<void> {
  return withStore('readwrite', store => store.clear())
}

// 垃圾回收：单事务删除所有不在 usedRefs 里的图片（配置不再引用的）
export async function gcImages(usedRefs: string[]): Promise<void> {
  const used = new Set(usedRefs.filter(isImageRef))
  await withStore.transaction('readwrite', store => {
    const req = store.getAllKeys()
    req.onsuccess = () => {
      for (const key of req.result) {
        if (typeof key === 'string' && !used.has(key)) {
          store.delete(key)
        }
      }
    }
  })
}
