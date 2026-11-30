import 'dotenv/config';
import express from 'express';
import http from 'http';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import rateLimit from 'express-rate-limit';
import { WebSocketServer, WebSocket } from 'ws';
import {
  answerQuestionWithGemini,
  extractReportWithGemini,
  isGeminiConfigured,
  synthesizeSpeechWithGemini,
  transcribeAudioWithGemini,
} from './server/geminiService.ts';
import { isSupportedLanguage } from './server/languages.ts';
import { attachLiveWebSocketHandler } from './server/liveSession.ts';
import { extractReportLocally } from './server/reportParser.ts';
import {
  detectEmergency,
  generateFallbackReply,
  getEmergencyResponse,
  getMedicalDisclaimer,
  getReuploadChatMessage,
} from './server/safetyAndFallback.ts';
import { buildSampleReport, generateSampleReportPdf } from './server/sampleReport.ts';
import type { ChatMessage, ExtractedReport, LanguageCode } from './src/types/health.ts';

const ALLOWED_REPORT_MIMES = new Set([
  'application/pdf',
  'application/x-pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/heic',
  'image/heif',
  'text/plain',
]);

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/ogg',
  'audio/wav',
  'audio/mpeg',
  'audio/mp3',
  'audio/flac',
  'video/webm',
  'video/mp4',
]);

const reportUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const mimeOk = ALLOWED_REPORT_MIMES.has(file.mimetype) || file.mimetype.startsWith('image/');
    const extOk = ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.heic', '.heif', '.txt'].includes(ext);
    if (mimeOk || extOk) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file format. Please upload a PDF, PNG, JPG, WEBP, or TXT report.'));
    }
  },
});

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const baseMime = (file.mimetype || '').split(';')[0].trim().toLowerCase();
    const mimeOk =
      ALLOWED_AUDIO_MIMES.has(baseMime) ||
      baseMime.startsWith('audio/') ||
      (baseMime === 'application/octet-stream' &&
        ['.webm', '.mp4', '.m4a', '.ogg', '.wav', '.mp3', '.aac'].includes(ext));
    if (mimeOk) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported audio format.'));
    }
  },
});

function resolveLanguage(raw: unknown): LanguageCode {
  if (typeof raw === 'string' && isSupportedLanguage(raw)) {
    return raw;
  }
  return 'hi';
}

function normalizeMimeType(mime: string, fileName: string): string {
  if (mime === 'image/jpg') return 'image/jpeg';
  if (mime === 'application/x-pdf') return 'application/pdf';
  if (mime && mime !== 'application/octet-stream') return mime.split(';')[0].trim();
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.pdf') return 'application/pdf';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.heic') return 'image/heic';
  if (ext === '.heif') return 'image/heif';
  return 'text/plain';
}

function resolveServerPort(): number {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port' && args[i + 1]) {
      const parsed = Number(args[i + 1]);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    } else if (args[i].startsWith('--port=')) {
      const parsed = Number(args[i].slice('--port='.length));
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }

  const envPort = Number(process.env.PORT);
  if (process.env.NODE_ENV === 'production') {
    return Number.isFinite(envPort) && envPort > 0 ? envPort : 3000;
  }

  // In development, Cloud Run / nginx preview proxy often sets PORT=8080 in container env;
  // never collide with nginx on 8080 when running the Express + Vite dev server.
  if (Number.isFinite(envPort) && envPort > 0 && envPort !== 8080) {
    return envPort;
  }
  return 3000;
}

