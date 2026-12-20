import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { env, twitterSource } from '../src/config.js';
import { collectSourceItems } from '../src/sources.js';

const monitor = { id: 1, keyword: 'AI lab', category: 'general', enabled: true, createdAt: '', updatedAt: '' };
const original = { ...env };

beforeEach(() => {
  env.TWITTERAPI_IO_KEY = 'old';
  env.X_SEARCH_ORIGIN = 'https://search.example';
  env.X_SEARCH_KEY = 'new';
});

afterEach(() => {
  delete env.X_SEARCH_ORIGIN;
  delete env.X_SEARCH_KEY;
  Object.assign(env, original);
  vi.unstubAllGlobals();
});

it('requests one page, preserving the quoted keyword and local limit', async () => {
  const tweets = Array.from({ length: 15 }, (_, i) => ({ id: String(i), text: 'AI lab news' }));
  const mock = vi.fn(async () => Response.json({ tweets, has_next_page: true, next_cursor: 'more' }));
  vi.stubGlobal('fetch', mock);
  const [x] = await collectSourceItems(monitor);
  expect(x.items).toHaveLength(10);
  expect(mock).toHaveBeenCalledWith(
    'https://search.example/twitter/tweet/advanced_search?query=%22AI+lab%22&queryType=Latest',
    expect.objectContaining({ headers: new Headers({ 'X-API-Key': 'new' }), redirect: 'error' }),
  );
  expect(mock.mock.calls).toHaveLength(5);
});

it('does not send the old key to a new origin', async () => {
  env.X_SEARCH_KEY = '';
  const mock = vi.fn(async () => new Response(''));
  vi.stubGlobal('fetch', mock);
  const sources = await collectSourceItems(monitor);
  expect(sources[0].error).toMatch(/credentials/);
  expect(sources).toHaveLength(5);
  expect(mock).toHaveBeenCalledTimes(4);
});

it('keeps the old host when the pair is absent and reports 410 per source', async () => {
  env.X_SEARCH_ORIGIN = env.X_SEARCH_KEY = '';
  expect(twitterSource()?.legacy).toBe(true);
  vi.stubGlobal('fetch', async () => new Response(null, { status: 410 }));
  const [x] = await collectSourceItems(monitor);
  expect(x.error).toContain('410');
});

it('rejects non-HTTPS origins and paths', () => {
  for (const origin of ['http://search.example', 'https://search.example/path']) {
    env.X_SEARCH_ORIGIN = origin;
    expect(twitterSource()).toBeNull();
  }
});
