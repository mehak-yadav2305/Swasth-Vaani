import { extractText } from 'unpdf';
import { createWorker } from 'tesseract.js';
import type { ExtractedReport, FindingStatus, LabFinding, LanguageCode } from '../src/types/health.ts';

interface LabPatternRule {
  testName: string;
  patterns: RegExp[];
  defaultUnit: string;
  defaultRange: string;
  lowThreshold?: number;
  highThreshold?: number;
  noteHi: string;
  noteEn: string;
}

const LAB_RULES: LabPatternRule[] = [
  {
    testName: 'Haemoglobin (Hb)',
    patterns: [
      /(?:ha?emoglobin(?:\s*\([^)]+\))?|hgb|\bhb\b)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(g\/dL|gm\/dL|gm%|g%)?/i,
    ],
    defaultUnit: 'g/dL',
    defaultRange: '12.0 - 17.0 g/dL',
    lowThreshold: 12.0,
    highThreshold: 17.5,
    noteHi: 'हीमोग्लोबिन खून में ऑक्सीजन ले जाने का काम करता है।',
    noteEn: 'Haemoglobin carries oxygen from your lungs to the rest of your body.',
  },
  {
    testName: 'Total WBC Count',
    patterns: [
      /(?:total\s*wbc(?:\s*count)?(?:\s*\([^)]+\))?|\bwbc\b(?:\s*count)?|\btlc\b|total\s*leukocyte\s*count|white\s*blood\s*cell(?:s)?(?:\s*\([^)]+\))?)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*([\d,]+(?:\.\d+)?)\s*(\/uL|\/µL|cells\/cumm|\/mm3|10\^3\/uL)?/i,
    ],
    defaultUnit: '/µL',
    defaultRange: '4,000 - 11,000 /µL',
    lowThreshold: 4000,
    highThreshold: 11000,
    noteHi: 'सफेद रक्त कण (WBC) शरीर को संक्रमण से बचाने में मदद करते हैं।',
    noteEn: 'White blood cells help your body fight infections.',
  },
  {
    testName: 'RBC Count',
    patterns: [
      /(?:\brbc\b(?:\s*count)?|red\s*blood\s*cell(?:s)?(?:\s*\([^)]+\))?)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(million\/uL|million\/µL|M\/uL)?/i,
    ],
    defaultUnit: 'million/µL',
    defaultRange: '4.2 - 5.9 million/µL',
    lowThreshold: 4.2,
    highThreshold: 5.9,
    noteHi: 'लाल रक्त कण (RBC) शरीर के अंगों तक ऑक्सीजन पहुंचाते हैं।',
    noteEn: 'Red blood cells carry oxygen throughout your body.',
  },
  {
    testName: 'Platelet Count',
    patterns: [
      /(?:platelet(?:s)?(?:\s*count)?(?:\s*\([^)]+\))?)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*([\d,]+(?:\.\d+)?)\s*(\/uL|\/µL|lakhs\/cumm|\/mm3)?/i,
    ],
    defaultUnit: '/µL',
    defaultRange: '1,50,000 - 4,50,000 /µL',
    lowThreshold: 150000,
    highThreshold: 450000,
    noteHi: 'प्लेटलेट्स चोट लगने पर खून का थक्का जमाने में मदद करते हैं।',
    noteEn: 'Platelets help your blood clot and stop bleeding.',
  },
  {
    testName: 'PCV / Haematocrit',
    patterns: [/(?:pcv|ha?ematocrit|\bhct\b)\s*(?:\([^)]+\))?\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(%)?/i],
    defaultUnit: '%',
    defaultRange: '36 - 50 %',
    lowThreshold: 36,
    highThreshold: 50,
    noteHi: 'यह खून में लाल रक्त कणों का प्रतिशत बताता है।',
    noteEn: 'Shows the percentage of red blood cells in your blood.',
  },
  {
    testName: 'MCV',
    patterns: [/(?:\bmcv\b|mean\s*corpuscular\s*volume)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(fL)?/i],
    defaultUnit: 'fL',
    defaultRange: '80 - 100 fL',
    lowThreshold: 80,
    highThreshold: 100,
    noteHi: 'लाल रक्त कणों के औसत आकार को दर्शाता है।',
    noteEn: 'Measures the average size of your red blood cells.',
  },
  {
    testName: 'ESR',
    patterns: [/(?:\besr\b|erythrocyte\s*sedimentation\s*rate)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(mm\/hr|mm\/1st\s*hr)?/i],
    defaultUnit: 'mm/hr',
    defaultRange: '0 - 20 mm/hr',
    lowThreshold: 0,
    highThreshold: 20,
    noteHi: 'शरीर में सूजन या संक्रमण की जांच से जुड़ा मान है।',
    noteEn: 'A general marker that can rise when there is inflammation in the body.',
  },
  {
    testName: 'Fasting Blood Sugar (FBS)',
    patterns: [
      /(?:fasting\s*blood\s*(?:sugar|glucose)(?:\s*\([^)]+\))?|\bfbs\b|blood\s*sugar\s*\(fasting\)|glucose\s*\(fasting\))\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(mg\/dL)?/i,
    ],
    defaultUnit: 'mg/dL',
    defaultRange: '70 - 99 mg/dL',
    lowThreshold: 70,
    highThreshold: 99,
    noteHi: 'खाली पेट रक्त शर्करा (शुगर) का स्तर दिखाता है।',
    noteEn: 'Measures blood glucose level after fasting.',
  },
  {
    testName: 'Random / PP Blood Sugar',
    patterns: [
      /(?:random\s*blood\s*(?:sugar|glucose)(?:\s*\([^)]+\))?|post\s*prandial\s*blood\s*(?:sugar|glucose)(?:\s*\([^)]+\))?|\bppbs\b|\brbs\b)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(mg\/dL)?/i,
    ],
    defaultUnit: 'mg/dL',
    defaultRange: '70 - 140 mg/dL',
    lowThreshold: 70,
    highThreshold: 140,
    noteHi: 'भोजन के बाद या सामान्य समय पर शुगर का स्तर दिखाता है।',
    noteEn: 'Measures blood sugar at a random time or after a meal.',
  },
  {
    testName: 'HbA1c',
    patterns: [/(?:hba1c(?:\s*\([^)]+\))?|glycated\s*ha?emoglobin(?:\s*\([^)]+\))?)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(%)?/i],
    defaultUnit: '%',
    defaultRange: '4.0 - 5.6 %',
    lowThreshold: 4.0,
    highThreshold: 5.6,
    noteHi: 'पिछले 2-3 महीनों की औसत शुगर का स्तर बताता है।',
    noteEn: 'Shows your average blood sugar over the past 2–3 months.',
  },
  {
    testName: 'Total Cholesterol',
    patterns: [/(?:total\s*cholesterol(?:\s*\([^)]+\))?|serum\s*cholesterol)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(mg\/dL)?/i],
    defaultUnit: 'mg/dL',
    defaultRange: '< 200 mg/dL',
    highThreshold: 200,
    noteHi: 'खून में कुल कोलेस्ट्रॉल (चर्बी) का स्तर दिखाता है।',
    noteEn: 'Measures total cholesterol level in the blood.',
  },
  {
    testName: 'Triglycerides',
    patterns: [/(?:triglycerides?(?:\s*\([^)]+\))?)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(mg\/dL)?/i],
    defaultUnit: 'mg/dL',
    defaultRange: '< 150 mg/dL',
    highThreshold: 150,
    noteHi: 'खून में मौजूद एक प्रकार की चर्बी (ट्राइग्लिसराइड) का स्तर है।',
    noteEn: 'Measures a type of blood fat called triglycerides.',
  },
  {
    testName: 'HDL Cholesterol',
    patterns: [/(?:hdl\s*cholesterol|\bhdl\b)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(mg\/dL)?/i],
    defaultUnit: 'mg/dL',
    defaultRange: '40 - 60 mg/dL',
    lowThreshold: 40,
    highThreshold: 100,
    noteHi: 'यह अच्छा कोलेस्ट्रॉल होता है जो दिल की रक्षा करने में मदद करता है।',
    noteEn: 'Known as good cholesterol that helps protect your heart.',
  },
  {
    testName: 'LDL Cholesterol',
    patterns: [/(?:ldl\s*cholesterol|\bldl\b)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(mg\/dL)?/i],
    defaultUnit: 'mg/dL',
    defaultRange: '< 100 mg/dL',
    highThreshold: 100,
    noteHi: 'यह LDL कोलेस्ट्रॉल का स्तर दिखाता है।',
    noteEn: 'Measures LDL cholesterol level in the blood.',
  },
  {
    testName: 'Serum Creatinine',
    patterns: [/(?:serum\s*creatinine|creatinine)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(mg\/dL)?/i],
    defaultUnit: 'mg/dL',
    defaultRange: '0.6 - 1.3 mg/dL',
    lowThreshold: 0.6,
    highThreshold: 1.3,
    noteHi: 'यह किडनी (गुर्दे) के कामकाज की जांच से जुड़ा मान है।',
    noteEn: 'Commonly checked to evaluate how well kidneys are filtering blood.',
  },
  {
    testName: 'Blood Urea',
    patterns: [/(?:blood\s*urea(?:\s*nitrogen)?|\bbun\b|\burea\b)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(mg\/dL)?/i],
    defaultUnit: 'mg/dL',
    defaultRange: '10 - 45 mg/dL',
    lowThreshold: 10,
    highThreshold: 45,
    noteHi: 'यह किडनी के कामकाज और प्रोटीन अपशिष्ट से जुड़ा मान है।',
    noteEn: 'Checked alongside creatinine to assess kidney function.',
  },
  {
    testName: 'Uric Acid',
    patterns: [/(?:uric\s*acid)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(mg\/dL)?/i],
    defaultUnit: 'mg/dL',
    defaultRange: '3.4 - 7.0 mg/dL',
    lowThreshold: 3.4,
    highThreshold: 7.0,
    noteHi: 'खून में यूरिक एसिड का स्तर दिखाता है।',
    noteEn: 'Measures uric acid levels in the blood.',
  },
  {
    testName: 'Total Bilirubin',
    patterns: [/(?:total\s*bilirubin|bilirubin\s*\(?total\)?|bilirubin)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(mg\/dL)?/i],
    defaultUnit: 'mg/dL',
    defaultRange: '0.2 - 1.2 mg/dL',
    lowThreshold: 0.2,
    highThreshold: 1.2,
    noteHi: 'लिवर (यकृत) के कामकाज और पीलिया की जांच से जुड़ा मान है।',
    noteEn: 'Checked to evaluate liver function and jaundice.',
  },
  {
    testName: 'SGOT (AST)',
    patterns: [/(?:\bsgot\b(?:\s*\([^)]+\))?|\bast\b(?:\s*\([^)]+\))?)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(U\/L|IU\/L)?/i],
    defaultUnit: 'U/L',
    defaultRange: '5 - 40 U/L',
    lowThreshold: 5,
    highThreshold: 40,
    noteHi: 'लिवर की सेहत जांचने से जुड़ा एक एंजाइम है।',
    noteEn: 'A liver enzyme commonly checked in liver function tests.',
  },
  {
    testName: 'SGPT (ALT)',
    patterns: [/(?:\bsgpt\b(?:\s*\([^)]+\))?|\balt\b(?:\s*\([^)]+\))?)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(U\/L|IU\/L)?/i],
    defaultUnit: 'U/L',
    defaultRange: '5 - 40 U/L',
    lowThreshold: 5,
    highThreshold: 40,
    noteHi: 'लिवर की सेहत जांचने से जुड़ा एक प्रमुख एंजाइम है।',
    noteEn: 'A key enzyme used to check liver health.',
  },
  {
    testName: 'TSH (Thyroid)',
    patterns: [/(?:\btsh\b(?:\s*\([^)]+\))?|thyroid\s*stimulating\s*hormone(?:\s*\([^)]+\))?)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(uIU\/mL|mIU\/L|µIU\/mL)?/i],
    defaultUnit: 'mIU/L',
    defaultRange: '0.4 - 4.5 mIU/L',
    lowThreshold: 0.4,
    highThreshold: 4.5,
    noteHi: 'थायरॉयड ग्रंथि के कामकाज को दर्शाता है।',
    noteEn: 'Reflects how active your thyroid gland is.',
  },
  {
    testName: 'Vitamin D',
    patterns: [/(?:vitamin\s*d(?:\s*25[-\s]*oh)?|25[-\s]*oh\s*vitamin\s*d)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(ng\/mL|nmol\/L)?/i],
    defaultUnit: 'ng/mL',
    defaultRange: '30 - 100 ng/mL',
    lowThreshold: 30,
    highThreshold: 100,
    noteHi: 'हड्डियों और मांसपेशियों की मजबूती के लिए जरूरी विटामिन है।',
    noteEn: 'Important for bone strength and overall immunity.',
  },
  {
    testName: 'Vitamin B12',
    patterns: [/(?:vitamin\s*b[-\s]*12|\bb12\b)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(pg\/mL)?/i],
    defaultUnit: 'pg/mL',
    defaultRange: '200 - 900 pg/mL',
    lowThreshold: 200,
    highThreshold: 900,
    noteHi: 'नसों की सेहत और खून बनने के लिए जरूरी विटामिन है।',
    noteEn: 'Helps keep nerves healthy and supports red blood cell production.',
  },
  {
    testName: 'Calcium',
    patterns: [/(?:serum\s*calcium|calcium)\s*(?:[HL*]|high|low)?\s*[:\-–=]?\s*(\d+(?:\.\d+)?)\s*(mg\/dL)?/i],
    defaultUnit: 'mg/dL',
    defaultRange: '8.5 - 10.5 mg/dL',
    lowThreshold: 8.5,
    highThreshold: 10.5,
    noteHi: 'हड्डियों, दांतों और मांसपेशियों के लिए जरूरी खनिज है।',
    noteEn: 'Important mineral for bones, muscles, and nerve function.',
  },
];

