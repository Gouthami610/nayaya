# NyayaSahaya — Explainable LLM-Based Legal Assistance Framework for Improving Women's Access to Justice

An accessible, multilingual legal assistance and judicial explainability platform built to help women and citizens understand verified Indian legal provisions, locate free NALSA/DLSA legal aid, analyze uploaded legal notices in plain language, and evaluate explainable ML models on the Karnataka High Court subset of the Indian Matrimonial Litigation Judgment Dataset (IMLJD).

## Architecture Overview

```
+-----------------------------------------------------------------------------+
| React + TypeScript + Tailwind CSS + Axios Frontend (Port 3000)              |
|  - HomePage (6 Citizen Actions, Emergency Helplines 112 / 181 / 15100)      |
|  - LegalChat (Cross-lingual Q&A, Voice Input/Output, 7-Part Grounded Reply) |
|  - DocumentUpload (Consent Gate, FIR/Notice/PDF/Image Plain-Language Audit) |
|  - LegalResources (Know Your Rights + State/District NALSA & DLSA Finder)   |
|  - ResearchDashboard + PredictionExplanation (IMLJD ML + SHAP + DB View)    |
+--------------------------------------+--------------------------------------+
                                       | HTTPS / REST (/api/*) + Firebase Auth
                                       v
+-----------------------------------------------------------------------------+
| Express API Server (server.ts) + Vite Runtime (Port 3000)                   |
|  - @google/genai (gemini-4-hydrogen, gemini-embedding-2, TTS/Transcribe)    |
|  - Hybrid RAG Retriever (src/server/ragEngine.ts -> src/data/legalCorpus.ts)|
|  - Document OCR & DOCX Parser (Gemini Multimodal + Mammoth)                 |
|  - IMLJD ML & SHAP Engine (src/server/mlEngine.ts: RF, SVM, LR, NB + SHAP)  |
+--------------------------------------+--------------------------------------+
                                       |
                                       v
+-----------------------------------------------------------------------------+
| Persistent Database: Firebase Cloud Firestore (Eight Pillars Security Rules)|
|  - /users/{uid} & /users/{uid}/private/contact (Split PII isolation)        |
|  - /users/{uid}/conversations/{convId}/messages/{msgId}                     |
|  - /users/{uid}/documents/{docId}                                           |
|  - /researchExperiments/{experimentId}                                      |
+-----------------------------------------------------------------------------+
```

## Project Structure

- `server.ts` — Express server mounting Vite middleware and all backend REST APIs (`/api/legal/ask`, `/api/rag/retrieve`, `/api/documents/analyze`, `/api/translate`, `/api/voice/*`, `/api/ml/*`, `/api/resources`).
- `src/data/legalCorpus.ts` — Verified Indian statutory corpus (PWDVA 2005, Dowry Prohibition Act 1961, Sec. 498A IPC / Sec. 85–86 BNS 2023, Sec. 125 CrPC / Sec. 144 BNSS 2023, Sec. 482 CrPC / Sec. 528 BNSS, NALSA Sec. 12(c)) and official legal aid directory.
- `src/server/ragEngine.ts` — Vector + lexical hybrid retrieval powered by `gemini-embedding-2`.
- `src/server/mlEngine.ts` — Parquet/CSV/XLSX parser, missingness & target-leakage audit, stratified train/val/test split, class-weighted Explainable Random Forest (Proposed) vs SVM, Logistic Regression, and Naive Bayes (Baselines), serialized pipelines, and Random Forest SHAP attribution engine.
- `src/components/` — `HomePage.tsx`, `LegalChat.tsx`, `VoiceAssistant.tsx`, `DocumentUpload.tsx`, `LanguageSelector.tsx`, `LegalResources.tsx`, `ResearchDashboard.tsx`, `PredictionExplanation.tsx`, `UserProfile.tsx`.
- `firebase-blueprint.json` & `firestore.rules` — Formal data schema and hardened Eight Pillars Firestore security rules.
- `backend_fastapi/` — Optional standalone Python FastAPI + SQLAlchemy (PostgreSQL/SQLite) + Scikit-learn + SHAP deployment module.

## Environment Variables

Configure via `.env` or runtime Secrets (never expose `GEMINI_API_KEY` in client code):

- `GEMINI_API_KEY`: Required server-side Gemini API key.
- `APP_URL`: Deployed application URL.

## Running Locally

```bash
npm install
npm run dev
```

## Verification & Testing

1. **TypeScript & Build Check**:
   ```bash
   npm run lint
   npm run build
   ```
2. **Firestore Security Rules Lint**:
   ```bash
   npx eslint firestore.rules
   ```
3. **IMLJD ML & SHAP Pipeline Test**:
   Navigate to **Research Lab** in the app, upload the publicly released Karnataka High Court Section 482 CrPC CSV/XLSX dataset, inspect leakage flags, train all 4 classifiers, and inspect the test-set Confusion Matrix and SHAP attributions.
4. **Live Database Inspection**:
   Open **Research Lab → Live Database & Schema** to inspect the active Firestore database ID, entity schemas from `firebase-blueprint.json`, and live authenticated records.
