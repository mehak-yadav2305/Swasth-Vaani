import type { ChatMessage, ExtractedReport, LabFinding, LanguageCode } from '../src/types/health.ts';

const EMERGENCY_PATTERNS = [
  /chest\s*pain/i,
  /difficulty\s*breath/i,
  /shortness\s*of\s*breath/i,
  /can'?t\s*breathe/i,
  /unconscious/i,
  /fainting|fainted/i,
  /heavy\s*bleeding|severe\s*bleeding/i,
  /seizure|convulsion/i,
  /suicid|kill\s*myself|end\s*my\s*life/i,
  /paralysis|stroke/i,
  /heart\s*attack/i,
  /सीने\s*में\s*दर्द/,
  /सांस\s*लेने\s*में\s*(?:दिक्कत|तकलीफ|कठिनाई|परेशानी)/,
  /साँस\s*नहीं/,
  /बेहोश/,
  /बहुत\s*(?:ज्यादा|अधिक)\s*खून/,
  /दौरा\s*पड़/,
  /लकवा/,
  /seene\s*mein\s*dard/i,
  /saans\s*lene\s*mein/i,
  /behosh/i,
  /khoon\s*beh/i,
];

export function detectEmergency(text: string): boolean {
  return EMERGENCY_PATTERNS.some((rx) => rx.test(text));
}

export function getEmergencyResponse(language: LanguageCode): string {
  if (language === 'hi') {
    return 'यह गंभीर लक्षण हो सकते हैं। कृपया देरी न करें — तुरंत नजदीकी अस्पताल जाएं या भारत में 108 / 112 इमरजेंसी नंबर पर कॉल करें। स्वास्थ वाणी एक जानकारी सहायक है और आपातकालीन चिकित्सा या डॉक्टर की जगह नहीं ले सकता।';
  }
  return 'These may be signs of a medical emergency. Please do not wait — visit the nearest hospital emergency department immediately or call emergency services (108 / 112 in India, or your local emergency number). Swasth Vaani is an informational assistant and cannot provide emergency care.';
}

export function getMedicalDisclaimer(language: LanguageCode): string {
  if (language === 'hi') {
    return 'यह जानकारी केवल सरल समझ के लिए है। यह डॉक्टर की सलाह या जांच का विकल्प नहीं है।';
  }
  return 'This explanation is for educational understanding only and does not replace a qualified doctor.';
}

function findMentionedFinding(
  question: string,
  findings: LabFinding[],
  history: ChatMessage[],
): LabFinding | undefined {
  const q = question.toLowerCase();

  const matchers: Array<{ testMatch: RegExp; queryMatch: RegExp }> = [
    { testMatch: /ha?emoglobin|hb/i, queryMatch: /ha?emoglobin|\bhb\b|हीमोग्लोबिन|खून/i },
    { testMatch: /wbc|white\s*blood/i, queryMatch: /wbc|tlc|white\s*blood|सफेद\s*रक्त/i },
    { testMatch: /rbc|red\s*blood/i, queryMatch: /rbc|red\s*blood|लाल\s*रक्त/i },
    { testMatch: /platelet/i, queryMatch: /platelet|प्लेटलेट/i },
    { testMatch: /sugar|glucose|fbs|rbs|ppbs/i, queryMatch: /sugar|glucose|fbs|शुगर|मधुमेह|डायबिटीज/i },
    { testMatch: /hba1c/i, queryMatch: /hba1c/i },
    { testMatch: /cholesterol/i, queryMatch: /cholesterol|कोलेस्ट्रॉल/i },
    { testMatch: /creatinine/i, queryMatch: /creatinine|क्रिएटिनिन|किडनी/i },
    { testMatch: /tsh|thyroid/i, queryMatch: /tsh|thyroid|थायरॉयड/i },
  ];

  for (const m of matchers) {
    if (m.queryMatch.test(q)) {
      const hit = findings.find((f) => m.testMatch.test(f.testName));
      if (hit) return hit;
    }
  }

  // Check if user asks a follow-up ("iska simple meaning kya hai", "is it serious") referencing the previous message
  const isFollowUp =
    /iska|is\s*ka|this|that|meaning|matlab|serious|normal|kya\s*kar|what\s*does\s*it\s*mean|explain\s*more/i.test(
      q,
    );
  if (isFollowUp && history.length > 0) {
    for (let i = history.length - 1; i >= 0; i--) {
      const prev = history[i].text.toLowerCase();
      for (const m of matchers) {
        if (m.queryMatch.test(prev) || m.testMatch.test(prev)) {
          const hit = findings.find((f) => m.testMatch.test(f.testName));
          if (hit) return hit;
        }
      }
    }
  }

  return undefined;
}