function classifyNumber(rawVal: string, refRange: string, rule: LabPatternRule): FindingStatus {
  const num = Number.parseFloat(rawVal.replace(/,/g, ''));
  if (!Number.isFinite(num)) return 'unknown';

  // Handle platelet counts written in lakhs like 2.45 when threshold is 150000
  if (rule.testName === 'Platelet Count' && num < 20) {
    return 'unknown';
  }

  const rangeMatch = refRange.match(/(\d+(?:,\d+)*(?:\.\d+)?)\s*[-–to]+\s*(\d+(?:,\d+)*(?:\.\d+)?)/i);
  if (rangeMatch) {
    const low = Number.parseFloat(rangeMatch[1].replace(/,/g, ''));
    const high = Number.parseFloat(rangeMatch[2].replace(/,/g, ''));
    if (Number.isFinite(low) && Number.isFinite(high)) {
      if (num < low) return 'low';
      if (num > high) return 'high';
      return 'normal';
    }
  }

  const upperOnly = refRange.match(/<\s*(\d+(?:,\d+)*(?:\.\d+)?)/);
  if (upperOnly) {
    const high = Number.parseFloat(upperOnly[1].replace(/,/g, ''));
    if (Number.isFinite(high)) {
      return num > high ? 'high' : 'normal';
    }
  }

  if (rule.lowThreshold !== undefined && num < rule.lowThreshold) return 'low';
  if (rule.highThreshold !== undefined && num > rule.highThreshold) return 'high';
  return 'normal';
}

