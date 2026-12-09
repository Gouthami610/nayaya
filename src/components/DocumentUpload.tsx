import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileSearch,
  FileUp,
  Loader2,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { SupportedLang } from '../data/legalCorpus';
import { apiClient, extractApiErrorMessage } from '../lib/apiClient';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { LANGUAGE_OPTIONS } from '../lib/i18n';
import { VoiceOutputControl } from './VoiceAssistant';

interface DocumentAnalysisResult {
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  extractedText: string;
  insufficientEvidence?: boolean;
  confidenceLevel?: string;
  analysis: {
    documentType: string;
    extractedClaimsSummary: string;
    plainLanguageExplanation: string;
    legalTerms: { term: string; simpleMeaning: string }[];
    verifiedLegalContext: string;
    recommendedNextSteps: string[];
    cautionNote: string;
  };
  retrievedSources: {
    id: string;
    title: string;
    actName?: string;
    sectionRef: string;
    sourceType: string;
    authority: string;
    excerpt?: string;
    officialUrl: string;
    score?: number;
    retrievalMode?: string;
  }[];
}

interface SavedDocSummary {
  id: string;
  fileName: string;
  extractedSummary: string;
  legalTerms: string[];
}

interface DocumentUploadProps {
  user: User | null;
  defaultLang: SupportedLang;
  onAskFollowUp: (prompt: string) => void;
}

