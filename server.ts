import 'dotenv/config';
import http from 'http';
import express, { Request, Response } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import multer from 'multer';
import mammoth from 'mammoth';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { Type, ThinkingLevel, Modality, LiveServerMessage } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { LEGAL_AID_RESOURCES, LEGAL_CORPUS, SupportedLang } from './src/data/legalCorpus.ts';
import {
  extractFriendlyGeminiError,
  generateContentWithFallback,
  getDecisionsGeminiClient,
  getGeminiClient,
  getTtsGeminiClient,
  isQuotaExceededError,
  logGeminiFailure,
} from './src/server/geminiClient.ts';
import { retrieveGroundedLegalContext } from './src/server/ragEngine.ts';
import {
  inspectDataset,
  parseDatasetBuffer,
  runIMLJDExperimentWithArtifacts,
  SerializedModelsBundle,
} from './src/server/mlEngine.ts';
import { optionalAuth } from './src/server/authMiddleware.ts';
import {
  executeReadOnlySql,
  getArchitectureOverviewPayload,
  getPrototypeSqliteDb,
  recordDocumentAnalysisInSqlite,
  recordLegalQueryInSqlite,
  recordMlExperimentInSqlite,
} from './src/server/sqlitePrototypeDb.ts';
import { registerPlatformRoutes, resolveBearerUser } from './src/server/platformService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const LANG_NAMES: Record<SupportedLang, string> = {
  en: 'English',
  te: 'Telugu (తెలుగు)',
  hi: 'Hindi (हिन्दी)',
  kn: 'Kannada (ಕನ್ನಡ)',
};

const app = express();
app.use(express.json({ limit: '12mb' }));

// Memory-only multer upload (10MB cap, never writes untrusted filenames to disk)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

// Ephemeral in-memory store for uploaded research datasets keyed by session datasetId
const datasetSessionStore = new Map<string, { fileName: string; rows: Record<string, string>[]; createdAt: number }>();

function cleanupExpiredDatasets() {
  const cutoff = Date.now() - 2 * 60 * 60 * 1000;
  for (const [key, val] of datasetSessionStore.entries()) {
    if (val.createdAt < cutoff) datasetSessionStore.delete(key);
  }
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    corpusCount: LEGAL_CORPUS.length,
    resourcesCount: LEGAL_AID_RESOURCES.length,
  });
});

// --- Legal Aid Resources & Statutory Corpus API ---
app.get('/api/resources', (req: Request, res: Response) => {
  const state = typeof req.query.state === 'string' ? req.query.state.trim().toLowerCase() : '';
  const district = typeof req.query.district === 'string' ? req.query.district.trim().toLowerCase() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : '';

  const filtered = LEGAL_AID_RESOURCES.filter((r) => {
    const matchState = !state || state === 'all' || r.state.toLowerCase() === 'all india' || r.state.toLowerCase().includes(state);
    const matchDistrict = !district || district === 'all' || r.district.toLowerCase().includes(district) || r.district.toLowerCase().includes('all');
    const matchCategory = !category || category === 'all' || r.category.toLowerCase() === category;
    return matchState && matchDistrict && matchCategory;
  });

  res.json({
    resources: filtered,
    corpus: LEGAL_CORPUS,
  });
});

// --- Google Maps Grounded Nearby Support Finder (Sakhi Centres, DLSA, Mahila Police Stations, Family Courts) ---
app.post('/api/resources/nearby', async (req: Request, res: Response) => {
  try {
    const locationQuery = typeof req.body?.locationQuery === 'string' ? req.body.locationQuery.trim().slice(0, 200) : '';
    const category =
      typeof req.body?.category === 'string' && req.body.category.trim()
        ? req.body.category.trim().slice(0, 120)
        : 'Sakhi One Stop Centre, District Legal Services Authority (DLSA), Family Court, and Mahila Police Station';
    const lat = typeof req.body?.lat === 'number' && Number.isFinite(req.body.lat) ? req.body.lat : undefined;
    const lng = typeof req.body?.lng === 'number' && Number.isFinite(req.body.lng) ? req.body.lng : undefined;

    if (!locationQuery && (lat === undefined || lng === undefined)) {
      res.status(400).json({ error: 'Enter a city/district name or share browser location to search nearby centres.' });
      return;
    }

    const prompt = locationQuery
      ? `Find verified public women's support and legal aid locations (${category}) in or near "${locationQuery}", India. List official names, areas/addresses, and how a citizen can reach them.`
      : `Find verified public women's support and legal aid locations (${category}) near coordinates (${lat}, ${lng}) in India. List official names, areas/addresses, and practical access notes.`;

    const config: Record<string, unknown> = {
      tools: [{ googleMaps: {} }],
    };
    if (lat !== undefined && lng !== undefined) {
      config.toolConfig = {
        retrievalConfig: {
          latLng: { latitude: lat, longitude: lng },
        },
      };
    }

    const response = await generateContentWithFallback({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config,
    });

    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const places: Array<{ title: string; uri: string; snippet?: string }> = [];
    const seenUris = new Set<string>();

    for (const chunk of chunks) {
      const mapsChunk = (chunk as {
        maps?: {
          uri?: string;
          title?: string;
          placeAnswerSources?: { reviewSnippets?: Array<{ content?: string }> };
        };
      }).maps;
      if (mapsChunk?.uri && !seenUris.has(mapsChunk.uri)) {
        seenUris.add(mapsChunk.uri);
        const snippet = mapsChunk.placeAnswerSources?.reviewSnippets?.[0]?.content;
        places.push({
          title: mapsChunk.title || 'Verified Location',
          uri: mapsChunk.uri,
          snippet,
        });
      }
    }

    res.json({
      summaryText: (response.text || '').trim(),
      places,
    });
  } catch (err) {
    logGeminiFailure('Maps grounding lookup', err);
    const { statusCode, message } = extractFriendlyGeminiError(err, 'Unable to look up nearby legal aid centres.');
    const locationQuery = typeof req.body?.locationQuery === 'string' ? req.body.locationQuery.trim() : '';
    const category = typeof req.body?.category === 'string' && req.body.category.trim()
      ? req.body.category.trim()
      : 'Sakhi One Stop Centre';
    const lat = typeof req.body?.lat === 'number' && Number.isFinite(req.body.lat) ? req.body.lat : undefined;
    const lng = typeof req.body?.lng === 'number' && Number.isFinite(req.body.lng) ? req.body.lng : undefined;

    const searchTarget =
      locationQuery
        ? `${category} near ${locationQuery}, India`
        : lat !== undefined && lng !== undefined
        ? `${category} near ${lat},${lng}`
        : `${category} India`;
    const directMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(searchTarget)}`;

    const locLower = locationQuery.toLowerCase();
    const matchedDirectory = LEGAL_AID_RESOURCES.filter(
      (r) =>
        !locLower ||
        r.state.toLowerCase().includes(locLower) ||
        r.district.toLowerCase().includes(locLower) ||
        r.name.toLowerCase().includes(locLower) ||
        (locLower.includes('bengaluru') && r.state.toLowerCase() === 'karnataka') ||
        (locLower.includes('mysuru') && r.state.toLowerCase() === 'karnataka') ||
        (locLower.includes('hyderabad') && r.state.toLowerCase() === 'telangana') ||
        (locLower.includes('vijayawada') && r.state.toLowerCase() === 'andhra pradesh') ||
        r.state.toLowerCase() === 'all india'
    )
      .sort((a, b) => {
        const aLocal = a.state.toLowerCase() === 'all india' ? 1 : 0;
        const bLocal = b.state.toLowerCase() === 'all india' ? 1 : 0;
        return aLocal - bLocal;
      })
      .slice(0, 4);

    res.status(statusCode).json({
      error: message,
      code: isQuotaExceededError(err) ? 'QUOTA_EXHAUSTED' : 'MAPS_GROUNDING_ERROR',
      directMapsUrl,
      verifiedDirectoryMatches: matchedDirectory,
    });
  }
});

// --- Google Search Grounded Official Legal Web Search ---
app.post('/api/resources/search', async (req: Request, res: Response) => {
  try {
    const query = typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 300) : '';
    if (!query) {
      res.status(400).json({ error: 'Please enter a legal aid or Indian law topic to search.' });
      return;
    }

    const response = await generateContentWithFallback({
      model: 'gemini-4-hydrogen',
      contents: `Find accurate, up-to-date Indian legal and women's access-to-justice information for: "${query}". Prioritize official Government of India, India Code, NALSA, SLSA, NCW, and Supreme Court sources. Distinguish statutory rules from court rulings clearly.`,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const sources: Array<{ title: string; uri: string }> = [];
    const seen = new Set<string>();
    for (const chunk of chunks) {
      const webChunk = (chunk as { web?: { uri?: string; title?: string } }).web;
      if (webChunk?.uri && !seen.has(webChunk.uri)) {
        seen.add(webChunk.uri);
        sources.push({
          title: webChunk.title || webChunk.uri,
          uri: webChunk.uri,
        });
      }
    }

    res.json({
      summaryText: (response.text || '').trim(),
      sources,
    });
  } catch (err) {
    logGeminiFailure('Search grounding lookup', err);
    const { statusCode, message } = extractFriendlyGeminiError(err, 'Unable to search official legal web portals.');
    const q = typeof req.body?.query === 'string' ? req.body.query.trim().toLowerCase() : '';
    const tokens = q.split(/\s+/).filter((w: string) => w.length > 2);
    const matchedCorpus = LEGAL_CORPUS.filter((doc) => {
      if (tokens.length === 0) return true;
      const hay = `${doc.title} ${doc.actName} ${doc.keywords.join(' ')} ${doc.plainLanguageExplanation}`.toLowerCase();
      return tokens.some((t: string) => hay.includes(t));
    })
      .slice(0, 4)
      .map((doc) => ({
        title: `${doc.actName} (${doc.sectionRef})`,
        uri: doc.officialUrl,
      }));
    res.status(statusCode).json({
      error: message,
      code: isQuotaExceededError(err) ? 'QUOTA_EXHAUSTED' : 'SEARCH_GROUNDING_ERROR',
      verifiedPortalLinks: matchedCorpus,
    });
  }
});

