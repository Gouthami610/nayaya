import { jsPDF } from 'jspdf';
import { toCanvas } from 'html-to-image';
import { SupportedLang } from '../data/legalCorpus';

export interface PdfOfficialSourceItem {
  id?: string;
  title: string;
  actName?: string;
  sectionRef: string;
  sourceType: string;
  authority: string;
  excerpt?: string;
  url: string;
  score?: number;
  retrievalMode?: string;
}

export interface PdfStructuredAnswer {
  problemUnderstanding: string;
  statutoryProvisions?: string;
  judicialInterpretations?: string;
  relevantLegalProvisions: string;
  userRights: string;
  availableRemedies: string;
  practicalNextSteps: string[];
  officialSources: PdfOfficialSourceItem[];
  limitationsAndLegalHelp: string;
  uncertaintyFlag: boolean;
  insufficientEvidence?: boolean;
  uncertaintyReason?: string;
  provenanceBreakdown?: {
    verifiedStatutoryPoints: string[];
    judgmentContextPoints: string[];
    generalExplanationNote: string;
    aiSynthesisNote: string;
  };
}

export interface PdfTriageInfo {
  model: string;
  isEmergency: boolean;
  recommendsFreeLegalAid: boolean;
  legalDomain: string;
  urgencyScore: number;
  urgencyMaxScore: number;
}

export interface ExportLegalEntry {
  questionText: string;
  questionLang: SupportedLang;
  answerLang: SupportedLang;
  triage?: PdfTriageInfo | null;
  structured: PdfStructuredAnswer;
}

const DOMAIN_LABELS: Record<string, string> = {
  domestic_violence_pwdva: 'Domestic Violence & Residence (PWDVA 2005)',
  dowry_harassment_498a: 'Dowry Harassment & Cruelty (Sec 498A / BNS 85)',
  maintenance_alimony: 'Maintenance & Financial Support (Sec 125 CrPC / BNSS 144)',
  child_custody: 'Child Custody & Guardianship',
  police_fir_quashing: 'FIR, Police Procedure & Criminal Safeguards',
  other: 'General / Other Indian Legal Matter',
};

const LANG_LABEL: Record<SupportedLang, string> = {
  en: 'English',
  te: 'Telugu',
  hi: 'Hindi',
  kn: 'Kannada',
};

function sanitizeForPdfLatin(input: string): string {
  return (input || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u00B7/g, ' | ')
    .replace(/\u2022/g, '*')
    .replace(/\u00A0/g, ' ');
}

function containsNonLatinScript(entries: ExportLegalEntry[]): boolean {
  const combined = entries
    .map((e) =>
      [
        e.questionText,
        e.structured.problemUnderstanding,
        e.structured.statutoryProvisions,
        e.structured.judicialInterpretations,
        e.structured.relevantLegalProvisions,
        e.structured.userRights,
        e.structured.availableRemedies,
        e.structured.limitationsAndLegalHelp,
        e.structured.uncertaintyReason,
        ...(e.structured.practicalNextSteps || []),
        ...(e.structured.officialSources || []).map((s) => `${s.title} ${s.sectionRef} ${s.excerpt || ''}`),
      ]
        .filter(Boolean)
        .join(' ')
    )
    .join(' ');

  const normalized = sanitizeForPdfLatin(combined);
  // Check for Indic / non-Latin characters outside printable ASCII + Latin-1 supplement
  return /[^\u0009\u000A\u000D\u0020-\u00FF]/.test(normalized);
}

function slugifyFilename(seedText: string): string {
  const cleaned = seedText
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  const datePart = new Date().toISOString().slice(0, 10);
  return `nyayasahaya-legal-guide-${cleaned || 'record'}-${datePart}.pdf`;
}

