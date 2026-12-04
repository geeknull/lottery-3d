import { describe, it, expect } from 'vitest'
import { formatCsvField, parseCsvRecords, parseCsvTable } from './csv'

describe('csv 解析与格式化', () => {
  it('解析带双引号的逗号单元格与翻倍引号转义', () => {
    const csv = '姓名,工号,部门\n张伟,A001,"研发部,平台组"\n李娜,A002,"产品""核心""组"'
    expect(parseCsvTable(csv)).toEqual([
      ['姓名', '工号', '部门'],
      ['张伟', 'A001', '研发部,平台组'],
      ['李娜', 'A002', '产品"核心"组'],
    ])
  })

  it('支持引号内换行与 BOM', () => {
    const csv = '\uFEFF名称,备注\n特等奖,"第一行\n第二行"'
    expect(parseCsvTable(csv)).toEqual([
      ['名称', '备注'],
      ['特等奖', '第一行\n第二行'],
    ])
  })

  it('支持制表符与全角逗号并保留行尾空列', () => {
    const records = parseCsvRecords('张三\tA1\t\n李四，B2，')
    expect(records.map(r => r.cells.map(c => c.value))).toEqual([
      ['张三', 'A1', ''],
      ['李四', 'B2', ''],
    ])
  })

  it('formatCsvField 仅对含特殊字符的单元格加引号', () => {
    expect(formatCsvField('研发部')).toBe('研发部')
    expect(formatCsvField('研发部,一组')).toBe('"研发部,一组"')
    expect(formatCsvField('A"B')).toBe('"A""B"')
  })
})