function mentionsMissingSpecificTest(question: string, findings: LabFinding[]): string | null {
  const testsToCheck: Array<{ labelEn: string; labelHi: string; queryRx: RegExp; findingRx: RegExp }> = [
    {
      labelEn: 'Haemoglobin (Hb)',
      labelHi: 'हीमोग्लोबिन (Hb)',
      queryRx: /ha?emoglobin|\bhb\b|हीमोग्लोबिन/i,
      findingRx: /ha?emoglobin|\bhb\b/i,
    },
    {
      labelEn: 'Cholesterol',
      labelHi: 'कोलेस्ट्रॉल',
      queryRx: /cholesterol|कोलेस्ट्रॉल/i,
      findingRx: /cholesterol/i,
    },
    {
      labelEn: 'Thyroid (TSH)',
      labelHi: 'थायरॉयड (TSH)',
      queryRx: /thyroid|\btsh\b|थायरॉयड/i,
      findingRx: /tsh|thyroid/i,
    },
    {
      labelEn: 'Vitamin D',
      labelHi: 'विटामिन डी',
      queryRx: /vitamin\s*d|विटामिन\s*डी/i,
      findingRx: /vitamin\s*d/i,
    },
    {
      labelEn: 'Vitamin B12',
      labelHi: 'विटामिन बी12',
      queryRx: /b12|b\s*12|विटामिन\s*बी/i,
      findingRx: /b12/i,
    },
    {
      labelEn: 'Creatinine / Kidney',
      labelHi: 'क्रिएटिनिन / किडनी',
      queryRx: /creatinine|kidney|क्रिएटिनिन|किडनी/i,
      findingRx: /creatinine/i,
    },
    {
      labelEn: 'Blood Sugar / Glucose',
      labelHi: 'ब्लड शुगर',
      queryRx: /sugar|glucose|शुगर/i,
      findingRx: /sugar|glucose|hba1c/i,
    },
  ];

  for (const t of testsToCheck) {
    if (t.queryRx.test(question) && !findings.some((f) => t.findingRx.test(f.testName))) {
      return `${t.labelEn}|${t.labelHi}`;
    }
  }
  return null;
}

export function getReuploadChatMessage(language: LanguageCode): string {
  if (language === 'hi') {
    return 'फ़ोटो साफ़ नहीं है, कृपया अच्छी रोशनी में रिपोर्ट की साफ़ फ़ोटो दोबारा अपलोड करें। जब तक रिपोर्ट साफ़ नहीं पढ़ी जाती, मैं किसी जांच मान की पुष्टि नहीं कर सकता।';
  }
  return 'The uploaded report photo is not clear enough to read reliably. Please upload a clearer photo in good light so I can explain your values accurately.';
}

export interface FallbackReplyResult {
  answer: string;
  needsDoctor: boolean;
}

