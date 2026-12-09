import Papa from 'papaparse';
import ExcelJS from 'exceljs';
import { parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';

export type TargetMode = 'outcome_binary_relief' | 'outcome_3class' | 'raw';

export interface ColumnInspection {
  name: string;
  inferredType: 'numeric' | 'categorical' | 'text' | 'date' | 'identifier' | 'boolean' | 'constant';
  missingCount: number;
  missingPct: number;
  uniqueCount: number;
  sampleValues: string[];
  leakageRisk: 'critical' | 'high' | 'medium' | 'none';
  leakageReason?: string;
  recommendedRole: 'exclude_leakage' | 'candidate_target' | 'candidate_feature' | 'exclude_identifier' | 'exclude_constant';
}

export interface TargetDefinitionOption {
  mode: TargetMode;
  label: string;
  description: string;
  usableRows: number;
  droppedRows: number;
  classCounts: { label: string; count: number; pct: number }[];
}

export interface DatasetInspectionResult {
  fileName: string;
  isIMLJDFormat: boolean;
  totalRawRows: number;
  duplicateCnrCount: number;
  totalRows: number;
  totalColumns: number;
  rawColumns: ColumnInspection[];
  columns: ColumnInspection[];
  targetOptions: TargetDefinitionOption[];
  suggestedTargetMode: TargetMode;
  suggestedTarget: string | null;
  suggestedFeatures: string[];
  suggestedExcludedLeakage: string[];
  previewRows: Record<string, string>[];
}

export type MLModelName =
  | 'Explainable Random Forest'
  | 'Support Vector Machine'
  | 'Logistic Regression'
  | 'Naive Bayes';

export type ModelRole = 'Main Proposed Model' | 'Baseline Model';

export interface ModelMetrics {
  modelName: MLModelName;
  modelRole: ModelRole;
  preprocessingUsed: string;
  accuracy: number;
  valF1Weighted: number;
  precisionWeighted: number;
  recallWeighted: number;
  f1Weighted: number;
  f1Macro: number;
  rocAuc: number | null;
  confusionMatrix: number[][];
  classLabels: string[];
  classificationReport: {
    label: string;
    precision: number;
    recall: number;
    f1Score: number;
    support: number;
  }[];
  trainingTimeMs: number;
}

export interface ShapFeatureImportance {
  feature: string;
  meanAbsShap: number;
  meanSignedShap: number;
}

export interface ShapSummaryPoint {
  feature: string;
  featureValueNorm: number;
  shapValue: number;
  sampleIndex: number;
}

export interface IndividualShapExplanation {
  sampleIndex: number;
  caseTitle?: string;
  actualLabel: string;
  predictedLabel: string;
  predictedProbability: number;
  explainedClassProbability: number;
  baseValue: number;
  targetClassExplained: string;
  contributions: {
    feature: string;
    rawValue: string;
    shapValue: number;
    direction: 'positive' | 'negative';
  }[];
  plainLanguageNarrative: string;
}

export interface SavedArtifactMetadata {
  artifactId: string;
  fileName: string;
  sizeBytes: number;
  savedAt: string;
  algorithmsIncluded: MLModelName[];
}

export interface SerializedPreprocessingPipeline {
  pipelineVersion: string;
  deduplicationKey: string;
  targetColumn: string;
  targetMode: TargetMode;
  classLabels: string[];
  classWeights: number[];
  rawFeatureColumns: string[];
  excludedLeakageCols: string[];
  encodedFeatureNames: string[];
  encodedFeatureKinds: ('numeric' | 'binary')[];
  columnEncoders: Array<
    | { column: string; kind: 'numeric'; imputeMedian: number }
    | { column: string; kind: 'binary_yesno'; positiveToken: 'Yes' }
    | { column: string; kind: 'onehot'; categories: string[]; missingFillValue: 'Missing' }
  >;
  standardScaler: {
    appliedToModels: MLModelName[];
    fitStrictlyOnTrainSplit: boolean;
    means: number[];
    stds: number[];
  };
  algorithmPipelines: Record<MLModelName, string>;
}

export interface SerializedModelsBundle {
  experimentId: string;
  datasetName: string;
  datasetVersion: string;
  savedAt: string;
  splitConfig: ExperimentRunResult['splitConfig'];
  preprocessingPipeline: SerializedPreprocessingPipeline;
  trainedModels: {
    explainableRandomForest: {
      role: ModelRole;
      numTrees: number;
      maxDepth: number;
      maxFeatures: number;
      classWeighted: boolean;
      trees: TreeNode[];
    };
    supportVectorMachine: {
      role: ModelRole;
      formulation: string;
      regularization: number;
      requiresStandardScaler: true;
      weights: number[][];
      bias: number[];
    };
    logisticRegression: {
      role: ModelRole;
      formulation: string;
      l2Penalty: number;
      requiresStandardScaler: true;
      weights: number[][];
      bias: number[];
    };
    naiveBayes: {
      role: ModelRole;
      formulation: string;
      laplaceAlpha: number;
      varSmoothing: number;
      logPriors: number[];
      gaussianMeans: number[][];
      gaussianVars: number[][];
      bernoulliProbs: number[][];
    };
  };
  evaluationMetrics: ModelMetrics[];
}

export interface ExperimentRunResult {
  experimentId: string;
  datasetName: string;
  datasetVersion: string;
  modelVersion: string;
  isIMLJDFormat: boolean;
  targetMode: TargetMode;
  explainedPositiveClass: string;
  totalRecords: number;
  duplicateRecordsRemoved: number;
  usedRecords: number;
  droppedMissingTarget: number;
  trainCount: number;
  valCount: number;
  testCount: number;
  targetColumn: string;
  classLabels: string[];
  classDistribution: { label: string; count: number; pct: number }[];
  featureColumns: string[];
  encodedFeatureCount: number;
  excludedLeakageCols: string[];
  splitConfig: {
    trainRatio: number;
    valRatio: number;
    testRatio: number;
    stratified: boolean;
    classWeighted: boolean;
    trainOnlyPreprocessing: boolean;
    seed: number;
  };
  models: ModelMetrics[];
  bestModel: string;
  bestF1: number;
  shapGlobalImportance: ShapFeatureImportance[];
  shapSummaryPoints: ShapSummaryPoint[];
  sampleExplanations: IndividualShapExplanation[];
  algorithmPipelines: Record<MLModelName, string>;
  savedArtifact?: SavedArtifactMetadata;
  researchCaveat: string;
}

const CRITICAL_LEAKAGE_PATTERNS = [/raw_html/i, /dispos/i, /outcome/i, /verdict/i, /final.*order/i, /relief/i];
const HIGH_LEAKAGE_PATTERNS = [/decision_date/i, /^_?year$/i, /pdf_link/i, /_bench_key/i, /quash/i, /dismiss/i, /allow/i, /remark/i, /judg.*obs/i];
const ID_PATTERNS = [/^id$/i, /^cnr$/i, /case.?no/i, /sl.?no/i, /serial/i, /diary/i, /petition.?no/i, /^title$/i];

function normalizeCellValue(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'bigint') return v.toString();
  if (v instanceof Date) return v.toISOString();
  return String(v).trim();
}

export async function parseDatasetBuffer(buffer: Buffer, fileName: string): Promise<Record<string, string>[]> {
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.parquet')) {
    const ab: ArrayBuffer = Uint8Array.from(buffer).buffer;
    const rawObjects = await parquetReadObjects({ file: ab, compressors });
    return rawObjects.map((row) => {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(row)) {
        if (!k) continue;
        out[k] = normalizeCellValue(v);
      }
      return out;
    });
  }

  if (lower.endsWith('.csv') || lower.endsWith('.tsv')) {
    const text = buffer.toString('utf-8');
    const parsed = Papa.parse<Record<string, unknown>>(text, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim(),
    });
    return (parsed.data || []).map((row) => {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(row)) {
        if (!k) continue;
        out[k] = normalizeCellValue(v);
      }
      return out;
    });
  }

  if (lower.endsWith('.xlsx')) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const worksheet = workbook.worksheets[0];
    if (!worksheet) return [];

    const headers: string[] = [];
    const rows: Record<string, string>[] = [];

    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) {
        row.eachCell({ includeEmpty: true }, (cell, colIdx) => {
          headers[colIdx - 1] = String(cell.text || cell.value || `col_${colIdx}`).trim();
        });
      } else {
        const obj: Record<string, string> = {};
        let hasValue = false;
        headers.forEach((header, idx) => {
          if (!header) return;
          const cell = row.getCell(idx + 1);
          const textVal = cell.text ? cell.text.trim() : normalizeCellValue(cell.value);
          if (textVal) hasValue = true;
          obj[header] = textVal;
        });
        if (hasValue) rows.push(obj);
      }
    });
    return rows;
  }

  throw new Error('Unsupported dataset file format. Please upload a .parquet, .csv, .tsv, or .xlsx file.');
}

