import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Database,
  KeyRound,
  Layers,
  Lock,
  LogIn,
  Play,
  RefreshCw,
  Scale,
  Server,
  ShieldCheck,
  Table2,
} from 'lucide-react';
import { User, signInWithPopup } from 'firebase/auth';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import {
  auth,
  db,
  FIREBASE_DB_META,
  googleAuthProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import blueprintJson from '../../firebase-blueprint.json';

interface TableColumnSpec {
  name: string;
  sqlType: string;
  keyType?: 'PK' | 'FK' | 'PK / FK';
  references?: string;
  nullable: boolean;
  description: string;
}

interface TableSchemaItem {
  tableName: string;
  domain:
    | 'Citizen Legal Assistance'
    | 'Service Marketplace & Providers'
    | 'Booking & Safety Lifecycle'
    | 'Verified Legal Corpus'
    | 'ML Research & Explainability'
    | 'Planned Feature';
  status: 'Implemented' | 'Planned';
  storageBacking: string;
  simpleSummary: string;
  relationshipSummary: string;
  columns: TableColumnSpec[];
  rowCount: number;
}

interface SampleSqlQuery {
  id: string;
  title: string;
  description: string;
  sql: string;
  containsDemoRowsOnly: boolean;
}

interface DataProvenanceInfo {
  imljdParquetExists: boolean;
  imljdParquetSizeBytes: number;
  savedModelsCount: number;
  latestSavedModelFile: string | null;
  latestSavedModelAt: string | null;
  sqliteFileSizeBytes: number;
  liveCitizenQueriesCount: number;
  liveUploadedDocumentsCount: number;
  refreshedAt: string;
}

interface ArchitectureOverviewResponse {
  databaseEngine: string;
  databaseFileName: string;
  migrationTarget: string;
  cloudAuthAndPersistence: string;
  tables: TableSchemaItem[];
  sampleQueries: SampleSqlQuery[];
  dataProvenance?: DataProvenanceInfo;
}

interface SqlQueryResponse {
  columns: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
}

interface FirestoreConversationRow {
  id: string;
  title: string;
  questionLang: string;
  answerLang: string;
  status: string;
}

interface FirestoreDocumentRow {
  id: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
}

interface FirestoreExperimentRow {
  id: string;
  datasetName: string;
  bestModel: string;
  bestF1: number;
  usedRecords: number;
}

interface WorkflowStep {
  id: string;
  label: string;
  actor: string;
  tablesTouched: string;
  explanation: string;
}

const LEGAL_WORKFLOW_STEPS: WorkflowStep[] = [
  {
    id: 'l1',
    label: 'User asks a question',
    actor: 'Citizen (Web / Voice)',
    tablesTouched: 'Client Interface (en / te / hi / kn)',
    explanation: 'A user types or speaks a legal question in Telugu, Hindi, Kannada, or English via the Legal Help workspace.',
  },
  {
    id: 'l2',
    label: 'Backend receives the request',
    actor: 'Express API Server',
    tablesTouched: 'POST /api/legal/ask + Auth Check',
    explanation: 'The backend verifies optional sign-in credentials, sanitizes the question text, and prepares multilingual routing.',
  },
  {
    id: 'l3',
    label: 'Database stores the query',
    actor: 'Users & Legal_Queries',
    tablesTouched: 'Users (PK) → Legal_Queries (FK: user_id)',
    explanation: 'The question text, input language, and requested answer language are recorded linked to the user profile (without storing sensitive plaintext secrets).',
  },
  {
    id: 'l4',
    label: 'Legal retrieval system finds relevant legal sources',
    actor: 'RAG Retrieval Engine',
    tablesTouched: 'Legal_Sources (India Code & Supreme Court)',
    explanation: 'The retrieval engine scores authoritative Indian Acts (PWDVA 2005, CrPC 125 / BNSS 144, Dowry Prohibition Act, NALSA) to find verified sections before any AI generation.',
  },
  {
    id: 'l5',
    label: 'Gemini generates an answer',
    actor: 'Grounded LLM Synthesizer',
    tablesTouched: 'Strict Context Prompting + Uncertainty Guard',
    explanation: 'Gemini explains only the retrieved statutory provisions and precedents in simple words, clearly separating laws from judicial rulings or returning an uncertainty notice if evidence is insufficient.',
  },
  {
    id: 'l6',
    label: 'Database stores the answer and source references',
    actor: 'Legal_Responses',
    tablesTouched: 'Legal_Queries (PK) → Legal_Responses (FK: query_id)',
    explanation: 'The plain-language explanation, matched source citations, and educational disclaimer are saved cleanly linked to the original question.',
  },
  {
    id: 'l7',
    label: 'User receives the response',
    actor: 'Citizen UI & PDF Export',
    tablesTouched: 'Verified Sources + Voice Playback + PDF',
    explanation: 'The citizen reads or listens to the answer in their chosen language with clickable official links and optional PDF download.',
  },
];

const RESEARCH_WORKFLOW_STEPS: WorkflowStep[] = [
  {
    id: 'r1',
    label: 'IMLJD dataset',
    actor: 'Research_Dataset',
    tablesTouched: 'hc_29_3.parquet (2,125 unique CNR records)',
    explanation: 'Loads the genuine Karnataka High Court Section 482 CrPC dataset from disk and indexes metadata (record count and provenance) into Research_Dataset.',
  },
  {
    id: 'r2',
    label: 'Data preprocessing',
    actor: 'Leakage-Free Pipeline',
    tablesTouched: 'Stratified 80/20 Split + SMOTE + One-Hot/Standardization',
    explanation: 'Removes post-outcome leakage fields (disposal dates, full judgment text), runs stratified train/test splitting, applies algorithm-appropriate scaling/encoding, and handles class imbalance.',
  },
  {
    id: 'r3',
    label: 'Random Forest / SVM / Logistic Regression / Naive Bayes',
    actor: '4-Model Training Suite',
    tablesTouched: 'Explainable Random Forest (Main) + 3 Baselines',
    explanation: 'Trains the proposed Explainable Random Forest alongside SVM, Logistic Regression, and Naive Bayes on the exact same training split for fair scientific comparison.',
  },
  {
    id: 'r4',
    label: 'Model evaluation',
    actor: 'Held-Out Test Benchmark',
    tablesTouched: 'Accuracy, Precision, Recall, F1 & Confusion Matrix',
    explanation: 'Evaluates all four trained models strictly on the untouched 20% held-out test split and computes confusion matrices without fabricating numbers.',
  },
  {
    id: 'r5',
    label: 'Results stored in database',
    actor: 'Model_Results & Saved Pipeline',
    tablesTouched: 'Research_Dataset (PK) → Model_Results (FK: dataset_id)',
    explanation: 'Persists all four models’ genuine evaluation metrics into SQLite Model_Results and saves the serialized pipeline JSON artifact on disk.',
  },
  {
    id: 'r6',
    label: 'SHAP explanation for Random Forest',
    actor: 'Model_Explanations',
    tablesTouched: 'Model_Results (PK) → Model_Explanations (FK: result_id)',
    explanation: 'Computes TreeSHAP-style marginal contributions on held-out cases for Explainable Random Forest and saves global + individual feature impacts in Model_Explanations.',
  },
];

interface RelationshipEdge {
  from: string;
  to: string;
  cardinality: string;
  via: string;
  plainMeaning: string;
  isPlanned?: boolean;
}

const RELATIONSHIP_EDGES: RelationshipEdge[] = [
  {
    from: 'Users',
    to: 'Service_Providers',
    cardinality: '1 → 1',
    via: 'user_id',
    plainMeaning: 'A registered legal aid advocate or private lawyer links their account to their public profile.',
  },
  {
    from: 'Service_Providers',
    to: 'Qualifications / Services / Availability',
    cardinality: '1 → N',
    via: 'provider_id',
    plainMeaning: 'Stores verified Bar Council credentials, guided legal categories with free/paid fee clarity, and open time slots.',
  },
  {
    from: 'Users + Service_Providers',
    to: 'Service_Requests → Bookings',
    cardinality: '1 → N',
    via: 'citizen_id, provider_id, request_id',
    plainMeaning: 'Captures safe contact preferences (without exposing raw GPS) and tracks appointment status.',
  },
  {
    from: 'Bookings',
    to: 'Booking_Status_History / Reviews',
    cardinality: '1 → N',
    via: 'booking_id',
    plainMeaning: 'Records every status transition audit log plus citizen ratings and escalated admin complaints.',
  },
  {
    from: 'Users',
    to: 'Legal_Queries → Legal_Responses',
    cardinality: '1 → N',
    via: 'user_id, query_id',
    plainMeaning: 'Saves citizen legal questions and grounded explanations backed by Legal_Sources.',
  },
  {
    from: 'Users',
    to: 'Uploaded_Documents → Document_Analysis',
    cardinality: '1 → N',
    via: 'user_id, document_id',
    plainMeaning: 'Isolates private FIRs/notices per owner and separates raw OCR from plain summaries.',
  },
  {
    from: 'Research_Dataset',
    to: 'Model_Results → Model_Explanations',
    cardinality: '1 → N',
    via: 'dataset_id, result_id',
    plainMeaning: 'Strictly isolated IMLJD High Court benchmark metrics and Random Forest SHAP explanations.',
  },
  {
    from: 'Users / Legal_Queries',
    to: 'Feedback',
    cardinality: '1 → N',
    via: 'user_id, query_id',
    plainMeaning: 'Planned future query clarity rating table (booking feedback is already live in Reviews).',
    isPlanned: true,
  },
];

interface DatabaseArchitectureProps {
  user: User | null;
}

export const DatabaseArchitecture: React.FC<DatabaseArchitectureProps> = ({ user }) => {
  const [overview, setOverview] = useState<ArchitectureOverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState<boolean>(true);
  const [overviewError, setOverviewError] = useState<string>('');
  const [selectedTableName, setSelectedTableName] = useState<string>('Legal_Sources');
  const [activeWorkflow, setActiveWorkflow] = useState<'legal' | 'research'>('legal');
  const [selectedStepId, setSelectedStepId] = useState<string>('l1');

  const [selectedSampleId, setSelectedSampleId] = useState<string>('legal_sources_catalog');
  const [sqlInput, setSqlInput] = useState<string>('');
  const [queryResult, setQueryResult] = useState<SqlQueryResponse | null>(null);
  const [queryError, setQueryError] = useState<string>('');
  const [runningQuery, setRunningQuery] = useState<boolean>(false);

  // Live Cloud Firestore inspection state (ai-studio-7b038c7f-11e8-44a8-b595-1aeb7d1ba5ba)
  const [fsLoading, setFsLoading] = useState<boolean>(false);
  const [fsError, setFsError] = useState<string>('');
  const [fsConvs, setFsConvs] = useState<FirestoreConversationRow[]>([]);
  const [fsDocs, setFsDocs] = useState<FirestoreDocumentRow[]>([]);
  const [fsExperiments, setFsExperiments] = useState<FirestoreExperimentRow[]>([]);

  const runSqlQuery = useCallback(async (sqlToRun: string) => {
    setRunningQuery(true);
    setQueryError('');
    try {
      const res = await fetch('/api/architecture/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sql: sqlToRun }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'SQL query failed.');
      }
      setQueryResult(data as SqlQueryResponse);
    } catch (err) {
      setQueryResult(null);
      setQueryError(err instanceof Error ? err.message : 'Unable to execute SQL query.');
    } finally {
      setRunningQuery(false);
    }
  }, []);

  const loadFirestoreLive = useCallback(async (currentUser: User | null) => {
    if (!currentUser) {
      setFsConvs([]);
      setFsDocs([]);
      setFsExperiments([]);
      setFsError('');
      return;
    }
    setFsLoading(true);
    setFsError('');
    try {
      const convPath = `users/${currentUser.uid}/conversations`;
      const docsPath = `users/${currentUser.uid}/documents`;
      const expPath = 'researchExperiments';

      const readTs = (val: unknown): number => {
        if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
          return (val as { toMillis: () => number }).toMillis();
        }
        return 0;
      };

      const [convRes, docsRes, expRes] = await Promise.allSettled([
        getDocs(query(collection(db, convPath), where('ownerUid', '==', currentUser.uid), limit(15))).catch(
          (err) => handleFirestoreError(err, OperationType.LIST, convPath)
        ),
        getDocs(query(collection(db, docsPath), where('ownerUid', '==', currentUser.uid), limit(15))).catch(
          (err) => handleFirestoreError(err, OperationType.LIST, docsPath)
        ),
        getDocs(query(collection(db, expPath), where('ownerUid', '==', currentUser.uid), limit(15))).catch(
          (err) => handleFirestoreError(err, OperationType.LIST, expPath)
        ),
      ]);

      const errors: string[] = [];

      if (convRes.status === 'fulfilled') {
        const sorted = [...convRes.value.docs].sort(
          (a, b) =>
            readTs(b.data().updatedAt ?? b.data().createdAt) -
            readTs(a.data().updatedAt ?? a.data().createdAt)
        );
        setFsConvs(
          sorted.slice(0, 10).map((d) => ({
            id: d.id,
            title: String(d.data().title || ''),
            questionLang: String(d.data().questionLang || 'en'),
            answerLang: String(d.data().answerLang || 'en'),
            status: String(d.data().status || 'active'),
          }))
        );
      } else {
        setFsConvs([]);
        errors.push(`Conversations: ${convRes.reason instanceof Error ? convRes.reason.message : String(convRes.reason)}`);
      }

      if (docsRes.status === 'fulfilled') {
        const sorted = [...docsRes.value.docs].sort(
          (a, b) => readTs(b.data().createdAt) - readTs(a.data().createdAt)
        );
        setFsDocs(
          sorted.slice(0, 10).map((d) => ({
            id: d.id,
            fileName: String(d.data().fileName || ''),
            mimeType: String(d.data().mimeType || ''),
            fileSizeBytes: Number(d.data().fileSizeBytes || 0),
          }))
        );
      } else {
        setFsDocs([]);
        errors.push(`Documents: ${docsRes.reason instanceof Error ? docsRes.reason.message : String(docsRes.reason)}`);
      }

      if (expRes.status === 'fulfilled') {
        const sorted = [...expRes.value.docs].sort(
          (a, b) => readTs(b.data().createdAt) - readTs(a.data().createdAt)
        );
        setFsExperiments(
          sorted.slice(0, 10).map((d) => ({
            id: d.id,
            datasetName: String(d.data().datasetName || ''),
            bestModel: String(d.data().bestModel || ''),
            bestF1: Number(d.data().bestF1 || 0),
            usedRecords: Number(d.data().usedRecords || 0),
          }))
        );
      } else {
        setFsExperiments([]);
        errors.push(`Experiments: ${expRes.reason instanceof Error ? expRes.reason.message : String(expRes.reason)}`);
      }

      if (errors.length > 0) {
        setFsError(errors.join(' | '));
      }
    } catch (err) {
      setFsError(err instanceof Error ? err.message : 'Unable to load Cloud Firestore records.');
    } finally {
      setFsLoading(false);
    }
  }, []);

  const loadOverview = useCallback(
    async (preserveSelection = false) => {
      setLoadingOverview(true);
      setOverviewError('');
      try {
        const res = await fetch('/api/architecture/overview');
        const data = (await res.json()) as ArchitectureOverviewResponse & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load database architecture overview.');
        }
        setOverview(data);
        if (!preserveSelection) {
          const preferredId =
            (data.dataProvenance?.liveCitizenQueriesCount ?? 0) > 0
              ? 'live_legal_qa'
              : 'legal_sources_catalog';
          const defaultSample =
            data.sampleQueries.find((q) => q.id === preferredId) ?? data.sampleQueries[0];
          if (defaultSample) {
            setSelectedSampleId(defaultSample.id);
            setSqlInput(defaultSample.sql);
            void runSqlQuery(defaultSample.sql);
          }
        }
      } catch (err) {
        setOverviewError(err instanceof Error ? err.message : 'Failed to load database metadata.');
      } finally {
        setLoadingOverview(false);
      }
    },
    [runSqlQuery]
  );

  useEffect(() => {
    void loadOverview(false);
  }, [loadOverview]);

  useEffect(() => {
    void loadFirestoreLive(user);
  }, [user, loadFirestoreLive]);

  const handleRefreshAllDatabases = () => {
    void loadOverview(true);
    if (sqlInput.trim()) {
      void runSqlQuery(sqlInput);
    }
    void loadFirestoreLive(user);
  };

  const selectedTable = useMemo(() => {
    if (!overview) return null;
    return overview.tables.find((t) => t.tableName === selectedTableName) ?? overview.tables[0] ?? null;
  }, [overview, selectedTableName]);

  const implementedTables = useMemo(
    () => (overview?.tables ?? []).filter((t) => t.status === 'Implemented'),
    [overview]
  );
  const plannedTables = useMemo(
    () => (overview?.tables ?? []).filter((t) => t.status === 'Planned'),
    [overview]
  );

  const workflowSteps = activeWorkflow === 'legal' ? LEGAL_WORKFLOW_STEPS : RESEARCH_WORKFLOW_STEPS;
  const activeStepDetail =
    workflowSteps.find((s) => s.id === selectedStepId) ?? workflowSteps[0];

  const handleSelectWorkflow = (wf: 'legal' | 'research') => {
    setActiveWorkflow(wf);
    setSelectedStepId(wf === 'legal' ? 'l1' : 'r1');
  };

  const renderTableCard = (table: TableSchemaItem) => {
    const isSelected = selectedTable?.tableName === table.tableName;
    const isPlanned = table.status === 'Planned';
    const pkCols = table.columns.filter((c) => c.keyType?.includes('PK')).map((c) => c.name);
    const fkCols = table.columns.filter((c) => c.keyType?.includes('FK'));

    return (
      <button
        key={table.tableName}
        type="button"
        onClick={() => setSelectedTableName(table.tableName)}
        className={`w-full text-left p-3.5 rounded-lg transition-all cursor-pointer ${
          isPlanned ? 'border-dashed' : 'border-solid'
        } ${
          isSelected
            ? 'border-2 border-blue-950 bg-blue-50/40'
            : isPlanned
            ? 'border border-amber-400 bg-amber-50/30 hover:border-amber-600'
            : 'border border-stone-200 bg-white hover:border-stone-400'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs font-bold text-zinc-900 truncate">{table.tableName}</span>
          <span
            className={`text-[11px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${
              isPlanned
                ? 'border-amber-300 bg-amber-50 text-amber-800'
                : 'border-emerald-300 bg-emerald-50 text-emerald-800'
            }`}
          >
            {table.status}
          </span>
        </div>

        <div className="mt-2 space-y-1 text-[11px] font-mono">
          {pkCols.map((pk) => (
            <div key={pk} className="flex items-center gap-1.5 text-blue-950">
              <span className="font-bold text-[10px] px-1 rounded bg-blue-100 text-blue-950">PK</span>
              <span className="truncate">{pk}</span>
            </div>
          ))}
          {fkCols.map((fk) => (
            <div key={fk.name} className="flex items-center gap-1.5 text-zinc-600">
              <span className="font-bold text-[10px] px-1 rounded bg-stone-100 text-zinc-700">FK</span>
              <span className="truncate">{fk.name}</span>
            </div>
          ))}
        </div>

        <div className="mt-2 pt-2 border-t border-stone-100 flex items-center justify-between text-[11px] text-zinc-500">
          <span className="font-mono tabular-nums">{table.columns.length} cols</span>
          <span className="font-mono tabular-nums">
            {isPlanned ? '0 rows (planned)' : `${table.rowCount} rows`}
          </span>
        </div>
      </button>
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-10">
      {/* Page Intro */}
      <header className="space-y-3 border-b border-stone-200 pb-6">
        <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
          System Documentation · Relational Schema · Reproducible Evidence
        </p>
        <h1 className="font-serif text-3xl sm:text-4xl font-bold text-blue-950 tracking-tight">
          Database &amp; System Architecture
        </h1>
        <p className="text-sm sm:text-base text-zinc-700 max-w-3xl leading-relaxed">
          A transparent, beginner-friendly tour of how NyayaSahaya stores verified Indian laws, protects citizen
          legal questions and documents, and preserves reproducible 4-model + SHAP machine learning results.
          Unimplemented future tables are explicitly labeled <strong className="text-amber-800">Planned</strong>.
        </p>
      </header>

      {overviewError && (
        <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-sm text-red-900 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-red-700" />
          <div>
            <p className="font-semibold">Unable to read live SQLite architecture metadata</p>
            <p className="text-xs mt-1">{overviewError}</p>
          </div>
        </div>
      )}

      {/* SECTION 1: DATABASE OVERVIEW */}
      <section aria-labelledby="sec-db-overview" className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 id="sec-db-overview" className="font-serif text-2xl font-bold text-zinc-900">
              1. Database Overview
            </h2>
            <p className="text-sm text-zinc-600">
              Dual-database architecture uniting local SQLite relational storage with Firebase Cloud Firestore.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {overview && (
              <span className="font-mono text-xs text-zinc-600 tabular-nums">
                {overview.databaseFileName} ({overview.dataProvenance ? `${Math.round(overview.dataProvenance.sqliteFileSizeBytes / 1024)} KB` : 'active'})
              </span>
            )}
            <button
              type="button"
              onClick={handleRefreshAllDatabases}
              disabled={loadingOverview || runningQuery || fsLoading}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-zinc-800 hover:bg-stone-50 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingOverview || fsLoading ? 'animate-spin' : ''}`} />
              <span>Refresh Live Databases</span>
            </button>
          </div>
        </div>

        {/* 4 Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-blue-950 text-xs font-semibold uppercase tracking-wider">
              <Database className="w-4 h-4" />
              <span>Relational Engine (SQLite)</span>
            </div>
            <p className="font-mono text-xl font-bold text-zinc-900 tabular-nums">
              {loadingOverview ? 'Loading...' : overview?.databaseEngine || 'SQLite 3'}
            </p>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Stores official Indian statutes, NALSA/SLSA centres, IMLJD ML benchmarks, marketplace bookings, and live Q&amp;A audit logs.
            </p>
          </div>

          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-blue-950 text-xs font-semibold uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4" />
              <span>Cloud Firestore (NoSQL)</span>
            </div>
            <p className="font-mono text-sm font-bold text-zinc-900 break-all leading-snug pt-0.5">
              {FIREBASE_DB_META.databaseId}
            </p>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Live Google Cloud Firestore database persisting private user conversations, uploaded document summaries, and saved ML runs.
            </p>
          </div>

          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-blue-950 text-xs font-semibold uppercase tracking-wider">
              <Server className="w-4 h-4" />
              <span>PostgreSQL Migration Path</span>
            </div>
            <p className="font-mono text-xl font-bold text-zinc-900">PostgreSQL 16</p>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Matching SQLAlchemy schema in <span className="font-mono">backend_fastapi/database.py</span>{' '}
              for multi-region scaling.
            </p>
          </div>

          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-blue-950 text-xs font-semibold uppercase tracking-wider">
              <Table2 className="w-4 h-4" />
              <span>Schema Coverage</span>
            </div>
            <p className="font-mono text-xl font-bold text-zinc-900 tabular-nums">
              {overview ? `${implementedTables.length} Live · ${plannedTables.length} Planned` : '18 Live · 1 Planned'}
            </p>
            <p className="text-xs text-zinc-600 leading-relaxed">
              {Object.keys(blueprintJson.firestore || {}).length} Cloud Firestore collection paths + {implementedTables.length} live SQLite tables.
            </p>
          </div>
        </div>

        {/* Genuine Data Provenance Strip */}
        {overview?.dataProvenance && (
          <div className="bg-white border border-emerald-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-emerald-900 text-xs font-semibold uppercase tracking-wider">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                <span>Verified Live &amp; Genuine Corpus Provenance</span>
              </div>
              <span className="font-mono text-[11px] text-zinc-500">
                Snapshot synced: {new Date(overview.dataProvenance.refreshedAt).toLocaleTimeString()}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-emerald-50/40 border border-emerald-100">
                <p className="text-zinc-600 font-medium">Official Statutory Corpus</p>
                <p className="font-mono font-bold text-zinc-900 mt-1 tabular-nums">
                  {overview.tables.find((t) => t.tableName === 'Legal_Sources')?.rowCount ?? 0} Verified Acts &amp; SC Rulings
                </p>
                <p className="text-[11px] text-zinc-500 mt-0.5">India Code &amp; Supreme Court URLs</p>
              </div>
              <div className="p-3 rounded-lg bg-emerald-50/40 border border-emerald-100">
                <p className="text-zinc-600 font-medium">Real IMLJD Dataset on Disk</p>
                <p className="font-mono font-bold text-zinc-900 mt-1 tabular-nums">
                  {overview.dataProvenance.imljdParquetExists
                    ? `hc_29_3.parquet (${Math.round(overview.dataProvenance.imljdParquetSizeBytes / 1024)} KB)`
                    : 'Parquet awaiting upload'}
                </p>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  {overview.dataProvenance.savedModelsCount} serialized 4-model pipeline(s)
                </p>
              </div>
              <div className="p-3 rounded-lg bg-emerald-50/40 border border-emerald-100">
                <p className="text-zinc-600 font-medium">Genuine Legal Aid Map Centres</p>
                <p className="font-mono font-bold text-zinc-900 mt-1 tabular-nums">
                  {overview.tables.find((t) => t.tableName === 'Emergency_Resources')?.rowCount ?? 0} Public NALSA / Sakhi Centres
                </p>
                <p className="text-[11px] text-zinc-500 mt-0.5">Real coordinates &amp; helpline 15100/181</p>
              </div>
              <div className="p-3 rounded-lg bg-emerald-50/40 border border-emerald-100">
                <p className="text-zinc-600 font-medium">Live Citizen Interactions Logged</p>
                <p className="font-mono font-bold text-zinc-900 mt-1 tabular-nums">
                  {overview.dataProvenance.liveCitizenQueriesCount} Live Q&amp;A · {overview.dataProvenance.liveUploadedDocumentsCount} Docs
                </p>
                <p className="text-[11px] text-zinc-500 mt-0.5">Recorded automatically from AI Help &amp; Upload</p>
              </div>
            </div>
          </div>
        )}

        {/* Plain-Language Explanation Box */}
        <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-blue-950 uppercase tracking-wider">
            Why does NyayaSahaya need a database? (In Simple Language)
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-zinc-700 leading-relaxed">
            <div className="space-y-1.5">
              <p className="font-semibold text-zinc-900">1. Remembering citizens safely without losing privacy</p>
              <p className="text-xs text-zinc-600 leading-relaxed">
                When someone asks a question in Kannada or uploads a notice, the app stores her preferred language,
                the question, and the grounded explanation in structured tables so she can revisit them later — while
                keeping uploaded files isolated per user and never storing plain-text passwords.
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="font-semibold text-zinc-900">2. Grounding answers &amp; proving research honesty</p>
              <p className="text-xs text-zinc-600 leading-relaxed">
                Instead of letting AI guess Indian laws, <span className="font-mono">Legal_Sources</span> stores verified
                sections and official URLs. On the research side, <span className="font-mono">Model_Results</span> and{' '}
                <span className="font-mono">Model_Explanations</span> keep an exact audit trail of held-out test scores
                and Random Forest SHAP explanations.
              </p>
            </div>
          </div>

          {/* Live Table Inventory Strip */}
          {overview && (
            <div className="pt-4 border-t border-stone-200">
              <p className="text-xs font-semibold text-zinc-700 mb-3">
                Relational Tables in <span className="font-mono">{overview.databaseFileName}</span>:
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {overview.tables.map((t) => (
                  <button
                    key={t.tableName}
                    type="button"
                    onClick={() => {
                      setSelectedTableName(t.tableName);
                      document.getElementById('sec-er-schema')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className={`text-left px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                      t.status === 'Planned'
                        ? 'border-dashed border-amber-300 bg-amber-50/40 hover:bg-amber-50'
                        : 'border-stone-200 bg-stone-50/70 hover:bg-stone-100'
                    }`}
                  >
                    <div className="font-mono font-semibold text-zinc-900 truncate">{t.tableName}</div>
                    <div className="flex items-center justify-between mt-1 text-[11px] text-zinc-500 font-mono tabular-nums">
                      <span>{t.status === 'Planned' ? 'Planned' : `${t.rowCount} rows`}</span>
                      <span>{t.columns.length} cols</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* SECTION 2 & 3: INTERACTIVE ER DIAGRAM & SCHEMA INSPECTOR */}
      <section id="sec-er-schema" aria-labelledby="heading-er-schema" className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 id="heading-er-schema" className="font-serif text-2xl font-bold text-zinc-900">
              2. Interactive Database Schema &amp; ER Diagram
            </h2>
            <p className="text-sm text-zinc-600">
              Click any table below to inspect its Primary Key (PK), Foreign Keys (FK), relationships, and column descriptions.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-zinc-700 shrink-0">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded border border-emerald-500 bg-emerald-50 inline-block" />
              Implemented
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded border border-dashed border-amber-500 bg-amber-50 inline-block" />
              Planned
            </span>
          </div>
        </div>

        {/* Visual ER Architecture + Side Inspector */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Interactive ER Canvas (7 cols) */}
          <div className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-5 space-y-6">
            {/* Domain A: Citizen Legal Assistance */}
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-stone-100 pb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-blue-950">
                  Domain A · Citizen Legal Assistance &amp; Documents
                </span>
                <span className="text-[11px] font-mono text-zinc-500">Core Hub: Users</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
                {/* Column 1: Users */}
                <div className="space-y-3">
                  {overview?.tables.filter((t) => t.tableName === 'Users').map(renderTableCard)}
                  {overview?.tables.filter((t) => t.tableName === 'Feedback').map(renderTableCard)}
                </div>

                {/* Column 2: Queries & Uploaded Documents */}
                <div className="space-y-3">
                  {overview?.tables.filter((t) => t.tableName === 'Legal_Queries').map(renderTableCard)}
                  {overview?.tables.filter((t) => t.tableName === 'Uploaded_Documents').map(renderTableCard)}
                </div>

                {/* Column 3: Responses & Analysis */}
                <div className="space-y-3">
                  {overview?.tables.filter((t) => t.tableName === 'Legal_Responses').map(renderTableCard)}
                  {overview?.tables.filter((t) => t.tableName === 'Document_Analysis').map(renderTableCard)}
                </div>
              </div>
            </div>

            {/* Domain B: Service Marketplace & Providers */}
            <div className="space-y-3 pt-2 border-t border-stone-200">
              <div className="flex items-center justify-between border-b border-stone-100 pb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-blue-950">
                  Domain B · Legal Service Marketplace &amp; Verified Providers
                </span>
                <span className="text-[11px] font-mono text-zinc-500">Free Govt Aid vs Private Paid</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {overview?.tables.filter((t) => t.domain === 'Service Marketplace & Providers').map(renderTableCard)}
              </div>
            </div>

            {/* Domain C: Booking & Safety Lifecycle */}
            <div className="space-y-3 pt-2 border-t border-stone-200">
              <div className="flex items-center justify-between border-b border-stone-100 pb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-blue-950">
                  Domain C · Consultation Booking, Status Audit &amp; Reviews
                </span>
                <span className="text-[11px] font-mono text-zinc-500">Raw Citizen GPS Never Stored</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {overview?.tables.filter((t) => t.domain === 'Booking & Safety Lifecycle').map(renderTableCard)}
              </div>
            </div>

            {/* Domain D: Verified Legal Knowledge Corpus & Emergency Locator */}
            <div className="space-y-3 pt-2 border-t border-stone-200">
              <div className="flex items-center justify-between border-b border-stone-100 pb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-blue-950">
                  Domain D · Verified Legal Corpus &amp; Support Centres Map
                </span>
                <span className="text-[11px] font-mono text-zinc-500">Zero Fabricated Citations</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {overview?.tables.filter((t) => t.domain === 'Verified Legal Corpus').map(renderTableCard)}
              </div>
            </div>

            {/* Domain E: ML & SHAP Research */}
            <div className="space-y-3 pt-2 border-t border-stone-200">
              <div className="flex items-center justify-between border-b border-stone-100 pb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-blue-950">
                  Domain E · Isolated IMLJD Machine Learning &amp; SHAP Explainability
                </span>
                <span className="text-[11px] font-mono text-zinc-500">RF + SVM + LR + NB</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {overview?.tables.filter((t) => t.tableName === 'Research_Dataset').map(renderTableCard)}
                {overview?.tables.filter((t) => t.tableName === 'Model_Results').map(renderTableCard)}
                {overview?.tables.filter((t) => t.tableName === 'Model_Explanations').map(renderTableCard)}
              </div>
            </div>

            {/* Relationship Legend in Plain Language */}
            <div className="pt-3 border-t border-stone-200 space-y-2">
              <p className="text-xs font-semibold text-zinc-800">
                Table Relationships Explained Simply
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {RELATIONSHIP_EDGES.map((edge) => (
                  <div
                    key={`${edge.from}-${edge.to}`}
                    className={`p-2.5 rounded-lg border text-xs ${
                      edge.isPlanned
                        ? 'border-dashed border-amber-300 bg-amber-50/40'
                        : 'border-stone-200 bg-stone-50/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px] font-semibold text-blue-950">
                      <span>
                        {edge.from} → {edge.to}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-white border border-stone-200 text-zinc-700">
                        {edge.cardinality}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-600 mt-1 leading-snug">
                      Via <span className="font-mono text-zinc-800">{edge.via}</span>: {edge.plainMeaning}
                      {edge.isPlanned && <strong className="text-amber-800 ml-1">(Planned)</strong>}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Clickable Table Column Inspector (5 cols) */}
          <div className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-5 space-y-4 lg:sticky lg:top-20">
            {selectedTable ? (
              <>
                <div className="flex items-start justify-between gap-3 border-b border-stone-200 pb-3">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      {selectedTable.domain}
                    </p>
                    <h3 className="font-mono text-xl font-bold text-blue-950 mt-0.5">
                      {selectedTable.tableName}
                    </h3>
                  </div>
                  <span
                    className={`text-xs font-semibold px-2 py-1 rounded border shrink-0 ${
                      selectedTable.status === 'Planned'
                        ? 'border-amber-300 bg-amber-50 text-amber-800'
                        : 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    {selectedTable.status}
                  </span>
                </div>

                <div className="space-y-2 text-xs text-zinc-700 leading-relaxed">
                  <p>{selectedTable.simpleSummary}</p>
                  <div className="p-3 rounded-lg bg-stone-50 border border-stone-200 space-y-1">
                    <p className="font-semibold text-zinc-900">How it connects:</p>
                    <p className="text-zinc-600">{selectedTable.relationshipSummary}</p>
                    <p className="text-[11px] font-mono text-zinc-500 pt-1">
                      Storage: {selectedTable.storageBacking}
                    </p>
                  </div>
                </div>

                {/* Column Definitions Table */}
                <div className="overflow-x-auto border border-stone-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-stone-50 border-b border-stone-200 text-zinc-600">
                      <tr>
                        <th className="py-2 px-3 font-semibold">Column</th>
                        <th className="py-2 px-2 font-semibold">Key / Type</th>
                        <th className="py-2 px-3 font-semibold">Meaning</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {selectedTable.columns.map((col) => (
                        <tr key={col.name} className="align-top">
                          <td className="py-2.5 px-3 font-mono font-semibold text-zinc-900 whitespace-nowrap">
                            {col.name}
                            {!col.nullable && <span className="text-red-700 ml-0.5">*</span>}
                          </td>
                          <td className="py-2.5 px-2 whitespace-nowrap">
                            <div className="flex flex-col gap-1">
                              {col.keyType && (
                                <span
                                  className={`inline-flex items-center gap-1 w-fit px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
                                    col.keyType.includes('PK')
                                      ? 'bg-blue-100 text-blue-950'
                                      : 'bg-stone-200 text-zinc-800'
                                  }`}
                                >
                                  <KeyRound className="w-2.5 h-2.5" />
                                  {col.keyType}
                                </span>
                              )}
                              <span className="font-mono text-[11px] text-zinc-500">{col.sqlType}</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-zinc-700 leading-snug">
                            <p>{col.description}</p>
                            {col.references && (
                              <p className="font-mono text-[10px] text-blue-900 mt-0.5">
                                References → {col.references}
                              </p>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <p className="text-sm text-zinc-500">Select a table from the ER diagram to view its columns.</p>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 4: DATABASE & SYSTEM WORKFLOWS */}
      <section aria-labelledby="sec-workflows" className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 id="sec-workflows" className="font-serif text-2xl font-bold text-zinc-900">
              3. Database &amp; System Workflows
            </h2>
            <p className="text-sm text-zinc-600">
              Follow step-by-step how citizen legal questions and ML research experiments flow through the database.
            </p>
          </div>
          <div className="inline-flex p-1 bg-stone-200/70 rounded-lg border border-stone-200 shrink-0">
            <button
              type="button"
              onClick={() => handleSelectWorkflow('legal')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeWorkflow === 'legal' ? 'bg-blue-950 text-white' : 'text-zinc-700 hover:text-zinc-950'
              }`}
            >
              Legal Assistance Workflow
            </button>
            <button
              type="button"
              onClick={() => handleSelectWorkflow('research')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeWorkflow === 'research' ? 'bg-blue-950 text-white' : 'text-zinc-700 hover:text-zinc-950'
              }`}
            >
              IMLJD Research &amp; SHAP Workflow
            </button>
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5 sm:p-6 space-y-5">
          {/* Interactive Pipeline Steps */}
          <div className="flex flex-wrap items-center gap-2">
            {workflowSteps.map((step, idx) => {
              const isStepSelected = activeStepDetail.id === step.id;
              return (
                <React.Fragment key={step.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedStepId(step.id)}
                    className={`min-h-[44px] px-3.5 py-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                      isStepSelected
                        ? 'border-blue-950 bg-blue-950 text-white'
                        : 'border-stone-200 bg-stone-50 hover:border-stone-400 text-zinc-900'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded ${
                          isStepSelected ? 'bg-white/20 text-white' : 'bg-white border border-stone-200 text-blue-950'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="text-xs font-semibold">{step.label}</span>
                    </div>
                  </button>
                  {idx < workflowSteps.length - 1 && (
                    <ArrowRight className="w-4 h-4 text-zinc-400 shrink-0 hidden sm:inline" />
                  )}
                </React.Fragment>
              );
            })}
          </div>

          {/* Active Step Detail Card */}
          <div className="p-4 sm:p-5 rounded-lg bg-[#FAF8F5] border border-stone-200 grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
            <div className="md:col-span-2 space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-950">
                Active Stage · {activeStepDetail.actor}
              </p>
              <h3 className="font-serif text-lg font-bold text-zinc-900">{activeStepDetail.label}</h3>
              <p className="text-sm text-zinc-700 leading-relaxed">{activeStepDetail.explanation}</p>
            </div>
            <div className="p-3.5 rounded-lg bg-white border border-stone-200 space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Database / Component Touched
              </span>
              <p className="font-mono text-xs font-semibold text-blue-950 break-words">
                {activeStepDetail.tablesTouched}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 5: LIVE DATABASE DEMONSTRATION & SQL EXPLORER */}
      <section aria-labelledby="sec-sql-demo" className="space-y-5">
        <div>
          <h2 id="sec-sql-demo" className="font-serif text-2xl font-bold text-zinc-900">
            4. Live Dual-Database Explorer (SQLite + Cloud Firestore)
          </h2>
          <p className="text-sm text-zinc-600">
            Execute real read-only SQL queries against <span className="font-mono">nyayasahaya_prototype.db</span>{' '}
            and inspect live user-owned documents inside Cloud Firestore (<span className="font-mono">{FIREBASE_DB_META.databaseId}</span>).
          </p>
        </div>

        {/* Strict Privacy Notice */}
        <div className="p-4 rounded-xl border border-stone-300 bg-white flex items-start gap-3">
          <Lock className="w-5 h-5 text-blue-950 shrink-0 mt-0.5" />
          <div className="text-xs text-zinc-700 leading-relaxed space-y-1">
            <p className="font-semibold text-zinc-900">
              Genuine Public Corpus, Live Activity &amp; Privacy Boundaries
            </p>
            <p>
              <span className="font-mono">Legal_Sources</span> (official Acts &amp; Supreme Court cases),{' '}
              <span className="font-mono">Emergency_Resources</span> (NALSA/SLSA/Sakhi centres), and{' '}
              <span className="font-mono">Research_Dataset</span> / <span className="font-mono">Model_Results</span> /{' '}
              <span className="font-mono">Model_Explanations</span> (<span className="font-mono">hc_29_3.parquet</span>{' '}
              4-model &amp; SHAP runs) hold <strong>100% genuine public dataset &amp; benchmark records</strong>. Every question asked in Legal Help or uploaded in Document Reader is also saved live to{' '}
              <span className="font-mono">Legal_Queries</span> / <span className="font-mono">Uploaded_Documents</span>{' '}
              with password hashes redacted and personal emails automatically masked. Marketplace{' '}
              <span className="font-mono">Service_Providers</span> profiles carry explicit <span className="font-mono">is_demo = 1</span> labels.
            </p>
          </div>
        </div>

        {/* Preset Query Selector */}
        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {(overview?.sampleQueries ?? []).map((preset) => {
              const active = selectedSampleId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setSelectedSampleId(preset.id);
                    setSqlInput(preset.sql);
                    void runSqlQuery(preset.sql);
                  }}
                  className={`min-h-[44px] p-3 rounded-lg border text-left transition-all cursor-pointer ${
                    active
                      ? 'border-blue-950 bg-blue-50/50'
                      : 'border-stone-200 bg-stone-50/40 hover:border-stone-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-900">{preset.title}</span>
                  </div>
                  <p className="text-[11px] text-zinc-600 mt-1 line-clamp-2">{preset.description}</p>
                  <p
                    className={`text-[10px] font-mono mt-1.5 ${
                      preset.containsDemoRowsOnly ? 'text-amber-800' : 'text-emerald-800'
                    }`}
                  >
                    {preset.containsDemoRowsOnly
                      ? 'Source: Labeled Demo Marketplace Rows'
                      : 'Source: Genuine Public Corpus / Live App / IMLJD'}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Editable Read-Only SQL Box */}
          <div className="space-y-2 pt-2 border-t border-stone-200">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="sql-explorer-input" className="text-xs font-semibold text-zinc-800">
                Read-Only SQL Query (<span className="font-mono">SELECT</span> statements only, capped at 50 rows)
              </label>
              <button
                type="button"
                disabled={runningQuery || !sqlInput.trim()}
                onClick={() => void runSqlQuery(sqlInput)}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-blue-950 text-white text-xs font-semibold hover:bg-blue-900 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{runningQuery ? 'Running...' : 'Run Query'}</span>
              </button>
            </div>
            <textarea
              id="sql-explorer-input"
              rows={3}
              value={sqlInput}
              onChange={(e) => setSqlInput(e.target.value)}
              className="w-full p-3 rounded-lg border border-stone-300 bg-[#FAF8F5] font-mono text-xs text-zinc-900 focus:outline-none focus:border-blue-950"
              spellCheck={false}
            />
          </div>

          {queryError && (
            <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
              <span>{queryError}</span>
            </div>
          )}

          {/* SQL Result Table */}
          {queryResult && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-zinc-600">
                <span>
                  Returned <strong className="font-mono tabular-nums text-zinc-900">{queryResult.rowCount}</strong> row(s)
                </span>
                <span className="font-mono text-[11px] text-zinc-500">Live execution via node:sqlite</span>
              </div>

              {queryResult.rows.length === 0 ? (
                <div className="p-4 rounded-lg border border-stone-200 bg-stone-50 text-xs text-zinc-600">
                  Query executed cleanly with 0 matching rows (for example, the <span className="font-mono">Feedback</span> table is Planned and intentionally empty).
                </div>
              ) : (
                <div className="overflow-x-auto border border-stone-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-stone-50 border-b border-stone-200 text-zinc-700">
                      <tr>
                        {queryResult.columns.map((col) => (
                          <th key={col} className="py-2.5 px-3 font-mono font-semibold whitespace-nowrap">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {queryResult.rows.map((row, rIdx) => (
                        <tr key={rIdx} className="hover:bg-stone-50/70">
                          {queryResult.columns.map((col) => {
                            const val = row[col];
                            const formatted = val === null || val === undefined ? 'NULL' : String(val);
                            const isNumeric = typeof val === 'number';
                            return (
                              <td
                                key={col}
                                className={`py-2.5 px-3 align-top text-zinc-800 max-w-xs break-words ${
                                  isNumeric ? 'font-mono tabular-nums font-medium' : ''
                                }`}
                              >
                                {formatted}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Live Cloud Firestore Explorer (ai-studio-7b038c7f-11e8-44a8-b595-1aeb7d1ba5ba) */}
        <div className="bg-white border border-stone-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 pb-4">
            <div>
              <h3 className="font-serif text-lg font-bold text-zinc-900">
                Live Cloud Firestore Explorer ({FIREBASE_DB_META.databaseId})
              </h3>
              <p className="text-xs text-zinc-600 mt-0.5">
                Queries real persistent documents in Cloud Firestore Project{' '}
                <span className="font-mono text-zinc-900">{FIREBASE_DB_META.projectId}</span>{' '}
                protected by strict owner-UID Firestore security rules.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {user ? (
                <button
                  type="button"
                  onClick={() => void loadFirestoreLive(user)}
                  disabled={fsLoading}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-stone-300 bg-[#FAF8F5] text-xs font-semibold text-zinc-900 hover:bg-stone-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${fsLoading ? 'animate-spin' : ''}`} />
                  <span>Query Firestore</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void signInWithPopup(auth, googleAuthProvider)}
                  className="min-h-[40px] px-4 py-2 rounded-lg bg-blue-950 text-white text-xs font-semibold hover:bg-blue-900 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In with Google to Inspect Your Firestore Records</span>
                </button>
              )}
            </div>
          </div>

          {fsError && (
            <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
              <span>{fsError}</span>
            </div>
          )}

          {!user ? (
            <div className="p-4 rounded-lg bg-[#FAF8F5] border border-stone-200 text-xs text-zinc-700 space-y-2">
              <p className="font-semibold text-zinc-900">
                Zero-Trust Firestore Protection Active
              </p>
              <p className="leading-relaxed">
                Deployed <span className="font-mono">firestore.rules</span> block unauthenticated list reads across{' '}
                <span className="font-mono">users/{'{uid}'}/conversations</span>,{' '}
                <span className="font-mono">users/{'{uid}'}/documents</span>, and{' '}
                <span className="font-mono">researchExperiments</span>. Sign in above with Google to inspect your live cloud-synced conversations, analyzed documents, and saved IMLJD ML experiments directly from database <span className="font-mono">{FIREBASE_DB_META.databaseId}</span>.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="p-4 rounded-lg bg-[#FAF8F5] border border-stone-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-900">Saved Conversations</span>
                  <span className="font-mono tabular-nums text-blue-950 font-bold">{fsConvs.length}</span>
                </div>
                {fsConvs.length === 0 ? (
                  <p className="text-zinc-500">Ask a question in AI Legal Help while signed in to save here.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {fsConvs.map((c) => (
                      <li key={c.id} className="p-2 rounded bg-white border border-stone-200">
                        <p className="font-medium text-zinc-900 truncate">{c.title}</p>
                        <p className="font-mono text-[10px] text-zinc-500 mt-0.5">
                          {c.questionLang} → {c.answerLang} · {c.status}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="p-4 rounded-lg bg-[#FAF8F5] border border-stone-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-900">Uploaded Document Summaries</span>
                  <span className="font-mono tabular-nums text-blue-950 font-bold">{fsDocs.length}</span>
                </div>
                {fsDocs.length === 0 ? (
                  <p className="text-zinc-500">Analyze a document in Upload Document while signed in to save here.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {fsDocs.map((d) => (
                      <li key={d.id} className="p-2 rounded bg-white border border-stone-200">
                        <p className="font-medium text-zinc-900 truncate">{d.fileName}</p>
                        <p className="font-mono text-[10px] text-zinc-500 mt-0.5">
                          {d.mimeType} · {Math.max(1, Math.round(d.fileSizeBytes / 1024))} KB
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="p-4 rounded-lg bg-[#FAF8F5] border border-stone-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-900">Saved IMLJD ML Experiments</span>
                  <span className="font-mono tabular-nums text-blue-950 font-bold">{fsExperiments.length}</span>
                </div>
                {fsExperiments.length === 0 ? (
                  <p className="text-zinc-500">Click Save Experiment in Research Lab to store a run in Firestore.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {fsExperiments.map((e) => (
                      <li key={e.id} className="p-2 rounded bg-white border border-stone-200">
                        <p className="font-medium text-zinc-900 truncate">{e.datasetName}</p>
                        <p className="font-mono text-[10px] text-zinc-500 mt-0.5">
                          {e.bestModel} · F1 {(e.bestF1 * 100).toFixed(1)}% · {e.usedRecords} cases
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* SECTION 6: RESEARCH PRESENTATION SUMMARY */}
      <section aria-labelledby="sec-research-presentation" className="space-y-5 pb-4">
        <div>
          <h2 id="sec-research-presentation" className="font-serif text-2xl font-bold text-zinc-900">
            5. Research Presentation &amp; Architectural Audit
          </h2>
          <p className="text-sm text-zinc-600">
            Accurate engineering summary matching the actual backend schema, security boundaries, and research design.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Tech & Implementation Status */}
          <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-blue-950">
              <Layers className="w-5 h-5" />
              <h3 className="font-serif text-lg font-bold">Database Stack &amp; Implementation Status</h3>
            </div>
            <dl className="space-y-3 text-xs">
              <div>
                <dt className="font-semibold text-zinc-900">Database Technology &amp; Version</dt>
                <dd className="text-zinc-600 mt-0.5 leading-relaxed">
                  Relational Engine: <span className="font-mono text-zinc-900">{overview?.databaseEngine || 'SQLite 3'}</span>{' '}
                  (<span className="font-mono">nyayasahaya_prototype.db</span> via Node built-in <span className="font-mono">node:sqlite</span>).
                  Cloud Persistence: Firebase Authentication &amp; Cloud Firestore (<span className="font-mono">{FIREBASE_DB_META.databaseId}</span>).
                  Migration Blueprint: PostgreSQL 16 via SQLAlchemy (<span className="font-mono">backend_fastapi/database.py</span>).
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-emerald-800 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Tables Implemented ({implementedTables.length || 18})</span>
                </dt>
                <dd className="font-mono text-[11px] text-zinc-700 mt-1 leading-relaxed">
                  {implementedTables.length > 0
                    ? implementedTables.map((t) => t.tableName).join(', ')
                    : 'Users, Service_Providers, Provider_Qualifications, Provider_Services, Provider_Availability, Service_Requests, Bookings, Booking_Status_History, Reviews, Emergency_Resources, Legal_Queries, Legal_Responses, Uploaded_Documents, Document_Analysis, Legal_Sources, Research_Dataset, Model_Results, Model_Explanations'}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-amber-800 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Planned for Future Development</span>
                </dt>
                <dd className="text-zinc-600 mt-0.5 leading-relaxed">
                  <span className="font-mono text-zinc-900 font-semibold">Feedback</span> table (schema created in SQLite &amp; SQLAlchemy DDL,
                  citizen rating submission UI not yet built), full PostgreSQL migration, and <span className="font-mono">pgvector</span> semantic statute indexing.
                </dd>
              </div>
            </dl>
          </div>

          {/* Security & Dual Mission */}
          <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-blue-950">
              <ShieldCheck className="w-5 h-5" />
              <h3 className="font-serif text-lg font-bold">Security Measures &amp; Dual Research Role</h3>
            </div>
            <div className="space-y-3 text-xs text-zinc-600 leading-relaxed">
              <div>
                <p className="font-semibold text-zinc-900">Data Security &amp; Privacy Safeguards</p>
                <ul className="list-disc pl-4 mt-1 space-y-1">
                  <li>Zero plain-text passwords: Auth delegates to Google OAuth / salted hashing policy, and SQL outputs redact hash columns.</li>
                  <li>Access controls: Uploaded legal documents and query histories in Cloud Firestore are restricted strictly to the owning <span className="font-mono">user_id</span>.</li>
                  <li>Read-only SQL sandbox: Rejects <span className="font-mono">INSERT/UPDATE/DELETE/DROP/PRAGMA</span> commands and never surfaces real citizens’ private records.</li>
                </ul>
              </div>
              <div>
                <p className="font-semibold text-zinc-900 flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5 text-blue-950" />
                  <span>Supporting Legal Assistance &amp; ML Experiments</span>
                </p>
                <p className="mt-1">
                  For citizen legal aid, the database anchors every Gemini response to verified Indian statutes in{' '}
                  <span className="font-mono">Legal_Sources</span> and protects sensitive FIR/court uploads in{' '}
                  <span className="font-mono">Uploaded_Documents</span>. Simultaneously, for empirical research,{' '}
                  <span className="font-mono">Research_Dataset</span>, <span className="font-mono">Model_Results</span>, and{' '}
                  <span className="font-mono">Model_Explanations</span> preserve genuine held-out metrics and SHAP feature attributions across Explainable Random Forest, SVM, Logistic Regression, and Naive Bayes.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
