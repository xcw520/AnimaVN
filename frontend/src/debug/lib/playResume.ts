import type { ChatSummary, StoredCard } from './api';

const KEY = 'debug.lastPlayedCardId';

export function lastPlayedCard(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function rememberPlayedCard(id: string): void {
  try {
    window.localStorage.setItem(KEY, id);
  } catch {
    // 禁用本地存储时仍可按服务器返回的更新时间恢复。
  }
}

// listChats(null) 已按更新时间倒序。忽略已删除角色、孤儿对话和不单独选取的状态卡。
export function findResumeCard<T extends Pick<StoredCard, 'id' | 'state_of'>>(
  cards: readonly T[],
  chats: readonly Pick<ChatSummary, 'card_id'>[],
  remembered: string | null,
): T | undefined {
  const available = new Map(cards.filter((c) => !c.state_of).map((c) => [c.id, c]));
  let latest: T | undefined;
  for (const chat of chats) {
    const card = chat.card_id && available.get(chat.card_id);
    if (!card) continue;
    if (card.id === remembered) return card;
    latest ??= card;
  }
  return latest;
}

export function bookmarkedChat<T extends Pick<ChatSummary, 'id'>>(
  list: readonly T[],
  bookmark: string | null,
): T | undefined {
  return list.find((chat) => chat.id === bookmark) ?? list[0];
}