export function detectIMLJDFormat(rows: Record<string, string>[]): boolean {
  if (rows.length === 0) return false;
  const cols = new Set(Object.keys(rows[0]));
  return (
    cols.has('disposal_nature') &&
    cols.has('title') &&
    (cols.has('date_of_registration') || cols.has('_bench_key'))
  );
}

export function mapDisposalToBinaryRelief(rawDisposal: string): 'Relief_Granted' | 'Dismissed_or_Rejected' | '' {
  const norm = rawDisposal.trim().toUpperCase();
  if (norm === 'ALLOWED' || norm === 'PARTLY ALLOWED' || norm === 'ALLOWED AND REMANDED') {
    return 'Relief_Granted';
  }
  if (norm === 'DISMISSED' || norm === 'DISMISSED FOR NON-PROSECUTION' || norm === 'REJECTED') {
    return 'Dismissed_or_Rejected';
  }
  return '';
}

export function mapDisposalTo3Class(
  rawDisposal: string
): 'Allowed_or_Relief' | 'Dismissed_or_Rejected' | 'Disposed_Procedural' | '' {
  const norm = rawDisposal.trim().toUpperCase();
  if (norm === 'ALLOWED' || norm === 'PARTLY ALLOWED' || norm === 'ALLOWED AND REMANDED') {
    return 'Allowed_or_Relief';
  }
  if (norm === 'DISMISSED' || norm === 'DISMISSED FOR NON-PROSECUTION' || norm === 'REJECTED') {
    return 'Dismissed_or_Rejected';
  }
  if (norm === 'DISPOSED' || norm === 'ABATED' || norm === 'DROPPED') {
    return 'Disposed_Procedural';
  }
  return '';
}

function classifyOccupation(description: string): string {
  const m = description.match(/OCC(?:UPATION)?\s*[:.]?\s*([A-Z/\s-]{2,28})/i);
  if (!m) return 'Unspecified';
  const raw = m[1].trim().split(/[,\n]/)[0].trim().toUpperCase();
  if (/AGRIC|FARM|COOLIE|LABOUR|LABOR/.test(raw)) return 'Agriculture_or_Labor';
  if (/BUSINESS|MERCHANT|TRADER|SHOP|PROPRIETOR/.test(raw)) return 'Business';
  if (/HOUSE|HOME/.test(raw)) return 'Household_Homemaker';
  if (/SERVICE|EMPLOY|PVT|PRIVATE|GOVT|ADVOCATE|TEACHER|DOCTOR|ENGINEER|DRIVER|BANK/.test(raw)) {
    return 'Service_or_Profession';
  }
  if (/STUDENT|NIL|UNEMPLOY/.test(raw)) return 'Student_or_Unemployed';
  return 'Other_Occupation';
}

function normalizeBench(benchKey: string, cnr: string): string {
  const m = benchKey.match(/bench=([^/]+)/i);
  const raw = (m ? m[1] : '').toLowerCase();
  if (raw.includes('dharwad') || cnr.startsWith('KAHC02')) return 'Dharwad';
  if (raw.includes('kalaburagi') || cnr.startsWith('KAHC03')) return 'Kalaburagi';
  if (raw.includes('bng') || raw.includes('bengaluru') || cnr.startsWith('KAHC01')) return 'Bengaluru';
  return 'Other';
}

export function deduplicateAndEnrichIMLJDRows(rows: Record<string, string>[]): {
  enrichedRows: Record<string, string>[];
  duplicateCnrCount: number;
} {
  const seenCnrs = new Set<string>();
  let duplicateCnrCount = 0;
  const uniqueRows: Record<string, string>[] = [];

  for (const r of rows) {
    const cnr = (r.cnr ?? '').trim();
    if (cnr) {
      if (seenCnrs.has(cnr)) {
        duplicateCnrCount++;
        continue;
      }
      seenCnrs.add(cnr);
    }
    uniqueRows.push(r);
  }

  const enrichedRows = uniqueRows.map((r) => {
    const title = r.title ?? '';
    const desc = r.description ?? '';
    const regDate = r.date_of_registration ?? '';
    const benchKey = r._bench_key ?? '';
    const cnr = r.cnr ?? '';
    const disposal = r.disposal_nature ?? '';

    const regMatch = regDate.match(/^(\d{2})-(\d{2})-(\d{4})$/);
    const regYear = regMatch ? regMatch[3] : '';
    const regMonth = regMatch ? String(Number(regMatch[2])) : '';

    const filingYearMatch = title.match(/CRL\.P\/\d+\/(\d{4})/i);
    const petitionFilingYear = filingYearMatch ? filingYearMatch[1] : regYear;

    const ageMatch = desc.match(/AGE\s*[:.]?\s*(\d{2})\s*(?:YEARS|YRS)?/i);
    const petitionerAge = ageMatch && Number(ageMatch[1]) >= 18 && Number(ageMatch[1]) <= 95 ? ageMatch[1] : '';

    const womanPet =
      /\b(SMT\.|MRS\.|KUM\.|MS\.|W\/O|D\/O)\b/i.test(title) ||
      /\b(SMT\.|MRS\.|W\/O|D\/O)\b/i.test(desc.slice(0, 380))
        ? 'Yes'
        : 'No';
    const stateResp = /Vs\s+(?:THE\s+)?STATE/i.test(title) ? 'Yes' : 'No';
    const privateComplainant = /\bAND ANR\b|\bAND ORS\b/i.test(title) ? 'Yes' : 'No';
    const multiplePetitioners = /AND ORS|1\.\s|2\.\s/i.test(`${title} ${desc.slice(0, 400)}`) ? 'Yes' : 'No';
    const connectedPetitions = /C\/W\s+CRL/i.test(desc) ? 'Yes' : 'No';

    return {
      ...r,
      // Strictly pre-disposal engineered features
      bench: normalizeBench(benchKey, cnr),
      registration_year: regYear,
      registration_month: regMonth,
      petition_filing_year: petitionFilingYear,
      woman_petitioner_indicator: womanPet,
      state_respondent_indicator: stateResp,
      private_complainant_impleaded: privateComplainant,
      multiple_petitioners_indicator: multiplePetitioners,
      connected_petitions_indicator: connectedPetitions,
      petitioner_age: petitionerAge,
      petitioner_occupation_category: classifyOccupation(desc),
      // Valid standardized targets derived from disposal_nature
      outcome_binary_relief: mapDisposalToBinaryRelief(disposal),
      outcome_3class: mapDisposalTo3Class(disposal),
    };
  });

  return { enrichedRows, duplicateCnrCount };
}

const IMLJD_PRE_DISPOSAL_FEATURES = [
  'bench',
  'judge',
  'registration_year',
  'registration_month',
  'petition_filing_year',
  'woman_petitioner_indicator',
  'state_respondent_indicator',
  'private_complainant_impleaded',
  'multiple_petitioners_indicator',
  'connected_petitions_indicator',
  'petitioner_age',
  'petitioner_occupation_category',
];

