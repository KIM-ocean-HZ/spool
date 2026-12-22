import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { useSearchStore } from '@/stores/searchStore';
import { FindMarks } from './EditorFind';
import { boxTexts } from './PictureEditor';

// P32 任务 7：编辑一块的时候查找，对上的地方画在输入框的字底下。

type State = ReturnType<typeof useSearchStore.getState>;
const render = (box: number, text: string, state: Partial<State>): string => {
  Object.assign(useSearchStore.getInitialState(), { findThreadId: null, activeQuery: '', editor: null, ...state });
  return renderToStaticMarkup(<FindMarks box={box} text={text} />);
};
const marks = (html: string): string[] => html.match(/<mark[^>]*>[^<]*<\/mark>/g) ?? [];

describe('FindMarks', () => {
  it('查找没开着：什么都不画', () => {
    expect(render(0, '截止是周五', { activeQuery: '截止' })).toBe('');
  });

  it('这一格里每一处都画，停着的那一处不一样；字和输入框里的一个不差', () => {
    const at = { box: 1, start: 3, end: 5, found: true };
    const state = {
      findThreadId: 't1',
      activeQuery: '截止 周五',
      editor: { blockId: 'b1', texts: ['', '截止，截止是周五\n'], at },
    };
    const html = render(1, '截止，截止是周五\n', state);
    expect(marks(html).map((m) => [m.replace(/<[^>]+>/g, ''), m.includes('data-here')])).toEqual([
      ['截止', false],
      ['截止', true],
      ['周五', false],
    ]);
    expect(html.replace(/<[^>]+>/g, '')).toBe('截止，截止是周五\n\u200b');
    // 停在另一格上：这一格没有「停着的」。
    expect(render(0, '截止，截止', state)).not.toContain('data-here');
  });
});

describe('boxTexts', () => {
  it('从上往下：图上面的字、图片说明、图下面的字', () => {
    expect(boxTexts('上面\n![海报截止图](spool-image:AAAAAAAAAAAAAAAAAAAAA)\n下面')).toEqual(['上面', '海报截止图', '下面']);
  });
});
