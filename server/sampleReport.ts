import PDFDocument from 'pdfkit';
import type { AiMode, ExtractedReport, LanguageCode } from '../src/types/health.ts';

export function buildSampleReport(language: LanguageCode, aiMode: AiMode): ExtractedReport {
  const isHindi = language === 'hi';

  const summaryPlain = isHindi
    ? 'यह एक डेमो (काल्पनिक) जांच रिपोर्ट है। इसमें हीमोग्लोबिन (Hb) 10.8 g/dL है, जो सामान्य सीमा (13.0 - 17.0 g/dL) से थोड़ा कम है। बाकी जांच जैसे WBC, प्लेटलेट और शुगर सामान्य सीमा में हैं।'
    : 'This is a fictional demo lab report. Haemoglobin (Hb) is 10.8 g/dL, which is slightly below the typical reference range (13.0 - 17.0 g/dL). WBC, Platelets, and Fasting Blood Sugar are within normal range.';

  return {
    id: `sample-${Date.now()}`,
    fileName: 'sample_cbc_report_fictional_demo.pdf',
    isSample: true,
    reportType: 'Complete Blood Count (CBC) & Blood Glucose',
    reportDate: '15 Nov 2026',
    labName: 'Swasthya Community Diagnostic Center (Fictional Demo Lab)',
    patientLabel: 'Aarav Sharma (Fictional Demo Patient, 34Y / M)',
    extractionStatus: 'complete',
    imageQuality: 'good',
    retakeReason: '',
    needsReupload: false,
    aiMode,
    findings: [
      {
        testName: 'Haemoglobin (Hb)',
        value: '10.8',
        unit: 'g/dL',
        referenceRange: '13.0 - 17.0 g/dL',
        status: 'low',
        simpleNote: isHindi
          ? 'सामान्य से थोड़ा कम। हीमोग्लोबिन खून में ऑक्सीजन ले जाने का काम करता है।'
          : 'Slightly below the typical range. Haemoglobin carries oxygen in your blood.',
      },
      {
        testName: 'Total WBC Count',
        value: '7,400',
        unit: '/µL',
        referenceRange: '4,000 - 11,000 /µL',
        status: 'normal',
        simpleNote: isHindi
          ? 'सामान्य सीमा में। यह शरीर की संक्रमण से लड़ने की क्षमता दिखाता है।'
          : 'Within the normal range. White blood cells help fight infections.',
      },
      {
        testName: 'RBC Count',
        value: '4.2',
        unit: 'million/µL',
        referenceRange: '4.5 - 5.9 million/µL',
        status: 'low',
        simpleNote: isHindi
          ? 'सामान्य सीमा से हल्का कम।'
          : 'Slightly below the reference range.',
      },
      {
        testName: 'Platelet Count',
        value: '2,45,000',
        unit: '/µL',
        referenceRange: '1,50,000 - 4,50,000 /µL',
        status: 'normal',
        simpleNote: isHindi
          ? 'सामान्य सीमा में। प्लेटलेट्स खून का थक्का जमने में मदद करते हैं।'
          : 'Within the normal range. Platelets help blood clot properly.',
      },
      {
        testName: 'Fasting Blood Sugar (FBS)',
        value: '96',
        unit: 'mg/dL',
        referenceRange: '70 - 99 mg/dL',
        status: 'normal',
        simpleNote: isHindi
          ? 'सामान्य सीमा में।'
          : 'Within the normal fasting range.',
      },
    ],
    rawTextPreview:
      'DEMO SAMPLE REPORT (FICTIONAL DATA - NOT A REAL PATIENT)\nPatient: Aarav Sharma (Fictional Demo) | Age/Sex: 34 Y / Male | Date: 15 Nov 2026\nHaemoglobin (Hb): 10.8 g/dL (Ref: 13.0 - 17.0 g/dL)\nTotal WBC Count: 7,400 /uL (Ref: 4,000 - 11,000 /uL)\nRBC Count: 4.2 million/uL (Ref: 4.5 - 5.9 million/uL)\nPlatelet Count: 2,45,000 /uL (Ref: 1,50,000 - 4,50,000 /uL)\nFasting Blood Sugar: 96 mg/dL (Ref: 70 - 99 mg/dL)',
    unreadableOrMissingNotes: '',
    summaryPlain,
  };
}

export function generateSampleReportPdf(): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc
      .fontSize(10)
      .fillColor('#B45309')
      .text('FICTIONAL DEMO SAMPLE REPORT — FOR TESTING SWASTH VAANI ONLY (NOT A REAL PATIENT)', {
        align: 'center',
      });
    doc.moveDown(0.75);

    doc
      .fontSize(18)
      .fillColor('#0F1F1C')
      .text('Swasthya Community Diagnostic Center', { align: 'left' });
    doc
      .fontSize(11)
      .fillColor('#475569')
      .text('Sample Laboratory Investigation Report (Fictional Data)');
    doc.moveDown(1);

    doc
      .fontSize(11)
      .fillColor('#0F1F1C')
      .text('Patient Name: Aarav Sharma (Fictional Demo)')
      .text('Age / Sex: 34 Years / Male')
      .text('Report Date: 15 Nov 2026')
      .text('Test Panel: Complete Blood Count (CBC) & Fasting Blood Glucose');
    doc.moveDown(1.2);

    doc.fontSize(12).fillColor('#0F766E').text('Investigation Results');
    doc.moveDown(0.5);

    const rows = [
      ['Haemoglobin (Hb)', '10.8 g/dL', '13.0 - 17.0 g/dL', 'Low'],
      ['Total WBC Count', '7,400 /uL', '4,000 - 11,000 /uL', 'Normal'],
      ['RBC Count', '4.2 million/uL', '4.5 - 5.9 million/uL', 'Low'],
      ['Platelet Count', '2,45,000 /uL', '1,50,000 - 4,50,000 /uL', 'Normal'],
      ['Fasting Blood Sugar', '96 mg/dL', '70 - 99 mg/dL', 'Normal'],
    ];

    doc.fontSize(10.5).fillColor('#0F1F1C');
    for (const [name, val, ref, flag] of rows) {
      doc.text(`${name}: ${val}  |  Ref: ${ref}  |  Status: ${flag}`);
      doc.moveDown(0.45);
    }

    doc.moveDown(1);
    doc
      .fontSize(9.5)
      .fillColor('#64748B')
      .text(
        'Disclaimer: This document contains fictional sample values created strictly for demonstrating Swasth Vaani.',
      );

    doc.end();
  });
}
