import express from 'express';
import cors from 'cors';
import { z } from 'zod';
import { env, hasWebPushConfig, twitterSource } from './config.js';
import {
  createMonitor,
  deleteMonitor,
  getMonitor,
  getNotificationCount,
  listHotspots,
  listMonitors,
  listNotifications,
  savePushSubscription,
  updateMonitor,
} from './db.js';
import { verifyEmailTransport } from './notifications.js';
import { scanMonitor } from './pipeline.js';
import type { DashboardResponse, HotspotEvent } from './types.js';

const monitorSchema = z.object({
  keyword: z.string().min(2).max(100),
  category: z.string().min(2).max(50).default('general'),
  enabled: z.boolean().default(true),
});

const pushSubscriptionSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string(),
    auth: z.string(),
  }),
  userAgent: z.string().optional(),
});

export function createApp(onRealtimeEvent?: (event: HotspotEvent) => void) {
  const app = express();

  app.use(cors({ origin: env.APP_URL, credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', async (_req, res) => {
    const emailReady = await verifyEmailTransport().catch(() => false);
    res.json({
      ok: true,
      now: new Date().toISOString(),
      emailReady,
      webPushReady: hasWebPushConfig,
      twitterReady: Boolean(twitterSource()),
      aiReady: Boolean(env.OPENROUTER_API_KEY),
    });
  });

  app.get('/api/dashboard', (_req, res) => {
    const monitors = listMonitors();
    const hotspots = listHotspots(40);
    const stats: DashboardResponse['stats'] = {
      activeMonitors: monitors.filter((monitor) => monitor.enabled).length,
      totalHotspots: hotspots.length,
      notificationsSent: getNotificationCount(),
      sourceCoverage: 5,
    };

    res.json({
      monitors,
      hotspots,
      notifications: listNotifications(12),
      stats,
      sourceHealth: [
        {
          source: 'twitter',
          status: twitterSource() ? 'ready' : 'missing-config',
          detail: twitterSource() ? 'X search configured' : 'Check X search settings',
        },
        {
          source: 'bing',
          status: 'ready',
          detail: 'HTML search scraping enabled',
        },
        {
          source: 'hackernews',
          status: 'ready',
          detail: 'Algolia HTML search enabled',
        },
        {
          source: 'github',
          status: 'ready',
          detail: 'Trending scrape enabled',
        },
        {
          source: 'arxiv',
          status: 'ready',
          detail: 'Atom query enabled',
        },
      ],
    } satisfies DashboardResponse);
  });

  app.get('/api/monitors', (_req, res) => {
    res.json(listMonitors());
  });

  app.post('/api/monitors', (req, res) => {
    const input = monitorSchema.parse(req.body);
    const monitor = createMonitor(input);
    res.status(201).json(monitor);
  });

  app.patch('/api/monitors/:id', (req, res) => {
    const input = monitorSchema.parse(req.body);
    const monitor = updateMonitor(Number(req.params.id), input);
    res.json(monitor);
  });

  app.delete('/api/monitors/:id', (req, res) => {
    deleteMonitor(Number(req.params.id));
    res.status(204).send();
  });

  app.post('/api/monitors/:id/scan', async (req, res) => {
    const monitor = getMonitor(Number(req.params.id));

    if (!monitor) {
      res.status(404).json({ error: 'Monitor not found' });
      return;
    }

    const hotspots = await scanMonitor(monitor);
    hotspots.forEach((hotspot) => onRealtimeEvent?.(hotspot));
    res.json({ hotspots });
  });

  app.get('/api/push/public-key', (_req, res) => {
    res.json({ publicKey: env.VAPID_PUBLIC_KEY ?? null });
  });

  app.post('/api/push/subscribe', (req, res) => {
    const subscription = pushSubscriptionSchema.parse(req.body);
    savePushSubscription({
      endpoint: subscription.endpoint,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
      userAgent: subscription.userAgent,
    });
    res.status(201).json({ ok: true });
  });

  app.use((req, res) => {
    res.status(404).json({ error: 'Not found', path: req.path });
  });

  app.use((error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(500).json({
      error: error.message,
    });
  });

  return app;
}
