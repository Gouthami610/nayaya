import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookCheck,
  ExternalLink,
  FileUp,
  Loader2,
  MessageSquarePlus,
  Send,
  Trash2,
  CheckCircle2,
  HelpCircle,
  Radio,
  ShieldAlert,
  PhoneCall,
  Download,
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
import { LanguageSelector } from './LanguageSelector';
import { VoiceInputControl, VoiceOutputControl } from './VoiceAssistant';
import { LiveVoiceStudio } from './LiveVoiceStudio';
import { exportLegalEntriesToPdf, ExportLegalEntry } from '../lib/pdfExport';

interface OfficialSourceItem {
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
  matchedKeywords?: string[];
}

interface StructuredLegalAnswer {
  problemUnderstanding: string;
  statutoryProvisions?: string;
  judicialInterpretations?: string;
  relevantLegalProvisions: string;
  userRights: string;
  availableRemedies: string;
  practicalNextSteps: string[];
  officialSources: OfficialSourceItem[];
  limitationsAndLegalHelp: string;
  uncertaintyFlag: boolean;
  insufficientEvidence?: boolean;
  uncertaintyReason?: string;
  provenanceBreakdown: {
    verifiedStatutoryPoints: string[];
    judgmentContextPoints: string[];
    generalExplanationNote: string;
    aiSynthesisNote: string;
  };
}

interface CalibratedTriageResult {
  model: string;
  isEmergency: boolean;
  emergencyProbability: number;
  recommendsFreeLegalAid: boolean;
  freeLegalAidProbability: number;
  legalDomain: string;
  legalDomainConfidence: number;
  urgencyScore: number;
  urgencyMaxScore: number;
  urgencyLabel: string;
}

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  questionLang: SupportedLang;
  answerLang: SupportedLang;
  structured?: StructuredLegalAnswer;
  triage?: CalibratedTriageResult | null;
  retrievedSources?: Array<{
    id: string;
    title: string;
    actName?: string;
    sectionRef: string;
    sourceType: string;
    authority: string;
    excerpt?: string;
    officialUrl: string;
    score: number;
    retrievalMode: string;
  }>;
}

interface SavedThread {
  id: string;
  title: string;
  questionLang: SupportedLang;
  answerLang: SupportedLang;
}

interface LegalChatProps {
  user: User | null;
  initialPrompt?: string;
  autoFocusVoice?: boolean;
  defaultQuestionLang: SupportedLang;
  defaultAnswerLang: SupportedLang;
  onFindProviders?: (category?: string) => void;
}

const EXAMPLE_QUESTIONS = [
  'My husband and in-laws are harassing me for dowry. What can I do?',
  'What are my rights under the Domestic Violence Act?',
  'How can I apply for maintenance?',
  'What are my rights regarding residence in the matrimonial home?',
  'What happens if someone files a false criminal complaint?',
  'What are my options regarding child custody?',
];

const DOMAIN_LABELS: Record<string, string> = {
  domestic_violence_pwdva: 'Domestic Violence & Residence (PWDVA 2005)',
  dowry_harassment_498a: 'Dowry Harassment & Cruelty (Sec 498A / BNS 85)',
  maintenance_alimony: 'Maintenance & Financial Support (Sec 125 CrPC / BNSS 144)',
  child_custody: 'Child Custody & Guardianship',
  police_fir_quashing: 'FIR, Police Procedure & Criminal Safeguards',
  other: 'General / Other Indian Legal Matter',
};