function buildVectorLegalPdf(entries: ExportLegalEntry[], filename: string): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const topMargin = 16;
  const bottomLimit = pageHeight - 18;
  const usableWidth = pageWidth - marginX * 2;
  let y = topMargin;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      y = topMargin;
    }
  };

  const writeWrapped = (
    rawText: string,
    options: {
      font?: 'helvetica' | 'times' | 'courier';
      style?: 'normal' | 'bold' | 'italic';
      size?: number;
      color?: [number, number, number];
      xOffset?: number;
      lineHeightMm?: number;
      maxWidth?: number;
    } = {}
  ) => {
    const {
      font = 'helvetica',
      style = 'normal',
      size = 9.5,
      color = [24, 24, 27],
      xOffset = 0,
      lineHeightMm = 4.6,
      maxWidth = usableWidth - xOffset,
    } = options;

    const clean = sanitizeForPdfLatin(rawText).trim();
    if (!clean) return;

    doc.setFont(font, style);
    doc.setFontSize(size);
    doc.setTextColor(color[0], color[1], color[2]);

    const lines = doc.splitTextToSize(clean, maxWidth) as string[];
    for (const line of lines) {
      ensureSpace(lineHeightMm + 1);
      doc.text(line, marginX + xOffset, y);
      y += lineHeightMm;
    }
  };

  // Document Header Banner
  doc.setFillColor(23, 37, 84); // #172554
  doc.roundedRect(marginX, y, usableWidth, 24, 2, 2, 'F');
  doc.setFont('times', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text('NyayaSahaya - Grounded Legal Information Record', marginX + 5, y + 9);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(219, 234, 254);
  doc.text(
    "Explainable LLM-Based Legal Assistance Framework for Improving Women's Access to Justice",
    marginX + 5,
    y + 15
  );
  doc.text(
    `Generated: ${new Date().toLocaleString()}  |  Items Saved: ${entries.length}`,
    marginX + 5,
    y + 20.2
  );
  y += 28;

  // Verified Helpline & Disclaimer Strip
  doc.setFillColor(254, 242, 242);
  doc.setDrawColor(254, 202, 202);
  doc.roundedRect(marginX, y, usableWidth, 13, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(127, 29, 29);
  doc.text(
    'India Helplines: 112 (Emergency) | 181 (Women Helpline) | 15100 (NALSA Free Legal Aid)',
    marginX + 4,
    y + 5.2
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text(
    'Educational legal awareness summary grounded in Indian statutory texts - not a substitute for an advocate.',
    marginX + 4,
    y + 10.2
  );
  y += 18;

  entries.forEach((entry, idx) => {
    if (idx > 0) {
      ensureSpace(16);
      doc.setDrawColor(214, 211, 209);
      doc.line(marginX, y, marginX + usableWidth, y);
      y += 6;
    }

    const ans = entry.structured;
    const labelPrefix = entries.length > 1 ? `Inquiry ${idx + 1} · ` : '';

    // Question Box
    const qLines = doc.splitTextToSize(sanitizeForPdfLatin(entry.questionText), usableWidth - 8) as string[];
    const qBoxH = Math.max(13, 8 + qLines.length * 4.5);
    ensureSpace(qBoxH + 4);
    doc.setFillColor(243, 239, 233);
    doc.setDrawColor(214, 211, 209);
    doc.roundedRect(marginX, y, usableWidth, qBoxH, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(113, 113, 122);
    doc.text(
      `${labelPrefix}YOUR QUESTION (${LANG_LABEL[entry.questionLang]} -> ${LANG_LABEL[entry.answerLang]})`,
      marginX + 4,
      y + 5
    );
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(9, 9, 11);
    let qY = y + 10;
    for (const line of qLines) {
      doc.text(line, marginX + 4, qY);
      qY += 4.5;
    }
    y += qBoxH + 5;

    // Optional Triage Summary
    if (entry.triage) {
      ensureSpace(14);
      const domainText = DOMAIN_LABELS[entry.triage.legalDomain] || entry.triage.legalDomain;
      const triageText =
        `Calibrated Assessment (${entry.triage.model}): ${domainText} | ` +
        `Urgency: ${entry.triage.urgencyScore.toFixed(1)}/${entry.triage.urgencyMaxScore}` +
        (entry.triage.recommendsFreeLegalAid ? ' | Eligible for Free NALSA Legal Aid (15100)' : '');
      writeWrapped(triageText, {
        size: 8.5,
        style: 'bold',
        color: entry.triage.isEmergency ? [153, 27, 27] : [23, 37, 84],
        lineHeightMm: 4.2,
      });
      y += 2;
    }

    // Verification / Abstention Notice
    if (ans.insufficientEvidence || ans.uncertaintyFlag) {
      writeWrapped(
        `${ans.insufficientEvidence ? 'Insufficient Verified Evidence Notice: ' : 'Partial Verification Notice: '}${
          ans.uncertaintyReason ||
          'Please verify specific details directly on India Code or with a DLSA panel advocate.'
        }`,
        { size: 8.5, style: 'italic', color: [146, 64, 14], lineHeightMm: 4.2 }
      );
      y += 3;
    }

    const writeSection = (heading: string, body: string) => {
      if (!body || !body.trim()) return;
      ensureSpace(12);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(23, 37, 84);
      doc.text(heading.toUpperCase(), marginX, y);
      y += 4.8;
      writeWrapped(body, { size: 9.5, color: [24, 24, 27], lineHeightMm: 4.5 });
      y += 3.5;
    };

    writeSection('1. Understanding Your Situation', ans.problemUnderstanding);
    writeSection(
      '2A. Enacted Statutory Provisions (Acts & Sections)',
      ans.statutoryProvisions || ans.relevantLegalProvisions
    );
    writeSection(
      '2B. Judicial Interpretations (Court Precedents)',
      ans.judicialInterpretations ||
        'No separate court precedent interpretation was retrieved for this query; see statutory provisions.'
    );
    writeSection('3. Your Possible Rights', ans.userRights);
    writeSection('4. Available Legal Remedies', ans.availableRemedies);

    if (ans.practicalNextSteps && ans.practicalNextSteps.length > 0) {
      ensureSpace(12);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(23, 37, 84);
      doc.text('5. PRACTICAL NEXT STEPS', marginX, y);
      y += 4.8;
      ans.practicalNextSteps.forEach((step, sIdx) => {
        writeWrapped(`${sIdx + 1}. ${step}`, { size: 9.2, xOffset: 2, lineHeightMm: 4.5 });
        y += 1;
      });
      y += 2.5;
    }

    // Section 6: Authoritative Cited Sources
    ensureSpace(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(23, 37, 84);
    doc.text('6. RETRIEVED AUTHORITATIVE SOURCES, EXCERPTS & OFFICIAL LINKS', marginX, y);
    y += 5;

    const sources = ans.officialSources || [];
    if (sources.length === 0) {
      writeWrapped(
        'No authoritative corpus document met the minimum retrieval threshold. Verify primary statutes directly at:',
        { size: 8.8, color: [82, 82, 91], lineHeightMm: 4.2 }
      );
      const fallbackLinks = [
        'https://www.indiacode.nic.in/',
        'https://main.sci.gov.in/',
        'https://nalsa.gov.in/',
      ];
      for (const link of fallbackLinks) {
        ensureSpace(5);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(30, 58, 138);
        doc.textWithLink(link, marginX + 3, y, { url: link });
        y += 4.6;
      }
      y += 2.5;
    } else {
      for (const src of sources) {
        ensureSpace(18);
        const matchLabel =
          typeof src.score === 'number'
            ? ` | Match: ${(src.score * 100).toFixed(0)}% (${src.retrievalMode || 'hybrid'})`
            : '';
        writeWrapped(`[${src.sourceType}${matchLabel}]`, {
          size: 7.8,
          style: 'bold',
          color: src.sourceType === 'Official Court Precedent' ? [146, 64, 14] : [23, 37, 84],
          lineHeightMm: 3.8,
        });
        writeWrapped(src.title, { size: 9.5, style: 'bold', color: [9, 9, 11], lineHeightMm: 4.4 });
        writeWrapped(
          `Sections / Reference: ${src.sectionRef}${src.authority ? ` | ${src.authority}` : ''}`,
          { size: 8.3, color: [63, 63, 70], lineHeightMm: 4 }
        );
        if (src.excerpt) {
          writeWrapped(`"${src.excerpt}"`, {
            size: 8.4,
            style: 'italic',
            color: [39, 39, 42],
            xOffset: 3,
            lineHeightMm: 4.1,
          });
        }
        if (src.url && src.url.startsWith('https://')) {
          ensureSpace(5.5);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.3);
          doc.setTextColor(30, 58, 138);
          const linkText = `Official Link: ${src.url}`;
          doc.textWithLink(linkText, marginX + 2, y, { url: src.url });
          y += 5.5;
        }
        y += 2;
      }
    }

    // Provenance Breakdown
    if (ans.provenanceBreakdown) {
      ensureSpace(14);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(24, 24, 27);
      doc.text('EXPLAINABILITY & SOURCE PROVENANCE', marginX, y);
      y += 4.3;
      if (ans.provenanceBreakdown.verifiedStatutoryPoints?.length > 0) {
        writeWrapped(
          `Verified Statutory Basis: ${ans.provenanceBreakdown.verifiedStatutoryPoints.join(' | ')}`,
          { size: 8.3, color: [63, 63, 70], lineHeightMm: 4 }
        );
      }
      if (ans.provenanceBreakdown.judgmentContextPoints?.length > 0) {
        writeWrapped(
          `Retrieved Court Precedent: ${ans.provenanceBreakdown.judgmentContextPoints.join(' | ')}`,
          { size: 8.3, color: [63, 63, 70], lineHeightMm: 4 }
        );
      }
      if (ans.provenanceBreakdown.aiSynthesisNote) {
        writeWrapped(`AI Plain-Language Synthesis: ${ans.provenanceBreakdown.aiSynthesisNote}`, {
          size: 8.3,
          color: [63, 63, 70],
          lineHeightMm: 4,
        });
      }
      y += 3;
    }

    writeSection('7. Limitations & When Legal Assistance Is Necessary', ans.limitationsAndLegalHelp);
  });

  // Footer across all pages
  const totalPages = doc.getNumberOfPages();
  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    doc.setPage(pageNum);
    doc.setDrawColor(214, 211, 209);
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(113, 113, 122);
    doc.text(
      'NyayaSahaya · Educational Legal Reference · Emergency: 112 · Women Helpline: 181 · NALSA: 15100',
      marginX,
      pageHeight - 8.5
    );
    doc.text(`Page ${pageNum} of ${totalPages}`, pageWidth - marginX - 18, pageHeight - 8.5);
  }

  doc.save(filename);
}

function el(
  tag: keyof HTMLElementTagNameMap,
  styles: Record<string, string>,
  text?: string
): HTMLElement {
  const node = document.createElement(tag);
  Object.assign(node.style, styles);
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

async function buildUnicodeDomLegalPdf(entries: ExportLegalEntry[], filename: string): Promise<void> {
  const container = el('div', {
    position: 'fixed',
    left: '-12000px',
    top: '0',
    width: '794px',
    padding: '32px',
    backgroundColor: '#FFFFFF',
    color: '#18181B',
    fontFamily:
      'system-ui, -apple-system, "Noto Sans", "Noto Sans Telugu", "Noto Sans Devanagari", "Noto Sans Kannada", sans-serif',
    fontSize: '13px',
    lineHeight: '1.55',
    boxSizing: 'border-box',
    zIndex: '-1',
  });

  // Header
  const header = el('div', {
    backgroundColor: '#172554',
    color: '#FFFFFF',
    padding: '18px 20px',
    borderRadius: '8px',
    marginBottom: '14px',
  });
  header.appendChild(
    el('div', { fontSize: '18px', fontWeight: '700', marginBottom: '4px' }, 'NyayaSahaya — Grounded Legal Information Record')
  );
  header.appendChild(
    el(
      'div',
      { fontSize: '11.5px', color: '#DBEAFE' },
      `Generated: ${new Date().toLocaleString()} · India Helplines: 112 (Emergency) · 181 (Women) · 15100 (NALSA)`
    )
  );
  container.appendChild(header);

  entries.forEach((entry, idx) => {
    const ans = entry.structured;
    const card = el('div', {
      border: '1px solid #D6D3D1',
      borderRadius: '8px',
      padding: '18px',
      marginBottom: '18px',
      backgroundColor: '#FFFFFF',
    });

    const qBox = el('div', {
      backgroundColor: '#F3EFE9',
      border: '1px solid #E7E5E4',
      borderRadius: '6px',
      padding: '12px 14px',
      marginBottom: '14px',
    });
    qBox.appendChild(
      el(
        'div',
        { fontSize: '11px', color: '#52525B', fontWeight: '600', marginBottom: '4px' },
        `${entries.length > 1 ? `Inquiry ${idx + 1} · ` : ''}Question (${LANG_LABEL[entry.questionLang]} → ${LANG_LABEL[entry.answerLang]})`
      )
    );
    qBox.appendChild(el('div', { fontSize: '14px', fontWeight: '600', color: '#09090B' }, entry.questionText));
    card.appendChild(qBox);

    if (entry.triage) {
      const triageBox = el('div', {
        backgroundColor: entry.triage.isEmergency ? '#FEF2F2' : '#FAF8F5',
        border: entry.triage.isEmergency ? '1px solid #FCA5A5' : '1px solid #E7E5E4',
        borderRadius: '6px',
        padding: '10px 12px',
        marginBottom: '12px',
        fontSize: '11.5px',
        color: entry.triage.isEmergency ? '#7F1D1D' : '#1E3A8A',
      });
      triageBox.textContent =
        `Calibrated Assessment (${entry.triage.model}): ${
          DOMAIN_LABELS[entry.triage.legalDomain] || entry.triage.legalDomain
        } · Urgency: ${entry.triage.urgencyScore.toFixed(1)}/${entry.triage.urgencyMaxScore}` +
        (entry.triage.recommendsFreeLegalAid ? ' · Eligible for Free NALSA Legal Aid (15100)' : '');
      card.appendChild(triageBox);
    }

    const addSection = (title: string, text: string) => {
      if (!text || !text.trim()) return;
      const sec = el('div', { marginBottom: '12px' });
      sec.appendChild(
        el(
          'div',
          {
            fontSize: '11px',
            fontWeight: '700',
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            color: '#172554',
            marginBottom: '4px',
          },
          title
        )
      );
      sec.appendChild(el('div', { fontSize: '13px', color: '#18181B', whiteSpace: 'pre-wrap' }, text));
      card.appendChild(sec);
    };

    addSection('1. Understanding Your Situation', ans.problemUnderstanding);
    addSection(
      '2A. Enacted Statutory Provisions (Acts & Sections)',
      ans.statutoryProvisions || ans.relevantLegalProvisions
    );
    addSection(
      '2B. Judicial Interpretations (Court Precedents)',
      ans.judicialInterpretations ||
        'No separate court precedent interpretation was retrieved for this query; see statutory provisions.'
    );
    addSection('3. Your Possible Rights', ans.userRights);
    addSection('4. Available Legal Remedies', ans.availableRemedies);

    if (ans.practicalNextSteps && ans.practicalNextSteps.length > 0) {
      const stepsDiv = el('div', { marginBottom: '12px' });
      stepsDiv.appendChild(
        el(
          'div',
          { fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', color: '#172554', marginBottom: '4px' },
          '5. Practical Next Steps'
        )
      );
      ans.practicalNextSteps.forEach((step, sIdx) => {
        stepsDiv.appendChild(el('div', { fontSize: '12.5px', marginBottom: '3px', paddingLeft: '6px' }, `${sIdx + 1}. ${step}`));
      });
      card.appendChild(stepsDiv);
    }

    // Cited Sources
    const srcWrap = el('div', { marginBottom: '12px' });
    srcWrap.appendChild(
      el(
        'div',
        { fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', color: '#172554', marginBottom: '6px' },
        '6. Retrieved Authoritative Sources, Excerpts & Original Links'
      )
    );
    const sources = ans.officialSources || [];
    if (sources.length === 0) {
      srcWrap.appendChild(
        el(
          'div',
          { fontSize: '12px', color: '#52525B', backgroundColor: '#FAF8F5', padding: '10px', borderRadius: '6px' },
          'No authoritative corpus source met the retrieval threshold. Verify laws directly at https://www.indiacode.nic.in/ | https://main.sci.gov.in/ | https://nalsa.gov.in/'
        )
      );
    } else {
      sources.forEach((src) => {
        const sCard = el('div', {
          backgroundColor: '#FAF8F5',
          border: '1px solid #E7E5E4',
          borderRadius: '6px',
          padding: '10px 12px',
          marginBottom: '8px',
        });
        sCard.appendChild(el('div', { fontSize: '10.5px', fontWeight: '700', color: '#172554' }, src.sourceType));
        sCard.appendChild(el('div', { fontSize: '13px', fontWeight: '700', color: '#09090B', marginTop: '2px' }, src.title));
        sCard.appendChild(
          el(
            'div',
            { fontSize: '11.5px', color: '#52525B', marginTop: '2px' },
            `Sections: ${src.sectionRef}${src.authority ? ` · ${src.authority}` : ''}`
          )
        );
        if (src.excerpt) {
          sCard.appendChild(
            el(
              'div',
              {
                fontSize: '11.5px',
                color: '#27272A',
                backgroundColor: '#FFFFFF',
                border: '1px solid #E7E5E4',
                borderRadius: '4px',
                padding: '7px 9px',
                marginTop: '6px',
              },
              `“${src.excerpt}”`
            )
          );
        }
        if (src.url) {
          sCard.appendChild(
            el('div', { fontSize: '11px', fontWeight: '600', color: '#1E3A8A', marginTop: '5px' }, `Original Source: ${src.url}`)
          );
        }
        srcWrap.appendChild(sCard);
      });
    }
    card.appendChild(srcWrap);

    addSection('7. Limitations & When Legal Assistance Is Necessary', ans.limitationsAndLegalHelp);
    container.appendChild(card);
  });

  document.body.appendChild(container);
  try {
    const canvas = await toCanvas(container, {
      pixelRatio: 2,
      backgroundColor: '#FFFFFF',
    });

    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 8;
    const printW = pageW - margin * 2;
    const printH = pageH - margin * 2;

    const pxPerMm = canvas.width / printW;
    const sliceHeightPx = Math.floor(printH * pxPerMm);
    let offsetPx = 0;
    let pageIdx = 0;

    while (offsetPx < canvas.height) {
      const currentSliceH = Math.min(sliceHeightPx, canvas.height - offsetPx);
      const sliceCanvas = document.createElement('canvas');
      sliceCanvas.width = canvas.width;
      sliceCanvas.height = currentSliceH;
      const ctx = sliceCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
        ctx.drawImage(canvas, 0, offsetPx, canvas.width, currentSliceH, 0, 0, canvas.width, currentSliceH);
      }

      if (pageIdx > 0) pdf.addPage();
      const renderedMmH = currentSliceH / pxPerMm;
      pdf.addImage(sliceCanvas.toDataURL('image/png'), 'PNG', margin, margin, printW, renderedMmH, undefined, 'FAST');

      offsetPx += currentSliceH;
      pageIdx += 1;
    }

    pdf.save(filename);
  } finally {
    if (container.parentNode) {
      container.parentNode.removeChild(container);
    }
  }
}

export async function exportLegalEntriesToPdf(entries: ExportLegalEntry[]): Promise<string> {
  if (!entries || entries.length === 0) {
    throw new Error('Ask at least one legal question before downloading a PDF.');
  }
  const filename = slugifyFilename(entries[0].questionText || 'consultation');
  if (containsNonLatinScript(entries)) {
    await buildUnicodeDomLegalPdf(entries, filename);
  } else {
    buildVectorLegalPdf(entries, filename);
  }
  return filename;
}
