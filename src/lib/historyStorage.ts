import type { ChatMessage, ExtractedReport, LanguageCode, ReportHistoryEntry } from '../types/health.ts';

const HISTORY_STORAGE_KEY = 'swasth_vaani_history_v1';
const MAX_HISTORY_ENTRIES = 15;

function sanitizeMessages(messages: ChatMessage[]): ChatMessage[] {
  return messages.map(({ audioBase64: _audio, ...rest }) => rest);
}

export function loadReportHistory(): ReportHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ReportHistoryEntry =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as ReportHistoryEntry).id === 'string' &&
        Boolean((item as ReportHistoryEntry).report) &&
        Array.isArray((item as ReportHistoryEntry).messages),
    );
  } catch {
    return [];
  }
}

function saveReportHistory(entries: ReportHistoryEntry[]): ReportHistoryEntry[] {
  const trimmed = entries.slice(0, MAX_HISTORY_ENTRIES);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore quota errors cleanly
    }
  }
  return trimmed;
}

export function upsertHistoryEntry(
  current: ReportHistoryEntry[],
  params: {
    id: string;
    language: LanguageCode;
    report: ExtractedReport;
    messages: ChatMessage[];
  },
): ReportHistoryEntry[] {
  const cleanMessages = sanitizeMessages(params.messages);
  const existingIndex = current.findIndex((item) => item.id === params.id);

  const nextEntry: ReportHistoryEntry = {
    id: params.id,
    savedAt: existingIndex >= 0 ? current[existingIndex].savedAt : new Date().toISOString(),
    language: params.language,
    report: params.report,
    messages: cleanMessages,
  };

  const withoutCurrent = current.filter((item) => item.id !== params.id);
  const nextList = [nextEntry, ...withoutCurrent];
  return saveReportHistory(nextList);
}

export function deleteHistoryEntry(
  current: ReportHistoryEntry[],
  id: string,
): ReportHistoryEntry[] {
  const nextList = current.filter((item) => item.id !== id);
  return saveReportHistory(nextList);
}

export function clearReportHistory(): ReportHistoryEntry[] {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  return [];
}