// --- Calibrated Legal Triage & Risk Classification via Gemini Decisions API (gemini-decision-1) ---
app.post('/api/triage/decide', async (req: Request, res: Response) => {
  try {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 8000) : '';
    if (!text) {
      res.status(400).json({ error: 'Text input is required for calibrated legal triage.' });
      return;
    }

    const urgencyCriteria = [
      'Informational awareness question with no active dispute or physical danger.',
      'Ongoing non-urgent legal documentation, verification, or routine maintenance/civil query.',
      'Active legal dispute, harassment, notice, eviction threat, or FIR requiring prompt DLSA/Magistrate action.',
      'Acute safety emergency reporting physical violence right now, life threat, or imminent homelessness.',
    ];

    const decisionsAi = getDecisionsGeminiClient();
    const result = await decisionsAi.decisions.create({
      model: 'gemini-decision-1',
      input: text,
      questions: {
        is_emergency: {
          type: 'noul',
          instructions:
            'Is the person reporting active physical danger, immediate threat to life/safety, or ongoing domestic assault right now?',
          criteria: {
            true_description: 'Immediate physical danger, assault happening now, threats of harm, or urgent crisis needing 112/181.',
            false_description: 'Legal rights inquiry, document review, court procedure question, or non-immediate situation.',
          },
        },
        needs_free_legal_aid: {
          type: 'noul',
          instructions:
            'Could this situation benefit from free legal representation or mediation under Section 12(c) of the NALSA Legal Services Authorities Act?',
          criteria: {
            true_description: 'Woman or eligible citizen needing legal representation, court filing, maintenance, DV relief, or criminal defense.',
            false_description: 'Unrelated general topic or commercial/tax question outside women’s/citizen legal aid.',
          },
        },
        legal_domain: {
          type: 'choice',
          instructions: 'Which primary Indian legal domain best fits the input?',
          criteria: {
            domestic_violence_pwdva: 'Physical, emotional, verbal, economic abuse or right to shared household residence (PWDVA 2005).',
            dowry_harassment_498a: 'Dowry demand, cruelty by husband/in-laws, or withholding Stridhan (Sec 498A IPC / Sec 85 BNS / DPA 1961).',
            maintenance_alimony: 'Financial support, monthly maintenance, or Section 125 CrPC / Section 144 BNSS / HMA.',
            child_custody: 'Child custody, guardianship, or visitation disputes.',
            police_fir_quashing: 'Zero FIR, police refusal to register complaint, arrest safeguards, or Section 482 CrPC / 528 BNSS.',
            other: 'Topics outside these five Indian women/matrimonial legal areas.',
          },
        },
        urgency_level: {
          type: 'score',
          instructions: 'Rate the practical legal & safety urgency of this input on the 4-level rubric.',
          criteria: urgencyCriteria,
        },
      },
    });

    const answers = result.answers;
    if (!answers) {
      res.status(502).json({ error: 'Decisions API did not return triage scores.' });
      return;
    }

    const emergencyAns = answers.is_emergency;
    const aidAns = answers.needs_free_legal_aid;
    const domainAns = answers.legal_domain;
    const urgencyAns = answers.urgency_level;

    const emergencyProb = emergencyAns?.type === 'noul' ? Number(emergencyAns.noul.toFixed(4)) : 0;
    const freeAidProb = aidAns?.type === 'noul' ? Number(aidAns.noul.toFixed(4)) : 0;
    const domainChoice = domainAns?.type === 'choice' ? domainAns.choice : 'other';
    const domainConfidence = domainAns?.type === 'choice' ? Number(domainAns.confidence.toFixed(4)) : 0;
    const urgencyScore = urgencyAns?.type === 'score' ? Number(urgencyAns.score.toFixed(2)) : 0;
    const urgencyConfidence = urgencyAns?.type === 'score' ? Number(urgencyAns.confidence.toFixed(4)) : 0;

    const roundedIdx = Math.min(urgencyCriteria.length - 1, Math.max(0, Math.round(urgencyScore)));

    res.json({
      model: 'gemini-decision-1',
      isEmergency: emergencyProb >= 0.65,
      emergencyProbability: emergencyProb,
      recommendsFreeLegalAid: freeAidProb >= 0.55,
      freeLegalAidProbability: freeAidProb,
      legalDomain: domainChoice,
      legalDomainConfidence: domainConfidence,
      legalDomainProbabilities: domainAns?.type === 'choice' ? domainAns.probabilities : {},
      urgencyScore,
      urgencyMaxScore: urgencyCriteria.length - 1,
      urgencyLabel: urgencyCriteria[roundedIdx],
      urgencyConfidence,
    });
  } catch (err) {
    logGeminiFailure('Decision triage', err);
    const { statusCode, message } = extractFriendlyGeminiError(err, 'Calibrated triage check failed.');
    res.status(statusCode).json({ error: message });
  }
});

