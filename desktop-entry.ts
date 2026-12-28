/**
 * نقطة دخول نسخة EXE / Portable — ملف جديد منفصل تماماً عن كود البرنامج الأصلي.
 * لا يغيّر أي سلوك: يشغّل نفس الـ API + نفس الواجهة، لكن:
 *  - البيانات (data/, uploads/) تُحفظ جنب الـ EXE في فولدر التشغيل (CWD)
 *  - الواجهة من فولدر "app" جنب الـ EXE (أو ./dist — ./public fallback)
 *  - يفتح المتصفح تلقائياً (إلا لو EXE_NO_BROWSER=1)
 *  - PORT من البيئة وإلا 3100، ويربط على 0.0.0.0 للشبكة المحلية
 */
import express from 'express';
import path from 'path';
import fs from 'fs';
import { exec } from 'child_process';
import { app as apiApp } from './server/src/app';

function firstExisting(candidates: string[]): string | null {
  for (const c of candidates) {
    try {
      if (fs.existsSync(c) && fs.statSync(c).isDirectory()) return c;
    } catch (_) {}
  }
  return null;
}

async function startExeServer() {
  const PORT = Number(process.env.PORT || 3100);

  // فولدرات البيانات جنب الـ EXE (حتى في نسخة Portable على فلاشة)
  for (const d of ['data', 'uploads/temp', 'uploads/land_documents']) {
    try { fs.mkdirSync(path.join(process.cwd(), d), { recursive: true }); } catch (_) {}
  }

  const distPath = firstExisting([
    path.join(process.cwd(), 'app'),
    path.join(process.cwd(), 'dist'),
    path.join(process.cwd(), 'public'),
    path.join(__dirname, 'public'),
  ]);

  const mainApp = express();
  mainApp.use(apiApp);

  if (distPath) {
    mainApp.use(express.static(distPath));
    mainApp.get('*', (req: any, res: any, next: any) => {
      if (req.path.startsWith('/api/')) return next();
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) return res.sendFile(indexFile);
      return next();
    });
  } else {
    mainApp.get('/', (_req: any, res: any) =>
      res.status(500).send('static app folder not found (expected ./app/index.html)'));
  }

  mainApp.listen(PORT, '0.0.0.0', () => {
    const url = `http://127.0.0.1:${PORT}`;
    console.log(`Treasury (EXE) running on http://0.0.0.0:${PORT}`);
    console.log(`Local URL: ${url}`);
    if (process.env.EXE_NO_BROWSER !== '1') {
      try { exec(`start "" "${url}"`); } catch (_) {}
    }
  });
}

startExeServer();