function extractRefRangeNearMatch(text: string, matchIndex: number, fallback: string): string {
  const snippet = text.slice(matchIndex, matchIndex + 140);
  const refMatch = snippet.match(/(?:ref(?:erence)?(?:\s*range)?\s*[:\-]?\s*)(\d+(?:[.,]\d+)?\s*[-–to]+\s*\d+(?:[.,]\d+)?(?:\s*[a-zA-Z/%µ]+)?)/i);
  if (refMatch?.[1]) {
    return refMatch[1].trim();
  }
  return fallback;
}

export function parseLabFindingsFromText(text: string, language: LanguageCode): LabFinding[] {
  const findings: LabFinding[] = [];
  const isHindi = language === 'hi';

  for (const rule of LAB_RULES) {
    for (const pattern of rule.patterns) {
      const match = pattern.exec(text);
      if (match?.[1]) {
        const rawValue = match[1].trim();
        const unit = (match[2] ?? rule.defaultUnit).trim();
        const refRange = extractRefRangeNearMatch(text, match.index, rule.defaultRange);
        const status = classifyNumber(rawValue, refRange, rule);

        findings.push({
          testName: rule.testName,
          value: rawValue,
          unit,
          referenceRange: refRange,
          status,
          simpleNote: isHindi ? rule.noteHi : rule.noteEn,
        });
        break;
      }
    }
  }

  return findings;
}