// --- RAG Retrieval API ---
app.post('/api/rag/retrieve', async (req: Request, res: Response) => {
  try {
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    const topK = typeof req.body?.topK === 'number' ? Math.min(8, Math.max(1, req.body.topK)) : 4;
    if (!query || query.length > 2000) {
      res.status(400).json({ error: 'Query must be between 1 and 2000 characters.' });
      return;
    }
    const report = await retrieveGroundedLegalContext(query, topK);
    res.json(report);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Retrieval failed.' });
  }
});

function parseModelJsonObject<T extends Record<string, unknown>>(raw: string | undefined): T {
  const cleaned = (raw ?? '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) {
    throw new Error('Model returned an empty response.');
  }
  try {
    return JSON.parse(cleaned) as T;
  } catch (err) {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw err;
  }
}

async function buildAbstentionAnswer(
  question: string,
  answerLang: SupportedLang,
  reason: string
) {
  const base = {
    problemUnderstanding: `You asked: "${question.slice(0, 260)}". Our verified Indian women's and matrimonial legal knowledge base did not retrieve sufficient authoritative statutory or Supreme Court evidence to answer this specific question reliably.`,
    statutoryProvisions:
      'No verified Indian statutory sections matching this specific topic were retrieved from our authoritative legal corpus. To avoid fabricating laws or section numbers, no statutory citation is provided.',
    judicialInterpretations:
      'No verified Supreme Court of India precedent matching this specific query was retrieved.',
    relevantLegalProvisions:
      'Insufficient verified statutory evidence retrieved for this topic. No unverified sections or case citations have been generated.',
    userRights:
      'Every citizen and every woman in India has the right to obtain accurate legal guidance from a qualified advocate or free statutory legal aid under Section 12(c) of the Legal Services Authorities Act, 1987.',
    availableRemedies:
      'Because this question falls outside the verified statutes currently indexed in this platform, please verify the exact applicable law directly on India Code (indiacode.nic.in) or consult your District Legal Services Authority (DLSA).',
    practicalNextSteps: [
      'Call the National Legal Services Authority (NALSA) toll-free helpline 15100 to speak with a legal aid counsel.',
      'Check primary enacted Indian statutes at https://www.indiacode.nic.in/ or Supreme Court orders at https://main.sci.gov.in/.',
      'If this relates to domestic abuse, dowry, maintenance, child custody, or an FIR/criminal notice, rephrase with specific details or attach the notice.',
    ],
    officialSources: [],
    limitationsAndLegalHelp: `${reason} NyayaSahaya never guesses or fabricates legal citations when retrieved evidence is insufficient. Please consult a qualified advocate or DLSA center.`,
    uncertaintyFlag: true,
    insufficientEvidence: true,
    uncertaintyReason: reason,
    provenanceBreakdown: {
      verifiedStatutoryPoints: [],
      judgmentContextPoints: [],
      generalExplanationNote:
        'Abstention triggered automatically by the RAG relevance threshold because no corpus source met minimum grounding confidence.',
      aiSynthesisNote: 'No generative legal answer was synthesized without verified retrieved statutory backing.',
    },
  };

  if (answerLang === 'en') {
    return base;
  }

  try {
    const tr = await generateContentWithFallback({
      model: 'gemini-3.1-flash-lite',
      contents: `Translate the string values of this JSON object accurately into ${LANG_NAMES[answerLang]}. Keep URLs, "15100", "NALSA", "DLSA", and "India Code" recognizable. Return valid JSON matching the exact keys.`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        maxOutputTokens: 4096,
        responseMimeType: 'application/json',
        systemInstruction: JSON.stringify(base),
      },
    });
    const translated = parseModelJsonObject<Record<string, unknown>>(tr.text);
    return {
      ...base,
      ...translated,
      officialSources: [],
      uncertaintyFlag: true,
      insufficientEvidence: true,
      uncertaintyReason: (translated.uncertaintyReason as string) || reason,
    };
  } catch {
    return base;
  }
}

