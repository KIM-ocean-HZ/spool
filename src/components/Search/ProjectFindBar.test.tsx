import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { BlockHit } from '@/lib/search/query';
import { useSettingsStore } from '@/stores/settingsStore';
import ProjectFindBar from './ProjectFindBar';

// P32 任务 7：查找条上写的那个数。

const hits: BlockHit[] = ['b1', 'b2'].map((blockId) => ({
  blockId,
  threadId: 't1',
  field: 'content',
  snippet: [],
  hitOffsets: [0, 5].map((start) => ({ field: 'content', start, end: start + 2 })),
  missingTerms: [],
}));

const render = (over: Partial<Parameters<typeof ProjectFindBar>[0]> = {}, language: 'zh' | 'en' = 'zh'): string => {
  Object.assign(useSettingsStore.getInitialState(), { language });
  const nothing = (): void => {};
  return renderToStaticMarkup(
    <ProjectFindBar
      query="截止"
      hits={hits}
      currentBlockId="b2"
      hitIndex={0}
      editing={null}
      focusTick={1}
      onQueryChange={nothing}
      onPrev={nothing}
      onNext={nothing}
      onPickResult={nothing}
      onSearchAll={nothing}
      onDismiss={nothing}
      {...over}
    />,
  );
};

describe('ProjectFindBar', () => {
  it('在项目里找：本项目第几处，列得出对上的块', () => {
    expect(render()).toContain('本项目第 3 / 4 处');
    expect(render()).toContain('当前项目中匹配的块');
    expect(render({}, 'en')).toContain('this project 3 of 4');
    expect(render({ hits: [] })).toContain('不在当前项目中');
  });

  it('正在编辑一块：数的是这一块，没有「别的块」那张单子', () => {
    const html = render({ editing: { i: 2, n: 5 } });
    expect(html).toContain('这一块第 2 / 5 处');
    expect(html).toContain('在这一块里查找…');
    expect(html).not.toContain('当前项目中匹配的块');
    expect(render({ editing: { i: 2, n: 5 } }, 'en')).toContain('this block 2 of 5');
    expect(render({ editing: { i: 0, n: 0 } })).toContain('不在这一块里');
  });

  it('还没输字：不写数', () => {
    expect(render({ query: ' ', hits: [] })).not.toContain('不在当前项目中');
  });

  // P32-13c：真 disabled 的按钮收不到按下去，拦不住光标跑到页面上去。
  it('一处都没有的时候按钮是灰的，但不是真的 disabled', () => {
    const grey = (html: string): number => html.match(/aria-disabled="true"/g)?.length ?? 0;
    expect(grey(render())).toBe(0);
    expect(grey(render({ hits: [] }))).toBe(2); // ▲▼
    expect(grey(render({ query: '', hits: [] }))).toBe(3); // 加上「匹配的块」
    expect(render({ query: '', hits: [] })).not.toMatch(/\sdisabled[\s=>]/);
  });
});
