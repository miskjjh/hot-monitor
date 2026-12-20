import * as cheerio from 'cheerio';
import { twitterSource } from './config.js';
import type { MonitorKeyword, SourceItem, SourceName } from './types.js';
import { jsonResponse, nowIso, stripHtml, toErrorMessage } from './utils.js';

interface SourceResult {
  source: SourceName;
  items: SourceItem[];
  error?: string;
}

const userAgent =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export async function collectSourceItems(monitor: MonitorKeyword): Promise<SourceResult[]> {
  const results = await Promise.allSettled([
    collectTwitter(monitor),
    collectBing(monitor),
    collectHackerNews(monitor),
    collectGithubTrending(monitor),
    collectArxiv(monitor),
  ]);

  return results.map((result, index) => {
    const sourceOrder: SourceName[] = ['twitter', 'bing', 'hackernews', 'github', 'arxiv'];
    const source = sourceOrder[index];

    if (result.status === 'fulfilled') {
      return result.value;
    }

    return {
      source,
      items: [],
      error: toErrorMessage(result.reason),
    };
  });
}

async function collectTwitter(monitor: MonitorKeyword): Promise<SourceResult> {
  const source = twitterSource();
  if (!source) {
    return { source: 'twitter', items: [], error: 'Check X search origin and credentials' };
  }

  const url = new URL(source.endpoint);
  url.searchParams.set('query', buildSearchQuery(monitor.keyword));
  if (source.legacy) url.searchParams.set('cursor', '');
  else url.searchParams.set('queryType', 'Latest');

  const headers = new Headers();
  if (source.legacy) headers.set('Authorization', `Bearer ${source.key}`);
  else headers.set('X-API-Key', source.key);
  const response = await fetch(url.toString(), { headers, redirect: 'error' });
  const payload = await jsonResponse<any>(response);
  if (payload?.status === 'error' || (!Array.isArray(payload?.tweets) && !Array.isArray(payload?.data))) {
    throw new Error('Invalid X search response');
  }
  const tweets = Array.isArray(payload.tweets) ? payload.tweets : Array.isArray(payload.data) ? payload.data : [];
  const fetchedAt = nowIso();

  return {
    source: 'twitter',
    items: filterRelevantItems(
      monitor,
      tweets.slice(0, 10).map((tweet: any) => ({
        source: 'twitter',
        sourceItemId: String(tweet.id ?? tweet.tweet_id ?? cryptoRandomId()),
        title: stripHtml(String(tweet.text ?? tweet.full_text ?? monitor.keyword)),
        content: stripHtml(String(tweet.text ?? tweet.full_text ?? '')),
        author: tweet.author?.userName ?? tweet.user_name ?? tweet.author?.name,
        url:
          tweet.url ??
          (tweet.id_str || tweet.id
            ? `https://x.com/${tweet.author?.userName ?? 'i'}/status/${tweet.id_str ?? tweet.id}`
            : 'https://x.com'),
        publishedAt: tweet.created_at ?? tweet.createdAt,
        fetchedAt,
      })),
    ),
  };
}

async function collectBing(monitor: MonitorKeyword): Promise<SourceResult> {
  const query = encodeURIComponent(buildSearchQuery(monitor.keyword));
  const response = await fetch(`https://www.bing.com/search?q=${query}&setlang=en`, {
    headers: {
      'User-Agent': userAgent,
    },
  });
  const html = await response.text();
  const $ = cheerio.load(html);
  const fetchedAt = nowIso();
  const items: SourceItem[] = [];

  $('li.b_algo').slice(0, 8).each((_, element) => {
    const anchor = $(element).find('h2 a').first();
    const title = anchor.text().trim();
    const url = anchor.attr('href');
    const content = $(element).find('.b_caption p').text().trim();

    if (!title || !url) {
      return;
    }

    items.push({
      source: 'bing',
      sourceItemId: url,
      title,
      content,
      url,
      fetchedAt,
    });
  });

  return { source: 'bing', items: filterRelevantItems(monitor, items) };
}

