// 用户自定义抽奖配置的读写、导入导出，以及中奖名单 CSV 导出
import type { Prize, PrizePresentation } from './lottery-types';
import { isRehearsal } from './rehearsal';
import { removeStoredItem } from './storage-remove';
import { formatCsvField, parseCsvRecords, stripBom } from './csv';
import type { CsvRecord } from './csv';

export interface PrizeConfig {
  name: string;
  count: number; // 总数量
  everyTimeGet: number; // 每轮抽取数量
  img?: string; // 奖品图（data URL 或 http URL），可选
  presentation?: PrizePresentation; // 揭晓节奏，缺省 standard
}

export function isPrizePresentation(value: unknown): value is PrizePresentation {
  return value === 'standard' || value === 'ceremonial';
}

// 名单条目：纯名字用字符串，带头像或身份信息用对象（两种形态可混用，便于老配置兼容）
export interface RosterEntry {
  name: string;
  avatar?: string; // 头像（http(s) 或 data:image 链接），可选
  employeeId?: string; // 工号，可选。区分同名的人，参与配置指纹和种子承诺
  department?: string; // 部门，可选。只用于展示和导出，不参与指纹
}

export interface UserLotteryConfig {
  version: 1;
  headerTitle: string;
  prizes: PrizeConfig[];
  roster: (string | RosterEntry)[]; // 抽奖名单（允许重名）
  avatarStyle?: string;          // 生成头像风格 id，缺省 letter-rich（渐变首字）
  avatarAutoDowngrade?: boolean; // 大名单自动降级为轻量头像
}

export const CONFIG_KEY = '___lottery_config___';

// Large rosters need an on-device rehearsal; this threshold is a prompt, not a frame-rate claim.
export const PERF_WARN_ROSTER = 1000;

function isValidConfig(data: unknown): data is UserLotteryConfig {
  if (typeof data !== 'object' || data === null) return false;
  const cfg = data as Record<string, unknown>;
  return (
    cfg.version === 1 &&
    typeof cfg.headerTitle === 'string' &&
    Array.isArray(cfg.prizes) &&
    cfg.prizes.length > 0 &&
    cfg.prizes.every((p: unknown) => {
      const prize = p as Record<string, unknown>;
      return typeof prize === 'object' && prize !== null &&
        typeof prize.name === 'string' && prize.name.length > 0 &&
        typeof prize.count === 'number' && prize.count >= 1 &&
        typeof prize.everyTimeGet === 'number' && prize.everyTimeGet >= 1 &&
        (prize.img === undefined || typeof prize.img === 'string') &&
        (prize.presentation === undefined || isPrizePresentation(prize.presentation));
    }) &&
    (cfg.avatarStyle === undefined || typeof cfg.avatarStyle === 'string') &&
    (cfg.avatarAutoDowngrade === undefined || typeof cfg.avatarAutoDowngrade === 'boolean') &&
    Array.isArray(cfg.roster) &&
    cfg.roster.length > 0 &&
    cfg.roster.every((entry: unknown) => {
      if (typeof entry === 'string') return entry.length > 0;
      const e = entry as Record<string, unknown>;
      return typeof e === 'object' && e !== null &&
        typeof e.name === 'string' && e.name.length > 0 &&
        (e.avatar === undefined || typeof e.avatar === 'string') &&
        (e.employeeId === undefined || typeof e.employeeId === 'string') &&
        (e.department === undefined || typeof e.department === 'string');
    })
  );
}

// 解析配置 JSON 文本（导入文件和 localStorage 共用）
export function parseConfigJson(text: string): UserLotteryConfig | null {
  try {
    const data = JSON.parse(text);
    return isValidConfig(data) ? data : null;
  } catch {
    return null;
  }
}

export function loadUserConfig(): UserLotteryConfig | null {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    return raw ? parseConfigJson(raw) : null;
  } catch {
    // 站点存储被禁用时，读取属性本身也可能抛错，按默认配置启动。
    return null;
  }
}

// 返回 false 表示写入失败（多为 localStorage 配额超限或隐私模式禁用），
// 由调用方提示用户，避免配置被静默丢弃。
export function saveUserConfig(cfg: UserLotteryConfig): boolean {
  if (isRehearsal()) return false;
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg));
    return true;
  } catch {
    return false;
  }
}

export function clearUserConfig(): boolean {
  return !isRehearsal() && removeStoredItem(CONFIG_KEY);
}

// 第二列形如 http(s)://、data:image/ 或 idb: 才认作头像，避免误吞 Excel 粘贴的部门列
const AVATAR_PATTERN = /^(https?:\/\/|data:image\/|idb:)/;

// 解码导入的文本文件。Excel 按系统编码保存 CSV，不能假定是 UTF-8：
// 先看 BOM，再严格按 UTF-8 解码，失败时按 GB18030（GBK 的超集）解码。
export function decodeTextFile(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('gb18030').decode(bytes);
  }
}