function auditColumnList(rows: Record<string, string>[], colNames: string[], isIMLJD: boolean): ColumnInspection[] {
  return colNames.map((name) => {
    let missingCount = 0;
    const nonEmpty: string[] = [];
    for (const r of rows) {
      const val = (r[name] ?? '').trim();
      if (!val || val.toLowerCase() === 'nan' || val.toLowerCase() === 'null' || val === 'NA') {
        missingCount++;
      } else {
        nonEmpty.push(val);
      }
    }

    const uniqueSet = new Set(nonEmpty);
    const uniqueCount = uniqueSet.size;
    const sampleValues = Array.from(uniqueSet).slice(0, 5).map((v) => (v.length > 70 ? `${v.slice(0, 67)}...` : v));

    const numericCount = nonEmpty.filter((v) => !Number.isNaN(Number(v)) && v !== '').length;
    const avgLen = nonEmpty.length > 0 ? nonEmpty.reduce((s, v) => s + v.length, 0) / nonEmpty.length : 0;
    const dateCount = nonEmpty.filter((v) => /^\d{4}[-/]\d{1,2}[-/]\d{1,2}|^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}/.test(v)).length;

    let inferredType: ColumnInspection['inferredType'] = 'categorical';
    if (uniqueCount <= 1) {
      inferredType = 'constant';
    } else if (ID_PATTERNS.some((p) => p.test(name)) && uniqueCount > rows.length * 0.45) {
      inferredType = 'identifier';
    } else if (nonEmpty.length > 0 && dateCount / nonEmpty.length > 0.7 && !name.includes('year')) {
      inferredType = 'date';
    } else if (nonEmpty.length > 0 && numericCount / nonEmpty.length > 0.85) {
      inferredType = 'numeric';
    } else if (avgLen > 55 || uniqueCount > Math.max(60, rows.length * 0.45)) {
      inferredType = 'text';
    }

    let leakageRisk: ColumnInspection['leakageRisk'] = 'none';
    let leakageReason: string | undefined;

    if (name === 'raw_html') {
      leakageRisk = 'critical';
      leakageReason =
        'Embeds "Disposal Nature" & "Decision Date" directly inside HTML button markup (detected in 99.5% of rows). Must be strictly excluded.';
    } else if (CRITICAL_LEAKAGE_PATTERNS.some((p) => p.test(name))) {
      leakageRisk = 'critical';
      leakageReason = 'Target or direct post-disposal outcome column; cannot be used as an input feature.';
    } else if (HIGH_LEAKAGE_PATTERNS.some((p) => p.test(name))) {
      leakageRisk = 'high';
      leakageReason =
        name === 'decision_date' || name === '_year' || name === 'pdf_link' || name === '_bench_key'
          ? 'Contains post-filing judgment date, PDF filename with decision date, or disposal-year partition key.'
          : 'Post-disposal attribute unavailable at petition registration.';
    } else if (inferredType === 'text') {
      leakageRisk = 'medium';
      leakageReason =
        name === 'description'
          ? 'Raw judgment header block; parsed deterministically into pre-disposal indicators instead of passing raw text.'
          : 'High-cardinality free-text column excluded from tabular baseline features.';
    }

    let recommendedRole: ColumnInspection['recommendedRole'] = 'candidate_feature';
    if (inferredType === 'constant') {
      recommendedRole = 'exclude_constant';
    } else if (inferredType === 'identifier') {
      recommendedRole = 'exclude_identifier';
    } else if (
      name === 'outcome_binary_relief' ||
      name === 'outcome_3class' ||
      name === 'disposal_nature' ||
      (!isIMLJD && /outcome|target|label|disposal/i.test(name) && uniqueCount >= 2 && uniqueCount <= 12)
    ) {
      recommendedRole = 'candidate_target';
    } else if (leakageRisk !== 'none' || name === 'date_of_registration') {
      recommendedRole = 'exclude_leakage';
    }

    if (isIMLJD && IMLJD_PRE_DISPOSAL_FEATURES.includes(name)) {
      leakageRisk = 'none';
      leakageReason = undefined;
      recommendedRole = 'candidate_feature';
    }

    return {
      name,
      inferredType,
      missingCount,
      missingPct: Number(((missingCount / rows.length) * 100).toFixed(1)),
      uniqueCount,
      sampleValues,
      leakageRisk,
      leakageReason,
      recommendedRole,
    };
  });
}

function summarizeTargetOption(rows: Record<string, string>[], colName: string, mode: TargetMode, label: string, description: string): TargetDefinitionOption {
  const counts = new Map<string, number>();
  let droppedRows = 0;
  for (const r of rows) {
    const val = (r[colName] ?? '').trim();
    if (!val || val.toLowerCase() === 'nan') {
      droppedRows++;
    } else {
      counts.set(val, (counts.get(val) || 0) + 1);
    }
  }
  const usableRows = rows.length - droppedRows;
  const classCounts = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([lbl, count]) => ({
      label: lbl,
      count,
      pct: usableRows > 0 ? Number(((count / usableRows) * 100).toFixed(1)) : 0,
    }));

  return { mode, label, description, usableRows, droppedRows, classCounts };
}

export function inspectDataset(rows: Record<string, string>[], fileName: string): DatasetInspectionResult {
  if (rows.length === 0) {
    throw new Error('The uploaded dataset contains zero rows.');
  }

  const rawColNames = Object.keys(rows[0]).filter(Boolean);
  const isIMLJD = detectIMLJDFormat(rows);
  const rawColumns = auditColumnList(rows, rawColNames, false);

  let workingRows = rows;
  let duplicateCnrCount = 0;

  if (isIMLJD) {
    const res = deduplicateAndEnrichIMLJDRows(rows);
    workingRows = res.enrichedRows;
    duplicateCnrCount = res.duplicateCnrCount;
  }

  const allColNames = Object.keys(workingRows[0]).filter(Boolean);
  const columns = auditColumnList(workingRows, allColNames, isIMLJD);

  let targetOptions: TargetDefinitionOption[] = [];
  let suggestedTargetMode: TargetMode = 'raw';
  let suggestedTarget: string | null = null;
  let suggestedFeatures: string[] = [];

  if (isIMLJD) {
    targetOptions = [
      summarizeTargetOption(
        workingRows,
        'outcome_binary_relief',
        'outcome_binary_relief',
        'Binary Quash Relief Outcome (Recommended)',
        'Maps ALLOWED / Partly Allowed / ALLOWED AND REMANDED → Relief_Granted vs DISMISSED / Dismissed for Non-Prosecution / REJECTED → Dismissed_or_Rejected (excludes 145 procedural DISPOSED/Abated rows).'
      ),
      summarizeTargetOption(
        workingRows,
        'outcome_3class',
        'outcome_3class',
        '3-Class Standardized Outcome',
        'Retains 100% of deduplicated rows grouped into Allowed_or_Relief, Dismissed_or_Rejected, and Disposed_Procedural (eliminates singleton class split errors).'
      ),
      summarizeTargetOption(
        workingRows,
        'disposal_nature',
        'raw',
        'Raw disposal_nature (9 Labels)',
        'Original ungrouped eCourts disposal strings (contains rare 1-row classes like DROPPED / ALLOWED AND REMANDED).'
      ),
    ];
    suggestedTargetMode = 'outcome_binary_relief';
    suggestedTarget = 'outcome_binary_relief';
    suggestedFeatures = IMLJD_PRE_DISPOSAL_FEATURES.filter((f) => allColNames.includes(f));
  } else {
    const targetCandidate =
      columns.find((c) => c.recommendedRole === 'candidate_target') ??
      columns.find((c) => c.uniqueCount >= 2 && c.uniqueCount <= 8 && c.inferredType === 'categorical') ??
      null;
    suggestedTarget = targetCandidate ? targetCandidate.name : null;
    if (suggestedTarget) {
      targetOptions = [
        summarizeTargetOption(
          workingRows,
          suggestedTarget,
          'raw',
          `Detected Target (${suggestedTarget})`,
          'Categorical outcome column detected in uploaded file.'
        ),
      ];
    }
    suggestedFeatures = columns
      .filter((c) => c.name !== suggestedTarget && c.recommendedRole === 'candidate_feature' && c.missingPct < 70)
      .map((c) => c.name);
  }

  const suggestedExcludedLeakage = columns
    .filter(
      (c) =>
        c.name !== suggestedTarget &&
        !suggestedFeatures.includes(c.name) &&
        (c.leakageRisk !== 'none' || c.recommendedRole !== 'candidate_feature')
    )
    .map((c) => c.name);

  return {
    fileName,
    isIMLJDFormat: isIMLJD,
    totalRawRows: rows.length,
    duplicateCnrCount,
    totalRows: workingRows.length,
    totalColumns: rawColNames.length,
    rawColumns,
    columns,
    targetOptions,
    suggestedTargetMode,
    suggestedTarget,
    suggestedFeatures,
    suggestedExcludedLeakage,
    previewRows: workingRows.slice(0, 6),
  };
}

// --- Seeded PRNG ---
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function stratifiedSplit(y: number[], trainRatio: number, valRatio: number, seed: number) {
  const rng = mulberry32(seed);
  const byClass = new Map<number, number[]>();
  y.forEach((lbl, idx) => {
    if (!byClass.has(lbl)) byClass.set(lbl, []);
    byClass.get(lbl)!.push(idx);
  });

  const trainIdx: number[] = [];
  const valIdx: number[] = [];
  const testIdx: number[] = [];

  for (const indices of byClass.values()) {
    const arr = shuffleInPlace([...indices], rng);
    const n = arr.length;
    const nTrain = Math.max(1, Math.floor(n * trainRatio));
    const nVal = Math.max(0, Math.floor(n * valRatio));
    trainIdx.push(...arr.slice(0, nTrain));
    valIdx.push(...arr.slice(nTrain, nTrain + nVal));
    testIdx.push(...arr.slice(nTrain + nVal));
  }

  if (testIdx.length === 0 && valIdx.length > 0) {
    testIdx.push(valIdx.pop()!);
  }

  // Shuffle splits so slicing subsets for SHAP background or samples covers all classes
  shuffleInPlace(trainIdx, rng);
  shuffleInPlace(valIdx, rng);
  shuffleInPlace(testIdx, rng);

  return { trainIdx, valIdx, testIdx };
}