async function collectHackerNews(monitor: MonitorKeyword): Promise<SourceResult> {
  const query = encodeURIComponent(buildSearchQuery(monitor.keyword));
  const response = await fetch(
    `https://hn.algolia.com/?dateRange=pastWeek&page=0&prefix=true&query=${query}&sort=byDate&type=story`,
    {
      headers: {
        'User-Agent': userAgent,
      },
    },
  );
  const html = await response.text();
  const $ = cheerio.load(html);
  const fetchedAt = nowIso();
  const items: SourceItem[] = [];

  $('.Story').slice(0, 8).each((_, element) => {
    const anchor = $(element).find('.Story_title a').first();
    const title = anchor.text().trim();
    const url = anchor.attr('href') ?? 'https://hn.algolia.com';
    const content = $(element).find('.Story_storyText').text().trim() || title;

    if (!title) {
      return;
    }

    items.push({
      source: 'hackernews',
      sourceItemId: url,
      title,
      content,
      url,
      fetchedAt,
    });
  });

  return { source: 'hackernews', items: filterRelevantItems(monitor, items) };
}

async function collectGithubTrending(monitor: MonitorKeyword): Promise<SourceResult> {
  const response = await fetch('https://github.com/trending?since=daily', {
    headers: {
      'User-Agent': userAgent,
    },
  });
  const html = await response.text();
  const $ = cheerio.load(html);
  const fetchedAt = nowIso();
  const keyword = monitor.keyword.toLowerCase();
  const items: SourceItem[] = [];

  $('article.Box-row').each((_, element) => {
    const repo = $(element).find('h2 a').text().replace(/\s+/g, '').trim();
    const description = $(element).find('p').text().trim();
    const text = `${repo} ${description}`.toLowerCase();

    if (!repo || !text.includes(keyword)) {
      return;
    }

    const href = $(element).find('h2 a').attr('href') ?? '';

    items.push({
      source: 'github',
      sourceItemId: repo,
      title: repo,
      content: description,
      url: `https://github.com${href}`,
      fetchedAt,
    });
  });

  return { source: 'github', items: filterRelevantItems(monitor, items).slice(0, 5) };
}

async function collectArxiv(monitor: MonitorKeyword): Promise<SourceResult> {
  const query = encodeURIComponent(buildSearchQuery(monitor.keyword));
  const response = await fetch(
    `https://export.arxiv.org/api/query?search_query=all:${query}&start=0&max_results=5&sortBy=lastUpdatedDate&sortOrder=descending`,
  );
  const xml = await response.text();
  const $ = cheerio.load(xml, { xmlMode: true });
  const fetchedAt = nowIso();
  const items: SourceItem[] = [];

  $('entry').each((_, element) => {
    const title = $(element).find('title').first().text().trim();
    const content = $(element).find('summary').first().text().trim();
    const url = $(element).find('id').first().text().trim();
    const author = $(element).find('author name').first().text().trim();
    const publishedAt = $(element).find('updated').first().text().trim();

    if (!title || !url) {
      return;
    }

    items.push({
      source: 'arxiv',
      sourceItemId: url,
      title,
      content,
      author,
      url,
      publishedAt,
      fetchedAt,
    });
  });

  return { source: 'arxiv', items: filterRelevantItems(monitor, items) };
}

function cryptoRandomId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function buildSearchQuery(keyword: string) {
  const trimmed = keyword.trim();

  if (!trimmed) {
    return keyword;
  }

  if (/[\u4e00-\u9fa5]/.test(trimmed) || /[\s\-_]/.test(trimmed)) {
    return `"${trimmed}"`;
  }

  return trimmed;
}

function filterRelevantItems(monitor: MonitorKeyword, items: SourceItem[]) {
  return items.filter((item) => isRelevantToMonitor(monitor, item));
}

function isRelevantToMonitor(monitor: MonitorKeyword, item: SourceItem) {
  const keyword = normalizeSearchText(monitor.keyword);
  const text = normalizeSearchText(`${item.title} ${item.content} ${item.author ?? ''}`);

  if (!keyword || !text) {
    return false;
  }

  if (containsCjk(keyword)) {
    return text.includes(keyword);
  }

  if (text.includes(keyword)) {
    return true;
  }

  const keywordTokens = keyword.split(' ').filter((token) => token.length >= 2);

  if (keywordTokens.length === 0) {
    return false;
  }

  return keywordTokens.every((token) => hasWholeWord(text, token));
}

function normalizeSearchText(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function containsCjk(value: string) {
  return /[\u4e00-\u9fa5]/.test(value);
}

function hasWholeWord(text: string, token: string) {
  const pattern = new RegExp(`(^| )${escapeRegExp(token)}( |$)`);
  return pattern.test(text);
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