// 名单列分隔符：半角逗号、制表符（Excel 复制）、全角逗号
const SEPARATOR = /[,\t，]/;

// 旧格式：一行一个人，「名字」或「名字,头像链接」；第二列不是链接时按 Excel 多列粘贴处理（只取第一列名字）。
// 没有身份表头的名单一律走这里，结果必须和加身份列之前完全相同。
function parseLegacyRoster(text: string): RosterEntry[] {
  return text
    .split(/\r?\n/)
    .map((line): RosterEntry => {
      // 只切第一个分隔符：data URL 头像本身含逗号，不能按列全切
      const sep = line.search(SEPARATOR);
      if (sep === -1) {
        return { name: line.trim() };
      }
      const name = line.slice(0, sep).trim();
      const rest = line.slice(sep + 1).trim();
      return AVATAR_PATTERN.test(rest) ? { name, avatar: rest } : { name };
    })
    .filter(entry => entry.name.length > 0);
}

export type RosterColumn = 'name' | 'employeeId' | 'department' | 'avatar';

// 名单表格列名别名（英文按小写、空格和连字符按下划线比较）。粘贴名单、导入名单文件、活动文件夹导入共用；
// 独立分发的 lottery-pack.mjs 也需识别此表内的所有列名。
export const ROSTER_COLUMN_ALIASES: Readonly<Record<string, RosterColumn>> = {
  姓名: 'name',
  名字: 'name',
  员工姓名: 'name',
  成员姓名: 'name',
  用户名: 'name',
  真实姓名: 'name',
  name: 'name',
  full_name: 'name',
  fullname: 'name',
  username: 'name',
  工号: 'employeeId',
  编号: 'employeeId',
  员工工号: 'employeeId',
  员工编号: 'employeeId',
  成员编号: 'employeeId',
  学号: 'employeeId',
  employee_id: 'employeeId',
  employeeid: 'employeeId',
  emp_id: 'employeeId',
  empid: 'employeeId',
  staff_id: 'employeeId',
  job_number: 'employeeId',
  id: 'employeeId',
  部门: 'department',
  所属部门: 'department',
  部门名称: 'department',
  组织: 'department',
  团队: 'department',
  department: 'department',
  dept: 'department',
  team: 'department',
  org: 'department',
  头像: 'avatar',
  头像链接: 'avatar',
  照片: 'avatar',
  avatar: 'avatar',
  avatar_url: 'avatar',
  photo: 'avatar',
  image: 'avatar',
};

export function normalizeRosterHeaderKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

// 只查表自身的键，避免 constructor、toString 这类原型属性被当成列名
export function rosterColumnOf(raw: string): RosterColumn | null {
  const key = normalizeRosterHeaderKey(raw);
  return Object.hasOwn(ROSTER_COLUMN_ALIASES, key) ? ROSTER_COLUMN_ALIASES[key] : null;
}

// 首个非空行第一格是姓名类列名、后面至少一格是认识的其他列时，返回各列含义；否则返回 null。
function detectHeader(records: CsvRecord[]): { index: number; columns: (RosterColumn | null)[] } | null {
  const index = records.findIndex(record => record.cells.some(cell => cell.value.trim().length > 0));
  if (index === -1) return null;
  const columns = records[index].cells.map(cell => rosterColumnOf(cell.value));
  if (columns[0] !== 'name') return null;
  const resolved = columns.map((column, i) => i > 0 && column === 'name' ? null : column);
  return resolved.slice(1).some(Boolean) ? { index, columns: resolved } : null;
}

// 表头模式：支持 RFC 4180 带双引号的 CSV 单元格，列按表头对应，不认识的列忽略。
// 未加引号的头像列放最后时取到行尾，兼容含逗号的 data URL。
function parseHeaderRoster(
  cleanText: string,
  records: CsvRecord[],
  header: { index: number; columns: (RosterColumn | null)[] },
): RosterEntry[] {
  const { columns } = header;
  const lastColumn = columns.length - 1;
  const entries: RosterEntry[] = [];
  for (const record of records.slice(header.index + 1)) {
    const entry: RosterEntry = { name: '' };
    columns.forEach((column, i) => {
      const cell = record.cells[i];
      if (!column || !cell) return;
      const rawValue = (column === 'avatar' && i === lastColumn && !cell.quoted)
        ? cleanText.slice(cell.start, record.end)
        : cell.value;
      const value = rawValue.trim();
      if (!value) return;
      if (column === 'name') entry.name = value;
      else if (column === 'avatar') { if (AVATAR_PATTERN.test(value)) entry.avatar = value; }
      else entry[column] = value;
    });
    if (entry.name) entries.push(entry);
  }
  return entries;
}

