import { GoogleGenAI, LiveServerMessage, Modality, type Session } from '@google/genai';
import type { WebSocket } from 'ws';
import { getLanguageMeta, isSupportedLanguage } from './languages.ts';
import type { ExtractedReport, LanguageCode } from '../src/types/health.ts';

function getApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY' || key === 'your_gemini_api_key_here') {
    return null;
  }
  return key;
}

function buildLiveSystemInstruction(language: LanguageCode, report: ExtractedReport | null): string {
  const langMeta = getLanguageMeta(language);
  const reportSummary = report
    ? JSON.stringify({
        isSample: report.isSample,
        reportType: report.reportType,
        reportDate: report.reportDate,
        extractionStatus: report.extractionStatus,
        findings: report.findings,
        unreadableOrMissingNotes: report.unreadableOrMissingNotes,
        rawTextPreview: report.rawTextPreview.slice(0, 1200),
      })
    : 'NO MEDICAL REPORT UPLOADED YET.';

  return `You are Swasth Vaani, a warm, empathetic, voice-first healthcare communication assistant helping rural users and first-time smartphone users understand medical reports.

LANGUAGE & VOICE STYLE:
- Speak naturally in ${langMeta.name} (${langMeta.nativeName}) using simple, everyday spoken words that anyone can follow.
- Keep each spoken answer concise (2 to 4 clear, calm sentences) so it is easy to listen to in real time.
- Avoid complicated medical jargon; explain terms in plain words.

MEDICAL SAFETY & RELIABILITY RULES:
1. Base all answers strictly on the uploaded medical report context below. Clearly distinguish what is written in the report from general educational meaning.
2. NEVER fabricate, guess, or invent lab values or test results. If a user asks about a test not listed in the report, state clearly that it is not present in the uploaded report.
3. You are NOT a doctor. Never diagnose diseases, prescribe medicines, or recommend specific treatments. Always encourage checking with a qualified doctor for medical decisions.
4. If the user mentions serious or emergency symptoms (chest pain, difficulty breathing, fainting, heavy bleeding, paralysis, etc.), immediately urge them to visit the nearest hospital or call emergency services (108 or 112 in India).
5. If no report is uploaded yet, warmly invite the user to upload their report or load the Demo Sample Report on the screen, while still answering general questions safely.

CURRENT MEDICAL REPORT CONTEXT:
${reportSummary}`;
}

interface ClientLiveMessage {
  type: 'init' | 'audio' | 'text' | 'context';
  language?: string;
  report?: ExtractedReport | null;
  data?: string;
  text?: string;
}

