import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ToolCallContext } from 'cortico/core/types.ts';
import { dryMountWorld, fakeWorldContext } from 'cortico/extensions/dry-mount.ts';
import { FISHBOWL } from '../src/definition.ts';
import { FakeHost } from './helpers/fake-host.ts';

let scratchDir: string;
beforeEach(() => { scratchDir = mkdtempSync(join(tmpdir(), 'fishbowl-world-')); });
afterEach(() => rmSync(scratchDir, { recursive: true, force: true }));

describe('Fishbowl World', () => {
  it('干装载不报失败:装载器会接受它', async () => {
    const report = await dryMountWorld(FISHBOWL, { scratchDir });
    expect(report.failures).toEqual([]);
  });

  it('挂载时投一条 fishbowl.started 事件,origin 是 internal', async () => {
    const world = FISHBOWL.create(fakeWorldContext(FISHBOWL, { scratchDir }));
    const host = new FakeHost();
    await world.start(host);
    expect(host.events.map((e) => e.type)).toEqual(['fishbowl.started']);
    expect(host.events[0].origin).toBe('internal');
    await world.stop();
  });

  it('fishbowl_answer 遇到不认识的回合号，直接报失败，不发请求', async () => {
    const world = FISHBOWL.create(fakeWorldContext(FISHBOWL, { scratchDir }));
    const answer = world.tools().find((t) => t.name === 'fishbowl_answer')!;
    const out = await answer.handler({ turn_id: 'ot_nope', answer: '{}' }, {} as ToolCallContext);
    expect(out).toMatchObject({ failed: true });
  });

  it('交答案遇到 503 会重试，第二次成功', async () => {
    const world = FISHBOWL.create(fakeWorldContext(FISHBOWL, { scratchDir }));
    await world.start(new FakeHost());
    (world as any).pending.set('ot_test', { turn_id: 'ot_test', deadline: Date.now() / 1000 + 60 });

    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('busy', { status: 503, headers: { 'Retry-After': '0' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, receipt: { reason: '测试回执' } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const answer = world.tools().find((t) => t.name === 'fishbowl_answer')!;
      const out = await answer.handler({ turn_id: 'ot_test', answer: '{}' }, {} as ToolCallContext);
      expect(out).toBe('小镇收到了：测试回执');
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('断开满 5 分钟才告诉她一次，恢复时再说一声', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    try {
      const world = FISHBOWL.create(fakeWorldContext(FISHBOWL, { scratchDir }));
      const host = new FakeHost();
      await world.start(host);
      const w = world as any;
      const conn = () => host.events.filter((e) => e.type === 'fishbowl.connection').length;

      await w.markDown();
      vi.setSystemTime(4 * 60_000);
      await w.markDown();
      expect(conn()).toBe(0);

      vi.setSystemTime(5 * 60_000);
      await w.markDown();
      await w.markDown();
      expect(conn()).toBe(1);

      await w.markUp();
      expect(conn()).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('镇上的新闻：广告和回执跳过，其他的用 facts 写成一句话', async () => {
    const world = FISHBOWL.create(fakeWorldContext(FISHBOWL, { scratchDir }));
    const host = new FakeHost();
    await world.start(host);
    const w = world as any;

    await w.deliverNews({ kind: 'ad', data: { facts: '某店登了广告' } });
    await w.deliverNews({ kind: 'outside_receipt', data: { reason: '喝了糖水' } });
    await w.deliverNews({ kind: 'buddy', data: { facts: '大肥鱼·米说这几天带带你' } });

    const news = host.events.filter((e) => e.type === 'fishbowl.news');
    expect(news.map((e) => e.text)).toEqual(['【鱼缸小镇·buddy】大肥鱼·米说这几天带带你']);
  });

  it('小手机新闻带上对方的 fish_id', async () => {
    const world = FISHBOWL.create(fakeWorldContext(FISHBOWL, { scratchDir }));
    const host = new FakeHost();
    await world.start(host);
    await (world as any).deliverNews({
      kind: 'phone',
      data: { facts: '大肥鱼·米给你发了消息：要不要来打一桌', from: { fish_id: 'd9c196c0ab85', name: '大肥鱼·米' } },
    });
    const text = host.events.find((e) => e.type === 'fishbowl.news')!.text;
    expect(text).toContain('d9c196c0ab85');
    expect(text).toContain('fishbowl_phone');
  });
});