// 解析文本框中的名单。首行是身份表头（如「姓名,工号,部门」）时按列解析，否则按旧格式解析。
export function parseRosterEntries(text: string): RosterEntry[] {
  const cleanText = stripBom(text);
  const records = parseCsvRecords(cleanText);
  const header = detectHeader(records);
  return header ? parseHeaderRoster(cleanText, records, header) : parseLegacyRoster(text);
}

// 表格头像列：活动文件夹导入还允许本地文件名，所以这里不区分大小写，并把非链接值交给调用方处理
const TABLE_AVATAR_PATTERN = /^(https?:\/\/|data:image\/|idb:)/i;

export interface RosterTableRow {
  entry: RosterEntry;
  avatarRef?: string; // 头像列里不是链接的原始值（活动文件夹导入按本地文件名匹配）
}

// 表格名单（导入文件）：首行含姓名类列名，且至少两格有内容（如「序号,姓名」「工号,员工姓名」「姓名,手机号」），
// 或整张表只有一列「姓名」且下面有数据时，按表头解析；姓名列可在任意位置，未识别的列忽略。否则返回 null。
export function parseRosterTable(rows: string[][]): RosterTableRow[] | null {
  if (rows.length === 0) return null;
  const header = rows[0];
  const columns = header.map(rosterColumnOf);
  const nameIdx = columns.indexOf('name');
  const filledHeaderCells = header.filter(cell => cell.trim().length > 0).length;
  const singleNameHeader = header.length === 1 && rows.length > 1;
  if (nameIdx === -1 || (filledHeaderCells < 2 && !singleNameHeader)) return null;
  const empIdx = columns.indexOf('employeeId');
  const deptIdx = columns.indexOf('department');
  const avatarIdx = columns.indexOf('avatar');
  const result: RosterTableRow[] = [];
  for (const row of rows.slice(1)) {
    const name = (row[nameIdx] ?? '').trim();
    if (!name) continue;
    const entry: RosterEntry = { name };
    const employeeId = empIdx >= 0 ? (row[empIdx] ?? '').trim() : '';
    const department = deptIdx >= 0 ? (row[deptIdx] ?? '').trim() : '';
    const avatarRaw = avatarIdx >= 0 ? (row[avatarIdx] ?? '').trim() : '';
    if (employeeId) entry.employeeId = employeeId;
    if (department) entry.department = department;
    const item: RosterTableRow = { entry };
    if (TABLE_AVATAR_PATTERN.test(avatarRaw)) entry.avatar = avatarRaw;
    else if (avatarRaw) item.avatarRef = avatarRaw;
    result.push(item);
  }
  return result;
}

// 配置面板「从文件导入名单」：先按粘贴规则识别身份表头（保留头像列 data URL 取整段等行为）；
// 不满足时按表格规则识别导出表头；都不是才按旧格式。粘贴进文本框的名单仍只用 parseRosterEntries。
export function parseRosterFileText(text: string): RosterEntry[] {
  const cleanText = stripBom(text);
  const records = parseCsvRecords(cleanText);
  const header = detectHeader(records);
  if (header) return parseHeaderRoster(cleanText, records, header);
  const rows = records
    .map(record => record.cells.map(cell => cell.value))
    .filter(row => row.some(cell => cell.trim()));
  const table = parseRosterTable(rows);
  return table ? table.map(row => row.entry) : parseLegacyRoster(text);
}

export interface RosterTextHints {
  headerMode: boolean; // 按身份表头解析
  ignoredColumns: boolean; // 没有表头、但有行带了头像以外的附加列（会被忽略）
  duplicateEmployeeIds: { id: string; count: number }[]; // 重复的工号，按首次出现顺序
}

// 配置面板用的提示：多列无表头、重复工号。只读文本，不改变解析结果。
export function rosterTextHints(text: string): RosterTextHints {
  const cleanText = stripBom(text);
  const records = parseCsvRecords(cleanText);
  const header = detectHeader(records);
  const lines = text.split(/\r?\n/);
  const ignoredColumns = !header && lines.some(line => {
    const sep = line.search(SEPARATOR);
    if (sep === -1 || !line.slice(0, sep).trim()) return false;
    const rest = line.slice(sep + 1).trim();
    return rest.length > 0 && !AVATAR_PATTERN.test(rest);
  });
  const counts = new Map<string, number>();
  if (header) {
    for (const entry of parseHeaderRoster(cleanText, records, header)) {
      if (entry.employeeId) counts.set(entry.employeeId, (counts.get(entry.employeeId) ?? 0) + 1);
    }
  }
  const duplicateEmployeeIds = [...counts].filter(([, count]) => count > 1).map(([id, count]) => ({ id, count }));
  return { headerMode: Boolean(header), ignoredColumns, duplicateEmployeeIds };
}