// --- Grounded Conversational Legal Question Answering API ---
app.post('/api/legal/ask', optionalAuth, async (req: Request, res: Response) => {
  try {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const questionLang: SupportedLang = ['en', 'te', 'hi', 'kn'].includes(req.body?.questionLang) ? req.body.questionLang : 'en';
    const answerLang: SupportedLang = ['en', 'te', 'hi', 'kn'].includes(req.body?.answerLang) ? req.body.answerLang : 'en';
    const documentContext = typeof req.body?.documentContext === 'string' ? req.body.documentContext.slice(0, 6000) : '';
    const history = Array.isArray(req.body?.history) ? req.body.history.slice(-6) : [];

    if (!question || question.length > 4000) {
      res.status(400).json({ error: 'Please provide a question (up to 4000 characters).' });
      return;
    }

    const actor = await resolveBearerUser(req);

    // Step 1: Retrieve authoritative legal context with sufficiency gate
    const retrievalQuery = documentContext ? `${question}\n${documentContext.slice(0, 500)}` : question;
    const retrieval = await retrieveGroundedLegalContext(retrievalQuery, 4);

    if (!retrieval.sufficientEvidence || retrieval.results.length === 0) {
      const abstention = await buildAbstentionAnswer(
        question,
        answerLang,
        retrieval.insufficiencyReason ||
          'Sufficient verified Indian legal provisions could not be retrieved for this query.'
      );
      try {
        recordLegalQueryInSqlite({
          actor,
          question,
          inputLang: questionLang,
          answerLang,
          generatedAnswerSummary: String(
            abstention.uncertaintyReason ||
              abstention.limitationsAndLegalHelp ||
              'Abstention notice: insufficient verified Indian legal provisions retrieved.'
          ),
          sourceIds: [],
          disclaimer: 'Educational legal information only. Abstention triggered due to insufficient retrieved statutory evidence.',
        });
      } catch (dbErr) {
        console.warn('SQLite legal ask abstention log warning:', dbErr);
      }
      res.json({
        answer: abstention,
        retrievalMeta: {
          sufficientEvidence: false,
          confidenceLevel: 'insufficient',
          bestScore: retrieval.bestScore,
        },
        retrievedSources: [],
      });
      return;
    }

    const retrieved = retrieval.results;
    const hasPrecedentDocs = retrieved.some((r) => r.doc.sourceType === 'Official Court Precedent');

    const statutoryDocs = retrieved.filter((r) => r.doc.sourceType !== 'Official Court Precedent');
    const precedentDocs = retrieved.filter((r) => r.doc.sourceType === 'Official Court Precedent');

    const formatSourceBlock = (list: typeof retrieved, label: string) =>
      list.length === 0
        ? `${label}: NONE RETRIEVED.`
        : `${label}:\n` +
          list
            .map(
              (r) =>
                `[Source ID: ${r.doc.id}] (${r.doc.sourceType}) ${r.doc.title}\nAct / Court: ${r.doc.actName}\nSections: ${r.doc.sectionRef}\nAuthority: ${r.doc.authority}\nOfficial URL: ${r.doc.officialUrl}\nAuthoritative Excerpt: "${r.excerpt}"\nPlain Explanation: ${r.doc.plainLanguageExplanation}\nRemedies: ${r.doc.practicalRemedies.join(' | ')}`
            )
            .join('\n\n');

    const contextBlock = [
      formatSourceBlock(statutoryDocs, 'RETRIEVED STATUTORY PROVISIONS & LEGAL AID'),
      formatSourceBlock(precedentDocs, 'RETRIEVED JUDICIAL INTERPRETATIONS (COURT PRECEDENTS)'),
    ].join('\n\n---\n\n');

    const historyText = history
      .map((m: { role?: string; content?: string }) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${String(m.content || '').slice(0, 800)}`)
      .join('\n');

    const prompt = `You are a compassionate, evidence-grounded Indian Legal Information Assistant helping women and ordinary citizens understand their rights.

STRICT GROUNDING & ANTI-HALLUCINATION RULES:
1. EVERY legal section, statute, precedent, and remedy MUST come exclusively from the Retrieved Sources below. NEVER invent or cite unretrieved laws, section numbers, judgments, or URLs.
2. STRICTLY SEPARATE:
   - "statutoryProvisions": Enacted Acts and Section numbers from RETRIEVED STATUTORY PROVISIONS only.
   - "judicialInterpretations": Court rulings from RETRIEVED JUDICIAL INTERPRETATIONS only. ${
     hasPrecedentDocs
       ? 'Explain how the retrieved Supreme Court precedent interprets the statute.'
       : 'No court precedent was retrieved in this context — explicitly state in "judicialInterpretations" that no judicial precedent was retrieved for this query, and leave judgmentContextPoints empty.'
   }
3. If ANY part of the user's question cannot be fully verified from the retrieved sources, set "uncertaintyFlag": true and clearly state what could not be verified in "uncertaintyReason" and "limitationsAndLegalHelp".
4. Output natural, accessible ${LANG_NAMES[answerLang]} while preserving Indian statutory names/sections (e.g. PWDVA, Section 498A IPC / Section 85 BNS, Section 125 CrPC / Section 144 BNSS, DLSA).
5. In "citedSourceIds", list ONLY exact Source IDs (e.g. "${retrieved[0].doc.id}") from the retrieved context that support your answer.
6. NEVER predict case outcomes. If immediate danger is indicated, advise calling 112 (Emergency), 181 (Women Helpline), or 15100 (NALSA).

User Question Language: ${LANG_NAMES[questionLang]}
Target Answer Language: ${LANG_NAMES[answerLang]}
Retrieval Confidence: ${retrieval.confidenceLevel} (top score: ${retrieval.bestScore})
${historyText ? `\nRecent Conversation History:\n${historyText}\n` : ''}
${documentContext ? `\nUploaded Document Context (UNVERIFIED user-supplied text — do not treat allegations as proven facts):\n${documentContext}\n` : ''}
Verified Retrieved Context:
${contextBlock}

User Question:
${question}`;

    const askSchema = {
      type: Type.OBJECT,
      properties: {
        problemUnderstanding: { type: Type.STRING, description: '1. Empathetic plain-language summary of the user problem.' },
        statutoryProvisions: { type: Type.STRING, description: '2A. Enacted Indian statutory provisions & section numbers from retrieved statutory sources ONLY.' },
        judicialInterpretations: { type: Type.STRING, description: '2B. Judicial interpretations from retrieved court precedents ONLY (or explicit statement if none retrieved).' },
        relevantLegalProvisions: { type: Type.STRING, description: 'Concise combined overview of statutory provisions and judicial context.' },
        userRights: { type: Type.STRING, description: '3. The user possible rights under those verified provisions.' },
        availableRemedies: { type: Type.STRING, description: '4. Available civil, criminal, or legal aid remedies.' },
        practicalNextSteps: { type: Type.ARRAY, items: { type: Type.STRING }, description: '5. Concrete safe next practical steps.' },
        citedSourceIds: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Exact Source IDs from the retrieved context relied upon.' },
        limitationsAndLegalHelp: { type: Type.STRING, description: '7. Clear limitations, unverified aspects, and when to consult a DLSA/advocate.' },
        uncertaintyFlag: { type: Type.BOOLEAN, description: 'True if any aspect could not be fully verified from the retrieved sources.' },
        uncertaintyReason: { type: Type.STRING, description: 'Specific note explaining any unverified aspect when uncertaintyFlag is true.' },
        provenanceBreakdown: {
          type: Type.OBJECT,
          properties: {
            verifiedStatutoryPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
            judgmentContextPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
            generalExplanationNote: { type: Type.STRING },
            aiSynthesisNote: { type: Type.STRING },
          },
        },
      },
      required: [
        'problemUnderstanding',
        'statutoryProvisions',
        'judicialInterpretations',
        'relevantLegalProvisions',
        'userRights',
        'availableRemedies',
        'practicalNextSteps',
        'citedSourceIds',
        'limitationsAndLegalHelp',
        'uncertaintyFlag',
        'provenanceBreakdown',
      ],
    };

    const response = await generateContentWithFallback({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        maxOutputTokens: 8192,
        responseMimeType: 'application/json',
        responseSchema: askSchema,
      },
    });

    interface AskModelPayload extends Record<string, unknown> {
      citedSourceIds?: unknown[];
      provenanceBreakdown?: {
        verifiedStatutoryPoints?: string[];
        judgmentContextPoints?: string[];
        generalExplanationNote?: string;
        aiSynthesisNote?: string;
      };
    }

    let parsed: AskModelPayload;
    try {
      parsed = parseModelJsonObject<AskModelPayload>(response.text);
    } catch (jsonErr) {
      console.warn('Legal ask JSON parse retry after malformed/truncated output:', (jsonErr as Error).message);
      const retryResponse = await generateContentWithFallback({
        model: 'gemini-3.1-flash-lite',
        contents: `${prompt}\n\nIMPORTANT: Keep every JSON string concise (2-3 clear sentences per field, max 4 practicalNextSteps) and ensure complete valid JSON.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          maxOutputTokens: 8192,
          responseMimeType: 'application/json',
          responseSchema: askSchema,
        },
      });
      try {
        parsed = parseModelJsonObject<AskModelPayload>(retryResponse.text);
      } catch (retryErr) {
        console.warn('Legal ask retry JSON parse failed:', (retryErr as Error).message);
        res.status(502).json({
          error: 'The AI response exceeded formatting limits while generating this answer. Please try again or simplify your question.',
        });
        return;
      }
    }

    // Server-side citation whitelisting: map strictly to verified retrieved corpus records & verbatim excerpts
    const citedIds = new Set<string>(
      Array.isArray(parsed.citedSourceIds) ? parsed.citedSourceIds.map(String) : []
    );
    const matchedCited = retrieved.filter((r) => citedIds.has(r.doc.id));
    const groundedDocs = matchedCited.length > 0 ? matchedCited : retrieved;

    const verifiedOfficialSources = groundedDocs.map((r) => ({
      id: r.doc.id,
      title: r.doc.title,
      actName: r.doc.actName,
      sectionRef: r.doc.sectionRef,
      sourceType: r.doc.sourceType,
      authority: r.doc.authority,
      excerpt: r.excerpt,
      url: r.doc.officialUrl,
      score: r.score,
      retrievalMode: r.retrievalMode,
      matchedKeywords: r.matchedKeywords,
    }));

    const sanitizedAnswer = {
      ...parsed,
      insufficientEvidence: false,
      officialSources: verifiedOfficialSources,
      provenanceBreakdown: {
        verifiedStatutoryPoints: parsed.provenanceBreakdown?.verifiedStatutoryPoints || [],
        judgmentContextPoints: hasPrecedentDocs ? (parsed.provenanceBreakdown?.judgmentContextPoints || []) : [],
        generalExplanationNote: parsed.provenanceBreakdown?.generalExplanationNote || '',
        aiSynthesisNote:
          parsed.provenanceBreakdown?.aiSynthesisNote ||
          'Plain-language explanation generated strictly from the retrieved statutory and Supreme Court excerpts above.',
      },
    };

    try {
      const summaryText = [
        typeof parsed.problemUnderstanding === 'string' ? parsed.problemUnderstanding : '',
        typeof parsed.statutoryProvisions === 'string' ? parsed.statutoryProvisions : '',
        typeof parsed.availableRemedies === 'string' ? parsed.availableRemedies : '',
      ]
        .filter(Boolean)
        .join(' | ');
      recordLegalQueryInSqlite({
        actor,
        question,
        inputLang: questionLang,
        answerLang,
        generatedAnswerSummary: summaryText || 'Grounded legal explanation generated from retrieved statutory sources.',
        sourceIds: verifiedOfficialSources.map((s) => s.id),
        disclaimer: 'Educational legal information only. Not formal legal advice. Emergency: 112 | Women: 181 | NALSA: 15100.',
      });
    } catch (dbErr) {
      console.warn('SQLite legal ask log warning:', dbErr);
    }

    res.json({
      answer: sanitizedAnswer,
      retrievalMeta: {
        sufficientEvidence: true,
        confidenceLevel: retrieval.confidenceLevel,
        bestScore: retrieval.bestScore,
      },
      retrievedSources: verifiedOfficialSources.map((s) => ({
        ...s,
        officialUrl: s.url,
      })),
    });
  } catch (err) {
    logGeminiFailure('Legal ask', err);
    const { statusCode, message } = extractFriendlyGeminiError(err, 'Unable to generate grounded legal answer.');
    res.status(statusCode).json({ error: message });
  }
});

