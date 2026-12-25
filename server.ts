import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import app, { isDatabaseConfigured } from './server/app.ts';

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isDatabaseConfigured()) {
    console.warn(
      '[InsightForge] DATABASE_URL is not configured. PostgreSQL-backed routes will return HTTP 503 until DATABASE_URL is set. Demo in-memory workspace remains available.'
    );
  }

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req, res) => {
        if (req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'API endpoint not found' });
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`InsightForge server listening on http://localhost:${PORT}`);
  });
}

startServer();