interface EncodedSplitsDataset {
  X: number[][];
  y: number[];
  rawRows: Record<string, string>[];
  featureNames: string[];
  featureKinds: ('numeric' | 'binary')[];
  columnEncoderSpecs: SerializedPreprocessingPipeline['columnEncoders'];
  classLabels: string[];
  featureMeans: number[];
  featureStds: number[];
  trainIdx: number[];
  valIdx: number[];
  testIdx: number[];
  droppedMissingTarget: number;
}

// Fits all imputers, vocabularies, means, and stds STRICTLY on trainIdx to prevent preprocessing leakage
function prepareAndEncodeTrainOnly(
  rows: Record<string, string>[],
  targetColumn: string,
  featureColumns: string[],
  seed: number
): EncodedSplitsDataset {
  const cleanRows: Record<string, string>[] = [];
  let droppedMissingTarget = 0;

  for (const r of rows) {
    const t = (r[targetColumn] ?? '').trim();
    if (!t || t.toLowerCase() === 'nan' || t.toLowerCase() === 'null' || t === 'NA') {
      droppedMissingTarget++;
    } else {
      cleanRows.push(r);
    }
  }

  if (cleanRows.length < 20) {
    throw new Error(`Not enough valid labeled rows (${cleanRows.length}) after filtering empty target values.`);
  }

  const labelCounts = new Map<string, number>();
  for (const r of cleanRows) {
    const t = r[targetColumn].trim();
    labelCounts.set(t, (labelCounts.get(t) ?? 0) + 1);
  }
  const classLabels = Array.from(labelCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([lbl]) => lbl);

  if (classLabels.length < 2) {
    throw new Error('Target column must contain at least 2 distinct outcome classes.');
  }

  const labelToIdx = new Map<string, number>();
  classLabels.forEach((lbl, i) => labelToIdx.set(lbl, i));
  const y = cleanRows.map((r) => labelToIdx.get(r[targetColumn].trim())!);

  const { trainIdx, valIdx, testIdx } = stratifiedSplit(y, 0.7, 0.15, seed);

  // Fit encoders strictly on trainIdx
  const featureNames: string[] = [];
  const featureKinds: ('numeric' | 'binary')[] = [];
  const columnEncoderSpecs: SerializedPreprocessingPipeline['columnEncoders'] = [];
  const colEncoders: ((r: Record<string, string>) => number[])[] = [];

  for (const col of featureColumns) {
    const trainVals = trainIdx.map((idx) => (cleanRows[idx][col] ?? '').trim());
    const nonEmptyTrain = trainVals.filter((v) => v && v.toLowerCase() !== 'nan' && v.toLowerCase() !== 'null' && v !== 'NA');
    const numericTrain = nonEmptyTrain.map((v) => Number(v)).filter((n) => !Number.isNaN(n));

    if (nonEmptyTrain.length > 0 && numericTrain.length / nonEmptyTrain.length > 0.85) {
      const sorted = [...numericTrain].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
      featureNames.push(col);
      featureKinds.push('numeric');
      columnEncoderSpecs.push({ column: col, kind: 'numeric', imputeMedian: median });
      colEncoders.push((r) => {
        const raw = (r[col] ?? '').trim();
        const num = Number(raw);
        return [raw === '' || Number.isNaN(num) ? median : num];
      });
    } else {
      const freq = new Map<string, number>();
      for (const v of trainVals) {
        const normalized = !v || v.toLowerCase() === 'nan' ? 'Missing' : v;
        freq.set(normalized, (freq.get(normalized) ?? 0) + 1);
      }
      const uniqueList = Array.from(freq.entries()).sort((a, b) => b[1] - a[1]);

      if (uniqueList.length === 2 && uniqueList.some(([k]) => k === 'Yes') && uniqueList.some(([k]) => k === 'No')) {
        featureNames.push(`${col}=Yes`);
        featureKinds.push('binary');
        columnEncoderSpecs.push({ column: col, kind: 'binary_yesno', positiveToken: 'Yes' });
        colEncoders.push((r) => [(r[col] ?? '').trim() === 'Yes' ? 1 : 0]);
      } else {
        const topCats = uniqueList.slice(0, 12).map(([c]) => c);
        for (const cat of topCats) {
          featureNames.push(`${col}=${cat}`);
          featureKinds.push('binary');
        }
        columnEncoderSpecs.push({ column: col, kind: 'onehot', categories: topCats, missingFillValue: 'Missing' });
        colEncoders.push((r) => {
          const raw = (r[col] ?? '').trim();
          const normalized = !raw || raw.toLowerCase() === 'nan' ? 'Missing' : raw;
          return topCats.map((cat) => (normalized === cat ? 1 : 0));
        });
      }
    }
  }

  if (featureNames.length === 0) {
    throw new Error('No encodable input features remained after encoding.');
  }

  const X: number[][] = cleanRows.map((r) => {
    const vec: number[] = [];
    for (const enc of colEncoders) {
      vec.push(...enc(r));
    }
    return vec;
  });

  // Fit StandardScaler means and stds strictly on trainIdx
  const d = featureNames.length;
  const nTrain = trainIdx.length;
  const featureMeans = new Array(d).fill(0);
  const featureStds = new Array(d).fill(1);

  for (let j = 0; j < d; j++) {
    let sum = 0;
    for (const idx of trainIdx) sum += X[idx][j];
    const mean = sum / nTrain;
    featureMeans[j] = mean;
    let sq = 0;
    for (const idx of trainIdx) {
      const diff = X[idx][j] - mean;
      sq += diff * diff;
    }
    const std = Math.sqrt(sq / nTrain);
    featureStds[j] = std > 1e-8 ? std : 1;
  }

  return {
    X,
    y,
    rawRows: cleanRows,
    featureNames,
    featureKinds,
    columnEncoderSpecs,
    classLabels,
    featureMeans,
    featureStds,
    trainIdx,
    valIdx,
    testIdx,
    droppedMissingTarget,
  };
}

function computeClassWeights(yTrain: number[], numClasses: number): number[] {
  const counts = new Array(numClasses).fill(0);
  for (const lbl of yTrain) counts[lbl]++;
  const total = yTrain.length;
  return counts.map((c) => (c > 0 ? total / (numClasses * c) : 1));
}

// --- Internal CART Estimator for Explainable Random Forest ---
interface TreeNode {
  isLeaf: boolean;
  classProbs: number[];
  predictedClass: number;
  featureIdx?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

function buildDecisionTree(
  X: number[][],
  y: number[],
  indices: number[],
  numClasses: number,
  classWeights: number[],
  maxDepth: number,
  minSamplesSplit: number,
  maxFeatures: number,
  rng: () => number,
  depth = 0
): TreeNode {
  const weightedCounts = new Array(numClasses).fill(0);
  let totalWeight = 0;
  for (const i of indices) {
    const c = y[i];
    const w = classWeights[c];
    weightedCounts[c] += w;
    totalWeight += w;
  }
  const classProbs = weightedCounts.map((wc) => (totalWeight > 0 ? wc / totalWeight : 1 / numClasses));
  let predictedClass = 0;
  for (let c = 1; c < numClasses; c++) {
    if (classProbs[c] > classProbs[predictedClass]) predictedClass = c;
  }

  const gini = 1 - classProbs.reduce((s, p) => s + p * p, 0);
  if (depth >= maxDepth || indices.length < minSamplesSplit || gini < 1e-6) {
    return { isLeaf: true, classProbs, predictedClass };
  }

  const numCols = X[0].length;
  const colPool = Array.from({ length: numCols }, (_, i) => i);
  if (maxFeatures < numCols) {
    shuffleInPlace(colPool, rng);
  }
  const candidateCols = colPool.slice(0, maxFeatures);

  let bestGain = 0;
  let bestFeature = -1;
  let bestThreshold = 0;
  let bestLeft: number[] = [];
  let bestRight: number[] = [];

  for (const col of candidateCols) {
    const vals = indices.map((idx) => X[idx][col]);
    const uniqueSorted = Array.from(new Set(vals)).sort((a, b) => a - b);
    if (uniqueSorted.length <= 1) continue;

    const step = Math.max(1, Math.floor((uniqueSorted.length - 1) / 14));
    for (let k = 0; k < uniqueSorted.length - 1; k += step) {
      const thresh = (uniqueSorted[k] + uniqueSorted[k + 1]) / 2;
      const left: number[] = [];
      const right: number[] = [];
      const lCounts = new Array(numClasses).fill(0);
      const rCounts = new Array(numClasses).fill(0);
      let lWeight = 0;
      let rWeight = 0;

      for (const idx of indices) {
        const w = classWeights[y[idx]];
        if (X[idx][col] <= thresh) {
          left.push(idx);
          lCounts[y[idx]] += w;
          lWeight += w;
        } else {
          right.push(idx);
          rCounts[y[idx]] += w;
          rWeight += w;
        }
      }

      if (left.length === 0 || right.length === 0) continue;
      const lGini = 1 - lCounts.reduce((s, c) => s + Math.pow(c / lWeight, 2), 0);
      const rGini = 1 - rCounts.reduce((s, c) => s + Math.pow(c / rWeight, 2), 0);
      const weightedGini = (lWeight / totalWeight) * lGini + (rWeight / totalWeight) * rGini;
      const gain = gini - weightedGini;
      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = col;
        bestThreshold = thresh;
        bestLeft = left;
        bestRight = right;
      }
    }
  }