function resolveServerHost(): string {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--host' && args[i + 1]) {
      return args[i + 1];
    } else if (args[i].startsWith('--host=')) {
      return args[i].slice('--host='.length);
    }
  }
  return '0.0.0.0';
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function createServerApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again later.' },
  });

  app.use(['/api/chat', '/api/report/analyze', '/api/transcribe', '/api/tts'], apiLimiter);

  app.get('/api/health', (_req, res) => {
    const aiConfigured = isGeminiConfigured();
    res.json({
      status: 'ok',
      aiConfigured,
      features: {
        visionExtraction: aiConfigured,
        aiChat: aiConfigured,
        serverTts: aiConfigured,
        serverStt: aiConfigured,
        liveVoice: aiConfigured,
      },
    });
  });

  app.get('/api/sample-report/pdf', async (_req, res) => {
    try {
      const pdfBuffer = await generateSampleReportPdf();
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="swasth_vaani_sample_report_fictional.pdf"',
      );
      res.send(pdfBuffer);
    } catch (error) {
      console.error('Sample PDF generation error:', error);
      res.status(500).json({ error: 'Could not generate sample PDF.' });
    }
  });

  app.post('/api/report/sample', (req, res) => {
    const language = resolveLanguage(req.body?.language);
    const aiMode = isGeminiConfigured() ? 'gemini' : 'local-fallback';
    const report = buildSampleReport(language, aiMode);
    res.json({ report });
  });

  app.post('/api/report/analyze', (req, res) => {
    reportUpload.single('file')(req, res, async (uploadErr) => {
      if (uploadErr) {
        const msg = uploadErr instanceof Error ? uploadErr.message : 'File upload failed.';
        res.status(400).json({ error: msg });
        return;
      }

      if (!req.file) {
        res.status(400).json({ error: 'Please select a PDF or image report file to upload.' });
        return;
      }

      const language = resolveLanguage(req.body?.language);
      const safeName = path.basename(req.file.originalname || 'uploaded_report').slice(0, 120);
      const mimeType = normalizeMimeType(req.file.mimetype, safeName);

      if (isGeminiConfigured()) {
        try {
          const report = await withTimeout(
            extractReportWithGemini(req.file.buffer, mimeType, safeName, language),
            35000,
            'Gemini report extraction',
          );
          res.json({ report, notice: null, aiUnavailable: false });
          return;
        } catch (aiErr) {
          console.error('Gemini report extraction failed, falling back to local parser:', aiErr);
          const fallbackReport = await extractReportLocally(
            req.file.buffer,
            mimeType,
            safeName,
            language,
            language === 'hi'
              ? 'AI सेवा से संपर्क नहीं हो पाया, इसलिए स्थानीय रिपोर्ट रीडर का उपयोग किया गया।'
              : 'Optional AI service was unreachable, so local document extraction was used.',
          );
          res.json({
            report: fallbackReport,
            aiUnavailable: true,
            notice:
              language === 'hi'
                ? 'AI सेवा अभी धीमी है या अनुपलब्ध थी, इसलिए स्थानीय रीडर से मान निकाले गए हैं।'
                : 'AI service was slow or unavailable; local extraction fallback was used.',
          });
          return;
        }
      }

      const localReport = await extractReportLocally(req.file.buffer, mimeType, safeName, language);
      res.json({
        report: localReport,
        notice:
          language === 'hi'
            ? 'बेसिक लोकल मोड सक्रिय है (वैकल्पिक AI सेवा कॉन्फ़िगर नहीं है)।'
            : 'Running in local fallback mode (optional AI service is not configured).',
      });
    });
  });

  app.post('/api/chat', async (req, res) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question) {
      res.status(400).json({ error: 'Please ask a question by voice or text.' });
      return;
    }
    if (question.length > 1500) {
      res.status(400).json({ error: 'Question is too long. Please keep it concise.' });
      return;
    }

    const language = resolveLanguage(req.body?.language);
    let report = (req.body?.report as ExtractedReport | null) ?? null;
    if (report) {
      const rawReportJson = JSON.stringify(report);
      if (rawReportJson.length > 250 * 1024) {
        res.status(400).json({ error: 'Report object is too large.' });
        return;
      }
      if (Array.isArray(report.findings)) {
        if (report.findings.length > 60) {
          report = {
            ...report,
            findings: report.findings.slice(0, 60),
          };
        }
        report.findings = report.findings.map((f) => {
          const validStatuses = ['normal', 'low', 'high', 'unknown'];
          const status = validStatuses.includes(f.status) ? f.status : 'unknown';
          return { ...f, status };
        });
      }
    }

    const history = Array.isArray(req.body?.history)
      ? (req.body.history as ChatMessage[]).slice(-10)
      : [];

    if (detectEmergency(question)) {
      res.json({
        answer: getEmergencyResponse(language),
        emergencyAlert: true,
        needsDoctor: true,
        needsReupload: false,
        sourceMode: 'local-fallback',
        disclaimer: getMedicalDisclaimer(language),
      });
      return;
    }

    if (report?.needsReupload) {
      res.json({
        answer: getReuploadChatMessage(language),
        emergencyAlert: false,
        needsDoctor: false,
        needsReupload: true,
        sourceMode: 'local-fallback',
        disclaimer: getMedicalDisclaimer(language),
      });
      return;
    }

    if (isGeminiConfigured()) {
      try {
        const aiReply = await withTimeout(
          answerQuestionWithGemini({ question, report, history, language }),
          20000,
          'Gemini chat',
        );
        if (aiReply.answer) {
          res.json({
            answer: aiReply.answer,
            emergencyAlert: false,
            needsDoctor: aiReply.needsDoctor,
            needsReupload: false,
            sourceMode: 'gemini',
            disclaimer: getMedicalDisclaimer(language),
          });
          return;
        }
      } catch (aiErr) {
        console.error('Gemini chat failed, falling back to local assistant:', aiErr);
      }
    }

    const fallback = generateFallbackReply({ question, report, history, language });
    res.json({
      answer: fallback.answer,
      emergencyAlert: false,
      needsDoctor: fallback.needsDoctor,
      needsReupload: false,
      sourceMode: 'local-fallback',
      disclaimer: getMedicalDisclaimer(language),
    });
  });

  app.post('/api/transcribe', (req, res) => {
    audioUpload.single('audio')(req, res, async (uploadErr) => {
      if (uploadErr) {
        const msg = uploadErr instanceof Error ? uploadErr.message : 'Audio upload failed.';
        res.status(400).json({ error: msg });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'No audio recording provided.' });
        return;
      }
      if (!isGeminiConfigured()) {
        res.status(503).json({
          error:
            'Server audio transcription requires GEMINI_API_KEY. Please use browser speech recognition or type your question.',
        });
        return;
      }

      const language = resolveLanguage(req.body?.language);
      let cleanAudioMime = (req.file.mimetype || 'audio/webm').split(';')[0].trim().toLowerCase();
      if (cleanAudioMime === 'video/webm') cleanAudioMime = 'audio/webm';
      else if (cleanAudioMime === 'video/mp4' || cleanAudioMime === 'audio/x-m4a') cleanAudioMime = 'audio/mp4';
      else if (!cleanAudioMime || cleanAudioMime === 'application/octet-stream') {
        const ext = path.extname(req.file.originalname || '').toLowerCase();
        cleanAudioMime =
          ext === '.mp4' || ext === '.m4a'
            ? 'audio/mp4'
            : ext === '.ogg'
              ? 'audio/ogg'
              : ext === '.wav'
                ? 'audio/wav'
                : 'audio/webm';
      }

      try {
        const transcript = await withTimeout(
          transcribeAudioWithGemini(req.file.buffer, cleanAudioMime, language),
          10000,
          'Audio transcription',
        );
        res.json({ transcript });
      } catch (err) {
        console.error('Transcription error:', err);
        res.status(500).json({
          error: 'Could not transcribe audio. Please speak again or type your question.',
        });
      }
    });
  });

  app.post('/api/tts', async (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const language = resolveLanguage(req.body?.language);
    if (!text) {
      res.status(400).json({ error: 'Text is required for speech output.' });
      return;
    }

    if (!isGeminiConfigured()) {
      res.json({ available: false, audioBase64: null });
      return;
    }

    try {
      const audioBase64 = await synthesizeSpeechWithGemini(text.slice(0, 1000), language);
      res.json({ available: Boolean(audioBase64), audioBase64 });
    } catch (err) {
      console.warn('Server TTS failed, client will use browser speechSynthesis:', err);
      res.json({ available: false, audioBase64: null });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const viteReadyPromise = import('vite').then(({ createServer: createViteServer }) =>
      createViteServer({
        server: { middlewareMode: true, hmr: false },
        appType: 'spa',
      }),
    );

    app.use(async (req, res, next) => {
      try {
        const vite = await viteReadyPromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  return app;
}

const port = resolveServerPort();
const host = resolveServerHost();
const app = createServerApp();
const httpServer = http.createServer(app);
const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });

const ipLiveConnectionCounts = new Map<string, number>();

httpServer.on('upgrade', (request, socket, head) => {
  const requestUrl = request.url || '';
  const pathname = requestUrl.split('?')[0];

  if (pathname !== '/api/live') {
    socket.destroy();
    return;
  }

  const origin = request.headers.origin;
  const host = request.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        socket.destroy();
        return;
      }
    } catch {
      socket.destroy();
      return;
    }
  }

  const clientIp =
    (request.headers['x-forwarded-for'] as string)?.split(',')[0].trim() ||
    request.socket.remoteAddress ||
    'unknown';

  const currentCount = ipLiveConnectionCounts.get(clientIp) || 0;
  if (currentCount >= 2) {
    socket.write('HTTP/1.1 429 Too Many Live Connections\r\n\r\n');
    socket.destroy();
    return;
  }

  wss.handleUpgrade(request, socket, head, (ws) => {
    ipLiveConnectionCounts.set(clientIp, (ipLiveConnectionCounts.get(clientIp) || 0) + 1);

    const cleanupIpCount = () => {
      const count = ipLiveConnectionCounts.get(clientIp) || 1;
      if (count <= 1) {
        ipLiveConnectionCounts.delete(clientIp);
      } else {
        ipLiveConnectionCounts.set(clientIp, count - 1);
      }
    };

    let idleTimer: NodeJS.Timeout | null = null;
    let maxSessionTimer: NodeJS.Timeout | null = null;

    const resetIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        try {
          ws.close(1000, 'Idle timeout');
        } catch {
          // Ignore
        }
      }, 60000);
    };

    maxSessionTimer = setTimeout(() => {
      try {
        ws.close(1000, 'Max session duration reached (5m)');
      } catch {
        // Ignore
      }
    }, 5 * 60 * 1000);

    ws.on('message', () => {
      resetIdleTimer();
    });

    ws.on('close', () => {
      if (idleTimer) clearTimeout(idleTimer);
      if (maxSessionTimer) clearTimeout(maxSessionTimer);
      cleanupIpCount();
    });

    resetIdleTimer();
    wss.emit('connection', ws, request);
  });
});

httpServer.on('error', (err) => {
  console.error('Swasth Vaani server error:', err);
  process.exit(1);
});

httpServer.listen(port, host, () => {
  console.log(`Swasth Vaani server running on http://${host}:${port}`);
});
