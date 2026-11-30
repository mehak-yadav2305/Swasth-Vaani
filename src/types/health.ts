export type LanguageCode =
  | 'hi'
  | 'en'
  | 'mr'
  | 'bn'
  | 'ta'
  | 'te'
  | 'gu'
  | 'kn'
  | 'pa';

export interface LanguageOption {
  code: LanguageCode;
  name: string;
  nativeName: string;
  bcp47: string;
  isPrimary: boolean;
}

export type FindingStatus = 'normal' | 'low' | 'high' | 'unknown';

export interface LabFinding {
  testName: string;
  value: string;
  unit: string;
  referenceRange: string;
  status: FindingStatus;
  simpleNote: string;
}

export type ExtractionStatus = 'complete' | 'partial' | 'unreadable';

export type ImageQuality = 'good' | 'blurry' | 'too_dark' | 'cut_off' | 'not_a_report';

export type AiMode = 'gemini' | 'local-fallback';

export interface ExtractedReport {
  id: string;
  fileName: string;
  isSample: boolean;
  reportType: string;
  reportDate: string;
  labName: string;
  patientLabel: string;
  extractionStatus: ExtractionStatus;
  imageQuality: ImageQuality;
  retakeReason: string;
  needsReupload: boolean;
  aiMode: AiMode;
  findings: LabFinding[];
  rawTextPreview: string;
  unreadableOrMissingNotes: string;
  summaryPlain: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  language: LanguageCode;
  timestamp: string;
  inputMethod?: 'voice' | 'text';
  sourceMode?: AiMode | 'gemini-live';
  isEmergency?: boolean;
  needsDoctor?: boolean;
  audioBase64?: string;
}

export interface ReportHistoryEntry {
  id: string;
  savedAt: string;
  language: LanguageCode;
  report: ExtractedReport;
  messages: ChatMessage[];
}

export interface SystemCapabilities {
  status: string;
  aiConfigured: boolean;
  features: {
    visionExtraction: boolean;
    aiChat: boolean;
    serverTts: boolean;
    serverStt: boolean;
    liveVoice: boolean;
  };
}
