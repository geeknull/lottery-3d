// 为没有头像的用户生成"首字 + 按名字哈希配色"的 SVG 头像（data URI）
// 配色取与卡片墙青色系协调的色板

const COLORS = [
  '#007f7f', '#1e7f5c', '#2c6e91', '#5c5c8a', '#7f5c7f',
  '#8a6d3b', '#5c8a5c', '#3b7f8a', '#7f3b5c', '#4f6d7a',
  '#6b5b95', '#3b8a6d',
];

// 首字头像的画法。卡片墙按它直接用 CSS 绘制，不必为每人加载一张 SVG 图片，
// 上千张独立 SVG 会占用大量内存并拖慢每一帧。
export interface LetterAvatar {
  text: string
  background: string
  plain: boolean // 纯色款用常规字重、稍大的字
}

const letters = new Map<string, LetterAvatar>();

export function rememberLetter(src: string, name: string, background: string, plain = false): string {
  letters.set(src, { text: initialText(name), background, plain });
  return src;
}

// 上传头像和表情等图案头像返回 undefined，仍按图片显示。
export function letterAvatarOf(src: string): LetterAvatar | undefined {
  return letters.get(src);
}

export function hashCode(str: string): number {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash + str.charCodeAt(i)) >>> 0;
  }
  return hash;
}

const XML_ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };

// 取名字的第一个字符，用于放进 SVG 文本。
// 按码点取，emoji 和扩展区汉字不会被截成半个代理对；孤立代理无法 URL 编码，用问号代替。
function initialText(name: string): string {
  return (Array.from(name.trim())[0] ?? '?').replace(/\p{Cs}/gu, '?');
}

export function avatarInitial(name: string): string {
  return initialText(name).replace(/[&<>]/g, char => XML_ENTITIES[char]);
}

export function generateAvatar(name: string): string {
  const char = avatarInitial(name);
  const color = COLORS[hashCode(name) % COLORS.length];
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">` +
    `<rect width="100" height="100" fill="${color}"/>` +
    `<text x="50" y="54" text-anchor="middle" dominant-baseline="central" ` +
    `font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="52" fill="rgba(255,255,255,0.92)">${char}</text>` +
    `</svg>`;
  // btoa 不支持非 ASCII，用 utf8 + encodeURIComponent 形式
  return rememberLetter('data:image/svg+xml;utf8,' + encodeURIComponent(svg), name, color, true);
}