export const LegalChat: React.FC<LegalChatProps> = ({
  user,
  initialPrompt = '',
  autoFocusVoice = false,
  defaultQuestionLang,
  defaultAnswerLang,
  onFindProviders,
}) => {
  const [workspaceMode, setWorkspaceMode] = useState<'text' | 'live'>('text');
  const [questionLang, setQuestionLang] = useState<SupportedLang>(defaultQuestionLang);
  const [answerLang, setAnswerLang] = useState<SupportedLang>(defaultAnswerLang);
  const [inputText, setInputText] = useState(initialPrompt);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [savedThreads, setSavedThreads] = useState<SavedThread[]>([]);
  const [exportingPdfId, setExportingPdfId] = useState<string | null>(null);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);

  // Optional supporting document attachment inside chat
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [attachedContext, setAttachedContext] = useState<string>('');
  const [docConsent, setDocConsent] = useState<boolean>(false);
  const [isExtractingDoc, setIsExtractingDoc] = useState<boolean>(false);

  useEffect(() => {
    if (initialPrompt) setInputText(initialPrompt);
  }, [initialPrompt]);

  useEffect(() => {
    setQuestionLang(defaultQuestionLang);
    setAnswerLang(defaultAnswerLang);
  }, [defaultQuestionLang, defaultAnswerLang]);

  // Listen to user's private saved conversations in Firestore
  useEffect(() => {
    if (!user) {
      setSavedThreads([]);
      return;
    }
    const readTs = (val: unknown): number => {
      if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
        return (val as { toMillis: () => number }).toMillis();
      }
      return 0;
    };
    const convPath = `users/${user.uid}/conversations`;
    const q = query(
      collection(db, convPath),
      where('ownerUid', '==', user.uid),
      limit(25)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const sorted = [...snap.docs].sort(
          (a, b) =>
            readTs(b.data().updatedAt ?? b.data().createdAt) -
            readTs(a.data().updatedAt ?? a.data().createdAt)
        );
        const list: SavedThread[] = sorted.map((d) => ({
          id: d.id,
          title: String(d.data().title || 'Legal Inquiry'),
          questionLang: (d.data().questionLang as SupportedLang) || 'en',
          answerLang: (d.data().answerLang as SupportedLang) || 'en',
        }));
        setSavedThreads(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, convPath)
    );
    return () => unsub();
  }, [user]);

  useEffect(() => {
    if (!user || !activeThreadId) return;
    const readTs = (val: unknown): number => {
      if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
        return (val as { toMillis: () => number }).toMillis();
      }
      return 0;
    };
    const msgPath = `users/${user.uid}/conversations/${activeThreadId}/messages`;
    const q = query(
      collection(db, msgPath),
      where('ownerUid', '==', user.uid),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const sorted = [...snap.docs].sort(
          (a, b) =>
            readTs(a.data().createdAt) - readTs(b.data().createdAt) ||
            a.id.localeCompare(b.id)
        );
        const loaded: ChatTurn[] = sorted.map((d) => {
          const data = d.data();
          let structured: StructuredLegalAnswer | undefined;
          let text = String(data.content || '');
          if (data.role === 'assistant') {
            try {
              const maybe = JSON.parse(text);
              if (maybe && maybe.problemUnderstanding) {
                structured = maybe as StructuredLegalAnswer;
                text = maybe.problemUnderstanding;
              }
            } catch {
              // plain text fallback
            }
          }
          return {
            id: d.id,
            role: data.role === 'assistant' ? 'assistant' : 'user',
            text,
            questionLang: (data.questionLang as SupportedLang) || 'en',
            answerLang: (data.answerLang as SupportedLang) || 'en',
            structured,
          };
        });
        setTurns(loaded);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, msgPath)
    );
    return () => unsub();
  }, [user, activeThreadId]);

  const handleLoadThread = (threadId: string) => {
    if (!user) return;
    setActiveThreadId(threadId);
  };

  const handleDeleteThread = async (threadId: string) => {
    if (!user) return;
    const convDocPath = `users/${user.uid}/conversations/${threadId}`;
    try {
      await deleteDoc(doc(db, convDocPath));
      if (activeThreadId === threadId) {
        setActiveThreadId(null);
        setTurns([]);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, convDocPath);
    }
  };

  const handleAttachSupportingFile = async (file: File | null) => {
    setAttachedFile(file);
    setAttachedContext('');
    if (!file) return;
    if (!docConsent) {
      setErrorMsg('Please tick the consent box before extracting text from a supporting document.');
      return;
    }
    setErrorMsg(null);
    setIsExtractingDoc(true);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('consentGranted', 'true');
      form.append('targetLang', answerLang);
      const { data } = await apiClient.post<{ extractedText: string }>('/documents/analyze', form);
      setAttachedContext(data.extractedText || '');
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Unable to read attached document.'));
      setAttachedFile(null);
    } finally {
      setIsExtractingDoc(false);
    }
  };

  const persistTurnToFirestore = async (
    threadId: string,
    userText: string,
    assistantStructured: StructuredLegalAnswer,
    sourceTitles: string[]
  ) => {
    if (!user || !user.emailVerified) return;

    const convDocPath = `users/${user.uid}/conversations/${threadId}`;
    const isNew = activeThreadId !== threadId;
    try {
      if (isNew) {
        await setDoc(doc(db, convDocPath), {
          ownerUid: user.uid,
          title: userText.slice(0, 140),
          questionLang,
          answerLang,
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const userMsgId = `msg_u_${Date.now()}`;
      await setDoc(doc(db, `${convDocPath}/messages/${userMsgId}`), {
        ownerUid: user.uid,
        role: 'user',
        content: userText.slice(0, 15500),
        questionLang,
        answerLang,
        sourceRefs: [],
        createdAt: serverTimestamp(),
      });

      const assistantMsgId = `msg_a_${Date.now() + 1}`;
      let payloadObj: StructuredLegalAnswer = assistantStructured;
      let serialized = JSON.stringify(payloadObj);
      if (serialized.length > 15500) {
        payloadObj = {
          ...assistantStructured,
          officialSources: (assistantStructured.officialSources || []).map((src) => ({
            ...src,
            excerpt: src.excerpt ? src.excerpt.slice(0, 220) : src.excerpt,
            matchedKeywords: undefined,
          })),
        };
        serialized = JSON.stringify(payloadObj);
      }
      if (serialized.length > 15500) {
        payloadObj = {
          ...payloadObj,
          problemUnderstanding: payloadObj.problemUnderstanding.slice(0, 1800),
          statutoryProvisions: (payloadObj.statutoryProvisions || '').slice(0, 2200),
          judicialInterpretations: (payloadObj.judicialInterpretations || '').slice(0, 1800),
          relevantLegalProvisions: payloadObj.relevantLegalProvisions.slice(0, 2200),
          userRights: payloadObj.userRights.slice(0, 1800),
          availableRemedies: payloadObj.availableRemedies.slice(0, 1800),
          limitationsAndLegalHelp: payloadObj.limitationsAndLegalHelp.slice(0, 1200),
          officialSources: (payloadObj.officialSources || []).slice(0, 4).map((src) => ({
            title: src.title,
            actName: src.actName,
            sectionRef: src.sectionRef,
            sourceType: src.sourceType,
            authority: src.authority,
            excerpt: (src.excerpt || '').slice(0, 140),
            url: src.url,
          })),
        };
        serialized = JSON.stringify(payloadObj);
      }
      await setDoc(doc(db, `${convDocPath}/messages/${assistantMsgId}`), {
        ownerUid: user.uid,
        role: 'assistant',
        content: serialized,
        questionLang,
        answerLang,
        sourceRefs: sourceTitles.slice(0, 10).map((s) => s.slice(0, 190)),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, convDocPath);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || isLoading) return;

    setErrorMsg(null);
    const userTurn: ChatTurn = {
      id: `local_u_${Date.now()}`,
      role: 'user',
      text: trimmed,
      questionLang,
      answerLang,
    };

    const nextTurns = [...turns, userTurn];
    setTurns(nextTurns);
    setInputText('');
    setIsLoading(true);

    try {
      const historyPayload = turns.slice(-4).map((t) => ({
        role: t.role,
        content: t.structured ? t.structured.problemUnderstanding : t.text,
      }));

      const [legalRes, triageData] = await Promise.all([
        apiClient.post<{
          answer: StructuredLegalAnswer;
          retrievedSources: ChatTurn['retrievedSources'];
        }>('/legal/ask', {
          question: trimmed,
          questionLang,
          answerLang,
          history: historyPayload,
          documentContext: attachedContext || undefined,
        }),
        apiClient
          .post<CalibratedTriageResult>('/triage/decide', {
            text: attachedContext ? `${trimmed}\n${attachedContext.slice(0, 1200)}` : trimmed,
          })
          .then((r) => r.data)
          .catch(() => null),
      ]);

      const { data } = legalRes;

      const assistantTurn: ChatTurn = {
        id: `local_a_${Date.now()}`,
        role: 'assistant',
        text: data.answer.problemUnderstanding,
        questionLang,
        answerLang,
        structured: data.answer,
        triage: triageData,
        retrievedSources: data.retrievedSources,
      };

      setTurns([...nextTurns, assistantTurn]);

      if (user && user.emailVerified) {
        const threadId = activeThreadId || `conv_${Date.now()}`;
        if (!activeThreadId) setActiveThreadId(threadId);
        const sourceTitles = (data.retrievedSources || []).map((s) => s.title);
        await persistTurnToFirestore(threadId, trimmed, data.answer, sourceTitles);
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to reach legal assistant service.'));
    } finally {
      setIsLoading(false);
    }
  };

  const buildFullSpeechText = (ans: StructuredLegalAnswer): string => {
    const provisionsSpeech =
      ans.statutoryProvisions || ans.judicialInterpretations
        ? [ans.statutoryProvisions, ans.judicialInterpretations].filter(Boolean).join(' ')
        : ans.relevantLegalProvisions;
    return [
      ans.problemUnderstanding,
      provisionsSpeech,
      ans.userRights,
      ans.availableRemedies,
      ans.practicalNextSteps.join('. '),
      ans.limitationsAndLegalHelp,
    ]
      .filter(Boolean)
      .join(' ');
  };

  const buildEntryForTurn = (turnIdx: number, assistantTurn: ChatTurn): ExportLegalEntry | null => {
    if (!assistantTurn.structured) return null;
    let precedingQuestion = 'Legal Question';
    for (let j = turnIdx - 1; j >= 0; j--) {
      if (turns[j].role === 'user') {
        precedingQuestion = turns[j].text;
        break;
      }
    }
    return {
      questionText: precedingQuestion,
      questionLang: assistantTurn.questionLang,
      answerLang: assistantTurn.answerLang,
      triage: assistantTurn.triage,
      structured: assistantTurn.structured,
    };
  };

  const handleDownloadTurnPdf = async (turnIdx: number, assistantTurn: ChatTurn) => {
    const entry = buildEntryForTurn(turnIdx, assistantTurn);
    if (!entry || exportingPdfId) return;
    setErrorMsg(null);
    setPdfNotice(null);
    setExportingPdfId(assistantTurn.id);
    try {
      const savedName = await exportLegalEntriesToPdf([entry]);
      setPdfNotice(`Saved PDF for offline reading: ${savedName}`);
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Unable to generate PDF download.'));
    } finally {
      setExportingPdfId(null);
    }
  };

  const handleDownloadAllPdf = async () => {
    if (exportingPdfId) return;
    const entries: ExportLegalEntry[] = [];
    turns.forEach((t, idx) => {
      if (t.role === 'assistant' && t.structured) {
        const entry = buildEntryForTurn(idx, t);
        if (entry) entries.push(entry);
      }
    });
    if (entries.length === 0) return;

    setErrorMsg(null);
    setPdfNotice(null);
    setExportingPdfId('all');
    try {
      const savedName = await exportLegalEntriesToPdf(entries);
      setPdfNotice(`Saved full consultation PDF: ${savedName}`);
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Unable to generate consultation PDF.'));
    } finally {
      setExportingPdfId(null);
    }
  };

  const hasAnsweredTurns = turns.some((t) => t.role === 'assistant' && Boolean(t.structured));

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Sidebar: Conversation History & Example Questions */}
        <aside className="lg:col-span-4 space-y-6">
          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-lg font-semibold text-zinc-950">Legal Assistant</h2>
              <button
                type="button"
                onClick={() => {
                  setActiveThreadId(null);
                  setTurns([]);
                  setAttachedFile(null);
                  setAttachedContext('');
                }}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F3EFE9] text-zinc-900 text-xs font-semibold hover:bg-stone-200 transition-colors cursor-pointer"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                New Question
              </button>
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Ask in Telugu, Hindi, Kannada, or English, and choose a different language for your answer. Answers are grounded strictly in verified Indian statutes and NALSA resources.
            </p>
          </div>

          {onFindProviders && (
            <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-blue-950">
                Guided Support Categories
              </h3>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {[
                  { cat: 'Domestic Violence', q: 'What are my rights under the Domestic Violence Act?' },
                  { cat: 'Dowry Harassment', q: 'My husband and in-laws are harassing me for dowry. What can I do?' },
                  { cat: 'Maintenance', q: 'How can I apply for maintenance?' },
                  { cat: 'Residence Rights', q: 'What are my rights regarding residence in the matrimonial home?' },
                  { cat: 'Child Custody', q: 'What are my options regarding child custody?' },
                  { cat: 'FIR / Quashing Safeguards', q: 'What happens if someone files a false criminal complaint?' },
                ].map((item) => (
                  <button
                    key={item.cat}
                    type="button"
                    onClick={() => setInputText(item.q)}
                    className="min-h-[40px] px-2.5 py-2 rounded-lg border border-stone-200 bg-[#FAF8F5] text-left font-medium text-zinc-900 hover:border-blue-950 cursor-pointer"
                  >
                    {item.cat}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => onFindProviders('all')}
                className="w-full min-h-[42px] px-4 py-2 rounded-lg bg-blue-950 text-white text-xs font-semibold hover:bg-blue-900 cursor-pointer"
              >
                Need an Advocate or Free DLSA? Book Here →
              </button>
            </div>
          )}

          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
            <h3 className="text-xs font-semibold text-zinc-700">Common Questions (Tap to Fill)</h3>
            <div className="space-y-2">
              {EXAMPLE_QUESTIONS.map((q, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setInputText(q)}
                  className="w-full text-left px-3 py-2.5 rounded-lg bg-[#FAF8F5] border border-stone-200 text-xs text-zinc-800 hover:border-blue-900/50 transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {user && (
            <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
              <h3 className="text-xs font-semibold text-zinc-700">Your Private Saved Questions</h3>
              {savedThreads.length === 0 ? (
                <p className="text-xs text-zinc-500">Your saved questions will appear here privately.</p>
              ) : (
                <ul className="space-y-2">
                  {savedThreads.map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleLoadThread(t.id)}
                        className={`flex-1 text-left px-3 py-2 rounded-lg text-xs truncate cursor-pointer ${
                          activeThreadId === t.id
                            ? 'bg-blue-950 text-white font-medium'
                            : 'bg-[#FAF8F5] text-zinc-800 hover:bg-stone-200/70'
                        }`}
                      >
                        {t.title}
                      </button>
                      <button
                        type="button"
                        aria-label="Delete saved conversation"
                        onClick={() => handleDeleteThread(t.id)}
                        className="p-2 rounded-lg text-zinc-500 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </aside>

        {/* Main Conversation Workspace */}
        <section className="lg:col-span-8 space-y-6">
          {/* Interaction Mode Toggle */}
          <div className="bg-white border border-stone-200 rounded-xl p-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setWorkspaceMode('text')}
              className={`flex-1 min-h-[42px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                workspaceMode === 'text'
                  ? 'bg-blue-950 text-white'
                  : 'text-zinc-700 hover:bg-[#FAF8F5]'
              }`}
            >
              Grounded Legal Q&A (Text, Voice & Documents)
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceMode('live')}
              className={`flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                workspaceMode === 'live'
                  ? 'bg-blue-950 text-white'
                  : 'text-zinc-700 hover:bg-[#FAF8F5]'
              }`}
            >
              <Radio className="w-4 h-4" />
              <span>Real-Time Live Voice & Speech Translator</span>
            </button>
          </div>

          {workspaceMode === 'live' ? (
            <LiveVoiceStudio defaultLang={answerLang} />
          ) : (
            <>
          {/* Language & Voice Bar */}
          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
            <LanguageSelector
              questionLang={questionLang}
              answerLang={answerLang}
              onChangeQuestionLang={setQuestionLang}
              onChangeAnswerLang={setAnswerLang}
            />

            <div className="pt-3 border-t border-stone-200">
              <VoiceInputControl
                language={questionLang}
                onTranscriptReady={(txt) => setInputText(txt)}
              />
              {autoFocusVoice && (
                <p className="text-xs text-blue-900 mt-2">
                  Tap "Speak Question" above, speak clearly, and review or edit your words before sending.
                </p>
              )}
            </div>

            {/* Optional Supporting Document Attachment */}
            <div className="pt-3 border-t border-stone-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs text-zinc-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={docConsent}
                    onChange={(e) => setDocConsent(e.target.checked)}
                    className="w-4 h-4 rounded border-stone-300"
                  />
                  <span>I consent to extract text from an attached supporting file for this question</span>
                </label>

                <label className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 bg-[#FAF8F5] text-xs font-medium text-zinc-800 hover:bg-stone-200/60 cursor-pointer">
                  <FileUp className="w-3.5 h-3.5" />
                  <span>{attachedFile ? attachedFile.name : 'Attach Document / Screenshot'}</span>
                  <input
                    type="file"
                    accept=".pdf,.docx,.xlsx,.pptx,.jpg,.jpeg,.png,.txt"
                    className="hidden"
                    onChange={(e) => handleAttachSupportingFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
              {isExtractingDoc && (
                <p className="text-xs text-blue-900 flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Extracting text from attached document...
                </p>
              )}
              {attachedContext && (
                <p className="text-xs text-emerald-800 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Document text attached ({attachedContext.length} chars). Claims inside will be treated as unverified user context.
                </p>
              )}
            </div>
          </div>

          {/* Question Input Box */}
          <form onSubmit={handleSubmit} className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
            <label htmlFor="legal-question-input" className="block text-sm font-semibold text-zinc-900">
              Write or edit your legal question
            </label>
            <textarea
              id="legal-question-input"
              rows={3}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Describe your situation in simple words (or ask a follow-up question)..."
              className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] p-3.5 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-blue-900"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-zinc-500">
                Educational guidance only · Not legal advice or outcome prediction
              </p>
              <button
                type="submit"
                disabled={isLoading || !inputText.trim()}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-950 text-white text-sm font-semibold hover:bg-blue-900 transition-colors cursor-pointer disabled:opacity-50"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Retrieving Verified Law...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    Ask Legal Assistant
                  </>
                )}
              </button>
            </div>
          </form>

          {errorMsg && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3 text-sm text-red-900">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Conversation Turns */}
          <div className="space-y-6">
            {hasAnsweredTurns && (
              <div className="bg-white border border-stone-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-zinc-700">
                  <span className="font-semibold text-zinc-950">Offline Reference:</span> Save your explained rights, remedies, and verified source links.
                  {pdfNotice && (
                    <span className="block text-emerald-800 font-medium mt-0.5">{pdfNotice}</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleDownloadAllPdf}
                  disabled={exportingPdfId !== null}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 bg-[#FAF8F5] text-xs font-semibold text-blue-950 hover:bg-stone-200/70 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {exportingPdfId === 'all' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>{exportingPdfId === 'all' ? 'Generating PDF...' : 'Download All as PDF'}</span>
                </button>
              </div>
            )}

            {turns.length === 0 && (
              <div className="bg-white border border-stone-200 rounded-xl p-8 text-center space-y-2">
                <HelpCircle className="w-8 h-8 text-blue-900 mx-auto" />
                <h3 className="text-base font-semibold text-zinc-900">Ready when you are</h3>
                <p className="text-sm text-zinc-600 max-w-md mx-auto">
                  Select a common question on the left, type your own question, or speak in Telugu, Hindi, Kannada, or English.
                </p>
              </div>
            )}

            {turns.map((turn, turnIdx) => (
              <div
                key={turn.id}
                className={`rounded-xl border p-6 space-y-5 ${
                  turn.role === 'user'
                    ? 'bg-[#F3EFE9] border-stone-200'
                    : 'bg-white border-stone-200'
                }`}
              >
                {turn.role === 'user' ? (
                  <div className="space-y-1">
                    <p className="text-xs text-zinc-500">
                      Your Question · {turn.questionLang.toUpperCase()} → {turn.answerLang.toUpperCase()}
                    </p>
                    <p className="text-base font-medium text-zinc-950">{turn.text}</p>
                  </div>
                ) : turn.structured ? (
                  <div className="space-y-5">
                    {turn.triage && (
                      <div className="space-y-3">
                        {turn.triage.isEmergency && (
                          <div className="bg-red-50 border border-red-300 rounded-lg p-4 flex items-start gap-3 text-xs text-red-950">
                            <PhoneCall className="w-5 h-5 shrink-0 mt-0.5 text-red-700" />
                            <div className="space-y-1">
                              <p className="font-semibold text-sm">Urgent Safety Notice — Seek Immediate Help</p>
                              <p className="leading-relaxed">
                                If anyone is in physical danger right now, call <strong>112 (Emergency)</strong>, <strong>181 (Women Helpline)</strong>, or visit your nearest police station / Sakhi One Stop Centre immediately. This portal is an educational guide, not an emergency dispatch service.
                              </p>
                            </div>
                          </div>
                        )}
                        <div className="rounded-lg bg-[#FAF8F5] border border-stone-200 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div className="flex items-center gap-2">
                            <ShieldAlert className="w-4 h-4 text-blue-900 shrink-0" />
                            <span>
                              <strong>Calibrated Assessment ({turn.triage.model}):</strong>{' '}
                              {DOMAIN_LABELS[turn.triage.legalDomain] || turn.triage.legalDomain}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-4 text-zinc-700">
                            <span>
                              Urgency: <strong>{turn.triage.urgencyScore.toFixed(1)}/{turn.triage.urgencyMaxScore}</strong>
                            </span>
                            {turn.triage.recommendsFreeLegalAid && (
                              <span className="font-semibold text-emerald-800">
                                Eligible for Free NALSA Legal Aid (15100)
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {turn.structured.insufficientEvidence ? (
                      <div className="bg-amber-50 border border-amber-300 rounded-lg p-4 flex items-start gap-3 text-xs text-amber-950">
                        <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-800" />
                        <div className="space-y-1">
                          <p className="font-semibold text-sm">Insufficient Verified Evidence Retrieved</p>
                          <p className="leading-relaxed">
                            {turn.structured.uncertaintyReason ||
                              'No authoritative entries in our verified Indian statutory and Supreme Court corpus matched this query strongly enough to ground an answer. To prevent fabricated citations, no legal sections or case links were generated.'}
                          </p>
                        </div>
                      </div>
                    ) : (
                      turn.structured.uncertaintyFlag && (
                        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 flex items-start gap-2.5 text-xs text-amber-950">
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>
                            <strong>Partial Verification Notice:</strong>{' '}
                            {turn.structured.uncertaintyReason ||
                              'Some aspects of your question extend beyond our verified statutory corpus. Please confirm details with a NALSA/DLSA advocate.'}
                          </span>
                        </div>
                      )
                    )}

                    <div className="space-y-1.5">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                        1. Understanding Your Situation
                      </h4>
                      <p className="text-sm text-zinc-900 leading-relaxed">{turn.structured.problemUnderstanding}</p>
                    </div>

                    {/* 2. Distinct Statutory Provisions vs Judicial Interpretations */}
                    <div className="space-y-3 pt-3 border-t border-stone-200">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-blue-950">
                        2. Legal Framework: Statutory Law vs. Judicial Interpretations
                      </h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="p-4 rounded-lg bg-[#FAF8F5] border border-stone-200 space-y-1.5">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-950">
                            A. Enacted Statutory Provisions (Acts & Sections)
                          </p>
                          <p className="text-sm text-zinc-900 leading-relaxed">
                            {turn.structured.statutoryProvisions || turn.structured.relevantLegalProvisions}
                          </p>
                        </div>
                        <div className="p-4 rounded-lg bg-[#FAF8F5] border border-stone-200 space-y-1.5">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-900">
                            B. Judicial Interpretations (Court Precedents)
                          </p>
                          <p className="text-sm text-zinc-900 leading-relaxed">
                            {turn.structured.judicialInterpretations ||
                              'No separate court precedent interpretation was retrieved for this query; see statutory provisions.'}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-3 border-t border-stone-200">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                        3. Your Possible Rights
                      </h4>
                      <p className="text-sm text-zinc-900 leading-relaxed">{turn.structured.userRights}</p>
                    </div>

                    <div className="space-y-1.5 pt-3 border-t border-stone-200">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                        4. Available Legal Remedies
                      </h4>
                      <p className="text-sm text-zinc-900 leading-relaxed">{turn.structured.availableRemedies}</p>
                    </div>

                    <div className="space-y-2 pt-3 border-t border-stone-200">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                        5. Practical Next Steps
                      </h4>
                      <ol className="list-decimal pl-5 space-y-1.5 text-sm text-zinc-900">
                        {turn.structured.practicalNextSteps.map((step, i) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ol>
                    </div>

                    {/* 6. Grounded Authoritative Sources, Section Numbers, Excerpts & Links */}
                    <div className="space-y-3 pt-3 border-t border-stone-200">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                        <BookCheck className="w-4 h-4 text-blue-900" />
                        6. Retrieved Authoritative Sources, Excerpts & Original Links
                      </h4>
                      {(turn.structured.officialSources || []).length === 0 ? (
                        <div className="p-4 rounded-lg bg-[#FAF8F5] border border-stone-200 text-xs text-zinc-700 space-y-2">
                          <p>
                            No authoritative statutory or judicial documents met our minimum retrieval threshold for this query. Consult primary portals directly:
                          </p>
                          <div className="flex flex-wrap gap-4">
                            <a
                              href="https://www.indiacode.nic.in/"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-blue-900 hover:underline"
                            >
                              India Code (Official Acts)
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            <a
                              href="https://main.sci.gov.in/"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-blue-900 hover:underline"
                            >
                              Supreme Court of India
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            <a
                              href="https://nalsa.gov.in/"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-blue-900 hover:underline"
                            >
                              NALSA Legal Aid (15100)
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {(turn.structured.officialSources || []).map((src, i) => (
                            <div key={i} className="p-4 rounded-lg bg-[#FAF8F5] border border-stone-200 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span
                                  className={`text-[11px] font-semibold uppercase tracking-wider ${
                                    src.sourceType === 'Official Court Precedent'
                                      ? 'text-amber-900'
                                      : 'text-blue-950'
                                  }`}
                                >
                                  {src.sourceType}
                                </span>
                                {typeof src.score === 'number' && (
                                  <span className="text-[11px] font-mono tabular-nums text-zinc-500">
                                    Match: {(src.score * 100).toFixed(0)}% ({src.retrievalMode || 'hybrid'})
                                  </span>
                                )}
                              </div>

                              <div>
                                <p className="text-sm font-semibold text-zinc-950">{src.title}</p>
                                <p className="text-xs text-zinc-600 mt-0.5">
                                  <strong>Legal Sections / Reference:</strong>{' '}
                                  <span className="font-mono text-zinc-900">{src.sectionRef}</span>
                                  {src.authority ? ` · ${src.authority}` : ''}
                                </p>
                              </div>

                              {src.excerpt && (
                                <blockquote className="text-xs text-zinc-800 leading-relaxed bg-white border border-stone-200 rounded-md p-3">
                                  “{src.excerpt}”
                                </blockquote>
                              )}

                              {src.url && src.url.startsWith('https://') && (
                                <a
                                  href={src.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-900 hover:underline pt-0.5"
                                >
                                  Original Source: {src.url}
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Provenance Separation */}
                    {turn.structured.provenanceBreakdown && (
                      <div className="rounded-lg bg-[#FAF8F5] border border-stone-200 p-4 space-y-2 text-xs text-zinc-700">
                        <p className="font-semibold text-zinc-900">Explainability & Source Provenance</p>
                        {turn.structured.provenanceBreakdown.verifiedStatutoryPoints?.length > 0 && (
                          <p>
                            <span className="font-semibold text-zinc-900">Verified Statutory Basis: </span>
                            {turn.structured.provenanceBreakdown.verifiedStatutoryPoints.join(' · ')}
                          </p>
                        )}
                        {turn.structured.provenanceBreakdown.judgmentContextPoints?.length > 0 && (
                          <p>
                            <span className="font-semibold text-zinc-900">Retrieved Court Precedent: </span>
                            {turn.structured.provenanceBreakdown.judgmentContextPoints.join(' · ')}
                          </p>
                        )}
                        <p>
                          <span className="font-semibold text-zinc-900">AI Plain-Language Synthesis: </span>
                          {turn.structured.provenanceBreakdown.aiSynthesisNote}
                        </p>
                      </div>
                    )}

                    {/* 7. Limitations */}
                    <div className="space-y-1.5 pt-3 border-t border-stone-200">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                        7. Limitations & When Legal Assistance Is Necessary
                      </h4>
                      <p className="text-xs text-zinc-700 leading-relaxed">{turn.structured.limitationsAndLegalHelp}</p>
                    </div>

                    <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                      <VoiceOutputControl
                        text={buildFullSpeechText(turn.structured)}
                        language={turn.answerLang}
                      />
                      <button
                        type="button"
                        onClick={() => handleDownloadTurnPdf(turnIdx, turn)}
                        disabled={exportingPdfId !== null}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-stone-300 bg-[#FAF8F5] text-xs font-semibold text-blue-950 hover:bg-stone-200/70 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {exportingPdfId === turn.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Download className="w-4 h-4" />
                        )}
                        <span>{exportingPdfId === turn.id ? 'Generating PDF...' : 'Download as PDF'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-zinc-900 whitespace-pre-wrap">{turn.text}</p>
                )}
              </div>
            ))}
          </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
