import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FolderOpen,
  Loader2,
  Play,
  Save,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { apiClient, extractApiErrorMessage } from '../lib/apiClient';
import { db, FIREBASE_DB_META, handleFirestoreError, OperationType } from '../lib/firebase';
import blueprintJson from '../../firebase-blueprint.json';
import type { DatasetInspectionResult, ExperimentRunResult, ModelMetrics, TargetMode } from '../server/mlEngine';
import { PredictionExplanation } from './PredictionExplanation';

interface ResearchDashboardProps {
  user: User | null;
}

interface StoredExperimentSummary {
  id: string;
  datasetName: string;
  datasetVersion: string;
  modelVersion: string;
  totalRecords: number;
  usedRecords: number;
  bestModel: string;
  bestF1: number;
  targetColumn: string;
}

interface StoredUserDocSummary {
  id: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
}

interface StoredConvSummary {
  id: string;
  title: string;
  status: string;
}

export const ResearchDashboard: React.FC<ResearchDashboardProps> = ({ user }) => {
  const [subTab, setSubTab] = useState<'experiment' | 'database'>('experiment');
  const [datasetId, setDatasetId] = useState<string | null>(null);
  const [inspection, setInspection] = useState<DatasetInspectionResult | null>(null);
  const [targetMode, setTargetMode] = useState<TargetMode>('outcome_binary_relief');
  const [targetColumn, setTargetColumn] = useState<string>('');
  const [selectedFeatures, setSelectedFeatures] = useState<string[]>([]);
  const [datasetVersion, setDatasetVersion] = useState<string>('IMLJD-KA-HC-2018-2024');
  const [seed, setSeed] = useState<number>(42);
  const [showRawSchema, setShowRawSchema] = useState<boolean>(true);

  const [isInspecting, setIsInspecting] = useState(false);
  const [isTraining, setIsTraining] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [experiment, setExperiment] = useState<ExperimentRunResult | null>(null);
  const [selectedCmModel, setSelectedCmModel] = useState<string>('Explainable Random Forest');
  const [savedDiskModels, setSavedDiskModels] = useState<
    Array<{
      artifactId: string;
      fileName: string;
      datasetName: string;
      targetColumn: string;
      bestModel: string;
      bestF1: number;
      sizeBytes: number;
      savedAt: string;
    }>
  >([]);

  // Live database explorer records
  const [savedExperiments, setSavedExperiments] = useState<StoredExperimentSummary[]>([]);
  const [liveDocs, setLiveDocs] = useState<StoredUserDocSummary[]>([]);
  const [liveConvs, setLiveConvs] = useState<StoredConvSummary[]>([]);

  const fetchSavedDiskModels = async () => {
    try {
      const { data } = await apiClient.get<{ artifacts: typeof savedDiskModels }>('/ml/saved-models');
      setSavedDiskModels(data.artifacts || []);
    } catch {
      // Optional local artifact list
    }
  };

  useEffect(() => {
    fetchSavedDiskModels();
  }, []);

  useEffect(() => {
    if (!user) {
      setSavedExperiments([]);
      setLiveDocs([]);
      setLiveConvs([]);
      return;
    }

    const readTs = (val: unknown): number => {
      if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
        return (val as { toMillis: () => number }).toMillis();
      }
      return 0;
    };

    const expPath = 'researchExperiments';
    const qExp = query(collection(db, expPath), where('ownerUid', '==', user.uid), limit(25));
    const unsubExp = onSnapshot(
      qExp,
      (snap) => {
        const sorted = [...snap.docs].sort((a, b) => readTs(b.data().createdAt) - readTs(a.data().createdAt));
        setSavedExperiments(
          sorted.map((d) => ({
            id: d.id,
            datasetName: String(d.data().datasetName || ''),
            datasetVersion: String(d.data().datasetVersion || ''),
            modelVersion: String(d.data().modelVersion || ''),
            totalRecords: Number(d.data().totalRecords || 0),
            usedRecords: Number(d.data().usedRecords || 0),
            bestModel: String(d.data().bestModel || ''),
            bestF1: Number(d.data().bestF1 || 0),
            targetColumn: String(d.data().targetColumn || ''),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, expPath)
    );

    const docsPath = `users/${user.uid}/documents`;
    const unsubDocs = onSnapshot(
      query(collection(db, docsPath), where('ownerUid', '==', user.uid), limit(25)),
      (snap) => {
        const sorted = [...snap.docs].sort((a, b) => readTs(b.data().createdAt) - readTs(a.data().createdAt));
        setLiveDocs(
          sorted.map((d) => ({
            id: d.id,
            fileName: String(d.data().fileName || ''),
            mimeType: String(d.data().mimeType || ''),
            fileSizeBytes: Number(d.data().fileSizeBytes || 0),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, docsPath)
    );

    const convPath = `users/${user.uid}/conversations`;
    const unsubConvs = onSnapshot(
      query(collection(db, convPath), where('ownerUid', '==', user.uid), limit(25)),
      (snap) => {
        const sorted = [...snap.docs].sort((a, b) => readTs(b.data().updatedAt ?? b.data().createdAt) - readTs(a.data().updatedAt ?? a.data().createdAt));
        setLiveConvs(
          sorted.map((d) => ({
            id: d.id,
            title: String(d.data().title || ''),
            status: String(d.data().status || ''),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, convPath)
    );

    return () => {
      unsubExp();
      unsubDocs();
      unsubConvs();
    };
  }, [user]);

  const applyInspectionPayload = (data: { datasetId: string; inspection: DatasetInspectionResult }) => {
    setDatasetId(data.datasetId);
    setInspection(data.inspection);
    setTargetMode(data.inspection.suggestedTargetMode);
    setTargetColumn(data.inspection.suggestedTarget || data.inspection.columns[0]?.name || '');
    setSelectedFeatures(data.inspection.suggestedFeatures);
  };

  const handleLoadOfficialIMLJD = async () => {
    setErrorMsg(null);
    setSaveSuccess(null);
    setExperiment(null);
    setIsInspecting(true);
    try {
      const { data } = await apiClient.post<{ datasetId: string; inspection: DatasetInspectionResult }>('/ml/load-imljd');
      applyInspectionPayload(data);
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to load local IMLJD Karnataka HC parquet dataset.'));
    } finally {
      setIsInspecting(false);
    }
  };

  const handleUploadDataset = async (file: File | null) => {
    if (!file) return;
    setErrorMsg(null);
    setSaveSuccess(null);
    setExperiment(null);
    setIsInspecting(true);

    try {
      const form = new FormData();
      form.append('dataset', file);
      const { data } = await apiClient.post<{ datasetId: string; inspection: DatasetInspectionResult }>(
        '/ml/inspect',
        form
      );
      applyInspectionPayload(data);
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to inspect dataset.'));
    } finally {
      setIsInspecting(false);
    }
  };

  const handleSelectTargetMode = (mode: TargetMode) => {
    setTargetMode(mode);
    if (mode === 'outcome_binary_relief') {
      setTargetColumn('outcome_binary_relief');
    } else if (mode === 'outcome_3class') {
      setTargetColumn('outcome_3class');
    } else if (inspection?.isIMLJDFormat) {
      setTargetColumn('disposal_nature');
    }
  };

  const toggleFeature = (colName: string) => {
    if (colName === targetColumn) return;
    setSelectedFeatures((prev) =>
      prev.includes(colName) ? prev.filter((c) => c !== colName) : [...prev, colName]
    );
  };

  const handleRunExperiment = async () => {
    if (!datasetId || !inspection) return;
    setErrorMsg(null);
    setSaveSuccess(null);
    setIsTraining(true);

    const excludedLeakageCols = inspection.columns
      .map((c) => c.name)
      .filter((name) => name !== targetColumn && !selectedFeatures.includes(name));

    try {
      const { data } = await apiClient.post<ExperimentRunResult>('/ml/train', {
        datasetId,
        targetColumn,
        targetMode,
        featureColumns: selectedFeatures,
        excludedLeakageCols,
        datasetVersion,
        seed,
      });
      setExperiment(data);
      setSelectedCmModel('Explainable Random Forest');
      await fetchSavedDiskModels();
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'ML training failed.'));
    } finally {
      setIsTraining(false);
    }
  };

  const handleSaveExperiment = async () => {
    if (!experiment || !user || !user.emailVerified) return;
    setIsSaving(true);
    setErrorMsg(null);
    setSaveSuccess(null);
    const expPath = `researchExperiments/${experiment.experimentId}`;

    try {
      const metricsCompact = JSON.stringify({
        models: experiment.models.map((m) => ({
          modelName: m.modelName,
          accuracy: m.accuracy,
          valF1Weighted: m.valF1Weighted,
          precisionWeighted: m.precisionWeighted,
          recallWeighted: m.recallWeighted,
          f1Weighted: m.f1Weighted,
          f1Macro: m.f1Macro,
          rocAuc: m.rocAuc,
        })),
        classDistribution: experiment.classDistribution,
      }).slice(0, 29000);

      await setDoc(doc(db, expPath), {
        ownerUid: user.uid,
        datasetName: experiment.datasetName.slice(0, 190),
        datasetVersion: experiment.datasetVersion.slice(0, 75),
        modelVersion: experiment.modelVersion.slice(0, 75),
        totalRecords: experiment.totalRecords,
        usedRecords: experiment.usedRecords,
        targetColumn: experiment.targetColumn.slice(0, 115),
        featureColumns: experiment.featureColumns.slice(0, 50).map((f) => f.slice(0, 115)),
        excludedLeakageCols: experiment.excludedLeakageCols.slice(0, 50).map((f) => f.slice(0, 115)),
        bestModel: experiment.bestModel.slice(0, 75),
        bestF1: experiment.bestF1,
        metricsJson: metricsCompact,
        createdAt: serverTimestamp(),
      });
      setSaveSuccess('Experiment run saved to Firestore.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, expPath);
    } finally {
      setIsSaving(false);
    }
  };

  const activeModelMetrics: ModelMetrics | undefined =
    experiment?.models.find((m) => m.modelName === selectedCmModel) ?? experiment?.models[0];

  const comparisonChartData =
    experiment?.models.map((m) => ({
      name: m.modelName
        .replace('Explainable Random Forest', 'Random Forest*')
        .replace('Support Vector Machine', 'SVM')
        .replace('Logistic Regression', 'LogReg'),
      Accuracy: Number((m.accuracy * 100).toFixed(2)),
      Precision: Number((m.precisionWeighted * 100).toFixed(2)),
      Recall: Number((m.recallWeighted * 100).toFixed(2)),
      'Weighted F1': Number((m.f1Weighted * 100).toFixed(2)),
    })) || [];

  const featureAuditRows = inspection
    ? inspection.columns.filter(
        (c) =>
          c.recommendedRole === 'candidate_feature' ||
          (!inspection.isIMLJDFormat && c.name !== targetColumn)
      )
    : [];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Header & Sub-navigation */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-stone-200 pb-6">
        <div>
          <p className="text-xs text-zinc-500">
            Academic & Judicial Pattern Research · Strictly Separated From Citizen Legal Advice
          </p>
          <h2 className="font-serif text-3xl font-semibold text-zinc-950 mt-1">
            IMLJD Karnataka High Court Section 482 CrPC Workbench
          </h2>
        </div>

        <div className="inline-flex p-1 bg-stone-200/70 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setSubTab('experiment')}
            className={`min-h-[40px] inline-flex items-center gap-2 px-4 py-1.5 rounded-md text-sm font-medium cursor-pointer whitespace-nowrap ${
              subTab === 'experiment' ? 'bg-white text-zinc-950 shadow-sm' : 'text-zinc-700'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            ML & SHAP Experiments
          </button>
          <button
            type="button"
            onClick={() => setSubTab('database')}
            className={`min-h-[40px] inline-flex items-center gap-2 px-4 py-1.5 rounded-md text-sm font-medium cursor-pointer whitespace-nowrap ${
              subTab === 'database' ? 'bg-white text-zinc-950 shadow-sm' : 'text-zinc-700'
            }`}
          >
            <Database className="w-4 h-4" />
            Live Database & Schema
          </button>
        </div>
      </div>

      {subTab === 'database' ? (
        <div className="space-y-8">
          {/* Actual Database Configuration Used */}
          <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
            <h3 className="text-lg font-semibold text-zinc-950">
              Active Persistent Database: Firebase Cloud Firestore
            </h3>
            <p className="text-sm text-zinc-700 leading-relaxed">
              This running application uses Cloud Firestore (with Eight Pillars security rules deployed) for private citizen accounts, conversations, document summaries, and saved ML research experiments. A production SQL / FastAPI deployment blueprint is also provided in the repository.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="p-3.5 rounded-lg bg-[#FAF8F5] border border-stone-200">
                <p className="text-zinc-500">Firebase Project ID</p>
                <p className="font-mono font-semibold text-zinc-950 mt-1 break-all">{FIREBASE_DB_META.projectId}</p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#FAF8F5] border border-stone-200">
                <p className="text-zinc-500">Firestore Database ID</p>
                <p className="font-mono font-semibold text-zinc-950 mt-1 break-all">{FIREBASE_DB_META.databaseId}</p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#FAF8F5] border border-stone-200">
                <p className="text-zinc-500">Collections Defined</p>
                <p className="font-mono font-semibold tabular-nums text-zinc-950 mt-1">
                  {Object.keys(blueprintJson.firestore || {}).length} Secured Paths
                </p>
              </div>
            </div>
          </div>

          {/* Schema Explorer from firebase-blueprint.json */}
          <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
            <h3 className="text-lg font-semibold text-zinc-950">Database Schema & Collection Paths</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 text-zinc-500">
                    <th className="py-2.5 pr-4 font-semibold">Collection Path</th>
                    <th className="py-2.5 pr-4 font-semibold">Entity</th>
                    <th className="py-2.5 pr-4 font-semibold">Required Fields</th>
                    <th className="py-2.5 font-semibold">Purpose</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {Object.entries(blueprintJson.firestore || {}).map(([pathStr, cfg]) => {
                    const refName = typeof cfg.schema === 'string' ? cfg.schema : cfg.schema.$ref.split('/').pop() || '';
                    const ent = (blueprintJson.entities as Record<string, { required?: string[] }>)[refName];
                    return (
                      <tr key={pathStr}>
                        <td className="py-3 pr-4 font-mono text-blue-950 whitespace-nowrap">{pathStr}</td>
                        <td className="py-3 pr-4 font-medium text-zinc-900">{refName}</td>
                        <td className="py-3 pr-4 font-mono text-zinc-600">{(ent?.required || []).join(', ')}</td>
                        <td className="py-3 text-zinc-700">{cfg.description}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Live Queried Records */}
          <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-zinc-950">Live Database Records (Your Authenticated Scope)</h3>
              <span className="text-xs text-zinc-500">
                {user ? `Signed in as ${user.email}` : 'Sign in to inspect your private Firestore records'}
              </span>
            </div>

            {!user ? (
              <p className="text-sm text-zinc-600">
                For privacy and zero-trust security, Firestore rules block unauthenticated list queries. Sign in from the top bar to view your live stored conversations, documents, and saved research experiments.
              </p>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className="p-4 rounded-lg bg-[#FAF8F5] border border-stone-200 space-y-2">
                  <p className="text-xs font-semibold text-zinc-900">
                    Conversations ({liveConvs.length})
                  </p>
                  {liveConvs.length === 0 ? (
                    <p className="text-xs text-zinc-500">No saved conversations yet.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs">
                      {liveConvs.slice(0, 6).map((c) => (
                        <li key={c.id} className="truncate text-zinc-700 font-mono">
                          {c.id} · {c.title}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-4 rounded-lg bg-[#FAF8F5] border border-stone-200 space-y-2">
                  <p className="text-xs font-semibold text-zinc-900">
                    Document Records ({liveDocs.length})
                  </p>
                  {liveDocs.length === 0 ? (
                    <p className="text-xs text-zinc-500">No saved documents yet.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs">
                      {liveDocs.slice(0, 6).map((d) => (
                        <li key={d.id} className="truncate text-zinc-700 font-mono">
                          {d.fileName} ({Math.round(d.fileSizeBytes / 1024)} KB)
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-4 rounded-lg bg-[#FAF8F5] border border-stone-200 space-y-2">
                  <p className="text-xs font-semibold text-zinc-900">
                    Research Experiments ({savedExperiments.length})
                  </p>
                  {savedExperiments.length === 0 ? (
                    <p className="text-xs text-zinc-500">No saved ML runs yet.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs">
                      {savedExperiments.slice(0, 6).map((e) => (
                        <li key={e.id} className="truncate text-zinc-700 font-mono">
                          {e.datasetName} · {e.bestModel} (F1 {(e.bestF1 * 100).toFixed(1)}%)
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Step 1: Load Real IMLJD Parquet or Upload Custom File */}
          <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5 max-w-2xl">
                <h3 className="text-lg font-semibold text-zinc-950">
                  1. Inspect Actual IMLJD Karnataka High Court Dataset
                </h3>
                <p className="text-sm text-zinc-600 leading-relaxed">
                  Load the actual public <span className="font-mono text-zinc-900">hc_29_3.parquet</span> corpus (2,139 Section 482 CrPC petitions across Bengaluru, Dharwad, and Kalaburagi benches, 2018–2024; source: IMLJD / AWS Open Data) or upload your own <span className="font-mono">.parquet</span>, <span className="font-mono">.csv</span>, or <span className="font-mono">.xlsx</span> file. No hardcoded or synthetic metrics are ever used.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 self-start">
                <button
                  type="button"
                  onClick={handleLoadOfficialIMLJD}
                  disabled={isInspecting}
                  className="min-h-[46px] inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-950 text-white text-sm font-semibold hover:bg-blue-900 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  <FolderOpen className="w-4 h-4" />
                  <span>{isInspecting ? 'Inspecting...' : 'Load Actual hc_29_3.parquet (2,139 rows)'}</span>
                </button>

                <label className="min-h-[46px] inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-stone-300 bg-[#FAF8F5] text-zinc-900 text-sm font-semibold hover:bg-stone-200/70 transition-colors cursor-pointer whitespace-nowrap">
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Upload Custom File</span>
                  <input
                    type="file"
                    accept=".parquet,.csv,.tsv,.xlsx"
                    className="hidden"
                    onChange={(e) => handleUploadDataset(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
            </div>

            {isInspecting && (
              <div className="flex items-center gap-2 text-sm text-blue-900">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Parsing Parquet schema, auditing leakage risks, and deduplicating CNR identifiers...</span>
              </div>
            )}

            {errorMsg && (
              <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>

          {/* Step 2: Raw Schema Audit, Target Definition, & Leakage-Free Feature Selection */}
          {inspection && (
            <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4">
                <div>
                  <h3 className="text-lg font-semibold text-zinc-950">
                    2. Schema Audit, Target Definition & Target Leakage Prevention — {inspection.fileName}
                  </h3>
                  <p className="text-xs text-zinc-600 mt-1 font-mono tabular-nums">
                    Raw: {inspection.totalRawRows} rows · Duplicate CNRs removed: {inspection.duplicateCnrCount} · Unique petitions: {inspection.totalRows} · Raw columns: {inspection.totalColumns}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <label htmlFor="ds-version-input" className="block text-[11px] font-medium text-zinc-600">
                      Dataset Version Tag
                    </label>
                    <input
                      id="ds-version-input"
                      type="text"
                      value={datasetVersion}
                      onChange={(e) => setDatasetVersion(e.target.value)}
                      className="min-h-[38px] px-3 py-1 rounded-lg border border-stone-300 bg-white text-xs font-mono text-zinc-900 w-44"
                    />
                  </div>

                  <div>
                    <label htmlFor="seed-input" className="block text-[11px] font-medium text-zinc-600">
                      Random Seed
                    </label>
                    <input
                      id="seed-input"
                      type="number"
                      value={seed}
                      onChange={(e) => setSeed(Number(e.target.value) || 42)}
                      className="min-h-[38px] px-2.5 py-1 rounded-lg border border-stone-300 bg-white text-xs font-mono tabular-nums text-zinc-900 w-20"
                    />
                  </div>
                </div>
              </div>

              {/* Target Definition Selector */}
              {inspection.targetOptions.length > 0 && (
                <div className="space-y-3">
                  <h4 className="text-sm font-semibold text-zinc-900">Valid Prediction Target Formulation</h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {inspection.targetOptions.map((opt) => {
                      const active = targetMode === opt.mode;
                      return (
                        <button
                          key={opt.mode}
                          type="button"
                          onClick={() => handleSelectTargetMode(opt.mode)}
                          className={`text-left p-4 rounded-xl border transition-colors cursor-pointer space-y-2 ${
                            active
                              ? 'border-blue-950 bg-blue-950/[0.04]'
                              : 'border-stone-200 bg-[#FAF8F5] hover:border-stone-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-zinc-950">{opt.label}</span>
                            <span className="text-[11px] font-mono tabular-nums text-blue-950">
                              n={opt.usableRows}
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-600 leading-relaxed">{opt.description}</p>
                          <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-[11px] font-mono tabular-nums text-zinc-800">
                            {opt.classCounts.slice(0, 4).map((c) => (
                              <span key={c.label}>
                                {c.label}: {c.count} ({c.pct}%)
                              </span>
                            ))}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Raw 19-Column Schema Audit Toggle */}
              <div className="border border-stone-200 rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowRawSchema(!showRawSchema)}
                  className="w-full px-4 py-3 bg-[#FAF8F5] flex items-center justify-between text-left cursor-pointer"
                >
                  <span className="text-xs font-semibold text-zinc-900">
                    Raw File Schema & Leakage Audit ({inspection.rawColumns.length} original columns)
                  </span>
                  <span className="text-xs text-blue-950 font-medium">
                    {showRawSchema ? 'Hide Raw Schema' : 'Show Raw Schema'}
                  </span>
                </button>

                {showRawSchema && (
                  <div className="p-4 overflow-x-auto bg-white border-t border-stone-200">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-stone-200 text-zinc-500">
                          <th className="py-2 pr-3 font-semibold">Raw Column</th>
                          <th className="py-2 pr-3 font-semibold">Type</th>
                          <th className="py-2 pr-3 font-semibold text-right">Unique</th>
                          <th className="py-2 pr-3 font-semibold text-right">Missing</th>
                          <th className="py-2 pr-3 font-semibold">Leakage / Exclusion Audit</th>
                          <th className="py-2 font-semibold">Sample Values</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-200">
                        {inspection.rawColumns.map((col) => (
                          <tr key={col.name}>
                            <td className="py-2 pr-3 font-mono font-medium text-zinc-900">{col.name}</td>
                            <td className="py-2 pr-3 text-zinc-600">{col.inferredType}</td>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums text-zinc-700">{col.uniqueCount}</td>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums text-zinc-700">{col.missingCount}</td>
                            <td className="py-2 pr-3">
                              {col.leakageRisk === 'critical' ? (
                                <span className="inline-flex items-start gap-1 text-red-800 font-medium">
                                  <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                  <span>Critical Leakage (Excluded): {col.leakageReason}</span>
                                </span>
                              ) : col.leakageRisk === 'high' ? (
                                <span className="inline-flex items-start gap-1 text-amber-800 font-medium">
                                  <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                  <span>Post-Disposal/Temporal (Excluded): {col.leakageReason}</span>
                                </span>
                              ) : col.recommendedRole === 'exclude_constant' ? (
                                <span className="text-zinc-500">Constant zero-variance (Excluded)</span>
                              ) : col.recommendedRole === 'exclude_identifier' ? (
                                <span className="text-zinc-500">Unique Identifier (Excluded)</span>
                              ) : (
                                <span className="text-zinc-600">{col.leakageReason || 'Parsed into pre-disposal feature'}</span>
                              )}
                            </td>
                            <td className="py-2 text-zinc-500 truncate max-w-[200px]">
                              {col.sampleValues.join(', ')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Clean Pre-Disposal Feature Table */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-zinc-900">
                    Leakage-Free Pre-Disposal Input Features ({selectedFeatures.length} selected)
                  </h4>
                  <span className="text-xs text-emerald-900 inline-flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Encoders & scalers fit strictly on training split
                  </span>
                </div>

                <div className="overflow-x-auto border border-stone-200 rounded-xl p-3">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-stone-200 text-zinc-500">
                        <th className="py-2 pr-3 font-semibold">Include</th>
                        <th className="py-2 pr-3 font-semibold">Feature Name</th>
                        <th className="py-2 pr-3 font-semibold">Type</th>
                        <th className="py-2 pr-3 font-semibold text-right">Missing</th>
                        <th className="py-2 pr-3 font-semibold text-right">Unique</th>
                        <th className="py-2 font-semibold">Sample Values</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200">
                      {featureAuditRows.map((col) => {
                        const isChecked = selectedFeatures.includes(col.name);
                        return (
                          <tr key={col.name}>
                            <td className="py-2 pr-3">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleFeature(col.name)}
                                className="w-4 h-4 rounded border-stone-300"
                              />
                            </td>
                            <td className="py-2 pr-3 font-mono font-medium text-zinc-900">{col.name}</td>
                            <td className="py-2 pr-3 text-zinc-600">{col.inferredType}</td>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums text-zinc-700">
                              {col.missingCount} ({col.missingPct}%)
                            </td>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums text-zinc-700">{col.uniqueCount}</td>
                            <td className="py-2 text-zinc-600 truncate max-w-[260px]">
                              {col.sampleValues.join(', ')}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-stone-200">
                <div className="text-xs text-zinc-600 space-y-1">
                  <p>
                    Target: <strong className="font-mono">{targetColumn}</strong> · Stratified 70 / 15 / 15 split · Inverse-frequency class weights · Train-only preprocessing
                  </p>
                  <p className="text-zinc-500">
                    Algorithms: <strong>Explainable Random Forest (Main Proposed Model)</strong> vs <strong>SVM</strong>, <strong>Logistic Regression</strong> &amp; <strong>Naive Bayes</strong> (Baselines)
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleRunExperiment}
                  disabled={isTraining || !targetColumn || selectedFeatures.length === 0}
                  className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-950 text-white text-sm font-semibold hover:bg-blue-900 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isTraining ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Training 4 Models &amp; Computing SHAP...
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4" />
                      Train Proposed + 3 Baseline Models
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Step 3: Genuine Held-Out Test Evaluation + Confusion Matrix + SHAP */}
          {experiment && (
            <div className="space-y-8">
              <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4">
                  <div>
                    <p className="text-xs text-zinc-500 font-mono">
                      {experiment.modelVersion} · {experiment.datasetVersion} · Seed {experiment.splitConfig.seed}
                    </p>
                    <h3 className="font-serif text-2xl font-semibold text-zinc-950 mt-0.5">
                      3. Genuine Held-Out Test-Set Evaluation Results
                    </h3>
                  </div>

                  {user && user.emailVerified && (
                    <button
                      type="button"
                      onClick={handleSaveExperiment}
                      disabled={isSaving}
                      className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-stone-300 bg-[#FAF8F5] text-xs font-semibold text-zinc-900 hover:bg-stone-200/70 cursor-pointer"
                    >
                      <Save className="w-4 h-4" />
                      {isSaving ? 'Saving...' : 'Save Run to Firestore'}
                    </button>
                  )}
                </div>

                {saveSuccess && (
                  <p className="text-xs text-emerald-800 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    {saveSuccess}
                  </p>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 text-xs">
                  <div className="p-3.5 rounded-lg bg-[#FAF8F5] border border-stone-200">
                    <p className="text-zinc-500">Raw Rows</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-zinc-950 mt-0.5">{experiment.totalRecords}</p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#FAF8F5] border border-stone-200">
                    <p className="text-zinc-500">Deduped Used</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-zinc-950 mt-0.5">{experiment.usedRecords}</p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#FAF8F5] border border-stone-200">
                    <p className="text-zinc-500">Train / Val / Test</p>
                    <p className="text-sm font-bold font-mono tabular-nums text-zinc-950 mt-1">
                      {experiment.trainCount} / {experiment.valCount} / {experiment.testCount}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#FAF8F5] border border-stone-200">
                    <p className="text-zinc-500">Encoded Features</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-zinc-950 mt-0.5">{experiment.encodedFeatureCount}</p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#FAF8F5] border border-stone-200">
                    <p className="text-zinc-500">Dupes / Dropped</p>
                    <p className="text-sm font-bold font-mono tabular-nums text-zinc-950 mt-1">
                      {experiment.duplicateRecordsRemoved} / {experiment.droppedMissingTarget}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#FAF8F5] border border-stone-200">
                    <p className="text-zinc-500">Best Test F1</p>
                    <p className="text-sm font-bold text-blue-950 mt-1">
                      {experiment.bestModel} ({(experiment.bestF1 * 100).toFixed(1)}%)
                    </p>
                  </div>
                </div>

                {/* Class Distribution */}
                <div>
                  <h4 className="text-xs font-semibold text-zinc-700 mb-2">Class Distribution (Target: {experiment.targetColumn})</h4>
                  <div className="flex flex-wrap gap-3 text-xs">
                    {experiment.classDistribution.map((c) => (
                      <div key={c.label} className="px-3 py-2 rounded-lg bg-[#FAF8F5] border border-stone-200 font-mono tabular-nums">
                        <span className="font-sans font-semibold text-zinc-900">{c.label}:</span> {c.count} ({c.pct}%)
                      </div>
                    ))}
                  </div>
                </div>

                {/* Comparison Chart & Metrics Table */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pt-2">
                  <div className="lg:col-span-5 h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={comparisonChartData} margin={{ top: 10, right: 16, left: 0, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E5E0D8" />
                        <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#18181B' }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#52525B' }} unit="%" />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="Accuracy" fill="#1E3A8A" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="Precision" fill="#3B82F6" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="Recall" fill="#B45309" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="Weighted F1" fill="#0F766E" radius={[3, 3, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="lg:col-span-7 overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-stone-200 text-zinc-500">
                          <th className="py-2 pr-3 font-semibold">Model &amp; Role</th>
                          <th className="py-2 pr-2 font-semibold text-right">Test Acc</th>
                          <th className="py-2 pr-2 font-semibold text-right">Val F1</th>
                          <th className="py-2 pr-2 font-semibold text-right">Precision</th>
                          <th className="py-2 pr-2 font-semibold text-right">Recall</th>
                          <th className="py-2 pr-2 font-semibold text-right">Test F1</th>
                          <th className="py-2 pr-2 font-semibold text-right">Macro F1</th>
                          <th className="py-2 font-semibold text-right">ROC-AUC</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-200 font-mono tabular-nums">
                        {experiment.models.map((m) => (
                          <tr
                            key={m.modelName}
                            className={m.modelRole === 'Main Proposed Model' ? 'bg-blue-950/[0.04]' : 'hover:bg-[#FAF8F5]'}
                          >
                            <td className="py-3 pr-3 font-sans">
                              <div className="font-semibold text-zinc-950">{m.modelName}</div>
                              <div
                                className={`text-[11px] font-medium ${
                                  m.modelRole === 'Main Proposed Model' ? 'text-blue-900' : 'text-zinc-500'
                                }`}
                              >
                                {m.modelRole}
                              </div>
                            </td>
                            <td className="py-3 pr-2 text-right">{(m.accuracy * 100).toFixed(2)}%</td>
                            <td className="py-3 pr-2 text-right text-zinc-600">{(m.valF1Weighted * 100).toFixed(2)}%</td>
                            <td className="py-3 pr-2 text-right">{(m.precisionWeighted * 100).toFixed(2)}%</td>
                            <td className="py-3 pr-2 text-right">{(m.recallWeighted * 100).toFixed(2)}%</td>
                            <td className="py-3 pr-2 text-right font-semibold text-blue-950">{(m.f1Weighted * 100).toFixed(2)}%</td>
                            <td className="py-3 pr-2 text-right">{(m.f1Macro * 100).toFixed(2)}%</td>
                            <td className="py-3 text-right">{m.rocAuc !== null ? m.rocAuc.toFixed(4) : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Algorithm-Specific Preprocessing Pipelines */}
                <div className="pt-2 space-y-2">
                  <h4 className="text-xs font-semibold text-zinc-800">
                    Leakage-Free Preprocessing Pipelines per Algorithm (Identical Stratified Split)
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    {experiment.models.map((m) => (
                      <div
                        key={m.modelName}
                        className={`p-3 rounded-lg border ${
                          m.modelRole === 'Main Proposed Model'
                            ? 'bg-blue-950/[0.03] border-blue-900/25'
                            : 'bg-[#FAF8F5] border-stone-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-zinc-950">{m.modelName}</span>
                          <span className="text-[11px] font-medium text-blue-950">{m.modelRole}</span>
                        </div>
                        <p className="text-zinc-600 mt-1 leading-relaxed">{m.preprocessingUsed}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <p className="text-xs text-zinc-600 bg-[#FAF8F5] border border-stone-200 rounded-lg p-3 leading-relaxed">
                  {experiment.researchCaveat}
                </p>
              </div>

              {/* Saved Models & Preprocessing Pipelines Card */}
              <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-base font-semibold text-zinc-950">
                      Saved Trained Models &amp; Preprocessing Pipelines
                    </h4>
                    <p className="text-xs text-zinc-600 mt-0.5">
                      Serialized weights, CART forest structures, train-only imputers, categorical vocabularies, StandardScaler parameters, and Naive Bayes likelihoods.
                    </p>
                  </div>
                  {experiment.savedArtifact && (
                    <a
                      href={`/api/ml/saved-models/${experiment.savedArtifact.artifactId}/download`}
                      download={experiment.savedArtifact.fileName}
                      className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-950 text-white text-xs font-semibold hover:bg-blue-900 transition-colors"
                    >
                      <Download className="w-4 h-4" />
                      Download Models &amp; Pipeline ({Math.round(experiment.savedArtifact.sizeBytes / 1024)} KB)
                    </a>
                  )}
                </div>

                {savedDiskModels.length > 0 && (
                  <div className="overflow-x-auto border border-stone-200 rounded-lg">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-[#FAF8F5] border-b border-stone-200 text-zinc-500">
                          <th className="py-2 px-3 font-semibold">Saved Artifact</th>
                          <th className="py-2 px-3 font-semibold">Target</th>
                          <th className="py-2 px-3 font-semibold">Best Model</th>
                          <th className="py-2 px-3 font-semibold text-right">Size</th>
                          <th className="py-2 px-3 font-semibold text-right">Export</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-200 font-mono">
                        {savedDiskModels.slice(0, 5).map((art) => (
                          <tr key={art.artifactId}>
                            <td className="py-2 px-3 text-zinc-900">{art.fileName}</td>
                            <td className="py-2 px-3 text-zinc-600">{art.targetColumn}</td>
                            <td className="py-2 px-3 font-sans text-zinc-800">
                              {art.bestModel} ({(art.bestF1 * 100).toFixed(1)}%)
                            </td>
                            <td className="py-2 px-3 text-right text-zinc-600">
                              {Math.round(art.sizeBytes / 1024)} KB
                            </td>
                            <td className="py-2 px-3 text-right font-sans">
                              <a
                                href={`/api/ml/saved-models/${art.artifactId}/download`}
                                download={art.fileName}
                                className="text-blue-900 font-semibold hover:underline"
                              >
                                Download JSON
                              </a>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* All 4 Confusion Matrices + Per-Class Classification Report */}
              <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-6">
                <div>
                  <h4 className="text-base font-semibold text-zinc-950">
                    Held-Out Test Confusion Matrices — All 4 Models (Test n={experiment.testCount})
                  </h4>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Rows = Actual Recorded Class · Columns = Predicted Class on identical stratified held-out split.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {experiment.models.map((m) => (
                    <div
                      key={m.modelName}
                      className={`rounded-xl border p-4 space-y-3 ${
                        m.modelRole === 'Main Proposed Model'
                          ? 'border-blue-900/35 bg-blue-950/[0.02]'
                          : 'border-stone-200 bg-[#FAF8F5]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-zinc-950">{m.modelName}</p>
                          <p className="text-[11px] text-zinc-500">
                            {m.modelRole} · F1 {(m.f1Weighted * 100).toFixed(2)}%
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedCmModel(m.modelName)}
                          className={`text-[11px] px-2.5 py-1 rounded border cursor-pointer ${
                            selectedCmModel === m.modelName
                              ? 'bg-blue-950 text-white border-blue-950'
                              : 'bg-white text-zinc-700 border-stone-300'
                          }`}
                        >
                          {selectedCmModel === m.modelName ? 'Inspecting Report' : 'View Report'}
                        </button>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-xs border border-stone-200 bg-white text-center font-mono tabular-nums">
                          <thead>
                            <tr className="bg-[#FAF8F5] border-b border-stone-200">
                              <th className="p-2 text-left font-sans">Actual \ Pred</th>
                              {m.classLabels.map((lbl) => (
                                <th key={lbl} className="p-2 font-sans font-semibold">
                                  {lbl}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-stone-200">
                            {m.confusionMatrix.map((row, rIdx) => (
                              <tr key={rIdx}>
                                <td className="p-2 text-left font-sans font-semibold bg-[#FAF8F5]">
                                  {m.classLabels[rIdx]}
                                </td>
                                {row.map((val, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className={`p-2 ${rIdx === cIdx ? 'bg-blue-950/10 font-bold text-blue-950' : 'text-zinc-700'}`}
                                  >
                                    {val}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>

                {activeModelMetrics && (
                  <div className="pt-4 border-t border-stone-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h5 className="text-sm font-semibold text-zinc-950">
                        Per-Class Classification Report — {activeModelMetrics.modelName} ({activeModelMetrics.modelRole})
                      </h5>
                      <select
                        aria-label="Select model for per-class classification report"
                        value={selectedCmModel}
                        onChange={(e) => setSelectedCmModel(e.target.value)}
                        className="min-h-[36px] px-3 py-1 rounded-lg border border-stone-300 bg-white text-xs font-medium text-zinc-900"
                      >
                        {experiment.models.map((m) => (
                          <option key={m.modelName} value={m.modelName}>
                            {m.modelName} ({m.modelRole})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse text-left font-mono tabular-nums">
                        <thead>
                          <tr className="border-b border-stone-200 text-zinc-500 font-sans">
                            <th className="py-2 pr-3">Class</th>
                            <th className="py-2 pr-3 text-right">Precision</th>
                            <th className="py-2 pr-3 text-right">Recall</th>
                            <th className="py-2 pr-3 text-right">F1-Score</th>
                            <th className="py-2 text-right">Support</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-200">
                          {activeModelMetrics.classificationReport.map((r) => (
                            <tr key={r.label}>
                              <td className="py-2 pr-3 font-sans font-semibold text-zinc-900">{r.label}</td>
                              <td className="py-2 pr-3 text-right">{(r.precision * 100).toFixed(1)}%</td>
                              <td className="py-2 pr-3 text-right">{(r.recall * 100).toFixed(1)}%</td>
                              <td className="py-2 pr-3 text-right">{(r.f1Score * 100).toFixed(1)}%</td>
                              <td className="py-2 text-right">{r.support}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {/* SHAP Module */}
              <PredictionExplanation
                explainedPositiveClass={experiment.explainedPositiveClass}
                shapGlobalImportance={experiment.shapGlobalImportance}
                shapSummaryPoints={experiment.shapSummaryPoints}
                sampleExplanations={experiment.sampleExplanations}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
