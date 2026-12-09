import { LEGAL_CORPUS, LegalKnowledgeDoc } from '../data/legalCorpus.ts';
import { getGeminiClient } from './geminiClient.ts';

interface VectorEntry {
  doc: LegalKnowledgeDoc;
  embedding: number[] | null;
  tokens: string[];
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'when', 'where', 'which', 'who',
  'whom', 'how', 'can', 'could', 'would', 'should', 'will', 'are', 'was', 'were', 'have', 'has',
  'had', 'does', 'did', 'not', 'but', 'you', 'your', 'they', 'their', 'she', 'her', 'his', 'him',
  'into', 'about', 'under', 'over', 'some', 'any', 'all', 'been', 'being', 'also', 'more', 'than',
  'very', 'just', 'like', 'help', 'please', 'tell', 'know', 'need', 'want', 'make', 'take', 'give',
  'india', 'indian', 'law', 'laws', 'legal', 'right', 'rights', 'case', 'court', 'late', 'fee', 'file',
]);

// Cross-lingual keyword bridges (Telugu, Hindi, Kannada -> canonical English corpus concepts)
const INDIC_LEGAL_CONCEPTS: Array<{ pattern: RegExp; canonicalTags: string[] }> = [
  {
    pattern: /భర్త|అత్తమామ|వరకట్నం|కట్నం|దహేజ్|दहेज|पति|ससुराल|प्रताड़|ವರದಕ್ಷಿಣೆ|ಗಂಡ|ಅತ್ತೆ/u,
    canonicalTags: ['dowry', 'cruelty', 'husband', 'in-laws', '498a', 'stridhan'],
  },
  {
    pattern: /గృహహింస|హింస|వేధింపు|घरेलू हिंसा|मारपीट|हिंसा|ಕೌಟುಂಬಿಕ ಹಿಂಸೆ|ದೌರ್ಜನ್ಯ/u,
    canonicalTags: ['domestic violence', 'protection order', 'pwdva'],
  },
  {
    pattern: /ఇల్లు|ఇంట్లో|నివాస|घर|ससुराल के घर|रहने का अधिकार|ಮನೆ|ವಾಸ|ಮನೆಯಲ್ಲಿ/u,
    canonicalTags: ['shared household', 'matrimonial home', 'residence'],
  },
  {
    pattern: /భరణం|ఆర్థిక|డబ్బు|भरण|गुजारा|खर्चा|पैसा|ಜೀವನಾಂಶ|ಹಣ|ಭರಣ/u,
    canonicalTags: ['maintenance', 'alimony', 'financial support', 'section 125'],
  },
  {
    pattern: /పిల్ల|కస్టడీ|బాల|बच्च|कस्टडी|संरक्षण|ಮಕ್ಕಳ|ಕಸ್ಟಡಿ|ಪಾಲನೆ/u,
    canonicalTags: ['child custody', 'guardianship', 'welfare'],
  },
  {
    pattern: /తప్పుడు కేసు|నకిలీ|ఎఫ్ఐఆర్|झूठा|मुकदमा|एफआईआर|ಜಾಮೀನು|ಸುಳ್ಳು ದೂರು|ಎಫ್‌ಐಆರ್|పోలీస్|पुलिस|ಪೊಲೀಸ್/u,
    canonicalTags: ['false complaint', 'quashing', 'fir', 'zero fir', 'bail'],
  },
  {
    pattern: /ఉచిత న్యాయ|న్యాయ సహాయ|లాయర్|मुफ्त कानूनी|वकील|उचित सलाह|ಉಚಿತ ಕಾನೂನು|ವಕೀಲ/u,
    canonicalTags: ['free legal aid', 'nalsa', 'dlsa', '15100'],
  },
];

let corpusIndex: VectorEntry[] | null = null;
let lastEmbeddingAttemptMs = 0;
let indexingPromise: Promise<VectorEntry[]> | null = null;

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2 && !STOPWORDS.has(t));
}