export function generateFallbackReply(params: {
  question: string;
  report: ExtractedReport | null;
  history: ChatMessage[];
  language: LanguageCode;
}): FallbackReplyResult {
  const { question, report, history, language } = params;
  const isHindi = language === 'hi';
  const q = question.toLowerCase();

  if (!report) {
    return {
      answer: isHindi
        ? 'कृपया पहले अपनी मेडिकल रिपोर्ट (PDF या फोटो) अपलोड करें, या टेस्ट करने के लिए "सैंपल रिपोर्ट लोड करें" बटन दबाएं। इसके बाद आप अपनी रिपोर्ट के बारे में कोई भी सवाल पूछ सकते हैं।'
        : 'Please upload your medical report (PDF or image) first, or tap "Load Sample Report" to try a demo. Once loaded, ask me any question about your results.',
      needsDoctor: false,
    };
  }

  if (
    report.needsReupload ||
    report.extractionStatus === 'unreadable' ||
    (report.findings.length === 0 && !report.rawTextPreview)
  ) {
    return {
      answer: getReuploadChatMessage(language),
      needsDoctor: false,
    };
  }

  // Check if user asks for a test not present in the report
  const missingTest = mentionsMissingSpecificTest(question, report.findings);
  if (missingTest) {
    const [enName, hiName] = missingTest.split('|');
    return {
      answer: isHindi
        ? `आपकी अपलोड की गई रिपोर्ट में ${hiName} का कोई मान नहीं मिला है। मैं पक्के तौर पर इसका जवाब नहीं दे सकता — कृपया डॉक्टर से सलाह लें या अपॉइंटमेंट बुक करें।`
        : `Your uploaded report does not contain a value for ${enName}. I cannot answer this for sure, so please talk to a doctor or book an appointment.`,
      needsDoctor: true,
    };
  }

  // Check if user asks for next steps, diagnosis, treatment, or whether it is serious
  const wantsNextSteps =
    /kya\s*kar|क्या\s*कर|serious|गंभीर|treatment|medicine|dawa|दवा|diet|khana|diagnos|ilaj|इलाज|doctor|डॉक्टर/i.test(
      q,
    );

  // Check if user is asking for overall report explanation
  const wantsFullSummary =
    /samjha|समझा|summary|explain\s*(?:this|my|the)?\s*report|poori\s*report|पूरी\s*रिपोर्ट|kya\s*likha|क्या\s*लिखा/i.test(
      q,
    );

  if (wantsFullSummary && report.findings.length > 0) {
    const abnormal = report.findings.filter((f) => f.status === 'low' || f.status === 'high');
    const normal = report.findings.filter((f) => f.status === 'normal');

    if (isHindi) {
      const abnormalText =
        abnormal.length > 0
          ? abnormal
              .map(
                (f) =>
                  `${f.testName} ${f.value} ${f.unit} है (सामान्य सीमा ${f.referenceRange}), जो सामान्य से ${f.status === 'low' ? 'थोड़ा कम' : 'अधिक'} है`,
              )
              .join('; ')
          : 'सभी मुख्य मान सामान्य सीमा में दिख रहे हैं';
      const normalText =
        normal.length > 0
          ? `बाकी जांच (${normal.map((n) => n.testName).join(', ')}) सामान्य सीमा के अंदर हैं।`
          : '';
      return {
        answer: `आपकी रिपोर्ट के अनुसार: ${abnormalText}। ${normalText} सरल शब्दों में, जो मान सीमा से बाहर हैं उनके बारे में अपने डॉक्टर से बात करना अच्छा रहेगा ताकि वे सही कारण और खान-पान या जांच बता सकें।`,
        needsDoctor: abnormal.length > 0,
      };
    }

    const abnormalEn =
      abnormal.length > 0
        ? abnormal
            .map(
              (f) =>
                `${f.testName} is ${f.value} ${f.unit} (reference ${f.referenceRange}), which is ${f.status === 'low' ? 'slightly below' : 'above'} the typical range`,
            )
            .join('; ')
        : 'All extracted values appear within their listed reference ranges';
    const normalEn =
      normal.length > 0
        ? `Other values (${normal.map((n) => n.testName).join(', ')}) are within normal range.`
        : '';
    return {
      answer: `From your report: ${abnormalEn}. ${normalEn} In simple terms, it is helpful to review any out-of-range values with a qualified doctor who knows your health history.`,
      needsDoctor: abnormal.length > 0,
    };
  }

  // Check specific lab finding (direct or follow-up)
  const target = findMentionedFinding(question, report.findings, history);
  if (target) {
    const wantsSimpleMeaning =
      /meaning|matlab|मतलब|अर्थ|samjh|समझ|why|kya\s*hota|क्या\s*होता/i.test(q);

    if (isHindi) {
      if (wantsNextSteps) {
        return {
          answer: `आपकी रिपोर्ट में ${target.testName} का मान ${target.value} ${target.unit} है (सामान्य सीमा: ${target.referenceRange})। यह एक सामान्य जानकारी है — बीमारी की पहचान, दवा या इलाज केवल डॉक्टर ही बता सकते हैं, इसलिए कृपया डॉक्टर से परामर्श लें।`,
          needsDoctor: true,
        };
      }
      if (wantsSimpleMeaning) {
        return {
          answer: `सरल भाषा में: ${target.simpleNote} आपकी रिपोर्ट में ${target.testName} ${target.value} ${target.unit} दर्ज है, जबकि सामान्य सीमा ${target.referenceRange} होती है। ${target.status === 'low' ? 'यह सामान्य से थोड़ा कम है, जिससे थकान या कमजोरी महसूस हो सकती है, हालांकि सही वजह डॉक्टर ही बता सकते हैं।' : target.status === 'high' ? 'यह सामान्य सीमा से अधिक है, इसलिए डॉक्टर से जांच करवाना उपयोगी रहेगा।' : 'यह सामान्य सीमा के अंदर है।'}`,
          needsDoctor: false,
        };
      }
      return {
        answer: `आपकी रिपोर्ट में ${target.testName} ${target.value} ${target.unit} है (सामान्य सीमा: ${target.referenceRange})। ${target.status === 'low' ? 'यह सामान्य सीमा से थोड़ा कम है।' : target.status === 'high' ? 'यह सामान्य सीमा से थोड़ा अधिक है।' : 'यह सामान्य सीमा में है।'} ${target.simpleNote}`,
        needsDoctor: false,
      };
    }

    if (wantsNextSteps) {
      return {
        answer: `In your report, ${target.testName} is ${target.value} ${target.unit} (reference range: ${target.referenceRange}). I cannot diagnose conditions or prescribe medicines — please talk to a qualified doctor for personal medical advice.`,
        needsDoctor: true,
      };
    }
    if (wantsSimpleMeaning) {
      return {
        answer: `In simple words: ${target.simpleNote} Your report shows ${target.testName} is ${target.value} ${target.unit} compared to the usual range of ${target.referenceRange}. ${target.status === 'low' ? 'Being slightly low can sometimes relate to tiredness or nutrition, though only a doctor can confirm the cause.' : target.status === 'high' ? 'Since this is above the typical range, discussing it with a doctor is recommended.' : 'This falls within the normal range.'}`,
        needsDoctor: false,
      };
    }
    return {
      answer: `According to your report, ${target.testName} is ${target.value} ${target.unit} (reference range: ${target.referenceRange}), which is ${target.status === 'low' ? 'slightly low' : target.status === 'high' ? 'above normal' : 'within the normal range'}. ${target.simpleNote}`,
      needsDoctor: false,
    };
  }

  if (wantsNextSteps) {
    return {
      answer: isHindi
        ? 'मैं बीमारी की पहचान या दवा की सलाह पक्के तौर पर नहीं दे सकता। कृपया डॉक्टर से अपॉइंटमेंट लेकर अपनी रिपोर्ट दिखाएं।'
        : 'I cannot diagnose conditions or suggest medicines for sure. Please book a doctor appointment to review your report.',
      needsDoctor: true,
    };
  }

  // Generic fallback when question didn't match a specific finding
  if (report.findings.length > 0) {
    const listSummary = report.findings.map((f) => `${f.testName}: ${f.value} ${f.unit}`).join(', ');
    if (isHindi) {
      return {
        answer: `मैं आपके इस सवाल का पक्का जवाब रिपोर्ट से नहीं दे पा रहा हूँ। आपकी रिपोर्ट में ये मान मिले हैं: ${listSummary}। सही सलाह के लिए कृपया डॉक्टर से बात करें।`,
        needsDoctor: true,
      };
    }
    return {
      answer: `I cannot answer this question for sure from the report alone. Extracted values in your report are: ${listSummary}. Please talk to a doctor for clear medical advice.`,
      needsDoctor: true,
    };
  }

  return {
    answer: isHindi
      ? 'इस रिपोर्ट से आपके सवाल का स्पष्ट जवाब नहीं मिल सका। कृपया डॉक्टर से परामर्श लें।'
      : 'I could not answer this clearly from the uploaded document. Please consult a doctor.',
    needsDoctor: true,
  };
}
