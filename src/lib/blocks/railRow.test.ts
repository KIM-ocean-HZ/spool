import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Block } from '@/lib/db/blocks';
import { useSettingsStore } from '@/stores/settingsStore';
import { litIndex, railRow } from './railRow';

// P32 任务 3：滑槽目录里的一行，和「现在算哪一块」。
const block = (extra: Partial<Block>): Block =>
  ({
    id: 'b1',
    threadId: 't1',
    kind: 'text',
    content: '正文',
    annotation: null,
    annotationBy: null,
    source: null,
    gist: null,
    seq: 12,
    createdAt: new Date(2026, 10, 26, 15, 4).getTime(),
    ...extra,
  }) as Block;

describe('railRow', () => {
  // 测试里界面语言默认是英文（跟随系统）；这里断言的是中文那一份。
  const before = useSettingsStore.getState().language;
  beforeEach(() => useSettingsStore.setState({ language: 'zh' }));
  afterAll(() => useSettingsStore.setState({ language: before }));

  it('先看你怎么说，再看它是什么，最后看正文', () => {
    expect(railRow(block({ annotation: '对应第二章的毛病', gist: 'G', content: 'C' })).title).toBe('对应第二章的毛病');
    expect(railRow(block({ gist: '九篇文献分三类', content: 'C' })).title).toBe('九篇文献分三类');
    expect(railRow(block({ content: '## 标题\n\n正文' })).title).toBe('标题');
    expect(railRow(block({ content: '![](spool-image:Ab3dEf6hIj9lMn2pQr5tU)' })).title).toBe('图片');
  });

  it('谁写的', () => {
    expect(railRow(block({ source: null })).by).toBe('mine');
    expect(railRow(block({ source: 'Safari' })).by).toBe('capture');
    expect(railRow(block({ source: 'Safari', annotation: '这句是关键' })).by).toBe('mine');
    expect(railRow(block({ source: 'Codex · MCP', annotationBy: 'ai', annotation: 'x' })).by).toBe('ai');
  });

  it('一万字的块不拖慢', () => {
    const { title } = railRow(block({ content: '长'.repeat(10_000) }));
    expect(title.length).toBeLessThanOrEqual(80);
    // 切断了就说切断了：顶上那一行比目录宽，放得下 80 个字，看得见断在哪。
    expect(title.endsWith('…')).toBe(true);
  });

  it('图片写了说明，就用那句说明', () => {
    expect(railRow(block({ content: '\n![第三章那张图](spool-image:Ab3dEf6hIj9lMn2pQr5tU)\n正文' })).title).toBe('第三章那张图');
  });

  it('批注空着不算有批注；几行的只取第一行', () => {
    expect(railRow(block({ annotation: '  \n', content: '正文第一行' })).title).toBe('正文第一行');
    expect(railRow(block({ annotation: '第一句\n第二句' })).title).toBe('第一句');
  });

  it('一个字都没有就是空的，由画的那一头去说', () => {
    expect(railRow(block({ content: '' })).title).toBe('');
  });

  it('编号和日期照抄', () => {
    const row = railRow(block({}));
    expect([row.id, row.seq, row.day]).toEqual(['b1', 12, '11/26']);
  });

  it('「图片」跟着界面语言', () => {
    useSettingsStore.setState({ language: 'en' });
    expect(railRow(block({ content: '![](spool-image:Ab3dEf6hIj9lMn2pQr5tU)' })).title).toBe('image');
  });
});

describe('litIndex', () => {
  it('一屏装得下的项目，点第二块，亮的就是第二块', () => {
    const two = [
      { top: 0, height: 100 },
      { top: 100, height: 100 },
    ];
    expect(litIndex(1, two, 0, 800, 200)).toBe(1);
    expect(litIndex(null, two, 0, 800, 200)).toBe(1); // 内容正中在 100 px，算第二块
    expect(litIndex(0, two, 0, 800, 200)).toBe(0);
  });

  it('没点过就是阅读线上的那块，到头是第一块、到尾是最后一块', () => {
    const spans = Array.from({ length: 50 }, (_, i) => ({ top: i * 100, height: 96 }));
    expect(litIndex(null, spans, 0, 800, 5000)).toBe(0);
    expect(litIndex(null, spans, 2000, 800, 5000)).toBe(24);
    expect(litIndex(null, spans, 4200, 800, 5000)).toBe(49);
  });

  it('一块都没有', () => expect(litIndex(null, [], 0, 800, 0)).toBe(-1));
});
