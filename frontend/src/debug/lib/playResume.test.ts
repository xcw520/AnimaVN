import { describe, expect, it } from 'vitest';
import { bookmarkedChat, findResumeCard } from './playResume';

describe('游戏标题页恢复存档', () => {
  const cards = [{ id: 'a' }, { id: 'b' }, { id: 'state', state_of: 'b' }];
  const chats = [null, 'deleted', 'state', 'b', 'a'].map((card_id) => ({ card_id }));

  it('上次打开的角色优先于最近写入的角色', () => {
    expect(findResumeCard(cards, chats, 'a')).toBe(cards[0]);
  });

  it('首次启动、角色已删除或没有存档时，选最近有效的角色', () => {
    for (const id of [null, 'deleted', 'state', 'empty']) {
      expect(findResumeCard([...cards, { id: 'empty' }], chats, id)).toBe(cards[1]);
    }
  });

  it('没有有效存档时不选卡', () => {
    expect(findResumeCard(cards, chats.slice(0, 3), 'a')).toBeUndefined();
    expect(findResumeCard(cards, [], null)).toBeUndefined();
  });

  it('手动读回的旧存档优先，书签失效后才选最近分支', () => {
    const list = [{ id: 'branch' }, { id: 'main' }];
    expect(bookmarkedChat(list, 'main')).toBe(list[1]);
    expect(bookmarkedChat(list, 'deleted')).toBe(list[0]);
    expect(bookmarkedChat([], 'deleted')).toBeUndefined();
  });
});