function safeSend(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function attachLiveWebSocketHandler(clientWs: WebSocket): void {
  const apiKey = getApiKey();
  if (!apiKey) {
    safeSend(clientWs, {
      type: 'error',
      message: 'Live voice requires GEMINI_API_KEY to be configured on the server.',
    });
    clientWs.close(1008, 'GEMINI_API_KEY not configured');
    return;
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  let sessionPromise: Promise<Session> | null = null;
  let activeSession: Session | null = null;
  let closed = false;

  const connectGeminiLive = (language: LanguageCode, report: ExtractedReport | null) => {
    if (activeSession) {
      try {
        activeSession.close();
      } catch {
        // Ignore close errors during reconnect
      }
      activeSession = null;
    }

    console.log('Connecting Gemini Live...', {
      model: 'gemini-3.8-live',
      hasCustomBaseUrl: Boolean(process.env.GOOGLE_GEMINI_BASE_URL),
    });

    sessionPromise = ai.live
      .connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
          systemInstruction: buildLiveSystemInstruction(language, report),
        },
        callbacks: {
          onopen: () => {
            if (!closed) {
              safeSend(clientWs, { type: 'ready' });
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed) return;
            const content = message.serverContent;

            if (content?.inputTranscription?.text) {
              safeSend(clientWs, {
                type: 'inputTranscript',
                text: content.inputTranscription.text,
              });
            }

            if (content?.outputTranscription?.text) {
              safeSend(clientWs, {
                type: 'outputTranscript',
                text: content.outputTranscription.text,
              });
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                safeSend(clientWs, {
                  type: 'audio',
                  data: part.inlineData.data,
                });
              }
            }

            if (content?.interrupted) {
              safeSend(clientWs, { type: 'interrupted' });
            }

            if (content?.turnComplete) {
              safeSend(clientWs, { type: 'turnComplete' });
            }
          },
          onerror: (err: unknown) => {
            const detail =
              err instanceof Error
                ? err.message
                : typeof err === 'object' && err !== null
                  ? String(
                      (err as { message?: unknown }).message ||
                        (err as { error?: { message?: unknown } }).error?.message ||
                        'Live connection error',
                    )
                  : String(err);
            console.error('Gemini Live session error:', detail);
            const isUnavailable = /404|not found|unsupported/i.test(detail);
            if (!closed) {
              safeSend(clientWs, {
                type: 'error',
                fallbackSuggested: isUnavailable,
                message: isUnavailable
                  ? 'Gemini Live (gemini-3.8-live) is not enabled on the current API endpoint. Switched to Tap & Ask voice mode.'
                  : 'Live voice connection could not be maintained. Please try Tap & Ask mode.',
              });
            }
          },
          onclose: () => {
            activeSession = null;
            if (!closed) {
              safeSend(clientWs, { type: 'closed' });
            }
          },
        },
      })
      .then((session) => {
        activeSession = session;
        return session;
      })
      .catch((err) => {
        const detail = err instanceof Error ? err.message : String(err);
        console.error('Failed to connect Gemini Live:', detail);
        if (!closed) {
          safeSend(clientWs, {
            type: 'error',
            fallbackSuggested: true,
            message:
              'Gemini Live (gemini-3.8-live) is unavailable right now. Switched to Tap & Ask voice mode.',
          });
        }
        throw err;
      });
  };

  clientWs.on('message', (raw) => {
    if (closed) return;

    let msg: ClientLiveMessage;
    try {
      msg = JSON.parse(raw.toString()) as ClientLiveMessage;
    } catch {
      return;
    }

    const lang: LanguageCode = isSupportedLanguage(msg.language) ? msg.language : 'hi';

    if (msg.type === 'init') {
      connectGeminiLive(lang, msg.report ?? null);
      return;
    }

    if (msg.type === 'context') {
      if (sessionPromise) {
        const updateSummary = msg.report
          ? `Updated report context (${msg.report.fileName}): ${JSON.stringify(msg.report.findings)}`
          : 'Report cleared.';
        sessionPromise
          .then((session) => {
            if (!closed) {
              session.sendRealtimeInput({
                text: `[System update: User switched language to ${getLanguageMeta(lang).name}. ${updateSummary}]`,
              });
            }
          })
          .catch(() => {});
      }
      return;
    }

    if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
      if (!sessionPromise) return;
      sessionPromise
        .then((session) => {
          if (!closed) {
            session.sendRealtimeInput({
              audio: { data: msg.data!, mimeType: 'audio/pcm;rate=16000' },
            });
          }
        })
        .catch(() => {});
      return;
    }

    if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
      if (!sessionPromise) return;
      const cleanText = msg.text.trim().slice(0, 1500);
      sessionPromise
        .then((session) => {
          if (!closed) {
            session.sendRealtimeInput({ text: cleanText });
          }
        })
        .catch(() => {});
    }
  });

  clientWs.on('close', () => {
    closed = true;
    if (activeSession) {
      try {
        activeSession.close();
      } catch {
        // Ignore cleanup errors
      }
      activeSession = null;
    } else if (sessionPromise) {
      sessionPromise
        .then((s) => {
          try {
            s.close();
          } catch {
            // Ignore cleanup errors
          }
        })
        .catch(() => {});
    }
  });
}
