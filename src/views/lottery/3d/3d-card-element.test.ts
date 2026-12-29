import { describe, it, expect, vi } from 'vitest'
import { createCardElement } from './3d-card-element'
import type { Card } from '../core/lottery-types'
import { generateAvatarFor } from '../core/avatar-styles'

// 业务模块加载时有调试日志，保持测试输出干净
vi.spyOn(console, 'log').mockImplementation(() => {})

function card(over: Partial<Card>): Card {
  return { name: 'x', id: 'x', avatar: '', index: 0, row: 1, col: 1, ...over }
}

describe('createCardElement XSS 防护', () => {
  it('名字/工号含 HTML 不会被解析成元素（textContent，非 innerHTML）', () => {
    const el = createCardElement(
      card({ name: '<img src=x onerror=alert(1)>', id: '<b>boom</b>', employeeId: '<b>boom</b>' }),
      false,
    )
    // 卡片里只有头像那一个 img；若 payload 被当 HTML 解析会多出 img/标签元素
    expect(el.querySelectorAll('img')).toHaveLength(1)
    expect(el.querySelector('.symbol')?.children).toHaveLength(0)
    expect(el.querySelector('.details')?.children).toHaveLength(0)
    // payload 原样作为纯文本显示
    expect(el.querySelector('.symbol')?.textContent).toBe('<img src=x onerror=alert(1)>')
    expect(el.querySelector('.details')?.textContent).toBe('<b>boom</b>')
  })

  it('无工号和部门时不把内部 ID 重复展示在卡片上，仍保留 data-card-id 与 prize class', () => {
    const el = createCardElement(card({ name: '张三', id: '张三-2' }), true)
    expect(el.querySelector('.symbol')?.textContent).toBe('张三')
    expect(el.querySelector('.details')?.textContent).toBe('')
    expect(el.classList.contains('prize')).toBe(true)
    expect(el.dataset.cardId).toBe('张三-2')
  })

  it('非中奖卡片无 prize class', () => {
    expect(createCardElement(card({}), false).classList.contains('prize')).toBe(false)
  })
})

describe('卡片身份显示', () => {
  it('有工号时 .details 显示工号，部门在悬停提示里', () => {
    const el = createCardElement(card({ name: '张伟', id: '张伟-2', employeeId: 'A002', department: '市场部' }), false)
    expect(el.querySelector('.details')?.textContent).toBe('A002')
    expect(el.querySelector<HTMLElement>('.details')?.title).toBe('A002 · 市场部')
    expect(el.dataset.cardId).toBe('张伟-2')
  })

  it('无工号但有部门时直接显示部门，不重复显示姓名 ID', () => {
    const el = createCardElement(card({ name: '张伟', id: '张伟', department: '研发部' }), false)
    expect(el.querySelector('.details')?.textContent).toBe('研发部')
    expect(el.querySelector<HTMLElement>('.details')?.title).toBe('研发部')
  })

  it('工号和部门含 HTML 时按纯文本显示', () => {
    const el = createCardElement(card({ employeeId: '<i>1</i>', department: '<b>x</b>' }), false)
    expect(el.querySelector('.details')?.children).toHaveLength(0)
    expect(el.querySelector('.details')?.textContent).toBe('<i>1</i>')
  })
})

describe('卡片头像', () => {
  it.each(['letter-rich', 'letter'])('%s 首字头像直接绘制，不加载图片', style => {
    const el = createCardElement(card({ name: '张三', avatar: generateAvatarFor('张三', style) }), false)
    const badge = el.querySelector('.card-avatar.is-letter')
    expect(badge?.textContent).toBe('张')
    expect(el.querySelector('img')).toBeNull()
  })

  it('首字是尖括号时按纯文本显示', () => {
    const el = createCardElement(card({ name: '<b>', avatar: generateAvatarFor('<b>') }), false)
    expect(el.querySelector('.is-letter')?.textContent).toBe('<')
    expect(el.querySelector('.is-letter')?.children).toHaveLength(0)
  })

  it('上传照片和图案头像仍是图片', () => {
    for (const avatar of ['data:image/webp;base64,AA', generateAvatarFor('张三', 'fun-emoji')]) {
      expect(createCardElement(card({ avatar }), false).querySelector('img')?.src).toBe(avatar)
    }
  })
})
