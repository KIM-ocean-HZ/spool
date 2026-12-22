import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildPassage, buildSnippet, type SearchHit } from '@/lib/search/query';
import { useSettingsStore } from '@/stores/settingsStore';
import SearchResultItem from './SearchResultItem';

// P32 任务 8：搜索结果里点中的那条展开整段。

const content = `第一句说到截止。\n第二句。\n第三句，推荐信。\n第四句。\n最后一句。`;
const hitFor = (query: string, missingTerms: string[] = []): SearchHit => ({
  blockId: 'b1',
  threadId: 't1',
  threadTitle: '申请',
  workspaceId: 'w1',
  workspaceTitle: '学习',
  createdAt: 0,
  ...buildSnippet(content, null, query),
  passage: buildPassage(content, null, query),
  hitOffsets: [],
  missingTerms,
  gist: null,
});
const render = (hit: SearchHit, selected: boolean, language: 'zh' | 'en' = 'zh'): string => {
  Object.assign(useSettingsStore.getInitialState(), { language });
  return renderToStaticMarkup(<SearchResultItem hit={hit} selected={selected} onActivate={() => {}} />);
};
const marks = (html: string): string[] => [...html.matchAll(/<mark[^>]*>([^<]*)<\/mark>/g)].map((m) => m[1]!);

describe('SearchResultItem', () => {
  it('选中的那条：整段都在，几个词都标出来；没选中的照旧', () => {
    const hit = hitFor('截止 推荐信');
    expect(render(hit, true)).toContain('最后一句。');
    expect(marks(render(hit, true))).toEqual(['截止', '推荐信']);
    expect(render(hit, false)).not.toContain('最后一句。');
    expect(marks(render(hit, false))).toEqual(['截止']);
  });

  it('只有一部分词的：写上没有找到哪几个，选没选中都写', () => {
    const hit = hitFor('推荐信 截止日期 面试', ['截止日期', '面试']);
    expect(render(hit, false)).toContain('没有找到：截止日期、面试');
    expect(render(hit, true)).toContain('没有找到：截止日期、面试');
    expect(render(hit, false, 'en')).toContain('Not found: 截止日期, 面试');
    expect(render(hitFor('截止'), true)).not.toContain('没有找到');
  });
});