export const DocumentUpload: React.FC<DocumentUploadProps> = ({ user, defaultLang, onAskFollowUp }) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [targetLang, setTargetLang] = useState<SupportedLang>(defaultLang);
  const [consentGranted, setConsentGranted] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<DocumentAnalysisResult | null>(null);
  const [savedDocs, setSavedDocs] = useState<SavedDocSummary[]>([]);
  const [imgFailed, setImgFailed] = useState(false);

  // Follow-up Q&A grounded strictly in uploaded document text
  const [docQuestion, setDocQuestion] = useState('');
  const [docAnswer, setDocAnswer] = useState<{
    answer: string;
    sources: Array<{ title: string; sectionRef: string; officialUrl: string }>;
  } | null>(null);
  const [isAskingDoc, setIsAskingDoc] = useState(false);
  const [docAskError, setDocAskError] = useState<string | null>(null);

  // Optional Decisions API calibrated urgency & domain check
  const [triageSummary, setTriageSummary] = useState<{
    isEmergency: boolean;
    recommendsFreeLegalAid: boolean;
    legalDomain: string;
    urgencyScore: number;
    urgencyMaxScore: number;
    urgencyLabel: string;
  } | null>(null);
  const [isCheckingTriage, setIsCheckingTriage] = useState(false);

  useEffect(() => {
    setTargetLang(defaultLang);
  }, [defaultLang]);

  useEffect(() => {
    if (!user) {
      setSavedDocs([]);
      return;
    }
    const readTs = (val: unknown): number => {
      if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
        return (val as { toMillis: () => number }).toMillis();
      }
      return 0;
    };
    const docsPath = `users/${user.uid}/documents`;
    const q = query(collection(db, docsPath), where('ownerUid', '==', user.uid), limit(25));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const sorted = [...snap.docs].sort((a, b) => readTs(b.data().createdAt) - readTs(a.data().createdAt));
        setSavedDocs(
          sorted.map((d) => ({
            id: d.id,
            fileName: String(d.data().fileName || ''),
            extractedSummary: String(d.data().extractedSummary || ''),
            legalTerms: Array.isArray(d.data().legalTerms) ? (d.data().legalTerms as string[]) : [],
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, docsPath)
    );
    return () => unsub();
  }, [user]);

  const handleFileChange = (file: File | null) => {
    setErrorMsg(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('File exceeds the 10 MB limit. Please upload a smaller PDF, DOCX, JPG, or PNG.');
      return;
    }
    setSelectedFile(file);
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setErrorMsg('Please choose a legal document or image first.');
      return;
    }
    if (!consentGranted) {
      setErrorMsg('Please confirm consent before processing your document.');
      return;
    }

    setErrorMsg(null);
    setDocAnswer(null);
    setDocAskError(null);
    setTriageSummary(null);
    setIsAnalyzing(true);
    try {
      const form = new FormData();
      form.append('file', selectedFile);
      form.append('consentGranted', 'true');
      form.append('targetLang', targetLang);

      const { data } = await apiClient.post<DocumentAnalysisResult>('/documents/analyze', form);
      setResult(data);

      if (user && user.emailVerified) {
        const docId = `doc_${Date.now()}`;
        const docPath = `users/${user.uid}/documents/${docId}`;
        try {
          await setDoc(doc(db, docPath), {
            ownerUid: user.uid,
            fileName: data.fileName.slice(0, 230),
            mimeType: (data.mimeType || 'application/octet-stream').slice(0, 110),
            fileSizeBytes: Math.max(1, Math.min(10485760, data.fileSizeBytes || 1)),
            consentGranted: true,
            extractedSummary: data.analysis.plainLanguageExplanation.slice(0, 11500),
            legalTerms: data.analysis.legalTerms.slice(0, 20).map((t) => `${t.term}: ${t.simpleMeaning}`.slice(0, 115)),
            verifiedSourceTitles: data.retrievedSources.slice(0, 10).map((s) => s.title.slice(0, 190)),
            createdAt: serverTimestamp(),
          });
        } catch (fsErr) {
          handleFirestoreError(fsErr, OperationType.CREATE, docPath);
        }
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Unable to analyze document.'));
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleDeleteSavedDoc = async (docId: string) => {
    if (!user) return;
    const docPath = `users/${user.uid}/documents/${docId}`;
    try {
      await deleteDoc(doc(db, docPath));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, docPath);
    }
  };

  const handleAskDocumentQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!result || !docQuestion.trim() || isAskingDoc) return;
    setDocAskError(null);
    setIsAskingDoc(true);
    try {
      const { data } = await apiClient.post<{
        answer: string;
        sources: Array<{ title: string; sectionRef: string; officialUrl: string }>;
      }>('/documents/ask', {
        fileName: result.fileName,
        extractedText: result.extractedText,
        question: docQuestion.trim(),
        targetLang,
      });
      setDocAnswer(data);
    } catch (err) {
      setDocAskError(extractApiErrorMessage(err, 'Unable to answer question on this document.'));
    } finally {
      setIsAskingDoc(false);
    }
  };

  const handleRunDocumentTriage = async () => {
    if (!result || isCheckingTriage) return;
    setIsCheckingTriage(true);
    try {
      const { data } = await apiClient.post('/triage/decide', {
        text: result.extractedText.slice(0, 6000),
      });
      setTriageSummary(data);
    } catch (err) {
      setDocAskError(extractApiErrorMessage(err, 'Calibrated triage check unavailable right now.'));
    } finally {
      setIsCheckingTriage(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Upload & Consent Column */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="h-40 bg-stone-100 overflow-hidden">
              {!imgFailed ? (
                <img
                  src="/src/assets/images/document_review_desk_1796270942166.jpg"
                  alt="Legal document inspection desk"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-stone-100">
                  <FileSearch className="w-10 h-10 text-blue-900" />
                </div>
              )}
            </div>
            <div className="p-6 space-y-4">
              <h2 className="font-serif text-2xl font-semibold text-zinc-950">
                Understand Your Legal Document
              </h2>
              <p className="text-sm text-zinc-600 leading-relaxed">
                Upload an FIR copy, court notice, summons, petition PDF, spreadsheet, presentation, or screenshot (PDF, DOCX, XLSX, PPTX, JPG, PNG, TXT up to 10 MB).
              </p>

              <form onSubmit={handleAnalyze} className="space-y-4">
                <div>
                  <label htmlFor="doc-lang" className="block text-xs font-semibold text-zinc-700 mb-1.5">
                    Explanation Language
                  </label>
                  <select
                    id="doc-lang"
                    value={targetLang}
                    onChange={(e) => setTargetLang(e.target.value as SupportedLang)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300 bg-white text-sm text-zinc-900"
                  >
                    {LANGUAGE_OPTIONS.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.nativeLabel} ({l.label})
                      </option>
                    ))}
                  </select>
                </div>

                <label className="block border border-dashed border-stone-300 rounded-xl p-5 text-center bg-[#FAF8F5] hover:border-blue-900/60 transition-colors cursor-pointer">
                  <FileUp className="w-7 h-7 text-blue-900 mx-auto mb-2" />
                  <p className="text-sm font-medium text-zinc-900">
                    {selectedFile ? selectedFile.name : 'Tap to choose a document or photo'}
                  </p>
                  <p className="text-xs text-zinc-500 mt-1">
                    {selectedFile
                      ? `${(selectedFile.size / 1024).toFixed(1)} KB · Ready`
                      : 'Supports PDF, DOCX, XLSX, PPTX, JPG, PNG, TXT (max 10 MB)'}
                  </p>
                  <input
                    type="file"
                    accept=".pdf,.docx,.xlsx,.pptx,.jpg,.jpeg,.png,.txt"
                    className="hidden"
                    onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                  />
                </label>

                <label className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#FAF8F5] border border-stone-200 cursor-pointer text-xs text-zinc-700">
                  <input
                    type="checkbox"
                    checked={consentGranted}
                    onChange={(e) => setConsentGranted(e.target.checked)}
                    className="w-4 h-4 mt-0.5 rounded border-stone-300 shrink-0"
                  />
                  <span>
                    <strong>Informed Consent:</strong> I consent to extract text from this document using AI OCR and match it against Indian statutory sources. I understand uploaded allegations are not treated as proven facts.
                  </span>
                </label>

                {errorMsg && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isAnalyzing || !selectedFile || !consentGranted}
                  className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-blue-950 text-white text-sm font-semibold hover:bg-blue-900 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Extracting & Verifying Law...
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      Explain Document Simply
                    </>
                  )}
                </button>
              </form>
            </div>
          </div>

          {user && savedDocs.length > 0 && (
            <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
              <h3 className="text-xs font-semibold text-zinc-700">Your Private Saved Document Summaries</h3>
              <ul className="space-y-2.5">
                {savedDocs.map((d) => (
                  <li key={d.id} className="p-3 rounded-lg bg-[#FAF8F5] border border-stone-200 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-zinc-900 truncate">{d.fileName}</p>
                      <p className="text-xs text-zinc-600 line-clamp-2 mt-0.5">{d.extractedSummary}</p>
                    </div>
                    <button
                      type="button"
                      aria-label="Delete saved document record"
                      onClick={() => handleDeleteSavedDoc(d.id)}
                      className="p-1.5 rounded-md text-zinc-500 hover:text-red-700 hover:bg-red-50 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Analysis Output Column */}
        <div className="lg:col-span-7 space-y-6">
          {!result ? (
            <div className="bg-white border border-stone-200 rounded-xl p-10 text-center space-y-3">
              <FileSearch className="w-10 h-10 text-blue-900 mx-auto" />
              <h3 className="text-lg font-semibold text-zinc-950">Clear Separation of Document Claims & Verified Law</h3>
              <p className="text-sm text-zinc-600 max-w-lg mx-auto leading-relaxed">
                When you upload an FIR, notice, or court paper, we separate what the paper states from independently verified Indian statutory provisions, and explain legal terms in plain language.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-200">
                <div>
                  <p className="text-xs text-zinc-500">
                    {result.analysis.documentType} · {result.fileName}
                  </p>
                  <h3 className="font-serif text-2xl font-semibold text-zinc-950 mt-0.5">
                    Plain-Language Document Breakdown
                  </h3>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800">
                  <CheckCircle2 className="w-4 h-4" />
                  Processed with Consent
                </span>
              </div>

              <div className="rounded-lg bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950">
                <strong>Verification Boundary:</strong> {result.analysis.cautionNote}
              </div>

              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  What This Document States (Extracted From Your File — Unverified Allegations)
                </h4>
                <p className="text-sm text-zinc-900 leading-relaxed">{result.analysis.extractedClaimsSummary}</p>
              </div>

              <div className="space-y-1.5 pt-3 border-t border-stone-200">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  What This Means in Simple Language
                </h4>
                <p className="text-sm text-zinc-900 leading-relaxed">{result.analysis.plainLanguageExplanation}</p>
              </div>

              {result.analysis.legalTerms.length > 0 && (
                <div className="space-y-2.5 pt-3 border-t border-stone-200">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    Legal Terms Found & Simple Meanings
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {result.analysis.legalTerms.map((t, i) => (
                      <div key={i} className="p-3 rounded-lg bg-[#FAF8F5] border border-stone-200">
                        <p className="text-xs font-semibold text-blue-950">{t.term}</p>
                        <p className="text-xs text-zinc-700 mt-1">{t.simpleMeaning}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5 pt-3 border-t border-stone-200">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-blue-950">
                  Independently Verified Indian Legal Context
                </h4>
                <p className="text-sm text-zinc-900 leading-relaxed">{result.analysis.verifiedLegalContext}</p>
              </div>

              <div className="space-y-2 pt-3 border-t border-stone-200">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Practical Next Steps
                </h4>
                <ol className="list-decimal pl-5 space-y-1.5 text-sm text-zinc-900">
                  {result.analysis.recommendedNextSteps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
              </div>

              <div className="space-y-3 pt-3 border-t border-stone-200">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Matched Authoritative Sources, Excerpts & Original Links
                </h4>
                {result.insufficientEvidence || result.retrievedSources.length === 0 ? (
                  <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950">
                    No entries in our verified Indian women’s and matrimonial statutory corpus matched this document strongly enough to cite. Please verify exact statutes on India Code (indiacode.nic.in) or with a DLSA advocate.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {result.retrievedSources.map((src) => (
                      <div key={src.id} className="p-3.5 rounded-lg bg-[#FAF8F5] border border-stone-200 space-y-1.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold uppercase tracking-wider text-[11px] text-blue-950">
                            {src.sourceType}
                          </span>
                          <a
                            href={src.officialUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-blue-900 font-semibold hover:underline"
                          >
                            Verify Original Source
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                        <p className="font-semibold text-zinc-950">{src.title}</p>
                        <p className="text-zinc-600">
                          <strong>Sections:</strong> <span className="font-mono text-zinc-900">{src.sectionRef}</span> · {src.authority}
                        </p>
                        {src.excerpt && (
                          <blockquote className="text-zinc-800 leading-relaxed bg-white border border-stone-200 rounded-md p-2.5">
                            “{src.excerpt}”
                          </blockquote>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Grounded Follow-Up Q&A & Calibrated Triage Inside Uploaded Document */}
              <div className="pt-4 border-t border-stone-200 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-700">
                    Ask a Specific Question About This Document
                  </h4>
                  <button
                    type="button"
                    onClick={handleRunDocumentTriage}
                    disabled={isCheckingTriage}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 bg-[#FAF8F5] text-xs font-semibold text-zinc-800 hover:bg-stone-200/70 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isCheckingTriage ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ShieldAlert className="w-3.5 h-3.5 text-blue-900" />
                    )}
                    <span>Check Calibrated Urgency & Legal Aid Fit</span>
                  </button>
                </div>

                {triageSummary && (
                  <div className={`p-3.5 rounded-lg border text-xs space-y-1 ${
                    triageSummary.isEmergency
                      ? 'bg-red-50 border-red-300 text-red-950'
                      : 'bg-[#FAF8F5] border-stone-200 text-zinc-800'
                  }`}>
                    <p className="font-semibold">
                      Domain: {triageSummary.legalDomain.replace(/_/g, ' ')} · Urgency Score: {triageSummary.urgencyScore.toFixed(1)}/{triageSummary.urgencyMaxScore}
                    </p>
                    <p>{triageSummary.urgencyLabel}</p>
                    {triageSummary.isEmergency && (
                      <p className="font-semibold text-red-800">
                        Immediate Safety Alert: If facing urgent harm, call 112 or Women Helpline 181 right away.
                      </p>
                    )}
                    {triageSummary.recommendsFreeLegalAid && (
                      <p className="text-emerald-800 font-medium">
                        Recommended: Seek free advocate assistance through DLSA / NALSA Helpline 15100.
                      </p>
                    )}
                  </div>
                )}

                <form onSubmit={handleAskDocumentQuestion} className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={docQuestion}
                    onChange={(e) => setDocQuestion(e.target.value)}
                    placeholder="e.g., What dates, sections, or hearing requirements appear in this file?"
                    className="flex-1 min-h-[42px] px-3.5 py-2 rounded-lg border border-stone-300 bg-[#FAF8F5] text-sm text-zinc-900"
                  />
                  <button
                    type="submit"
                    disabled={isAskingDoc || !docQuestion.trim()}
                    className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-950 text-white text-xs font-semibold hover:bg-blue-900 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isAskingDoc ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    <span>Ask About File</span>
                  </button>
                </form>

                {docAskError && (
                  <p className="text-xs text-red-800">{docAskError}</p>
                )}

                {docAnswer && (
                  <div className="p-4 rounded-lg bg-[#FAF8F5] border border-stone-200 space-y-2 text-sm text-zinc-900">
                    <p className="text-xs font-semibold uppercase tracking-wider text-blue-950">
                      Answer Grounded in Uploaded File & Verified Law
                    </p>
                    <p className="whitespace-pre-wrap leading-relaxed">{docAnswer.answer}</p>
                    {docAnswer.sources.length > 0 && (
                      <div className="pt-2 border-t border-stone-200 flex flex-wrap gap-3 text-xs">
                        {docAnswer.sources.map((src, idx) => (
                          <a
                            key={idx}
                            href={src.officialUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-blue-900 font-medium hover:underline"
                          >
                            <span>{src.title}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
                <button
                  type="button"
                  onClick={() =>
                    onAskFollowUp(
                      `I uploaded a ${result.analysis.documentType} (${result.fileName}). Summary: ${result.analysis.extractedClaimsSummary.slice(0, 400)}. What are my rights and next steps?`
                    )
                  }
                  className="min-h-[42px] px-4 py-2 rounded-lg bg-[#F3EFE9] text-zinc-900 border border-stone-300 text-xs font-semibold hover:bg-stone-200 transition-colors cursor-pointer"
                >
                  Continue This Inquiry in Main Legal Assistant
                </button>
              </div>

              <VoiceOutputControl
                text={`${result.analysis.plainLanguageExplanation} ${result.analysis.verifiedLegalContext}`}
                language={targetLang}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