  if (bestFeature === -1 || bestGain <= 1e-6) {
    return { isLeaf: true, classProbs, predictedClass };
  }

  return {
    isLeaf: false,
    classProbs,
    predictedClass,
    featureIdx: bestFeature,
    threshold: bestThreshold,
    left: buildDecisionTree(X, y, bestLeft, numClasses, classWeights, maxDepth, minSamplesSplit, maxFeatures, rng, depth + 1),
    right: buildDecisionTree(X, y, bestRight, numClasses, classWeights, maxDepth, minSamplesSplit, maxFeatures, rng, depth + 1),
  };
}

function predictTreeProbs(node: TreeNode, row: number[]): number[] {
  if (node.isLeaf || node.featureIdx === undefined || node.threshold === undefined) {
    return node.classProbs;
  }
  if (row[node.featureIdx] <= node.threshold) {
    return node.left ? predictTreeProbs(node.left, row) : node.classProbs;
  }
  return node.right ? predictTreeProbs(node.right, row) : node.classProbs;
}

// --- Logistic Regression (L2 Multiclass Softmax SGD with decay) ---
function trainLogisticRegression(
  X: number[][],
  y: number[],
  trainIdx: number[],
  means: number[],
  stds: number[],
  numClasses: number,
  classWeights: number[],
  seed: number
) {
  const d = means.length;
  const W: number[][] = Array.from({ length: numClasses }, () => new Array(d).fill(0));
  const b = new Array(numClasses).fill(0);
  const baseLr = 0.04;
  const l2 = 0.008;
  const epochs = 50;
  const rng = mulberry32(seed + 11);

  for (let epoch = 0; epoch < epochs; epoch++) {
    const lr = baseLr / (1 + 0.03 * epoch);
    const order = shuffleInPlace([...trainIdx], rng);
    for (const idx of order) {
      const xNorm = X[idx].map((v, j) => (v - means[j]) / stds[j]);
      const logits = new Array(numClasses).fill(0);
      let maxLogit = -Infinity;
      for (let c = 0; c < numClasses; c++) {
        let z = b[c];
        for (let j = 0; j < d; j++) z += W[c][j] * xNorm[j];
        logits[c] = z;
        if (z > maxLogit) maxLogit = z;
      }
      const exps = logits.map((z) => Math.exp(z - maxLogit));
      const sumExp = exps.reduce((s, v) => s + v, 0);
      const probs = exps.map((e) => e / sumExp);
      const cw = classWeights[y[idx]];
      for (let c = 0; c < numClasses; c++) {
        const err = (probs[c] - (y[idx] === c ? 1 : 0)) * cw;
        b[c] -= lr * err;
        for (let j = 0; j < d; j++) {
          W[c][j] -= lr * (err * xNorm[j] + l2 * W[c][j]);
        }
      }
    }
  }

  const predictProbs = (row: number[]): number[] => {
    const xNorm = row.map((v, j) => (v - means[j]) / stds[j]);
    const logits = new Array(numClasses).fill(0);
    let maxLogit = -Infinity;
    for (let c = 0; c < numClasses; c++) {
      let z = b[c];
      for (let j = 0; j < d; j++) z += W[c][j] * xNorm[j];
      logits[c] = z;
      if (z > maxLogit) maxLogit = z;
    }
    const exps = logits.map((z) => Math.exp(z - maxLogit));
    const sumExp = exps.reduce((s, v) => s + v, 0);
    return exps.map((e) => e / sumExp);
  };

  return { predictProbs, weights: W, bias: b, l2Penalty: l2 };
}

// --- Linear SVM (One-vs-Rest Hinge Loss with StandardScaler & Class Weights) ---
function trainSVM(
  X: number[][],
  y: number[],
  trainIdx: number[],
  means: number[],
  stds: number[],
  numClasses: number,
  classWeights: number[],
  seed: number
) {
  const d = means.length;
  const W: number[][] = Array.from({ length: numClasses }, () => new Array(d).fill(0));
  const b = new Array(numClasses).fill(0);
  const baseLr = 0.025;
  const reg = 0.012;
  const epochs = 50;
  const rng = mulberry32(seed + 29);

  for (let epoch = 0; epoch < epochs; epoch++) {
    const lr = baseLr / (1 + 0.03 * epoch);
    const order = shuffleInPlace([...trainIdx], rng);
    for (const idx of order) {
      const xNorm = X[idx].map((v, j) => (v - means[j]) / stds[j]);
      const cw = classWeights[y[idx]];
      for (let c = 0; c < numClasses; c++) {
        const yBin = y[idx] === c ? 1 : -1;
        let score = b[c];
        for (let j = 0; j < d; j++) score += W[c][j] * xNorm[j];
        if (yBin * score < 1) {
          b[c] += lr * yBin * cw;
          for (let j = 0; j < d; j++) {
            W[c][j] = (1 - lr * reg) * W[c][j] + lr * yBin * cw * xNorm[j];
          }
        } else {
          for (let j = 0; j < d; j++) {
            W[c][j] = (1 - lr * reg) * W[c][j];
          }
        }
      }
    }
  }

  const predictProbs = (row: number[]): number[] => {
    const xNorm = row.map((v, j) => (v - means[j]) / stds[j]);
    const scores = new Array(numClasses).fill(0);
    let maxS = -Infinity;
    for (let c = 0; c < numClasses; c++) {
      let s = b[c];
      for (let j = 0; j < d; j++) s += W[c][j] * xNorm[j];
      scores[c] = s;
      if (s > maxS) maxS = s;
    }
    const exps = scores.map((s) => Math.exp(s - maxS));
    const sumExp = exps.reduce((a, c) => a + c, 0);
    return exps.map((e) => e / sumExp);
  };

  return { predictProbs, weights: W, bias: b, regularization: reg };
}

