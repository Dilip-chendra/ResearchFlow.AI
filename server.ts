import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { createServer as createViteServer } from 'vite';
import { apiRouter } from './server/api/routes';
import { demoService } from './server/services/demoService';
import { logger } from './server/utils/logger';

async function startServer() {
  const app = express();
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

  // Vite development middleware or static production serving
  if (process.env.NODE_ENV !== 'production') {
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

  app.listen(PORT, '0.0.0.0', () => {
    logger.info(`ResearchFlow AI server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  logger.error('Fatal server startup error:', err);
  process.exit(1);
});
