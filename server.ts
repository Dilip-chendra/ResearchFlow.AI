import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { createServer as createViteServer } from 'vite';
import { apiRouter } from './server/api/routes';
import { demoService } from './server/services/demoService';
import { assertProductionStartupPolicy } from './server/policy/productionGuard';
import { createStrictCorsMiddleware } from './server/policy/corsPolicy';
import { db } from './server/db/store';
import { researchService } from './server/services/researchService';
import { logger } from './server/utils/logger';

assertProductionStartupPolicy();

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(createStrictCorsMiddleware());
  const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

  // JSON Body Parser with rawBody preservation for Razorpay webhook HMAC verification
  app.use(express.json({
    limit: '10mb',
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    },
  }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Seed demo data on boot strictly for isolated demo sandbox
  try {
    demoService.seedDemoJob('ws_demo_sandbox');
    logger.info('ResearchFlow AI demo sandbox seeded cleanly.');
  } catch (err) {
    logger.warn('Could not seed default demo job on boot:', err);
  }

  // Lightweight gzip response compression for JSON API payloads (>1KB) when client supports gzip
  app.use('/api', (req, res, next) => {
    const accept = String(req.headers['accept-encoding'] || '');
    if (!accept.includes('gzip') || req.path.includes('/stream')) {
      return next();
    }
    const origJson = res.json.bind(res);
    res.json = ((body: any) => {
      try {
        const serialized = JSON.stringify(body);
        if (Buffer.byteLength(serialized, 'utf8') > 1024 && !res.headersSent) {
          const gz = zlib.gzipSync(serialized, { level: 4 });
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Vary', 'Accept-Encoding');
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          return res.send(gz);
        }
      } catch {
        // Fallback cleanly to uncompressed JSON
      }
      return origJson(body);
    }) as any;
    next();
  });

  // Mount API router
  app.use('/api', apiRouter);

  // Health check endpoint
  app.get(['/api/health', '/health'], (req, res) => {
    res.json({
      status: 'healthy',
      app: 'ResearchFlow AI',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
    });
  });

  // Unmatched API endpoints return explicit JSON 404 rather than falling into SPA/Vite middleware
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Vite development middleware or static production serving (RF_SERVE_STATIC=true allows profiling dist/ locally)
  if (process.env.NODE_ENV !== 'production' && process.env.RF_SERVE_STATIC !== 'true') {
    const vite = await createViteServer({
      configFile: path.resolve(process.cwd(), 'vite.config.ts'),
      server: {
        middlewareMode: true,
        watch: {
          ignored: [
            '**/data/**',
            '**/data/researchflow_db.json',
            '**/*.json',
            '**/docs/**',
            '**/scripts/**',
            '**/dist/**',
            '**/.git/**',
          ],
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    const gzipCache = new Map<string, Buffer>();
    app.get('/assets/*', (req, res, next) => {
      const accept = String(req.headers['accept-encoding'] || '');
      if (!accept.includes('gzip') || (!req.path.endsWith('.js') && !req.path.endsWith('.css'))) {
        return next();
      }
      const rel = req.path.replace(/^\/+/, '');
      const full = path.resolve(distPath, rel);
      if (!full.startsWith(path.resolve(distPath)) || !fs.existsSync(full)) {
        return next();
      }
      let gz = gzipCache.get(full);
      if (!gz) {
        gz = zlib.gzipSync(fs.readFileSync(full), { level: 6 });
        gzipCache.set(full, gz);
      }
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.type(req.path.endsWith('.js') ? 'application/javascript' : 'text/css');
      return res.send(gz);
    });
    app.use('/assets', express.static(path.join(distPath, 'assets'), { maxAge: '365d', immutable: true }));
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Trigger interrupted research job recovery once Neon hydration finishes cleanly
  db.ensureHydrated()
    .then(() => {
      const recovered = researchService.sweepStalledAndTimedOutJobs();
      if (recovered.recoveredCount > 0 || recovered.timedOutCount > 0) {
        logger.info(
          `[BOOT_RECOVERY] Recovered ${recovered.recoveredCount} stalled job(s), timed out ${recovered.timedOutCount} expired job(s).`
        );
      }
    })
    .catch(() => {});

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    logger.info(`ResearchFlow AI server running at http://0.0.0.0:${PORT}`);
  });

  const gracefulShutdown = (signal: string) => {
    logger.info(`[SHUTDOWN] Received ${signal}; closing HTTP server gracefully...`);
    const forceTimer = setTimeout(() => {
      logger.warn('[SHUTDOWN] Graceful drain timeout exceeded; exiting.');
      process.exit(0);
    }, 8000);
    forceTimer.unref();
    httpServer.close(() => {
      clearTimeout(forceTimer);
      logger.info('[SHUTDOWN] HTTP connections drained cleanly.');
      process.exit(0);
    });
  };
  process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.once('SIGINT', () => gracefulShutdown('SIGINT'));
}

startServer().catch((err) => {
  logger.error('Fatal server startup error:', err);
  process.exit(1);
});