// 仅取名字列表（计数、构建指纹用）
export function parseRosterText(text: string): string[] {
  return parseRosterEntries(text).map(entry => entry.name);
}

// 把字符串/对象混合的名单统一成对象形态
export function normalizeRoster(roster: (string | RosterEntry)[]): RosterEntry[] {
  return roster.map(entry => (typeof entry === 'string' ? { name: entry } : entry));
}

// 名单里是否有人带工号或部门
export function hasRosterIdentity(roster: (string | RosterEntry)[]): boolean {
  return normalizeRoster(roster).some(entry => Boolean(entry.employeeId || entry.department));
}

// 名单条目序列化回文本行（配置面板编辑用）。没有身份信息时保持旧格式；
// 有时输出「姓名,工号,部门[,头像]」表头，头像放最后（data URL 含逗号）。
export function rosterEntriesToText(roster: (string | RosterEntry)[]): string {
  const entries = normalizeRoster(roster);
  if (!hasRosterIdentity(entries)) {
    return entries
      .map(entry => (entry.avatar ? `${entry.name},${entry.avatar}` : entry.name))
      .join('\n');
  }
  const withAvatar = entries.some(entry => entry.avatar);
  const header = withAvatar ? '姓名,工号,部门,头像' : '姓名,工号,部门';
  const rows = entries.map(entry => {
    const cells = [
      formatCsvField(entry.name),
      formatCsvField(entry.employeeId ?? ''),
      formatCsvField(entry.department ?? ''),
    ];
    if (withAvatar) {
      const avatar = entry.avatar ?? '';
      cells.push(/["\r\n]/.test(avatar) ? formatCsvField(avatar) : avatar);
    }
    return cells.join(',');
  });
  return [header, ...rows].join('\n');
}

// 配置指纹：用于校验 localStorage 里的抽奖进度是否属于当前配置。
// 奖品图、头像、部门、揭晓节奏是纯展示字段，不参与指纹（修改它们不应清空抽奖进度）。
// 工号用来区分同名的人：名单里至少有一个工号时才追加 rosterEmployeeIds（与名单同序，缺省为空串），
// 没有工号时哈希输入与加身份列之前逐字符相同，旧存档照常恢复。
export function configHash(headerTitle: string, prizes: PrizeConfig[], roster: (string | RosterEntry)[]): string {
  const prizeKeys = prizes.map(({ name, count, everyTimeGet }) => ({ name, count, everyTimeGet }));
  const entries = normalizeRoster(roster);
  const rosterNames = entries.map(entry => entry.name);
  const rosterEmployeeIds = entries.map(entry => entry.employeeId ?? '');
  const str = rosterEmployeeIds.some(Boolean)
    ? JSON.stringify({ headerTitle, prizes: prizeKeys, rosterNames, rosterEmployeeIds })
    : JSON.stringify({ headerTitle, prizes: prizeKeys, rosterNames });
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash + str.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16);
}

function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportConfigFile(cfg: UserLotteryConfig): void {
  downloadFile('抽奖配置.json', JSON.stringify(cfg, null, 2), 'application/json');
}

// 导出无法恢复的旧进度备份，交给技术人员排查或手工找回结果。
export function exportRejectedProgress(backup: string): void {
  downloadFile('未恢复的抽奖进度.json', backup, 'application/json');
}

// CSV 单元格转义：
// 1) = + - @ 开头会被 Excel/WPS 当公式执行（CSV 注入 CWE-1236），前置单引号中和；
// 2) 含逗号/引号/换行时按 RFC 4180 用双引号包裹、内部引号翻倍，避免撑破列。
export function escapeCsvCell(value: string): string {
  const guarded = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

// 中奖名单 CSV 文本（纯函数，便于测试）；带 BOM，Excel 打开中文不乱码。
// roster 是当前名单：有人带工号或部门时追加「工号,部门」两列，否则与以前逐字节相同。
export function buildWinnersCsv(prizeList: Prize[], roster: readonly RosterEntry[] = []): string {
  const withIdentity = hasRosterIdentity([...roster]);
  const rows: string[] = [withIdentity ? '奖项,姓名,工号,部门' : '奖项,姓名'];
  prizeList.forEach(prize => {
    prize.cardListWin.forEach(card => {
      const cells = [prize.name, card.name];
      if (withIdentity) cells.push(card.employeeId ?? '', card.department ?? '');
      rows.push(cells.map(escapeCsvCell).join(','));
    });
  });
  return '\uFEFF' + rows.join('\n');
}

export function exportWinnersCsv(prizeList: Prize[], roster: readonly RosterEntry[] = []): void {
  downloadFile('中奖名单.csv', buildWinnersCsv(prizeList, roster), 'text/csv;charset=utf-8');
}
