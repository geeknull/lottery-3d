import { scene, objects } from './3d-core';
import { getSceneData } from './3d-scene-data';
import { CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js';
import type { Card } from '../core/lottery-types';
import { letterAvatarOf } from '../core/avatar';

// 构建单张卡片的 DOM（纯 DOM，不碰 three.js，便于单测）。
// 名字、工号与部门都来自用户名单，必须用 textContent，绝不能用 innerHTML——
// 否则形如 `<img src=x onerror=...>` 的名字（经导入他人配置 JSON 传入）会触发存储型 XSS。
export function createCardElement(card: Card, isPrize: boolean): HTMLDivElement {
  const element = document.createElement('div');
  element.className = 'element';
  element.dataset.cardId = card.id; // 卡片唯一ID
  // 供「经典赛博」主题沿用随机透明度层次，新主题统一走语义渐变底色
  element.style.setProperty('--card-alpha', (Math.random() * 0.45 + 0.28).toFixed(2));
  if (isPrize) {
    element.classList.add('prize');
  }

  const letter = letterAvatarOf(card.avatar);
  if (letter) {
    const badge = document.createElement('div');
    badge.className = 'card-avatar is-letter' + (letter.plain ? ' is-plain' : '');
    badge.setAttribute('aria-hidden', 'true');
    badge.style.background = letter.background;
    badge.textContent = letter.text;
    element.appendChild(badge);
  } else {
    const imgEle = document.createElement('img');
    imgEle.src = card.avatar;
    imgEle.alt = '';
    imgEle.className = 'card-avatar';
    element.appendChild(imgEle);
  }

  const symbol = document.createElement('div');
  symbol.className = 'symbol';
  symbol.textContent = card.name;
  symbol.title = card.name;
  // 兼顾 2~3 字常规姓名、4~5 字复姓/长名与更长英文名，尽量在荣誉卡内单行舒展展示。
  const winnerNameSize = card.name.length > 12 ? 15 : card.name.length > 6 ? 18 : card.name.length >= 5 ? 20 : card.name.length === 4 ? 23 : 27;
  symbol.style.setProperty('--winner-name-size', `${winnerNameSize}px`);
  element.appendChild(symbol);

  // 有工号显示工号，无工号但有部门时显示部门；既无工号也无部门时留空，不再向观众暴露内部 ID（如「张三-2」）。
  const detailText = card.employeeId ?? card.department ?? '';
  const details = document.createElement('div');
  details.className = 'details';
  if (card.employeeId && card.department) {
    details.title = `${card.employeeId} · ${card.department}`;
  } else if (detailText) {
    details.title = detailText;
  }
  details.textContent = detailText; // 纯文本展示，防 XSS
  element.appendChild(details);

  return element;
}

const create3DCard = function() {
  const { cardList, cardListWinAll } = getSceneData();
  // 中奖的卡片要染色
  const cardListWinAllIds = new Set(cardListWinAll.map(_ => _.id));

  for (let i = 0; i < cardList.length; i++) {
    const currentCardData = cardList[i];
    const element = createCardElement(currentCardData, cardListWinAllIds.has(currentCardData.id));

    const objectCSS = new CSS3DObject( element );
    objectCSS.position.x = Math.random() * 4000 - 2000;
    objectCSS.position.y = Math.random() * 4000 - 2000;
    objectCSS.position.z = Math.random() * 4000 - 2000;
    scene.add( objectCSS );

    objects.push( objectCSS );
  }
}

// 作废/恢复中奖后同步卡片墙上的中奖染色
const setCardPrizeMark = function(cardId: string, isPrize: boolean) {
  const element = document.querySelector(`.element[data-card-id="${CSS.escape(cardId)}"]`);
  element?.classList.toggle('prize', isPrize);
}

export { create3DCard, setCardPrizeMark }