// --- Mixed Naive Bayes (Gaussian for Numeric + Laplace-Smoothed Bernoulli for One-Hot Features, Class-Weighted) ---
function trainMixedNaiveBayes(
  X: number[][],
  y: number[],
  trainIdx: number[],
  featureKinds: ('numeric' | 'binary')[],
  featureStds: number[],
  numClasses: number,
  classWeights: number[]
) {
  const d = featureKinds.length;
  const laplaceAlpha = 1.0;
  const varSmoothing = 1e-4;

  const classWeightTotals = new Array(numClasses).fill(0);
  let totalWeightSum = 0;
  for (const idx of trainIdx) {
    const c = y[idx];
    const w = classWeights[c];
    classWeightTotals[c] += w;
    totalWeightSum += w;
  }

  const logPriors = classWeightTotals.map((wt) => Math.log(Math.max(1e-9, wt / Math.max(1e-9, totalWeightSum))));
  const gaussianMeans: number[][] = Array.from({ length: numClasses }, () => new Array(d).fill(0));
  const gaussianVars: number[][] = Array.from({ length: numClasses }, () => new Array(d).fill(1));
  const bernoulliProbs: number[][] = Array.from({ length: numClasses }, () => new Array(d).fill(0.5));

  for (let c = 0; c < numClasses; c++) {
    const cWeight = Math.max(1e-9, classWeightTotals[c]);
    for (let j = 0; j < d; j++) {
      if (featureKinds[j] === 'numeric') {
        let weightedSum = 0;
        for (const idx of trainIdx) {
          if (y[idx] === c) weightedSum += classWeights[c] * X[idx][j];
        }
        const mean = weightedSum / cWeight;
        gaussianMeans[c][j] = mean;

        let weightedSq = 0;
        for (const idx of trainIdx) {
          if (y[idx] === c) {
            const diff = X[idx][j] - mean;
            weightedSq += classWeights[c] * diff * diff;
          }
        }
        const baseVar = Math.max(1e-6, featureStds[j] * featureStds[j]);
        gaussianVars[c][j] = weightedSq / cWeight + varSmoothing * baseVar;
      } else {
        let activeWeight = 0;
        for (const idx of trainIdx) {
          if (y[idx] === c && X[idx][j] > 0.5) activeWeight += classWeights[c];
        }
        const prob = (activeWeight + laplaceAlpha) / (cWeight + 2 * laplaceAlpha);
        bernoulliProbs[c][j] = Math.min(1 - 1e-6, Math.max(1e-6, prob));
      }
    }
  }

  const predictProbs = (row: number[]): number[] => {
    const logJoint = new Array(numClasses).fill(0);
    let maxLog = -Infinity;
    for (let c = 0; c < numClasses; c++) {
      let lp = logPriors[c];
      for (let j = 0; j < d; j++) {
        if (featureKinds[j] === 'numeric') {
          const variance = gaussianVars[c][j];
          const diff = row[j] - gaussianMeans[c][j];
          lp += -0.5 * Math.log(2 * Math.PI * variance) - (diff * diff) / (2 * variance);
        } else {
          const p = bernoulliProbs[c][j];
          lp += row[j] > 0.5 ? Math.log(p) : Math.log(1 - p);
        }
      }
      logJoint[c] = lp;
      if (lp > maxLog) maxLog = lp;
    }
    const exps = logJoint.map((v) => Math.exp(v - maxLog));
    const sumExp = exps.reduce((s, v) => s + v, 0);
    return exps.map((e) => e / sumExp);
  };

  return {
    predictProbs,
    laplaceAlpha,
    varSmoothing,
    logPriors,
    gaussianMeans,
    gaussianVars,
    bernoulliProbs,
  };
}

function computeBinaryRocAuc(yTrue: number[], posProbs: number[], posClassIdx: number): number | null {
  if (yTrue.length === 0) return null;
  const pairs = yTrue.map((lbl, i) => ({ isPos: lbl === posClassIdx ? 1 : 0, score: posProbs[i] }));
  const totalPos = pairs.filter((p) => p.isPos === 1).length;
  const totalNeg = pairs.length - totalPos;
  if (totalPos === 0 || totalNeg === 0) return null;

  pairs.sort((a, b) => a.score - b.score);
  let rankSum = 0;
  let i = 0;
  while (i < pairs.length) {
    let j = i;
    while (j + 1 < pairs.length && pairs[j + 1].score === pairs[i].score) j++;
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) {
      if (pairs[k].isPos === 1) rankSum += avgRank;
    }
    i = j + 1;
  }

  const auc = (rankSum - (totalPos * (totalPos + 1)) / 2) / (totalPos * totalNeg);
  return Number(auc.toFixed(4));
}

function evaluateModelOnSplits(
  modelName: ModelMetrics['modelName'],
  modelRole: ModelRole,
  preprocessingUsed: string,
  yVal: number[],
  valProbs: number[][],
  yTest: number[],
  testProbs: number[][],
  classLabels: string[],
  posClassIdx: number,
  trainingTimeMs: number
): ModelMetrics {
  const argmax = (probs: number[]) => {
    let best = 0;
    for (let c = 1; c < probs.length; c++) if (probs[c] > probs[best]) best = c;
    return best;
  };

  const yValPred = valProbs.map(argmax);
  const yPred = testProbs.map(argmax);

  const calcF1Weighted = (yt: number[], yp: number[]) => {
    const k = classLabels.length;
    const cm: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
    for (let i = 0; i < yt.length; i++) cm[yt[i]][yp[i]]++;
    const tot = yt.length || 1;
    let f1Sum = 0;
    for (let c = 0; c < k; c++) {
      const tp = cm[c][c];
      let fp = 0;
      let fn = 0;
      let sup = 0;
      for (let r = 0; r < k; r++) {
        sup += cm[c][r];
        if (r !== c) {
          fp += cm[r][c];
          fn += cm[c][r];
        }
      }
      const p = tp + fp > 0 ? tp / (tp + fp) : 0;
      const r = tp + fn > 0 ? tp / (tp + fn) : 0;
      const f1 = p + r > 0 ? (2 * p * r) / (p + r) : 0;
      f1Sum += f1 * sup;
    }
    return Number((f1Sum / tot).toFixed(4));
  };

  const k = classLabels.length;
  const cm: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
  let correct = 0;
  for (let i = 0; i < yTest.length; i++) {
    cm[yTest[i]][yPred[i]]++;
    if (yTest[i] === yPred[i]) correct++;
  }

  const total = yTest.length || 1;
  const report = classLabels.map((label, c) => {
    const tp = cm[c][c];
    let fp = 0;
    let fn = 0;
    let support = 0;
    for (let r = 0; r < k; r++) {
      support += cm[c][r];
      if (r !== c) {
        fp += cm[r][c];
        fn += cm[c][r];
      }
    }
    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1Score = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    return {
      label,
      precision: Number(precision.toFixed(4)),
      recall: Number(recall.toFixed(4)),
      f1Score: Number(f1Score.toFixed(4)),
      support,
    };
  });

  const precisionWeighted = report.reduce((s, r) => s + r.precision * r.support, 0) / total;
  const recallWeighted = report.reduce((s, r) => s + r.recall * r.support, 0) / total;
  const f1Weighted = report.reduce((s, r) => s + r.f1Score * r.support, 0) / total;
  const f1Macro = report.reduce((s, r) => s + r.f1Score, 0) / k;
  const rocAuc = k === 2 ? computeBinaryRocAuc(yTest, testProbs.map((p) => p[posClassIdx]), posClassIdx) : null;

  return {
    modelName,
    modelRole,
    preprocessingUsed,
    accuracy: Number((correct / total).toFixed(4)),
    valF1Weighted: yVal.length > 0 ? calcF1Weighted(yVal, yValPred) : Number(f1Weighted.toFixed(4)),
    precisionWeighted: Number(precisionWeighted.toFixed(4)),
    recallWeighted: Number(recallWeighted.toFixed(4)),
    f1Weighted: Number(f1Weighted.toFixed(4)),
    f1Macro: Number(f1Macro.toFixed(4)),
    rocAuc,
    confusionMatrix: cm,
    classLabels,
    classificationReport: report,
    trainingTimeMs,
  };
}