// --- Document Understanding API (PDF, DOCX, XLSX, PPTX, JPG, PNG, TXT) ---
const ALLOWED_DOC_EXTS = new Set(['.pdf', '.docx', '.xlsx', '.pptx', '.jpg', '.jpeg', '.png', '.txt']);

async function extractTextFromXlsxBuffer(buffer: Buffer): Promise<string> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  const chunks: string[] = [];
  for (const sheet of workbook.worksheets) {
    chunks.push(`[Sheet: ${sheet.name}]`);
    let rowCounter = 0;
    sheet.eachRow((row) => {
      if (rowCounter >= 200) return;
      rowCounter++;
      const cells: string[] = [];
      row.eachCell({ includeEmpty: false }, (cell) => {
        const val = cell.text ? cell.text.trim() : String(cell.value ?? '').trim();
        if (val) cells.push(val);
      });
      if (cells.length > 0) chunks.push(cells.join(' | '));
    });
  }
  return chunks.join('\n').slice(0, 25000);
}

async function extractTextFromPptxBuffer(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
      return na - nb;
    });
  const slidesText: string[] = [];
  for (const slideName of slideFiles) {
    const xml = await zip.files[slideName].async('text');
    const textMatches = Array.from(xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)).map((m) =>
      m[1]
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .trim()
    );
    const cleaned = textMatches.filter(Boolean).join(' ');
    if (cleaned) slidesText.push(`[Slide ${slideName.match(/slide(\d+)/i)?.[1] || ''}] ${cleaned}`);
  }
  return slidesText.join('\n').slice(0, 25000);
}

