import React, { useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  ScatterChart,
  Scatter,
  ReferenceLine,
} from 'recharts';
import { Info } from 'lucide-react';
import type { IndividualShapExplanation, ShapFeatureImportance, ShapSummaryPoint } from '../server/mlEngine';

interface PredictionExplanationProps {
  explainedPositiveClass: string;
  shapGlobalImportance: ShapFeatureImportance[];
  shapSummaryPoints: ShapSummaryPoint[];
  sampleExplanations: IndividualShapExplanation[];
}

export const PredictionExplanation: React.FC<PredictionExplanationProps> = ({
  explainedPositiveClass,
  shapGlobalImportance,
  shapSummaryPoints,
  sampleExplanations,
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const currentSample = sampleExplanations[selectedIdx] ?? sampleExplanations[0];

  const topFeatures = shapGlobalImportance.slice(0, 10).map((item) => ({
    ...item,
    shortName: item.feature.length > 26 ? `${item.feature.slice(0, 24)}…` : item.feature,
  }));

  const featureOrder = topFeatures.map((f) => f.feature);
  const scatterData = shapSummaryPoints
    .filter((p) => featureOrder.includes(p.feature))
    .map((p) => ({
      x: p.shapValue,
      y: featureOrder.indexOf(p.feature),
      feature: p.feature,
      normVal: p.featureValueNorm,
      sampleIndex: p.sampleIndex,
    }));

  return (
    <div className="space-y-8">
      {/* Ethical & Methodological Caveat */}
      <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-3 text-xs text-amber-950">
        <Info className="w-4 h-4 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Explainability Boundary — Explainable Random Forest (Main Proposed Model) for P({explainedPositiveClass}):</strong> SHAP attributions below are computed using Monte-Carlo Shapley marginal expectations across Explainable Random Forest trees on held-out test records. Positive SHAP pushes predicted probability toward <span className="font-mono font-semibold">{explainedPositiveClass}</span>; negative SHAP pushes away from it. Reflects pre-disposal statistical patterns only—never evaluates allegation truthfulness or prescribes judicial outcomes.
        </p>
      </div>

      {/* Global Feature Importance & SHAP Summary Plot */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
          <div>
            <h4 className="text-base font-semibold text-zinc-950">
              Global Explainable Random Forest Importance (Mean |SHAP|)
            </h4>
            <p className="text-xs text-zinc-500 mt-0.5">
              Average absolute impact on <span className="font-mono">P({explainedPositiveClass})</span> across held-out test petitions.
            </p>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topFeatures} layout="vertical" margin={{ top: 6, right: 20, left: 10, bottom: 6 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E0D8" />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#52525B' }} />
                <YAxis type="category" dataKey="shortName" width={155} tick={{ fontSize: 11, fill: '#18181B' }} />
                <Tooltip
                  formatter={(value) => [typeof value === 'number' ? value.toFixed(4) : String(value ?? ''), 'Mean |SHAP|']}
                  contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#E5E0D8' }}
                />
                <Bar dataKey="meanAbsShap" fill="#1E3A8A" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
          <div>
            <h4 className="text-base font-semibold text-zinc-950">
              SHAP Summary Distribution — P({explainedPositiveClass})
            </h4>
            <p className="text-xs text-zinc-500 mt-0.5">
              Right of 0 increases <span className="font-mono">{explainedPositiveClass}</span> likelihood; left decreases it. Color indicates normalized feature value (indigo = low/0, amber = high/1).
            </p>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 18, left: 10, bottom: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E0D8" />
                <XAxis
                  type="number"
                  dataKey="x"
                  name="SHAP Value"
                  tick={{ fontSize: 11, fill: '#52525B' }}
                />
                <YAxis
                  type="number"
                  dataKey="y"
                  domain={[0, Math.max(0, featureOrder.length - 1)]}
                  ticks={featureOrder.map((_, idx) => idx)}
                  tickFormatter={(idx: number) => {
                    const f = featureOrder[idx] || '';
                    return f.length > 22 ? `${f.slice(0, 20)}…` : f;
                  }}
                  width={145}
                  tick={{ fontSize: 10, fill: '#18181B' }}
                />
                <ReferenceLine x={0} stroke="#71717A" strokeDasharray="3 3" />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  formatter={(_val, _name, props) => {
                    const p = (props as { payload?: { feature: string; x: number; normVal: number } })?.payload;
                    if (!p) return ['', ''];
                    return [`SHAP: ${p.x.toFixed(4)} (norm: ${p.normVal.toFixed(2)})`, p.feature];
                  }}
                />
                <Scatter data={scatterData}>
                  {scatterData.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={entry.normVal > 0.6 ? '#B45309' : entry.normVal > 0.35 ? '#64748B' : '#1E3A8A'}
                      fillOpacity={0.78}
                    />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Individual Prediction SHAP Explanation */}
      {currentSample && (
        <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-stone-200">
            <div>
              <h4 className="text-base font-semibold text-zinc-950">
                Individual Held-Out Test Petition Explanation
              </h4>
              <p className="text-xs text-zinc-500 mt-0.5">
                Inspect feature-level SHAP shifts from base expectation E[f(x)] to model probability P({currentSample.targetClassExplained}).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="shap-sample-select" className="text-xs font-medium text-zinc-700">
                Test Sample
              </label>
              <select
                id="shap-sample-select"
                value={selectedIdx}
                onChange={(e) => setSelectedIdx(Number(e.target.value))}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-mono text-zinc-900"
              >
                {sampleExplanations.map((s, idx) => (
                  <option key={s.sampleIndex} value={idx}>
                    Row #{s.sampleIndex} · Actual: {s.actualLabel} → Pred: {s.predictedLabel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {currentSample.caseTitle && (
            <p className="text-xs font-mono text-zinc-700 bg-stone-50 border border-stone-200 rounded-lg px-3 py-2">
              {currentSample.caseTitle}
            </p>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div className="p-3 rounded-lg bg-[#FAF8F5] border border-stone-200">
              <p className="text-zinc-500">Actual Recorded Target</p>
              <p className="font-semibold text-zinc-950 mt-0.5">{currentSample.actualLabel}</p>
            </div>
            <div className="p-3 rounded-lg bg-[#FAF8F5] border border-stone-200">
              <p className="text-zinc-500">RF Predicted Class</p>
              <p className="font-semibold text-blue-950 mt-0.5">
                {currentSample.predictedLabel} ({(currentSample.predictedProbability * 100).toFixed(1)}%)
              </p>
            </div>
            <div className="p-3 rounded-lg bg-[#FAF8F5] border border-stone-200">
              <p className="text-zinc-500">Base Expectation E[f(x)]</p>
              <p className="font-semibold font-mono tabular-nums text-zinc-950 mt-0.5">
                {(currentSample.baseValue * 100).toFixed(1)}%
              </p>
            </div>
            <div className="p-3 rounded-lg bg-[#FAF8F5] border border-stone-200">
              <p className="text-zinc-500">P({currentSample.targetClassExplained})</p>
              <p className="font-semibold font-mono tabular-nums text-blue-950 mt-0.5">
                {(currentSample.explainedClassProbability * 100).toFixed(1)}%
              </p>
            </div>
          </div>

          <p className="text-sm text-zinc-800 leading-relaxed bg-[#FAF8F5] border border-stone-200 rounded-lg p-4">
            {currentSample.plainLanguageNarrative}
          </p>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={currentSample.contributions}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 12, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E0D8" />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#52525B' }} />
                <YAxis
                  type="category"
                  dataKey="feature"
                  width={165}
                  tick={{ fontSize: 11, fill: '#18181B' }}
                />
                <ReferenceLine x={0} stroke="#52525B" />
                <Tooltip
                  formatter={(value, _name, props) => {
                    const raw = (props as { payload?: { rawValue?: string } })?.payload?.rawValue;
                    return [
                      `${typeof value === 'number' ? value.toFixed(4) : String(value ?? '')} (val: ${raw ?? ''})`,
                      'SHAP Contribution',
                    ];
                  }}
                  contentStyle={{ fontSize: 12, borderRadius: 8 }}
                />
                <Bar dataKey="shapValue" radius={[4, 4, 4, 4]}>
                  {currentSample.contributions.map((c, idx) => (
                    <Cell key={idx} fill={c.shapValue >= 0 ? '#1E3A8A' : '#B45309'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
};
