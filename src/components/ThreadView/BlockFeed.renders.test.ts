import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// P32 任务 2：在滑槽上拖一下，点亮的那一块一格一格地换。整条时间线要是订阅着「现在亮的是哪一块」，
// 每换一格两百块全部重画一遍（200 块实测：拖动时每帧 36 ms）。亮不亮由每一块自己订阅自己的那一份。
//
// 仓库里没有浏览器环境，所以这一条看源码；真正的重画次数在滑槽的量法里量。
it('BlockFeed 不订阅 activeBlockId', () => {
  const src = readFileSync('src/components/ThreadView/BlockFeed.tsx', 'utf8');
  expect(src).not.toMatch(/useActiveBlockStore\(\s*\(\w+\)\s*=>\s*\w+\.activeBlockId/);
});

describe('那条正则自己', () => {
  // 正则写歪了，上面那条就永远是绿的 —— 拿换掉之前的那一行喂它一次。
  it('认得出原来那种写法', () => {
    expect('const activeBlockId = useActiveBlockStore((s) => s.activeBlockId);').toMatch(
      /useActiveBlockStore\(\s*\(\w+\)\s*=>\s*\w+\.activeBlockId/,
    );
  });
});