app.post('/api/documents/analyze', optionalAuth, upload.single('file'), async (req: Request, res: Response) => {
  try {
    const consentGranted = req.body?.consentGranted === 'true';
    const targetLang: SupportedLang = ['en', 'te', 'hi', 'kn'].includes(req.body?.targetLang) ? req.body.targetLang : 'en';
    if (!consentGranted) {
      res.status(400).json({ error: 'Explicit user consent is required before processing any legal document.' });
      return;
    }

    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Please upload a valid PDF, DOCX, XLSX, PPTX, JPG, PNG, or TXT file (max 10MB).' });
      return;
    }

    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_DOC_EXTS.has(ext)) {
      res.status(400).json({ error: `Unsupported file extension (${ext}). Allowed: PDF, DOCX, XLSX, PPTX, JPG, PNG, TXT.` });
      return;
    }

    let extractedText = '';
    const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];

    if (ext === '.txt') {
      extractedText = file.buffer.toString('utf-8').slice(0, 25000);
    } else if (ext === '.docx') {
      const docResult = await mammoth.extractRawText({ buffer: file.buffer });
      extractedText = (docResult.value || '').slice(0, 25000);
    } else if (ext === '.xlsx') {
      extractedText = await extractTextFromXlsxBuffer(file.buffer);
    } else if (ext === '.pptx') {
      extractedText = await extractTextFromPptxBuffer(file.buffer);
    } else if (ext === '.pdf' || ext === '.jpg' || ext === '.jpeg' || ext === '.png') {
      const mimeMap: Record<string, string> = {
        '.pdf': 'application/pdf',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.png': 'image/png',
      };
      parts.push({
        inlineData: {
          mimeType: mimeMap[ext] || file.mimetype || 'application/octet-stream',
          data: file.buffer.toString('base64'),
        },
      });
    }

    // Step 1: Extract raw text + keywords first if multimodal
    if (parts.length > 0) {
      const ocrResponse = await generateContentWithFallback({
        model: 'gemini-3.1-flash-lite',
        contents: {
          parts: [
            ...parts,
            {
              text: 'Perform accurate OCR and text extraction on this uploaded legal document or screenshot. Output the exact extracted text faithfully without adding facts or inventing missing parts. If illegible, state which parts are unclear.',
            },
          ],
        },
        config: { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
      });
      extractedText = (ocrResponse.text || '').slice(0, 25000);
    }

    if (!extractedText.trim()) {
      res.status(422).json({ error: 'No readable text could be extracted from the uploaded file.' });
      return;
    }

    // Step 2: Retrieve applicable verified Indian legal provisions via RAG
    const retrieval = await retrieveGroundedLegalContext(extractedText.slice(0, 1500), 4);
    const retrieved = retrieval.results;
    const contextBlock =
      retrieved.length > 0
        ? retrieved
            .map(
              (r, i) =>
                `[Verified Source ${i + 1}] (${r.doc.sourceType}) ${r.doc.title} | Act: ${r.doc.actName} | Sections: ${r.doc.sectionRef} | ${r.doc.authority} | ${r.doc.officialUrl}\nExcerpt: "${r.excerpt}"`
            )
            .join('\n\n')
        : 'NO MATCHING VERIFIED STATUTES RETRIEVED FROM CORPUS. Do NOT invent any Indian section numbers or case citations.';

    // Step 3: Explain document in simple language with strict distinction between document text & verified law
    const analysisRes = await generateContentWithFallback({
      model: 'gemini-4-hydrogen',
      contents: `Analyze this extracted legal document text for an ordinary citizen in ${LANG_NAMES[targetLang]}.

STRICT ETHICAL & FACTUAL RULES:
1. Distinguish clearly between "What the uploaded document states/alleges" and "Independently verified Indian statutory context".
2. NEVER treat allegations in an FIR, complaint, or notice as proven facts.
3. NEVER invent legal citations or URLs outside the Verified Retrieved Sources below. If NO MATCHING VERIFIED STATUTES were retrieved, explicitly state that verification in the corpus was insufficient and advise consulting a DLSA/advocate.
4. Separate statutory provisions from any Supreme Court precedent context. Keep key Indian legal terms recognizable and explain them in plain language.
5. Keep every JSON string concise and helpful (2 to 4 short sentences per field, max 6 legalTerms, max 5 recommendedNextSteps).

Extracted Document Text:
${extractedText.slice(0, 14000)}

Verified Retrieved Legal Sources:
${contextBlock}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        temperature: 0.2,
        maxOutputTokens: 8192,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            documentType: { type: Type.STRING, description: 'e.g., FIR Copy, Court Notice, Legal Petition, Screenshot, or Unclear' },
            extractedClaimsSummary: { type: Type.STRING, description: 'Plain-language summary of what the uploaded document states, explicitly framed as document text/allegations rather than proven facts.' },
            plainLanguageExplanation: { type: Type.STRING, description: 'Accessible explanation of what this document means practically for the recipient.' },
            legalTerms: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  term: { type: Type.STRING },
                  simpleMeaning: { type: Type.STRING },
                },
              },
            },
            verifiedLegalContext: { type: Type.STRING, description: 'How the retrieved verified Indian statutes apply generally, separating enacted statutes from court interpretations, without asserting case outcomes.' },
            recommendedNextSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
            cautionNote: { type: Type.STRING },
          },
          required: [
            'documentType',
            'extractedClaimsSummary',
            'plainLanguageExplanation',
            'legalTerms',
            'verifiedLegalContext',
            'recommendedNextSteps',
            'cautionNote',
          ],
        },
      },
    });

    let parsed: Record<string, unknown>;
    try {
      parsed = parseModelJsonObject<Record<string, unknown>>(analysisRes.text);
    } catch {
      console.warn('Document analyze JSON parse error; raw length:', (analysisRes.text ?? '').length);
      res.status(502).json({
        error: 'The AI response exceeded formatting limits while explaining this document. Please try uploading again.',
      });
      return;
    }
    const actor = await resolveBearerUser(req);
    try {
      const summaryParts = [
        typeof parsed.documentType === 'string' ? `Type: ${parsed.documentType}` : '',
        typeof parsed.plainLanguageExplanation === 'string' ? parsed.plainLanguageExplanation : '',
        typeof parsed.verifiedLegalContext === 'string' ? parsed.verifiedLegalContext : '',
      ].filter(Boolean);
      recordDocumentAnalysisInSqlite({
        actor,
        fileName: file.originalname,
        mimeType: file.mimetype || `application/${ext.replace('.', '')}`,
        extractedTextExcerpt: extractedText.slice(0, 1200),
        summary: summaryParts.join(' — ') || 'Plain-language document summary generated.',
      });
    } catch (dbErr) {
      console.warn('SQLite document analysis log warning:', dbErr);
    }

    res.json({
      fileName: file.originalname,
      mimeType: file.mimetype,
      fileSizeBytes: file.size,
      extractedText: extractedText.slice(0, 12000),
      insufficientEvidence: !retrieval.sufficientEvidence,
      confidenceLevel: retrieval.confidenceLevel,
      analysis: parsed,
      retrievedSources: retrieved.map((r) => ({
        id: r.doc.id,
        title: r.doc.title,
        actName: r.doc.actName,
        sectionRef: r.doc.sectionRef,
        sourceType: r.doc.sourceType,
        authority: r.doc.authority,
        excerpt: r.excerpt,
        officialUrl: r.doc.officialUrl,
        score: r.score,
        retrievalMode: r.retrievalMode,
      })),
    });
  } catch (err) {
    logGeminiFailure('Document analyze', err);
    const { statusCode, message } = extractFriendlyGeminiError(err, 'Document processing failed.');
    res.status(statusCode).json({ error: message });
  }
});

// --- Follow-up Q&A Grounded Strictly in Uploaded File Text ---
app.post('/api/documents/ask', optionalAuth, async (req: Request, res: Response) => {
  try {
    const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName.trim().slice(0, 200) : 'Uploaded Document';
    const extractedText = typeof req.body?.extractedText === 'string' ? req.body.extractedText.trim().slice(0, 14000) : '';
    const question = typeof req.body?.question === 'string' ? req.body.question.trim().slice(0, 1500) : '';
    const targetLang: SupportedLang = ['en', 'te', 'hi', 'kn'].includes(req.body?.targetLang) ? req.body.targetLang : 'en';

    if (!extractedText || !question) {
      res.status(400).json({ error: 'Both extracted document content and a question are required.' });
      return;
    }

    const retrieval = await retrieveGroundedLegalContext(`${question}\n${extractedText.slice(0, 600)}`, 3);
    const legalBlock =
      retrieval.results.length > 0
        ? retrieval.results
            .map((r, i) => `[Verified Law ${i + 1}] ${r.doc.title} (${r.doc.sectionRef}) | ${r.doc.officialUrl}\nExcerpt: "${r.excerpt}"`)
            .join('\n\n')
        : 'No matching Indian statutory corpus documents retrieved.';

    const response = await generateContentWithFallback({
      model: 'gemini-4-hydrogen',
      contents: `Answer the user's question in ${LANG_NAMES[targetLang]} grounded STRICTLY in the uploaded file (${fileName}) and verified Indian legal sources below. Never invent facts not in the document or citations not in the verified sources.\n\nUploaded File Content:\n${extractedText}\n\nVerified Indian Legal Context:\n${legalBlock}\n\nUser Question: ${question}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      },
    });

    res.json({
      answer: (response.text || '').trim(),
      sources: retrieval.results.map((r) => ({
        title: r.doc.title,
        sectionRef: r.doc.sectionRef,
        officialUrl: r.doc.officialUrl,
      })),
    });
  } catch (err) {
    logGeminiFailure('Document Q&A', err);
    const { statusCode, message } = extractFriendlyGeminiError(err, 'Unable to answer question on uploaded document.');
    res.status(statusCode).json({ error: message });
  }
});