function expandIndicConcepts(query: string): string[] {
  const expanded: string[] = [];
  for (const rule of INDIC_LEGAL_CONCEPTS) {
    if (rule.pattern.test(query)) {
      expanded.push(...rule.canonicalTags);
    }
  }
  return Array.from(new Set(expanded));
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function evaluateLexicalMatch(
  rawQuery: string,
  queryLower: string,
  queryTokens: string[],
  indicCanonicalTags: string[],
  entry: VectorEntry
): {
  score: number;
  matchedKeywords: string[];
  keywordHits: number;
} {
  const docTokenSet = new Set(entry.tokens);
  const keywordsLower = entry.doc.keywords.map((k) => k.toLowerCase());
  const topicsLower = entry.doc.topics.map((t) => t.toLowerCase());
  const matchedKeywords: string[] = [];
  let hits = 0;
  let keywordHits = 0;

  // 1. Exact keyword & topic matches (whole-phrase aware)
  for (let i = 0; i < entry.doc.keywords.length; i++) {
    const kwOrig = entry.doc.keywords[i];
    const kwLower = keywordsLower[i];
    const isAscii = /^[a-z0-9\s-]+$/i.test(kwLower);
    const matchesQuery = isAscii
      ? new RegExp(`\\b${escapeRegExp(kwLower)}\\b`, 'i').test(queryLower)
      : rawQuery.includes(kwOrig);
    const matchesIndicBridge = indicCanonicalTags.some((tag) => kwLower.includes(tag) || tag.includes(kwLower));

    if (matchesQuery || matchesIndicBridge) {
      hits += kwLower.includes(' ') ? 3.2 : 2.3;
      keywordHits++;
      matchedKeywords.push(kwOrig);
    }
  }

  for (const topic of topicsLower) {
    if (indicCanonicalTags.some((tag) => topic.includes(tag) || tag.includes(topic))) {
      hits += 2.0;
      keywordHits++;
      matchedKeywords.push(topic);
    }
  }

  // 2. Whole-token overlap against document tokens (prevents partial-word false positives)
  for (const tok of queryTokens) {
    if (keywordsLower.some((k) => k.split(/\s+/).includes(tok))) {
      hits += 1.6;
      keywordHits++;
    } else if (docTokenSet.has(tok)) {
      hits += 0.85;
    }
  }

  const effectiveTokens = Math.max(queryTokens.length, indicCanonicalTags.length);
  const denom = Math.max(3.5, effectiveTokens + 2);
  return {
    score: Math.min(1, hits / denom),
    matchedKeywords: Array.from(new Set(matchedKeywords)).slice(0, 6),
    keywordHits,
  };
}

async function ensureCorpusIndex(): Promise<VectorEntry[]> {
  const hasEmbeddings = corpusIndex?.some((e) => e.embedding !== null) ?? false;
  if (corpusIndex && (hasEmbeddings || Date.now() - lastEmbeddingAttemptMs < 60_000)) {
    return corpusIndex;
  }
  if (indexingPromise) return indexingPromise;

  indexingPromise = (async () => {
    const entries: VectorEntry[] = LEGAL_CORPUS.map((doc) => ({
      doc,
      embedding: null,
      tokens: tokenize(
        `${doc.title} ${doc.actName} ${doc.sectionRef} ${doc.authoritativeExcerpt} ${doc.summary} ${doc.topics.join(' ')} ${doc.keywords.join(' ')}`
      ),
    }));

    if (process.env.GEMINI_API_KEY) {
      lastEmbeddingAttemptMs = Date.now();
      try {
        const ai = getGeminiClient();
        const docTexts = LEGAL_CORPUS.map(
          (d) =>
            `${d.title}\n${d.actName} (${d.sectionRef})\n${d.authoritativeExcerpt}\n${d.plainLanguageExplanation}\nTopics: ${d.topics.join(', ')}`
        );
        const batchContents = docTexts.map((text) => ({ parts: [{ text }] }));
        const result = await ai.models.embedContent({
          model: 'gemini-embedding-2',
          contents: batchContents,
        });
        if (result.embeddings && result.embeddings.length === entries.length) {
          for (let i = 0; i < entries.length; i++) {
            entries[i].embedding = result.embeddings[i].values ?? null;
          }
        } else {
          // Fallback to individual embedding calls if batch returns a single merged vector
          const individual = await Promise.all(
            docTexts.map((text) =>
              ai.models.embedContent({
                model: 'gemini-embedding-2',
                contents: text,
              })
            )
          );
          for (let i = 0; i < entries.length; i++) {
            entries[i].embedding = individual[i]?.embeddings?.[0]?.values ?? null;
          }
        }
      } catch (err) {
        console.warn(
          'Embedding index initialization fell back to lexical mode:',
          err instanceof Error ? err.message : err
        );
      }
    }

    corpusIndex = entries;
    indexingPromise = null;
    return entries;
  })();

  return indexingPromise;
}

export interface RetrievedSource {
  doc: LegalKnowledgeDoc;
  score: number;
  semanticScore: number | null;
  lexicalScore: number;
  matchedKeywords: string[];
  excerpt: string;
  retrievalMode: 'semantic+lexical' | 'lexical';
}

export interface RetrievalReport {
  results: RetrievedSource[];
  allCandidates: RetrievedSource[];
  sufficientEvidence: boolean;
  confidenceLevel: 'high' | 'moderate' | 'insufficient';
  bestScore: number;
  insufficiencyReason?: string;
}

const MIN_SEMANTIC_SIMILARITY = 0.67;
const MIN_HYBRID_SCORE = 0.485;
const MIN_LEXICAL_SCORE = 0.32;

export async function retrieveGroundedLegalContext(query: string, topK = 4): Promise<RetrievalReport> {
  const index = await ensureCorpusIndex();
  const queryLower = query.toLowerCase();
  const queryTokens = tokenize(query);
  const indicCanonicalTags = expandIndicConcepts(query);

  let queryEmbedding: number[] | null = null;
  let usedSemantic = false;

  if (process.env.GEMINI_API_KEY && index.some((e) => e.embedding !== null)) {
    try {
      const ai = getGeminiClient();
      const res = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: query,
      });
      queryEmbedding = res.embeddings?.[0]?.values ?? null;
      if (queryEmbedding) usedSemantic = true;
    } catch (err) {
      console.warn('Query embedding fell back to lexical mode:', err instanceof Error ? err.message : err);
      queryEmbedding = null;
    }
  }

  const scoredWithHits = index.map((entry) => {
    const lex = evaluateLexicalMatch(query, queryLower, queryTokens, indicCanonicalTags, entry);
    if (usedSemantic && queryEmbedding && entry.embedding) {
      const sem = cosineSimilarity(queryEmbedding, entry.embedding);
      const combined = 0.65 * Math.max(0, sem) + 0.35 * Math.min(1, lex.score);
      return {
        item: {
          doc: entry.doc,
          score: Number(combined.toFixed(4)),
          semanticScore: Number(sem.toFixed(4)),
          lexicalScore: Number(lex.score.toFixed(4)),
          matchedKeywords: lex.matchedKeywords,
          excerpt: entry.doc.authoritativeExcerpt,
          retrievalMode: 'semantic+lexical' as const,
        },
        keywordHits: lex.keywordHits,
      };
    }
    return {
      item: {
        doc: entry.doc,
        score: Number(Math.min(1, lex.score).toFixed(4)),
        semanticScore: null,
        lexicalScore: Number(lex.score.toFixed(4)),
        matchedKeywords: lex.matchedKeywords,
        excerpt: entry.doc.authoritativeExcerpt,
        retrievalMode: 'lexical' as const,
      },
      keywordHits: lex.keywordHits,
    };
  });

  scoredWithHits.sort((a, b) => b.item.score - a.item.score);

  const passed = scoredWithHits
    .filter(({ item, keywordHits }) => {
      if (item.retrievalMode === 'semantic+lexical' && item.semanticScore !== null) {
        return (
          item.score >= MIN_HYBRID_SCORE &&
          (item.semanticScore >= MIN_SEMANTIC_SIMILARITY || (item.lexicalScore >= MIN_LEXICAL_SCORE && keywordHits >= 1))
        );
      }
      return item.lexicalScore >= MIN_LEXICAL_SCORE && (keywordHits >= 1 || item.lexicalScore >= 0.45);
    })
    .map((x) => x.item);

  const selected = passed.slice(0, topK);
  const allCandidates = scoredWithHits.slice(0, topK).map((x) => x.item);
  const bestScore = allCandidates[0]?.score ?? 0;

  let sufficientEvidence = selected.length > 0;
  let confidenceLevel: RetrievalReport['confidenceLevel'] = 'insufficient';
  let insufficiencyReason: string | undefined;

  if (!sufficientEvidence) {
    insufficiencyReason =
      'Sufficient authoritative evidence could not be retrieved from our verified Indian statutory and Supreme Court corpus for this query.';
  } else {
    const top = selected[0];
    const strongSemantic = top.semanticScore !== null && top.semanticScore >= 0.66;
    const strongHybrid = top.score >= 0.48 || top.lexicalScore >= 0.45;
    confidenceLevel = strongSemantic || strongHybrid ? 'high' : 'moderate';
  }

  return {
    results: selected,
    allCandidates,
    sufficientEvidence,
    confidenceLevel,
    bestScore,
    insufficiencyReason,
  };
}

export async function retrieveRelevantLegalDocs(query: string, topK = 4): Promise<RetrievedSource[]> {
  const report = await retrieveGroundedLegalContext(query, topK);
  return report.results;
}