async function extractTextFromImageOcr(buffer: Buffer): Promise<string> {
  const worker = await createWorker('eng', undefined, {
    logger: () => {
      // Keep OCR silent in server logs
    },
  });
  try {
    const result = await worker.recognize(buffer);
    return result.data?.text?.trim() ?? '';
  } finally {
    await worker.terminate();
  }
}

export async function extractReportLocally(
  buffer: Buffer,
  mimeType: string,
  fileName: string,
  language: LanguageCode,
  reasonNote?: string,
): Promise<ExtractedReport> {
  let extractedText = '';
  let ocrFailed = false;

  try {
    if (mimeType === 'application/pdf') {
      const pdfResult = await extractText(new Uint8Array(buffer), { mergePages: true });
      extractedText = (pdfResult.text ?? '').trim();
    } else if (mimeType === 'text/plain') {
      extractedText = buffer.toString('utf-8').trim();
    } else if (mimeType.startsWith('image/')) {
      extractedText = await extractTextFromImageOcr(buffer);
    }
  } catch (err) {
    ocrFailed = true;
    console.warn('Local report extraction warning:', err instanceof Error ? err.message : err);
  }

  const findings = extractedText ? parseLabFindingsFromText(extractedText, language) : [];
  const isHindi = language === 'hi';
  const hasReadableText = extractedText.replace(/\s+/g, '').length >= 15;

  let extractionStatus: ExtractedReport['extractionStatus'] = 'unreadable';
  if (findings.length > 0) {
    extractionStatus = 'complete';
  } else if (hasReadableText) {
    extractionStatus = 'partial';
  }

  let unreadableOrMissingNotes = reasonNote ? `${reasonNote} ` : '';
  if (extractionStatus === 'unreadable') {
    unreadableOrMissingNotes += isHindi
      ? 'इस फ़ाइल से साफ़ टेक्स्ट नहीं पढ़ा जा सका। यदि यह धुंधली फोटो या स्कैन किया हुआ PDF है, तो कृपया साफ़ फोटो अपलोड करें या टेक्स्ट-आधारित PDF का उपयोग करें। कोई भी मान अपने मन से नहीं जोड़ा गया है।'
      : 'Readable lab text could not be extracted from this file. If it is a blurry image or scanned PDF, please try a clearer image, a text-based PDF, or test with the Demo Sample Report. No values were guessed or invented.';
    if (ocrFailed) {
      unreadableOrMissingNotes += isHindi
        ? ' (स्थानीय इमेज OCR उपलब्ध नहीं हो पाया।)'
        : ' (Local image OCR could not process this image.)';
    }
  } else if (extractionStatus === 'partial') {
    unreadableOrMissingNotes += isHindi
      ? 'फ़ाइल से कुछ टेक्स्ट पढ़ा गया, लेकिन मानक लैब टेस्ट (जैसे हीमोग्लोबिन, शुगर, WBC) स्पष्ट रूप से पहचाने नहीं जा सके। आप नीचे पढ़े गए टेक्स्ट के आधार पर सवाल पूछ सकते हैं।'
      : 'Text was extracted from the report, but standard structured lab values (such as Haemoglobin, WBC, Platelets, or Blood Sugar) could not be automatically matched. You can still ask questions about the extracted text.';
  }

  const summaryPlain =
    findings.length > 0
      ? isHindi
        ? `आपकी रिपोर्ट से ${findings.length} जांच मान निकाले गए हैं। किसी भी सवाल के लिए माइक दबाकर पूछें।`
        : `Extracted ${findings.length} lab value(s) from your report. Tap the microphone to ask any question.`
      : extractionStatus === 'partial'
        ? isHindi
          ? 'रिपोर्ट से टेक्स्ट पढ़ा गया है, लेकिन अलग-अलग जांच के आंकड़े स्वतः अलग नहीं हो पाए।'
          : 'Text was read from the report, though individual structured test numbers were not matched.'
        : isHindi
          ? 'इस फ़ाइल से जांच के आंकड़े नहीं निकाले जा सके।'
          : 'Could not extract medical report values from this file.';

  const imageQuality =
    findings.length > 0
      ? 'good'
      : mimeType.startsWith('image/') && !hasReadableText
        ? 'blurry'
        : 'not_a_report';

  const needsReupload = findings.length === 0;
  const retakeReason = needsReupload ? unreadableOrMissingNotes.trim() : '';

  return {
    id: `report-${Date.now()}`,
    fileName,
    isSample: /fictional\s*demo/i.test(extractedText),
    reportType: findings.length > 0 ? 'Uploaded Medical Report' : 'Uploaded Document',
    reportDate: 'As shown in report',
    labName: 'Uploaded Report',
    patientLabel: 'Private Session (Not Stored)',
    extractionStatus,
    imageQuality,
    retakeReason,
    needsReupload,
    aiMode: 'local-fallback',
    findings,
    rawTextPreview: extractedText.slice(0, 1800),
    unreadableOrMissingNotes: unreadableOrMissingNotes.trim(),
    summaryPlain,
  };
}