// --- Translation API ---
app.post('/api/translate', async (req: Request, res: Response) => {
  try {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const sourceLang: SupportedLang = ['en', 'te', 'hi', 'kn'].includes(req.body?.sourceLang) ? req.body.sourceLang : 'en';
    const targetLang: SupportedLang = ['en', 'te', 'hi', 'kn'].includes(req.body?.targetLang) ? req.body.targetLang : 'en';
    if (!text || text.length > 10000) {
      res.status(400).json({ error: 'Text must be between 1 and 10000 characters.' });
      return;
    }
    if (sourceLang === targetLang) {
      res.json({ translatedText: text, terminologyNotes: [] });
      return;
    }
    const result = await generateContentWithFallback({
      model: 'gemini-3.1-flash-lite',
      contents: `Translate the following legal information accurately from ${LANG_NAMES[sourceLang]} to ${LANG_NAMES[targetLang]}. Preserve Indian statutory terms (such as Section numbers, CrPC, BNSS, PWDVA, FIR, Stridhan, DLSA) alongside simple-language explanations when exact equivalents do not exist.`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        maxOutputTokens: 8192,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            translatedText: { type: Type.STRING },
            terminologyNotes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  term: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                },
              },
            },
          },
          required: ['translatedText', 'terminologyNotes'],
        },
        systemInstruction: `Text to translate:\n${text}`,
      },
    });
    const parsed = parseModelJsonObject<Record<string, unknown>>(result.text);
    res.json(parsed);
  } catch (err) {
    const { statusCode, message } = extractFriendlyGeminiError(err, 'Translation failed.');
    res.status(statusCode).json({ error: message });
  }
});

// --- Voice Transcription Fallback API ---
app.post('/api/voice/transcribe', upload.single('audio'), async (req: Request, res: Response) => {
  try {
    const audioFile = req.file;
    const languageHint = typeof req.body?.language === 'string' ? req.body.language : 'en';
    if (!audioFile) {
      res.status(400).json({ error: 'No audio recording provided.' });
      return;
    }
    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: audioFile.mimetype || 'audio/webm',
              data: audioFile.buffer.toString('base64'),
            },
          },
          {
            text: `Transcribe this spoken legal question accurately. Language hint: ${languageHint}. Output only the clean transcript.`,
          },
        ],
      },
    });
    res.json({ transcript: (response.text || '').trim() });
  } catch (err) {
    logGeminiFailure('Voice transcribe', err);
    const { statusCode, message } = extractFriendlyGeminiError(err, 'Audio transcription failed.');
    res.status(statusCode).json({ error: message });
  }
});

// --- Voice TTS Fallback API (Gemini 3.8 Flash Lite TTS) ---
app.post('/api/voice/tts', async (req: Request, res: Response) => {
  try {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 2500) : '';
    const lang: SupportedLang = ['en', 'te', 'hi', 'kn'].includes(req.body?.lang) ? req.body.lang : 'en';
    if (!text) {
      res.status(400).json({ error: 'Text is required for speech synthesis.' });
      return;
    }
    const ttsAi = getTtsGeminiClient();
    const response = await ttsAi.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text,
              speechMetadata: {
                style: `Calm, supportive, clear ${LANG_NAMES[lang]} public legal aid narrator`,
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Kore' },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      res.status(502).json({ error: 'Speech synthesis did not return audio data.' });
      return;
    }
    res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
  } catch (err) {
    logGeminiFailure('Voice TTS', err);
    const { statusCode, message } = extractFriendlyGeminiError(err, 'TTS generation failed.');
    res.status(statusCode).json({ error: message });
  }
});

// --- IMLJD Karnataka High Court ML & SHAP Research API ---
app.post('/api/ml/load-imljd', async (_req: Request, res: Response) => {
  try {
    cleanupExpiredDatasets();
    const parquetPath = path.resolve(__dirname, 'data', 'imljd', 'hc_29_3.parquet');
    if (!fs.existsSync(parquetPath)) {
      res.status(404).json({ error: 'Local IMLJD Karnataka HC parquet file was not found on the server.' });
      return;
    }
    const buf = fs.readFileSync(parquetPath);
    const rows = await parseDatasetBuffer(buf, 'hc_29_3.parquet');
    const inspection = inspectDataset(rows, 'hc_29_3.parquet');
    const datasetId = `ds_imljd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    datasetSessionStore.set(datasetId, {
      fileName: 'hc_29_3.parquet',
      rows,
      createdAt: Date.now(),
    });
    res.json({ datasetId, inspection });
  } catch (err) {
    console.error('IMLJD default load error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load IMLJD Karnataka HC dataset.' });
  }
});

app.post('/api/ml/inspect', upload.single('dataset'), async (req: Request, res: Response) => {
  try {
    cleanupExpiredDatasets();
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Please upload the IMLJD Karnataka High Court .parquet, .csv, .tsv, or .xlsx file.' });
      return;
    }
    const ext = path.extname(file.originalname).toLowerCase();
    if (!['.parquet', '.csv', '.tsv', '.xlsx'].includes(ext)) {
      res.status(400).json({ error: 'Unsupported dataset format. Please upload .parquet, .csv, .tsv, or .xlsx.' });
      return;
    }
    const rows = await parseDatasetBuffer(file.buffer, file.originalname);
    const inspection = inspectDataset(rows, file.originalname);
    const datasetId = `ds_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    datasetSessionStore.set(datasetId, {
      fileName: file.originalname,
      rows,
      createdAt: Date.now(),
    });
    res.json({ datasetId, inspection });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Dataset inspection failed.' });
  }
});

app.post('/api/ml/train', (req: Request, res: Response) => {
  try {
    const datasetId = typeof req.body?.datasetId === 'string' ? req.body.datasetId : '';
    const targetColumn = typeof req.body?.targetColumn === 'string' ? req.body.targetColumn : '';
    const targetMode = ['outcome_binary_relief', 'outcome_3class', 'raw'].includes(req.body?.targetMode)
      ? req.body.targetMode
      : undefined;
    const featureColumns = Array.isArray(req.body?.featureColumns) ? req.body.featureColumns.map(String) : [];
    const excludedLeakageCols = Array.isArray(req.body?.excludedLeakageCols) ? req.body.excludedLeakageCols.map(String) : [];
    const datasetVersion = typeof req.body?.datasetVersion === 'string' ? req.body.datasetVersion : 'IMLJD-KA-HC-2018-2024';
    const seed = typeof req.body?.seed === 'number' ? req.body.seed : 42;

    const stored = datasetSessionStore.get(datasetId);
    if (!stored) {
      res.status(404).json({ error: 'Uploaded dataset session expired or not found. Please reload or re-upload the dataset.' });
      return;
    }
    if (!targetColumn || featureColumns.length === 0) {
      res.status(400).json({ error: 'Select one target column and at least one non-leakage input feature.' });
      return;
    }

    const { result, serializedBundle } = runIMLJDExperimentWithArtifacts({
      rows: stored.rows,
      datasetName: stored.fileName,
      datasetVersion,
      targetColumn,
      targetMode,
      featureColumns,
      excludedLeakageCols,
      seed,
    });

    // Persist trained models (Explainable Random Forest, SVM, Logistic Regression, Naive Bayes) & preprocessing pipeline
    const modelsDir = path.resolve(__dirname, 'data', 'imljd', 'saved_models');
    fs.mkdirSync(modelsDir, { recursive: true });
    const artifactFileName = `imljd_pipeline_${result.experimentId}.json`;
    const artifactPath = path.join(modelsDir, artifactFileName);
    const jsonContent = JSON.stringify(serializedBundle);
    fs.writeFileSync(artifactPath, jsonContent, 'utf-8');

    try {
      recordMlExperimentInSqlite(result, serializedBundle);
    } catch (sqliteErr) {
      console.warn('SQLite sync after ML training failed:', sqliteErr);
    }

    result.savedArtifact = {
      artifactId: result.experimentId,
      fileName: artifactFileName,
      sizeBytes: Buffer.byteLength(jsonContent, 'utf-8'),
      savedAt: serializedBundle.savedAt,
      algorithmsIncluded: result.models.map((m) => m.modelName),
    };

    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'ML training failed.' });
  }
});