// --- Random Forest SHAP Attribution (Consistent Positive-Class Shapley Expectation on Held-Out Test Set) ---
function computeRandomForestShap(
  trees: TreeNode[],
  X: number[][],
  y: number[],
  rawRows: Record<string, string>[],
  trainIdx: number[],
  testIdx: number[],
  featureNames: string[],
  classLabels: string[],
  explainedClassIdx: number,
  featureMeans: number[],
  featureStds: number[],
  seed: number
) {
  const rng = mulberry32(seed + 99);
  const numFeatures = featureNames.length;
  const explainedClassName = classLabels[explainedClassIdx];

  const predictProbs = (row: number[]): number[] => {
    const avg = new Array(classLabels.length).fill(0);
    for (const t of trees) {
      const p = predictTreeProbs(t, row);
      for (let c = 0; c < classLabels.length; c++) avg[c] += p[c] / trees.length;
    }
    return avg;
  };

  // Shuffled training background sample (50 rows)
  const bgIndices = trainIdx.slice(0, Math.min(50, trainIdx.length));
  const bgSamples = bgIndices.map((i) => X[i]);
  let bgBaseProb = 0;
  for (const bgRow of bgSamples) {
    bgBaseProb += predictProbs(bgRow)[explainedClassIdx] / bgSamples.length;
  }

  // Up to 36 shuffled held-out test samples for SHAP summary & global attribution
  const explainIndices = testIdx.slice(0, Math.min(36, testIdx.length));
  const absAccum = new Array(numFeatures).fill(0);
  const signedAccum = new Array(numFeatures).fill(0);
  const summaryPoints: ShapSummaryPoint[] = [];
  const sampleExplanations: IndividualShapExplanation[] = [];

  const permutationsPerSample = 16;

  for (let sPos = 0; sPos < explainIndices.length; sPos++) {
    const sampleIdx = explainIndices[sPos];
    const xRow = X[sampleIdx];
    const fullProbs = predictProbs(xRow);
    let predClass = 0;
    for (let c = 1; c < classLabels.length; c++) {
      if (fullProbs[c] > fullProbs[predClass]) predClass = c;
    }

    const shapVals = new Array(numFeatures).fill(0);
    for (let p = 0; p < permutationsPerSample; p++) {
      const bgRow = bgSamples[Math.floor(rng() * bgSamples.length)];
      const perm = shuffleInPlace(
        Array.from({ length: numFeatures }, (_, i) => i),
        rng
      );

      const currentRow = [...bgRow];
      let prevVal = predictProbs(currentRow)[explainedClassIdx];
      for (const fIdx of perm) {
        currentRow[fIdx] = xRow[fIdx];
        const nextVal = predictProbs(currentRow)[explainedClassIdx];
        shapVals[fIdx] += (nextVal - prevVal) / permutationsPerSample;
        prevVal = nextVal;
      }
    }

    for (let j = 0; j < numFeatures; j++) {
      absAccum[j] += Math.abs(shapVals[j]) / explainIndices.length;
      signedAccum[j] += shapVals[j] / explainIndices.length;
      const normVal = Math.max(-2.5, Math.min(2.5, (xRow[j] - featureMeans[j]) / featureStds[j]));
      summaryPoints.push({
        feature: featureNames[j],
        featureValueNorm: Number(((normVal + 2.5) / 5).toFixed(3)),
        shapValue: Number(shapVals[j].toFixed(4)),
        sampleIndex: sampleIdx,
      });
    }

    if (sPos < 12) {
      const contributions = featureNames
        .map((feature, j) => ({
          feature,
          rawValue: Number.isInteger(xRow[j]) ? String(xRow[j]) : xRow[j].toFixed(2),
          shapValue: Number(shapVals[j].toFixed(4)),
          direction: (shapVals[j] >= 0 ? 'positive' : 'negative') as 'positive' | 'negative',
        }))
        .sort((a, b) => Math.abs(b.shapValue) - Math.abs(a.shapValue))
        .slice(0, 10);

      const topPos = contributions.filter((c) => c.shapValue > 0).slice(0, 2);
      const topNeg = contributions.filter((c) => c.shapValue < 0).slice(0, 2);

      const posText = topPos.map((c) => `${c.feature}=${c.rawValue} (+${c.shapValue.toFixed(3)})`).join(', ');
      const negText = topNeg.map((c) => `${c.feature}=${c.rawValue} (${c.shapValue.toFixed(3)})`).join(', ');

      sampleExplanations.push({
        sampleIndex: sampleIdx,
        caseTitle: rawRows[sampleIdx]?.title?.slice(0, 95),
        actualLabel: classLabels[y[sampleIdx]],
        predictedLabel: classLabels[predClass],
        predictedProbability: Number(fullProbs[predClass].toFixed(4)),
        explainedClassProbability: Number(fullProbs[explainedClassIdx].toFixed(4)),
        baseValue: Number(bgBaseProb.toFixed(4)),
        targetClassExplained: explainedClassName,
        contributions,
        plainLanguageNarrative:
          `For held-out test petition #${sampleIdx}, the Explainable Random Forest predicted "${classLabels[predClass]}" (${(fullProbs[predClass] * 100).toFixed(1)}% confidence) with P(${explainedClassName}) = ${(fullProbs[explainedClassIdx] * 100).toFixed(1)}% vs baseline ${(bgBaseProb * 100).toFixed(1)}%. ` +
          (posText ? `Features pushing toward ${explainedClassName}: ${posText}. ` : '') +
          (negText ? `Features pushing away from ${explainedClassName}: ${negText}. ` : '') +
          `Reflects historical statistical associations in pre-disposal metadata only.`,
      });
    }
  }

  const shapGlobalImportance: ShapFeatureImportance[] = featureNames
    .map((feature, j) => ({
      feature,
      meanAbsShap: Number(absAccum[j].toFixed(5)),
      meanSignedShap: Number(signedAccum[j].toFixed(5)),
    }))
    .sort((a, b) => b.meanAbsShap - a.meanAbsShap)
    .slice(0, 15);

  const topFeatureSet = new Set(shapGlobalImportance.slice(0, 10).map((f) => f.feature));
  const filteredSummary = summaryPoints.filter((p) => topFeatureSet.has(p.feature));

  return {
    shapGlobalImportance,
    shapSummaryPoints: filteredSummary,
    sampleExplanations,
  };
}

