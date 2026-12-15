// 仅删除指定条目，回读核实结果。浏览器限制存储时，调用方可以提示未保存或中止操作。
export function removeStoredItem(key: string): boolean {
  try {
    localStorage.removeItem(key)
    return localStorage.getItem(key) === null
  } catch {
    return false
  }
}