app.get('/api/ml/saved-models', (_req: Request, res: Response) => {
  try {
    const modelsDir = path.resolve(__dirname, 'data', 'imljd', 'saved_models');
    if (!fs.existsSync(modelsDir)) {
      res.json({ artifacts: [] });
      return;
    }
    const files = fs
      .readdirSync(modelsDir)
      .filter((f) => /^imljd_pipeline_exp_\d+\.json$/.test(f))
      .sort()
      .reverse()
      .slice(0, 12);

    const artifacts = files.map((fileName) => {
      const fullPath = path.join(modelsDir, fileName);
      const stats = fs.statSync(fullPath);
      const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf-8')) as SerializedModelsBundle;
      const sorted = [...(parsed.evaluationMetrics || [])].sort((a, b) => b.f1Weighted - a.f1Weighted);
      return {
        artifactId: parsed.experimentId,
        fileName,
        datasetName: parsed.datasetName,
        datasetVersion: parsed.datasetVersion,
        targetColumn: parsed.preprocessingPipeline?.targetColumn ?? '',
        bestModel: sorted[0]?.modelName ?? 'Explainable Random Forest',
        bestF1: sorted[0]?.f1Weighted ?? 0,
        sizeBytes: stats.size,
        savedAt: parsed.savedAt,
        algorithmsIncluded: (parsed.evaluationMetrics || []).map((m) => m.modelName),
      };
    });
    res.json({ artifacts });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list saved model pipelines.' });
  }
});

app.get('/api/ml/saved-models/:artifactId/download', (req: Request, res: Response) => {
  const artifactId = typeof req.params.artifactId === 'string' ? req.params.artifactId : '';
  if (!/^exp_\d+$/.test(artifactId)) {
    res.status(400).json({ error: 'Invalid model artifact identifier.' });
    return;
  }
  const modelsDir = path.resolve(__dirname, 'data', 'imljd', 'saved_models');
  const fileName = `imljd_pipeline_${artifactId}.json`;
  const fullPath = path.join(modelsDir, fileName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'Saved model and preprocessing pipeline artifact was not found.' });
    return;
  }
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.sendFile(fullPath);
});

// --- Database & System Architecture API (SQLite Prototype + PostgreSQL Migration Path) ---
app.get('/api/architecture/overview', (_req: Request, res: Response) => {
  try {
    const payload = getArchitectureOverviewPayload();
    res.json(payload);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to inspect SQLite database.' });
  }
});

app.post('/api/architecture/query', (req: Request, res: Response) => {
  try {
    const sql = typeof req.body?.sql === 'string' ? req.body.sql : '';
    const result = executeReadOnlySql(sql);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid SQL query.' });
  }
});

// Register Women-Centred Legal Marketplace, Booking, Provider & Admin Platform APIs
registerPlatformRoutes(app);

async function startServer() {
  try {
    getPrototypeSqliteDb();
  } catch (err) {
    console.warn('SQLite prototype initialization warning:', err);
  }

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    const urlPath = (request.url || '').split('?')[0];
    if (urlPath === '/ws/live-voice' || urlPath === '/ws/live-translate') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', async (clientWs: WebSocket, req) => {
    const parsedUrl = new URL(req.url || '/ws/live-voice', `http://localhost:${PORT}`);
    const mode = parsedUrl.pathname === '/ws/live-translate' ? 'translate' : 'voice';
    const langParam = parsedUrl.searchParams.get('lang') || 'en';
    const targetLangCode = ['en', 'te', 'hi', 'kn'].includes(langParam) ? langParam : 'en';

    const sendSafe = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    if (!process.env.GEMINI_API_KEY) {
      sendSafe({ error: 'GEMINI_API_KEY is not configured on the server.' });
      clientWs.close();
      return;
    }

    let liveSession: Awaited<ReturnType<ReturnType<typeof getTtsGeminiClient>['live']['connect']>> | null = null;

    try {
      const liveAi = getTtsGeminiClient();
      if (mode === 'translate') {
        liveSession = await liveAi.live.connect({
          model: 'gemini-3.5-live-translate-preview',
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            translationConfig: {
              targetLanguageCode: targetLangCode,
              echoTargetLanguage: false,
            },
          },
          callbacks: {
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                sendSafe({ inputTranscript: content.inputTranscription.text });
              }
              if (content?.outputTranscription?.text) {
                sendSafe({ outputTranscript: content.outputTranscription.text });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendSafe({ audio: part.inlineData.data });
                }
              }
              if (content?.interrupted) {
                sendSafe({ interrupted: true });
              }
            },
            onerror: (err) => {
              sendSafe({ error: err instanceof Error ? err.message : 'Live translation session error.' });
            },
          },
        });
      } else {
        const langName = LANG_NAMES[targetLangCode as SupportedLang] || 'English';
        liveSession = await liveAi.live.connect({
          model: 'gemini-3.8-live',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction:
              `You are NyayaSahaya, an empathetic, clear Indian women's legal rights voice assistant speaking in ${langName}. ` +
              `Keep spoken answers calm, short, and easy to understand for citizens. Explain relevant Indian protections such as PWDVA 2005, Dowry Prohibition Act, Section 498A IPC / Section 85 BNS, Maintenance under Section 125 CrPC / Section 144 BNSS, Zero FIR under Section 173 BNSS, and free legal aid under NALSA Section 12(c) (Helpline 15100). Never invent case citations. For physical danger, advise calling 112 or Women Helpline 181 immediately.`,
          },
          callbacks: {
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                sendSafe({ inputTranscript: content.inputTranscription.text });
              }
              if (content?.outputTranscription?.text) {
                sendSafe({ outputTranscript: content.outputTranscription.text });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendSafe({ audio: part.inlineData.data });
                }
              }
              if (content?.interrupted) {
                sendSafe({ interrupted: true });
              }
            },
            onerror: (err) => {
              sendSafe({ error: err instanceof Error ? err.message : 'Live voice session error.' });
            },
          },
        });
      }

      sendSafe({ ready: true, mode, targetLangCode });
    } catch (err) {
      const { message } = extractFriendlyGeminiError(err, 'Failed to open Gemini Live session.');
      sendSafe({ error: message });
      clientWs.close();
      return;
    }

    clientWs.on('message', (raw) => {
      if (!liveSession) return;
      try {
        const parsed = JSON.parse(raw.toString()) as { audio?: string };
        if (parsed.audio) {
          liveSession.sendRealtimeInput({
            audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        }
      } catch {
        // Ignore malformed client audio frames
      }
    });

    clientWs.on('close', () => {
      try {
        liveSession?.close();
      } catch {
        // Ignore cleanup errors
      }
      liveSession = null;
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`NyayaSahaya server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