export function runIMLJDExperimentWithArtifacts(params: {
  rows: Record<string, string>[];
  datasetName: string;
  datasetVersion: string;
  targetColumn: string;
  targetMode?: TargetMode;
  featureColumns: string[];
  excludedLeakageCols: string[];
  seed?: number;
}): { result: ExperimentRunResult; serializedBundle: SerializedModelsBundle } {
  const seed = params.seed ?? 42;
  const isIMLJD = detectIMLJDFormat(params.rows);

  let workingRows = params.rows;
  let duplicateRecordsRemoved = 0;

  if (isIMLJD) {
    const prep = deduplicateAndEnrichIMLJDRows(params.rows);
    workingRows = prep.enrichedRows;
    duplicateRecordsRemoved = prep.duplicateCnrCount;
  }

  const resolvedTargetMode: TargetMode =
    params.targetMode ??
    (params.targetColumn === 'outcome_binary_relief'
      ? 'outcome_binary_relief'
      : params.targetColumn === 'outcome_3class'
      ? 'outcome_3class'
      : 'raw');

  const targetCol =
    isIMLJD && resolvedTargetMode === 'outcome_binary_relief'
      ? 'outcome_binary_relief'
      : isIMLJD && resolvedTargetMode === 'outcome_3class'
      ? 'outcome_3class'
      : params.targetColumn;

  // Hard leakage guard on backend regardless of client payload
  const forbiddenLeakageCols = new Set([
    targetCol,
    'disposal_nature',
    'outcome_binary_relief',
    'outcome_3class',
    'raw_html',
    'decision_date',
    'pdf_link',
    '_year',
    '_bench_key',
  ]);

  for (const col of params.featureColumns) {
    if (forbiddenLeakageCols.has(col)) {
      throw new Error(`Target leakage guard blocked forbidden post-disposal column "${col}" from featureColumns.`);
    }
  }

  const encoded = prepareAndEncodeTrainOnly(workingRows, targetCol, params.featureColumns, seed);
  const {
    X,
    y,
    rawRows,
    featureNames,
    featureKinds,
    columnEncoderSpecs,
    classLabels,
    featureMeans,
    featureStds,
    trainIdx,
    valIdx,
    testIdx,
    droppedMissingTarget,
  } = encoded;

  const numClasses = classLabels.length;
  const yTrain = trainIdx.map((i) => y[i]);
  const yVal = valIdx.map((i) => y[i]);
  const yTest = testIdx.map((i) => y[i]);
  const classWeights = computeClassWeights(yTrain, numClasses);

  // Pick relief/allowed class as consistent SHAP reference class when available
  const reliefIdx = classLabels.findIndex((lbl) => /relief|allow/i.test(lbl));
  const explainedClassIdx = reliefIdx >= 0 ? reliefIdx : 0;

  const algorithmPipelines: Record<MLModelName, string> = {
    'Explainable Random Forest':
      'Train-only Median Imputer + One-Hot / Binary Encoder (scale-invariant) + Inverse-Frequency Class Weights + 35 Bootstrapped Gini Trees',
    'Support Vector Machine':
      'Train-only Median Imputer + One-Hot Encoder + Train-only StandardScaler (Z-score) + Inverse-Frequency Class-Weighted OvR Linear Hinge Loss',
    'Logistic Regression':
      'Train-only Median Imputer + One-Hot Encoder + Train-only StandardScaler (Z-score) + Inverse-Frequency Class-Weighted L2 Softmax',
    'Naive Bayes':
      'Train-only Median Imputer + One-Hot Encoder + Mixed Gaussian Likelihood (numeric) / Laplace-Smoothed Bernoulli (categorical) + Balanced Priors',
  };

  // 1. Explainable Random Forest (Main Proposed Model — 35 trees)
  const rfStart = Date.now();
  const rfRng = mulberry32(seed + 7);
  const maxFeat = Math.max(1, Math.floor(Math.sqrt(featureNames.length)));
  const rfTrees: TreeNode[] = [];
  for (let t = 0; t < 35; t++) {
    const bootIdx: number[] = [];
    for (let i = 0; i < trainIdx.length; i++) {
      bootIdx.push(trainIdx[Math.floor(rfRng() * trainIdx.length)]);
    }
    rfTrees.push(buildDecisionTree(X, y, bootIdx, numClasses, classWeights, 8, 4, maxFeat, rfRng));
  }
  const predictRf = (idx: number) => {
    const avg = new Array(numClasses).fill(0);
    for (const tree of rfTrees) {
      const p = predictTreeProbs(tree, X[idx]);
      for (let c = 0; c < numClasses; c++) avg[c] += p[c] / rfTrees.length;
    }
    return avg;
  };
  const rfValProbs = valIdx.map(predictRf);
  const rfTestProbs = testIdx.map(predictRf);
  const rfMetrics = evaluateModelOnSplits(
    'Explainable Random Forest',
    'Main Proposed Model',
    algorithmPipelines['Explainable Random Forest'],
    yVal,
    rfValProbs,
    yTest,
    rfTestProbs,
    classLabels,
    explainedClassIdx,
    Date.now() - rfStart
  );

  // 2. Support Vector Machine (Baseline Model)
  const svmStart = Date.now();
  const svmModel = trainSVM(X, y, trainIdx, featureMeans, featureStds, numClasses, classWeights, seed);
  const svmValProbs = valIdx.map((idx) => svmModel.predictProbs(X[idx]));
  const svmTestProbs = testIdx.map((idx) => svmModel.predictProbs(X[idx]));
  const svmMetrics = evaluateModelOnSplits(
    'Support Vector Machine',
    'Baseline Model',
    algorithmPipelines['Support Vector Machine'],
    yVal,
    svmValProbs,
    yTest,
    svmTestProbs,
    classLabels,
    explainedClassIdx,
    Date.now() - svmStart
  );

  // 3. Logistic Regression (Baseline Model)
  const lrStart = Date.now();
  const lrModel = trainLogisticRegression(X, y, trainIdx, featureMeans, featureStds, numClasses, classWeights, seed);
  const lrValProbs = valIdx.map((idx) => lrModel.predictProbs(X[idx]));
  const lrTestProbs = testIdx.map((idx) => lrModel.predictProbs(X[idx]));
  const lrMetrics = evaluateModelOnSplits(
    'Logistic Regression',
    'Baseline Model',
    algorithmPipelines['Logistic Regression'],
    yVal,
    lrValProbs,
    yTest,
    lrTestProbs,
    classLabels,
    explainedClassIdx,
    Date.now() - lrStart
  );

  // 4. Naive Bayes (Baseline Model — Mixed Gaussian + Laplace-Smoothed Bernoulli)
  const nbStart = Date.now();
  const nbModel = trainMixedNaiveBayes(X, y, trainIdx, featureKinds, featureStds, numClasses, classWeights);
  const nbValProbs = valIdx.map((idx) => nbModel.predictProbs(X[idx]));
  const nbTestProbs = testIdx.map((idx) => nbModel.predictProbs(X[idx]));
  const nbMetrics = evaluateModelOnSplits(
    'Naive Bayes',
    'Baseline Model',
    algorithmPipelines['Naive Bayes'],
    yVal,
    nbValProbs,
    yTest,
    nbTestProbs,
    classLabels,
    explainedClassIdx,
    Date.now() - nbStart
  );

  // Order: Main Proposed Model first, then the 3 Baseline Models
  const models = [rfMetrics, svmMetrics, lrMetrics, nbMetrics];
  const sortedByF1 = [...models].sort((a, b) => b.f1Weighted - a.f1Weighted);

  const counts = new Array(numClasses).fill(0);
  for (const lbl of y) counts[lbl]++;
  const classDistribution = classLabels.map((label, c) => ({
    label,
    count: counts[c],
    pct: Number(((counts[c] / y.length) * 100).toFixed(1)),
  }));

  const shap = computeRandomForestShap(
    rfTrees,
    X,
    y,
    rawRows,
    trainIdx,
    testIdx,
    featureNames,
    classLabels,
    explainedClassIdx,
    featureMeans,
    featureStds,
    seed
  );

  const experimentId = `exp_${Date.now()}`;
  const splitConfig = {
    trainRatio: 0.7,
    valRatio: 0.15,
    testRatio: 0.15,
    stratified: true,
    classWeighted: true,
    trainOnlyPreprocessing: true,
    seed,
  };

  const result: ExperimentRunResult = {
    experimentId,
    datasetName: params.datasetName,
    datasetVersion: params.datasetVersion,
    modelVersion: 'IMLJD-KHC-482-Pipeline-v3.0',
    isIMLJDFormat: isIMLJD,
    targetMode: resolvedTargetMode,
    explainedPositiveClass: classLabels[explainedClassIdx],
    totalRecords: params.rows.length,
    duplicateRecordsRemoved,
    usedRecords: y.length,
    droppedMissingTarget,
    trainCount: trainIdx.length,
    valCount: valIdx.length,
    testCount: testIdx.length,
    targetColumn: targetCol,
    classLabels,
    classDistribution,
    featureColumns: params.featureColumns,
    encodedFeatureCount: featureNames.length,
    excludedLeakageCols: params.excludedLeakageCols,
    splitConfig,
    models,
    bestModel: sortedByF1[0].modelName,
    bestF1: sortedByF1[0].f1Weighted,
    shapGlobalImportance: shap.shapGlobalImportance,
    shapSummaryPoints: shap.shapSummaryPoints,
    sampleExplanations: shap.sampleExplanations,
    algorithmPipelines,
    researchCaveat:
      'All metrics for Explainable Random Forest (Main Proposed Model) and SVM, Logistic Regression, and Naive Bayes (Baselines) are computed strictly on the identical held-out 15% stratified test split after train-only encoding/scaling, CNR deduplication, and exclusion of raw_html/decision_date/pdf_link leakage. Reflects historical pre-disposal statistical patterns in Karnataka HC Section 482 CrPC metadata only.',
  };

  const serializedBundle: SerializedModelsBundle = {
    experimentId,
    datasetName: params.datasetName,
    datasetVersion: params.datasetVersion,
    savedAt: new Date().toISOString(),
    splitConfig,
    preprocessingPipeline: {
      pipelineVersion: 'IMLJD-KHC-482-Preprocessor-v3.0',
      deduplicationKey: 'cnr',
      targetColumn: targetCol,
      targetMode: resolvedTargetMode,
      classLabels,
      classWeights,
      rawFeatureColumns: params.featureColumns,
      excludedLeakageCols: params.excludedLeakageCols,
      encodedFeatureNames: featureNames,
      encodedFeatureKinds: featureKinds,
      columnEncoders: columnEncoderSpecs,
      standardScaler: {
        appliedToModels: ['Support Vector Machine', 'Logistic Regression'],
        fitStrictlyOnTrainSplit: true,
        means: featureMeans,
        stds: featureStds,
      },
      algorithmPipelines,
    },
    trainedModels: {
      explainableRandomForest: {
        role: 'Main Proposed Model',
        numTrees: rfTrees.length,
        maxDepth: 8,
        maxFeatures: maxFeat,
        classWeighted: true,
        trees: rfTrees,
      },
      supportVectorMachine: {
        role: 'Baseline Model',
        formulation: 'OvR L2-Regularized Hinge Loss with Inverse-Frequency Class Weights',
        regularization: svmModel.regularization,
        requiresStandardScaler: true,
        weights: svmModel.weights,
        bias: svmModel.bias,
      },
      logisticRegression: {
        role: 'Baseline Model',
        formulation: 'Multiclass L2 Softmax with Inverse-Frequency Class Weights',
        l2Penalty: lrModel.l2Penalty,
        requiresStandardScaler: true,
        weights: lrModel.weights,
        bias: lrModel.bias,
      },
      naiveBayes: {
        role: 'Baseline Model',
        formulation: 'Class-Weighted Mixed Gaussian (Numeric) + Laplace-Smoothed Bernoulli (One-Hot Categorical)',
        laplaceAlpha: nbModel.laplaceAlpha,
        varSmoothing: nbModel.varSmoothing,
        logPriors: nbModel.logPriors,
        gaussianMeans: nbModel.gaussianMeans,
        gaussianVars: nbModel.gaussianVars,
        bernoulliProbs: nbModel.bernoulliProbs,
      },
    },
    evaluationMetrics: models,
  };

  return { result, serializedBundle };
}

export function runIMLJDExperiment(params: {
  rows: Record<string, string>[];
  datasetName: string;
  datasetVersion: string;
  targetColumn: string;
  targetMode?: TargetMode;
  featureColumns: string[];
  excludedLeakageCols: string[];
  seed?: number;
}): ExperimentRunResult {
  return runIMLJDExperimentWithArtifacts(params).result;
}
