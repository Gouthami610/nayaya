import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { DatabaseSync } from 'node:sqlite';
import { LEGAL_CORPUS } from '../data/legalCorpus.ts';
import type { ExperimentRunResult, SerializedModelsBundle, ShapFeatureImportance } from './mlEngine.ts';

export type TableImplementationStatus = 'Implemented' | 'Planned';

export interface TableColumnSpec {
  name: string;
  sqlType: string;
  keyType?: 'PK' | 'FK' | 'PK / FK';
  references?: string;
  nullable: boolean;
  description: string;
}

export interface TableSchemaSpec {
  tableName: string;
  domain:
    | 'Citizen Legal Assistance'
    | 'Service Marketplace & Providers'
    | 'Booking & Safety Lifecycle'
    | 'Verified Legal Corpus'
    | 'ML Research & Explainability'
    | 'Planned Feature';
  status: TableImplementationStatus;
  storageBacking: string;
  simpleSummary: string;
  relationshipSummary: string;
  columns: TableColumnSpec[];
}

export const PROTOTYPE_TABLE_SPECS: TableSchemaSpec[] = [
  {
    tableName: 'Users',
    domain: 'Citizen Legal Assistance',
    status: 'Implemented',
    storageBacking: 'SQLite Prototype (scrypt salted auth) + Firebase Auth & Firestore',
    simpleSummary: 'Stores citizen, provider, and admin accounts with salted scrypt password hashes (never plaintext) and preferred language.',
    relationshipSummary: 'Central identity table linked to Legal_Queries, Uploaded_Documents, Service_Requests, Bookings, Reviews, and Service_Providers.',
    columns: [
      { name: 'user_id', sqlType: 'TEXT', keyType: 'PK', nullable: false, description: 'Unique user identifier.' },
      { name: 'name', sqlType: 'TEXT', nullable: false, description: 'Display name or safe alias chosen by the user.' },
      { name: 'email', sqlType: 'TEXT', nullable: false, description: 'Unique account email.' },
      { name: 'password_hash', sqlType: 'TEXT', nullable: false, description: 'Salted scrypt hash (salt:derivedKey) or OAUTH_FEDERATED.' },
      { name: 'role', sqlType: 'TEXT', nullable: false, description: 'Account role: citizen, provider, or admin.' },
      { name: 'preferred_language', sqlType: 'TEXT', nullable: false, description: 'Preferred language code: en, te, hi, or kn.' },
      { name: 'district', sqlType: 'TEXT', nullable: true, description: 'Optional district/city without exposing street address or GPS.' },
      { name: 'state', sqlType: 'TEXT', nullable: true, description: 'Optional state for legal aid directory lookup.' },
      { name: 'is_demo', sqlType: 'INTEGER', nullable: false, description: '1 for demonstration accounts, 0 for registered accounts.' },
      { name: 'created_at', sqlType: 'TEXT', nullable: false, description: 'ISO-8601 timestamp when account was created.' },
    ],
  },
  {
    tableName: 'Service_Providers',
    domain: 'Service Marketplace & Providers',
    status: 'Implemented',
    storageBacking: 'SQLite Prototype (Demonstrations Labeled Explicitly)',
    simpleSummary: 'Stores verified legal aid advocates, private lawyers, and Sakhi/protection counselors with free-vs-paid tier clarity.',
    relationshipSummary: 'Links to Users (user_id FK) and owns Provider_Qualifications, Provider_Services, Provider_Availability, and Bookings.',
    columns: [
      { name: 'provider_id', sqlType: 'TEXT', keyType: 'PK', nullable: false, description: 'Unique provider profile ID.' },
      { name: 'user_id', sqlType: 'TEXT', keyType: 'FK', references: 'Users.user_id', nullable: false, description: 'Linked login account for the Provider Dashboard.' },
      { name: 'full_name', sqlType: 'TEXT', nullable: false, description: 'Provider name (demo records explicitly tagged Demo Provider).' },
      { name: 'provider_type', sqlType: 'TEXT', nullable: false, description: 'Government Legal Aid (DLSA/NALSA), Protection Officer / NGO, or Private Advocate.' },
      { name: 'service_tier', sqlType: 'TEXT', nullable: false, description: 'Free Government Aid, Free NGO Support, or Private Paid.' },
      { name: 'district', sqlType: 'TEXT', nullable: false, description: 'Primary district/city of practice.' },
      { name: 'state', sqlType: 'TEXT', nullable: false, description: 'Primary state jurisdiction.' },
      { name: 'languages', sqlType: 'TEXT', nullable: false, description: 'Comma-separated spoken languages (en, kn, te, hi).' },
      { name: 'experience_years', sqlType: 'INTEGER', nullable: false, description: 'Years of verified legal or support practice.' },
      { name: 'consultation_modes', sqlType: 'TEXT', nullable: false, description: 'Supported modes: Phone, Video, In-Person Office, Safe Neutral Venue.' },
      { name: 'bio', sqlType: 'TEXT', nullable: false, description: 'Accessible summary of expertise and trauma-informed approach.' },
      { name: 'verification_status', sqlType: 'TEXT', nullable: false, description: 'Admin review gate: Pending, Verified, or Rejected.' },
      { name: 'verification_notes', sqlType: 'TEXT', nullable: true, description: 'Admin verification audit remark.' },
      { name: 'rating_avg', sqlType: 'REAL', nullable: false, description: 'Calculated average rating from citizen Reviews.' },
      { name: 'is_demo', sqlType: 'INTEGER', nullable: false, description: '1 for prototype demo providers, 0 for registered applicants.' },
      { name: 'created_at', sqlType: 'TEXT', nullable: false, description: 'Profile creation timestamp.' },
    ],
  },
  {
    tableName: 'Provider_Qualifications',
    domain: 'Service Marketplace & Providers',
    status: 'Implemented',
    storageBacking: 'SQLite Prototype',
    simpleSummary: 'Records Bar Council enrollment numbers, LL.B./LL.M. degrees, or DLSA/Protection Officer credentials reviewed by admins.',
    relationshipSummary: 'Belongs to one Service_Providers profile (provider_id FK).',
    columns: [
      { name: 'qualification_id', sqlType: 'TEXT', keyType: 'PK', nullable: false, description: 'Unique qualification record ID.' },
      { name: 'provider_id', sqlType: 'TEXT', keyType: 'FK', references: 'Service_Providers.provider_id', nullable: false, description: 'Parent legal provider.' },
      { name: 'degree_or_bar_id', sqlType: 'TEXT', nullable: false, description: 'Degree or Bar Enrollment / Panel ID.' },
      { name: 'issuing_authority', sqlType: 'TEXT', nullable: false, description: 'Bar Council, University, or State Legal Services Authority.' },
      { name: 'enrollment_year', sqlType: 'INTEGER', nullable: false, description: 'Year of qualification or panel empanelment.' },
      { name: 'verified_by_admin', sqlType: 'INTEGER', nullable: false, description: '1 once verified by Administrator, 0 while pending.' },
    ],
  },
  {
    tableName: 'Provider_Services',
    domain: 'Service Marketplace & Providers',
    status: 'Implemented',
    storageBacking: 'SQLite Prototype',
    simpleSummary: 'Lists specific guided legal services offered (Domestic Violence, Dowry, Maintenance, Residence, Custody) and transparent fees.',
    relationshipSummary: 'Belongs to one Service_Providers profile (provider_id FK).',
    columns: [
      { name: 'service_id', sqlType: 'TEXT', keyType: 'PK', nullable: false, description: 'Unique service offering ID.' },
      { name: 'provider_id', sqlType: 'TEXT', keyType: 'FK', references: 'Service_Providers.provider_id', nullable: false, description: 'Parent legal provider.' },
      { name: 'category', sqlType: 'TEXT', nullable: false, description: 'Guided category (Domestic Violence, Dowry Harassment, Maintenance, etc.).' },
      { name: 'title', sqlType: 'TEXT', nullable: false, description: 'Clear service title for citizens.' },
      { name: 'description', sqlType: 'TEXT', nullable: false, description: 'What the consultation covers.' },
      { name: 'fee_inr', sqlType: 'INTEGER', nullable: false, description: '0 for Free Government/NGO Aid; transparent INR amount for Private Paid.' },
      { name: 'is_free_aid', sqlType: 'INTEGER', nullable: false, description: '1 if free under Sec. 12(c) LSA Act or NGO support; 0 if paid.' },
    ],
  },
  {
    tableName: 'Provider_Availability',
    domain: 'Service Marketplace & Providers',
    status: 'Implemented',
    storageBacking: 'SQLite Prototype',
    simpleSummary: 'Stores provider-configured consultation days, time windows, and supported communication channels.',
    relationshipSummary: 'Managed by Service_Providers (provider_id FK) and referenced by Service_Requests and Bookings.',
    columns: [
      { name: 'slot_id', sqlType: 'TEXT', keyType: 'PK', nullable: false, description: 'Unique consultation slot ID.' },
      { name: 'provider_id', sqlType: 'TEXT', keyType: 'FK', references: 'Service_Providers.provider_id', nullable: false, description: 'Provider offering this slot.' },
      { name: 'day_label', sqlType: 'TEXT', nullable: false, description: 'Day or date label (e.g., Mon - Fri, Today 4 PM, Saturday).' },
      { name: 'time_window', sqlType: 'TEXT', nullable: false, description: 'Time window (e.g., 10:30 AM - 12:30 PM).' },
      { name: 'consultation_mode', sqlType: 'TEXT', nullable: false, description: 'Phone, Video, In-Person Office, or Safe Neutral Venue.' },
      { name: 'is_available', sqlType: 'INTEGER', nullable: false, description: '1 if open for requests, 0 if paused/booked.' },
    ],
  },
  {
    tableName: 'Service_Requests',
    domain: 'Booking & Safety Lifecycle',
    status: 'Implemented',
    storageBacking: 'SQLite Prototype (Privacy-Preserving)',
    simpleSummary: 'Captures citizen consultation requests with safe communication preferences and explicit location consent — never exposing raw GPS to providers.',
    relationshipSummary: 'Connects Citizen (Users.user_id), Service_Providers (provider_id), and Provider_Availability (slot_id) to Bookings.',
    columns: [
      { name: 'request_id', sqlType: 'TEXT', keyType: 'PK', nullable: false, description: 'Unique consultation request ID.' },
      { name: 'citizen_id', sqlType: 'TEXT', keyType: 'FK', references: 'Users.user_id', nullable: false, description: 'Requesting citizen account.' },
      { name: 'provider_id', sqlType: 'TEXT', keyType: 'FK', references: 'Service_Providers.provider_id', nullable: false, description: 'Selected legal provider.' },
      { name: 'slot_id', sqlType: 'TEXT', keyType: 'FK', references: 'Provider_Availability.slot_id', nullable: true, description: 'Requested availability window.' },
      { name: 'legal_category', sqlType: 'TEXT', nullable: false, description: 'Guided category selected by citizen.' },
      { name: 'district', sqlType: 'TEXT', nullable: false, description: 'General district only — never home street address or live coordinates.' },
      { name: 'summary_note', sqlType: 'TEXT', nullable: false, description: 'Brief citizen summary of help needed.' },
      { name: 'consultation_mode', sqlType: 'TEXT', nullable: false, description: 'Requested consultation mode.' },
      { name: 'safe_contact_mode', sqlType: 'TEXT', nullable: false, description: 'Safety preference (e.g., In-App Note Only, Masked Callback).' },
      { name: 'safe_time_window', sqlType: 'TEXT', nullable: false, description: 'Safe contact hours chosen by citizen.' },
      { name: 'consent_location_sharing', sqlType: 'INTEGER', nullable: false, description: 'Explicit opt-in flag (default 0). Raw GPS is never shared with providers.' },
      { name: 'status', sqlType: 'TEXT', nullable: false, description: 'Request status mirrored with booking lifecycle.' },
      { name: 'created_at', sqlType: 'TEXT', nullable: false, description: 'ISO timestamp of submission.' },
    ],
  },
  {
    tableName: 'Bookings',
    domain: 'Booking & Safety Lifecycle',
    status: 'Implemented',
    storageBacking: 'SQLite Prototype',
    simpleSummary: 'Tracks confirmed or pending appointments across 6 clear states: Requested, Accepted, Scheduled, Completed, Cancelled, Follow-up Required.',
    relationshipSummary: 'Links 1-to-1 with Service_Requests (request_id FK) and owns Booking_Status_History and Reviews.',
    columns: [
      { name: 'booking_id', sqlType: 'TEXT', keyType: 'PK', nullable: false, description: 'Unique booking reference ID.' },
      { name: 'request_id', sqlType: 'TEXT', keyType: 'FK', references: 'Service_Requests.request_id', nullable: false, description: 'Originating consultation request.' },
      { name: 'citizen_id', sqlType: 'TEXT', keyType: 'FK', references: 'Users.user_id', nullable: false, description: 'Citizen participant.' },
      { name: 'provider_id', sqlType: 'TEXT', keyType: 'FK', references: 'Service_Providers.provider_id', nullable: false, description: 'Assigned verified provider.' },
      { name: 'slot_id', sqlType: 'TEXT', keyType: 'FK', references: 'Provider_Availability.slot_id', nullable: true, description: 'Assigned slot.' },
      { name: 'appointment_time', sqlType: 'TEXT', nullable: false, description: 'Confirmed or proposed appointment time window.' },
      { name: 'consultation_mode', sqlType: 'TEXT', nullable: false, description: 'Phone, Video, In-Person Office, or Safe Neutral Venue.' },
      { name: 'meeting_or_office_note', sqlType: 'TEXT', nullable: true, description: 'Safe meeting instructions, DLSA room, or callback note.' },
      { name: 'status', sqlType: 'TEXT', nullable: false, description: 'Requested | Accepted | Scheduled | Completed | Cancelled | Follow-up Required.' },
      { name: 'updated_at', sqlType: 'TEXT', nullable: false, description: 'Last status update timestamp.' },
    ],
  },
  {
    tableName: 'Booking_Status_History',
    domain: 'Booking & Safety Lifecycle',
    status: 'Implemented',
    storageBacking: 'SQLite Prototype',
    simpleSummary: 'Maintains an immutable audit trail of every status transition for each consultation booking.',
    relationshipSummary: 'Belongs to one Bookings record (booking_id FK).',
    columns: [
      { name: 'history_id', sqlType: 'TEXT', keyType: 'PK', nullable: false, description: 'Unique status event ID.' },
      { name: 'booking_id', sqlType: 'TEXT', keyType: 'FK', references: 'Bookings.booking_id', nullable: false, description: 'Parent booking record.' },
      { name: 'status', sqlType: 'TEXT', nullable: false, description: 'New booking status.' },
      { name: 'changed_by_role', sqlType: 'TEXT', nullable: false, description: 'citizen, provider, or admin.' },
      { name: 'note', sqlType: 'TEXT', nullable: true, description: 'Optional reason or scheduling instruction.' },
      { name: 'changed_at', sqlType: 'TEXT', nullable: false, description: 'ISO timestamp of status transition.' },
    ],
  },
  {
    tableName: 'Reviews',
    domain: 'Booking & Safety Lifecycle',
    status: 'Implemented',
    storageBacking: 'SQLite Prototype',
    simpleSummary: 'Stores citizen ratings, consultation feedback, and safety/service complaint flags managed by administrators.',
    relationshipSummary: 'Connects Bookings (booking_id FK), Citizen (citizen_id FK), and Service_Providers (provider_id FK).',
    columns: [
      { name: 'review_id', sqlType: 'TEXT', keyType: 'PK', nullable: false, description: 'Unique review or complaint ID.' },
      { name: 'booking_id', sqlType: 'TEXT', keyType: 'FK', references: 'Bookings.booking_id', nullable: false, description: 'Completed consultation reviewed.' },
      { name: 'citizen_id', sqlType: 'TEXT', keyType: 'FK', references: 'Users.user_id', nullable: false, description: 'Reviewer citizen ID.' },
      { name: 'provider_id', sqlType: 'TEXT', keyType: 'FK', references: 'Service_Providers.provider_id', nullable: false, description: 'Provider evaluated.' },
      { name: 'rating', sqlType: 'INTEGER', nullable: false, description: 'Star rating from 1 to 5.' },
      { name: 'comment', sqlType: 'TEXT', nullable: true, description: 'Feedback note from citizen.' },
      { name: 'complaint_flag', sqlType: 'INTEGER', nullable: false, description: '1 if escalated for admin complaint review, 0 otherwise.' },
      { name: 'complaint_status', sqlType: 'TEXT', nullable: false, description: 'None | Open | Under Review | Resolved | Dismissed.' },
      { name: 'created_at', sqlType: 'TEXT', nullable: false, description: 'Timestamp of submission.' },
    ],
  },
  {
    tableName: 'Emergency_Resources',
    domain: 'Verified Legal Corpus',
    status: 'Implemented',
    storageBacking: 'SQLite Prototype + Google Maps Platform Map Pins',
    simpleSummary: 'Catalog of verified DLSA offices, Sakhi One Stop Centres, Women Helplines, and geo-coordinates managed by Administrators.',
    relationshipSummary: 'Powers the interactive Google Maps Platform legal aid locator and verified emergency helpline cards.',
    columns: [
      { name: 'resource_id', sqlType: 'TEXT', keyType: 'PK', nullable: false, description: 'Unique resource identifier.' },
      { name: 'name', sqlType: 'TEXT', nullable: false, description: 'Official centre or helpline name.' },
      { name: 'category', sqlType: 'TEXT', nullable: false, description: 'Legal Aid, One Stop Centre, Crisis Helpline, Protection Officer, Commission.' },
      { name: 'state', sqlType: 'TEXT', nullable: false, description: 'State or All India.' },
      { name: 'district', sqlType: 'TEXT', nullable: false, description: 'District or All Districts.' },
      { name: 'helpline', sqlType: 'TEXT', nullable: false, description: 'Verified telephone / toll-free number.' },
      { name: 'website', sqlType: 'TEXT', nullable: false, description: 'Official government or portal URL.' },
      { name: 'address', sqlType: 'TEXT', nullable: false, description: 'Official complex or street location.' },
      { name: 'latitude', sqlType: 'REAL', nullable: true, description: 'WGS84 latitude for interactive Google Maps marker.' },
      { name: 'longitude', sqlType: 'REAL', nullable: true, description: 'WGS84 longitude for interactive Google Maps marker.' },
      { name: 'availability', sqlType: 'TEXT', nullable: false, description: '24x7 or office hours.' },
      { name: 'verified_source', sqlType: 'TEXT', nullable: false, description: 'Authority confirming the listing (NALSA / MWCD / SLSA).' },
    ],
  },
  {
    tableName: 'Legal_Queries',
    domain: 'Citizen Legal Assistance',
    status: 'Implemented',
    storageBacking: 'SQLite Prototype + Firestore /users/{uid}/conversations',
    simpleSummary: 'Records each legal question asked along with input and target answer languages.',
    relationshipSummary: 'Belongs to Users (user_id FK) and generates Legal_Responses (1-to-Many).',
    columns: [
      { name: 'query_id', sqlType: 'TEXT', keyType: 'PK', nullable: false, description: 'Unique identifier for the legal question.' },
      { name: 'user_id', sqlType: 'TEXT', keyType: 'FK', references: 'Users.user_id', nullable: false, description: 'Links question to citizen profile.' },
      { name: 'question', sqlType: 'TEXT', nullable: false, description: 'Original question text entered or spoken.' },
      { name: 'input_language', sqlType: 'TEXT', nullable: false, description: 'Language of the question (en/te/hi/kn).' },
      { name: 'answer_language', sqlType: 'TEXT', nullable: false, description: 'Requested answer language.' },
      { name: 'created_at', sqlType: 'TEXT', nullable: false, description: 'Submission timestamp.' },
    ],
  },
  {
    tableName: 'Legal_Responses',
    domain: 'Citizen Legal Assistance',
    status: 'Implemented',
    storageBacking: 'SQLite Prototype + Firestore /users/{uid}/conversations',
    simpleSummary: 'Stores grounded plain-language explanations, verified statutory citations, and non-advice disclaimers.',
    relationshipSummary: 'Links back to Legal_Queries (query_id FK) and references Legal_Sources IDs.',
    columns: [
      { name: 'response_id', sqlType: 'TEXT', keyType: 'PK', nullable: false, description: 'Unique response ID.' },
      { name: 'query_id', sqlType: 'TEXT', keyType: 'FK', references: 'Legal_Queries.query_id', nullable: false, description: 'Originating question.' },
      { name: 'generated_answer', sqlType: 'TEXT', nullable: false, description: 'Plain-language statutory explanation.' },
      { name: 'sources', sqlType: 'TEXT', nullable: false, description: 'JSON array of matched Legal_Sources IDs.' },
      { name: 'disclaimer', sqlType: 'TEXT', nullable: false, description: 'Educational legal notice & emergency helplines.' },
      { name: 'created_at', sqlType: 'TEXT', nullable: false, description: 'Response timestamp.' },
    ],
  },
  {
    tableName: 'Uploaded_Documents',
    domain: 'Citizen Legal Assistance',
    status: 'Implemented',
    storageBacking: 'SQLite Prototype + Firestore /users/{uid}/documents',
    simpleSummary: 'Tracks user-consented legal documents (FIR, court notice, PDF, DOCX, XLSX, PPTX, image) with access controls.',
    relationshipSummary: 'Owned by Users (user_id FK) and linked to Document_Analysis.',
    columns: [
      { name: 'document_id', sqlType: 'TEXT', keyType: 'PK', nullable: false, description: 'Unique document identifier.' },
      { name: 'user_id', sqlType: 'TEXT', keyType: 'FK', references: 'Users.user_id', nullable: false, description: 'Owner UID enforcing access control.' },
      { name: 'file_name', sqlType: 'TEXT', nullable: false, description: 'Original file name.' },
      { name: 'file_type', sqlType: 'TEXT', nullable: false, description: 'Verified MIME type.' },
      { name: 'storage_path', sqlType: 'TEXT', nullable: false, description: 'Access-controlled path or transient memory token.' },
      { name: 'upload_date', sqlType: 'TEXT', nullable: false, description: 'Timestamp of consented upload.' },
    ],
  },
  {
    tableName: 'Document_Analysis',
    domain: 'Citizen Legal Assistance',
    status: 'Implemented',
    storageBacking: 'SQLite Prototype + Firestore /users/{uid}/documents',
    simpleSummary: 'Separates raw OCR text from plain-language summary so document allegations are never treated as proven facts.',
    relationshipSummary: 'References Uploaded_Documents (document_id FK).',
    columns: [
      { name: 'analysis_id', sqlType: 'TEXT', keyType: 'PK', nullable: false, description: 'Unique analysis output ID.' },
      { name: 'document_id', sqlType: 'TEXT', keyType: 'FK', references: 'Uploaded_Documents.document_id', nullable: false, description: 'Parent uploaded document.' },
      { name: 'extracted_text', sqlType: 'TEXT', nullable: false, description: 'Raw OCR / parser text extracted.' },
      { name: 'summary', sqlType: 'TEXT', nullable: false, description: 'Simple-language explanation and identified terms.' },
      { name: 'analysis_date', sqlType: 'TEXT', nullable: false, description: 'Timestamp when extraction finished.' },
    ],
  },
  {
    tableName: 'Legal_Sources',
    domain: 'Verified Legal Corpus',
    status: 'Implemented',
    storageBacking: 'SQLite Prototype (Synced from src/data/legalCorpus.ts)',
    simpleSummary: 'Master catalog of verified Indian Acts, sections, and Supreme Court precedents preventing RAG citation hallucinations.',
    relationshipSummary: 'Referenced by Legal_Responses and Document_Analysis during retrieval-augmented generation.',
    columns: [
      { name: 'source_id', sqlType: 'TEXT', keyType: 'PK', nullable: false, description: 'Canonical corpus ID.' },
      { name: 'title', sqlType: 'TEXT', nullable: false, description: 'Official provision or judgment title.' },
      { name: 'law_name', sqlType: 'TEXT', nullable: false, description: 'Enacted Act or Supreme Court bench.' },
      { name: 'section_number', sqlType: 'TEXT', nullable: false, description: 'Exact statutory section(s) or citation.' },
      { name: 'source_url', sqlType: 'TEXT', nullable: false, description: 'Official indiacode.nic.in / main.sci.gov.in / nalsa.gov.in URL.' },
      { name: 'source_type', sqlType: 'TEXT', nullable: false, description: 'Statutory Provision, Official Court Precedent, or Legal Aid.' },
      { name: 'last_verified', sqlType: 'TEXT', nullable: false, description: 'Verification date.' },
    ],
  },
  {
    tableName: 'Research_Dataset',
    domain: 'ML Research & Explainability',
    status: 'Implemented',
    storageBacking: 'SQLite Prototype + /data/imljd/hc_29_3.parquet (Isolated from Booking Data)',
    simpleSummary: 'Tracks genuine IMLJD Karnataka High Court Section 482 CrPC datasets strictly isolated from marketplace user records.',
    relationshipSummary: 'Parent dataset for Model_Results evaluation runs (1-to-Many).',
    columns: [
      { name: 'dataset_id', sqlType: 'TEXT', keyType: 'PK', nullable: false, description: 'Unique dataset version ID.' },
      { name: 'dataset_name', sqlType: 'TEXT', nullable: false, description: 'Dataset file name (hc_29_3.parquet).' },
      { name: 'source', sqlType: 'TEXT', nullable: false, description: 'Provenance (IMLJD Karnataka High Court 2018-2024).' },
      { name: 'record_count', sqlType: 'INTEGER', nullable: false, description: 'Genuine record count after CNR deduplication.' },
      { name: 'uploaded_at', sqlType: 'TEXT', nullable: false, description: 'Indexing timestamp.' },
    ],
  },
  {
    tableName: 'Model_Results',
    domain: 'ML Research & Explainability',
    status: 'Implemented',
    storageBacking: 'SQLite Prototype + /data/imljd/saved_models/*.json',
    simpleSummary: 'Records held-out test Accuracy, Precision, Recall, and F1-score for Explainable Random Forest, SVM, Logistic Regression, and Naive Bayes.',
    relationshipSummary: 'Links to Research_Dataset (dataset_id FK) and Model_Explanations.',
    columns: [
      { name: 'result_id', sqlType: 'TEXT', keyType: 'PK', nullable: false, description: 'Unique model evaluation row ID.' },
      { name: 'dataset_id', sqlType: 'TEXT', keyType: 'FK', references: 'Research_Dataset.dataset_id', nullable: false, description: 'Links metrics to dataset.' },
      { name: 'model_name', sqlType: 'TEXT', nullable: false, description: 'Explainable Random Forest, SVM, Logistic Regression, or Naive Bayes.' },
      { name: 'model_role', sqlType: 'TEXT', nullable: false, description: 'Main Proposed Model or Baseline Model.' },
      { name: 'accuracy', sqlType: 'REAL', nullable: false, description: 'Held-out test Accuracy (0 to 1).' },
      { name: 'precision', sqlType: 'REAL', nullable: false, description: 'Weighted Precision on held-out test set.' },
      { name: 'recall', sqlType: 'REAL', nullable: false, description: 'Weighted Recall on held-out test set.' },
      { name: 'f1_score', sqlType: 'REAL', nullable: false, description: 'Weighted F1-score on held-out test set.' },
      { name: 'experiment_date', sqlType: 'TEXT', nullable: false, description: 'ISO timestamp of training run.' },
    ],
  },
  {
    tableName: 'Model_Explanations',
    domain: 'ML Research & Explainability',
    status: 'Implemented',
    storageBacking: 'SQLite Prototype (Synced with Random Forest SHAP engine)',
    simpleSummary: 'Stores SHAP feature importance values showing which pre-disposal features contributed to Random Forest predictions.',
    relationshipSummary: 'Links back to Explainable Random Forest in Model_Results (result_id FK).',
    columns: [
      { name: 'explanation_id', sqlType: 'TEXT', keyType: 'PK', nullable: false, description: 'Unique SHAP attribution record ID.' },
      { name: 'result_id', sqlType: 'TEXT', keyType: 'FK', references: 'Model_Results.result_id', nullable: false, description: 'References Random Forest row in Model_Results.' },
      { name: 'feature_name', sqlType: 'TEXT', nullable: false, description: 'Pre-disposal feature name.' },
      { name: 'contribution', sqlType: 'REAL', nullable: false, description: 'Mean |SHAP| magnitude or marginal contribution.' },
      { name: 'explanation_text', sqlType: 'TEXT', nullable: false, description: 'Plain summary of directional impact.' },
    ],
  },
  {
    tableName: 'Feedback',
    domain: 'Planned Feature',
    status: 'Planned',
    storageBacking: 'Schema Reserved · Query Rating UI Planned (Consultation Feedback Live in Reviews)',
    simpleSummary: 'Reserved table for per-query RAG clarity ratings, separate from consultation Reviews which are already live.',
    relationshipSummary: 'Links Users (user_id FK) and Legal_Queries (query_id FK).',
    columns: [
      { name: 'feedback_id', sqlType: 'TEXT', keyType: 'PK', nullable: false, description: 'Unique feedback ID.' },
      { name: 'user_id', sqlType: 'TEXT', keyType: 'FK', references: 'Users.user_id', nullable: false, description: 'User submitting optional rating.' },
      { name: 'query_id', sqlType: 'TEXT', keyType: 'FK', references: 'Legal_Queries.query_id', nullable: false, description: 'Evaluated RAG query.' },
      { name: 'rating', sqlType: 'INTEGER', nullable: false, description: 'Clarity score 1-5.' },
      { name: 'comments', sqlType: 'TEXT', nullable: true, description: 'Optional citizen suggestion.' },
      { name: 'created_at', sqlType: 'TEXT', nullable: false, description: 'Timestamp recorded.' },
    ],
  },
];

export interface SampleSqlQuerySpec {
  id: string;
  title: string;
  description: string;
  sql: string;
  containsDemoRowsOnly: boolean;
}

export const SAMPLE_SQL_QUERIES: SampleSqlQuerySpec[] = [
  {
    id: 'legal_sources_catalog',
    title: '1. Genuine Indian Statutes & SC Rulings (Legal_Sources)',
    description: 'Inspects all official Central Acts and Supreme Court rulings stored in SQLite for strict RAG grounding.',
    sql: 'SELECT source_id, title, law_name, section_number, source_type, source_url, last_verified FROM Legal_Sources ORDER BY source_type, title;',
    containsDemoRowsOnly: false,
  },
  {
    id: 'ml_comparison',
    title: '2. Genuine IMLJD 4-Model Benchmarks (Model_Results)',
    description: 'Compares Explainable Random Forest (Proposed) against SVM, Logistic Regression, and Naive Bayes on held-out hc_29_3.parquet splits.',
    sql: 'SELECT model_name, model_role, ROUND(accuracy * 100, 2) AS accuracy_pct, ROUND(precision * 100, 2) AS precision_pct, ROUND(recall * 100, 2) AS recall_pct, ROUND(f1_score * 100, 2) AS f1_pct, experiment_date FROM Model_Results ORDER BY f1_score DESC;',
    containsDemoRowsOnly: false,
  },
  {
    id: 'rf_shap_top',
    title: '3. Top SHAP Features for Random Forest',
    description: 'Retrieves highest-impact pre-disposal features contributing to Explainable Random Forest predictions.',
    sql: 'SELECT e.feature_name, ROUND(e.contribution, 4) AS mean_abs_shap, e.explanation_text, r.model_name FROM Model_Explanations e JOIN Model_Results r ON e.result_id = r.result_id ORDER BY ABS(e.contribution) DESC LIMIT 12;',
    containsDemoRowsOnly: false,
  },
  {
    id: 'live_legal_qa',
    title: '4. Live & Seeded Citizen Q&A Log (Queries + Responses)',
    description: 'Shows recent questions asked via AI Legal Help joined with grounded responses and cited official sources.',
    sql: 'SELECT q.query_id, u.name AS citizen_or_session, u.is_demo, q.input_language, q.answer_language, q.question, r.sources, q.created_at FROM Legal_Queries q JOIN Users u ON q.user_id = u.user_id LEFT JOIN Legal_Responses r ON q.query_id = r.query_id ORDER BY q.created_at DESC LIMIT 20;',
    containsDemoRowsOnly: false,
  },
  {
    id: 'document_analyses',
    title: '5. Uploaded Document & OCR Audit Log',
    description: 'Lists processed legal document metadata joined with plain-language extracted summaries.',
    sql: 'SELECT d.document_id, d.file_name, d.file_type, u.is_demo, a.summary, d.upload_date FROM Uploaded_Documents d JOIN Users u ON d.user_id = u.user_id LEFT JOIN Document_Analysis a ON d.document_id = a.document_id ORDER BY d.upload_date DESC LIMIT 20;',
    containsDemoRowsOnly: false,
  },
  {
    id: 'emergency_map_resources',
    title: '6. Official Legal Aid & Crisis Centres (Google Maps)',
    description: 'Lists verified NALSA/SLSA/Sakhi centres with GPS coordinates powering the interactive support locator.',
    sql: 'SELECT resource_id, name, category, state, district, helpline, latitude, longitude, availability FROM Emergency_Resources ORDER BY state, category;',
    containsDemoRowsOnly: false,
  },
  {
    id: 'marketplace_providers',
    title: '7. Legal Providers Roster (Demo Marketplace)',
    description: 'Inspects Service_Providers joined with Provider_Services (labeled demonstration marketplace profiles).',
    sql: 'SELECT p.provider_id, p.full_name, p.provider_type, p.service_tier, p.district, p.verification_status, p.rating_avg, COUNT(s.service_id) AS services_count FROM Service_Providers p LEFT JOIN Provider_Services s ON p.provider_id = s.provider_id GROUP BY p.provider_id ORDER BY p.is_demo DESC, p.rating_avg DESC;',
    containsDemoRowsOnly: true,
  },
  {
    id: 'bookings_timeline',
    title: '8. Bookings & Safe Communication Lifecycle',
    description: 'Joins Bookings, Service_Requests, and Service_Providers to trace appointment transitions safely.',
    sql: 'SELECT b.booking_id, r.legal_category, r.district, r.safe_contact_mode, r.consent_location_sharing, p.full_name AS provider_name, b.status, b.appointment_time FROM Bookings b JOIN Service_Requests r ON b.request_id = r.request_id JOIN Service_Providers p ON b.provider_id = p.provider_id ORDER BY b.updated_at DESC;',
    containsDemoRowsOnly: true,
  },
  {
    id: 'registered_users',
    title: '9. Platform Accounts by Role (PII & Hashes Protected)',
    description: 'Lists Users across citizen, provider, and admin roles (password hashes redacted, personal emails masked).',
    sql: 'SELECT user_id, name, email, role, preferred_language, district, is_demo, created_at FROM Users ORDER BY is_demo ASC, created_at DESC;',
    containsDemoRowsOnly: false,
  },
];

export function hashPasswordScrypt(plainPassword: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPasswordScrypt(plainPassword: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, hexDigest] = parts;
  const derivedBuf = crypto.scryptSync(plainPassword, salt, 64);
  const storedBuf = Buffer.from(hexDigest, 'hex');
  if (derivedBuf.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, storedBuf);
}

let dbInstance: DatabaseSync | null = null;
const DB_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DB_DIR, 'nyayasahaya_prototype.db');

function ensureColumn(db: DatabaseSync, table: string, column: string, ddlSuffix: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddlSuffix};`);
  }
}

export function getPrototypeSqliteDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  fs.mkdirSync(DB_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS Users (
      user_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL DEFAULT 'OAUTH_FEDERATED',
      role TEXT NOT NULL DEFAULT 'citizen',
      preferred_language TEXT NOT NULL DEFAULT 'en',
      district TEXT,
      state TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS Admin_Credentials (
      admin_id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      claimed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS Service_Providers (
      provider_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      full_name TEXT NOT NULL,
      provider_type TEXT NOT NULL,
      service_tier TEXT NOT NULL,
      district TEXT NOT NULL,
      state TEXT NOT NULL,
      languages TEXT NOT NULL,
      experience_years INTEGER NOT NULL DEFAULT 1,
      consultation_modes TEXT NOT NULL,
      bio TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'Pending',
      verification_notes TEXT,
      rating_avg REAL NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES Users(user_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Provider_Qualifications (
      qualification_id TEXT PRIMARY KEY,
      provider_id TEXT NOT NULL,
      degree_or_bar_id TEXT NOT NULL,
      issuing_authority TEXT NOT NULL,
      enrollment_year INTEGER NOT NULL,
      verified_by_admin INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (provider_id) REFERENCES Service_Providers(provider_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Provider_Services (
      service_id TEXT PRIMARY KEY,
      provider_id TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      fee_inr INTEGER NOT NULL DEFAULT 0,
      is_free_aid INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (provider_id) REFERENCES Service_Providers(provider_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Provider_Availability (
      slot_id TEXT PRIMARY KEY,
      provider_id TEXT NOT NULL,
      day_label TEXT NOT NULL,
      time_window TEXT NOT NULL,
      consultation_mode TEXT NOT NULL,
      is_available INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (provider_id) REFERENCES Service_Providers(provider_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Service_Requests (
      request_id TEXT PRIMARY KEY,
      citizen_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      slot_id TEXT,
      legal_category TEXT NOT NULL,
      district TEXT NOT NULL,
      summary_note TEXT NOT NULL,
      consultation_mode TEXT NOT NULL,
      safe_contact_mode TEXT NOT NULL,
      safe_time_window TEXT NOT NULL,
      consent_location_sharing INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Requested',
      created_at TEXT NOT NULL,
      FOREIGN KEY (citizen_id) REFERENCES Users(user_id) ON DELETE CASCADE,
      FOREIGN KEY (provider_id) REFERENCES Service_Providers(provider_id) ON DELETE CASCADE,
      FOREIGN KEY (slot_id) REFERENCES Provider_Availability(slot_id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS Bookings (
      booking_id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL,
      citizen_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      slot_id TEXT,
      appointment_time TEXT NOT NULL,
      consultation_mode TEXT NOT NULL,
      meeting_or_office_note TEXT,
      status TEXT NOT NULL DEFAULT 'Requested',
      updated_at TEXT NOT NULL,
      FOREIGN KEY (request_id) REFERENCES Service_Requests(request_id) ON DELETE CASCADE,
      FOREIGN KEY (citizen_id) REFERENCES Users(user_id) ON DELETE CASCADE,
      FOREIGN KEY (provider_id) REFERENCES Service_Providers(provider_id) ON DELETE CASCADE,
      FOREIGN KEY (slot_id) REFERENCES Provider_Availability(slot_id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS Booking_Status_History (
      history_id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL,
      status TEXT NOT NULL,
      changed_by_role TEXT NOT NULL,
      note TEXT,
      changed_at TEXT NOT NULL,
      FOREIGN KEY (booking_id) REFERENCES Bookings(booking_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Reviews (
      review_id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL,
      citizen_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      rating INTEGER NOT NULL,
      comment TEXT,
      complaint_flag INTEGER NOT NULL DEFAULT 0,
      complaint_status TEXT NOT NULL DEFAULT 'None',
      created_at TEXT NOT NULL,
      FOREIGN KEY (booking_id) REFERENCES Bookings(booking_id) ON DELETE CASCADE,
      FOREIGN KEY (citizen_id) REFERENCES Users(user_id) ON DELETE CASCADE,
      FOREIGN KEY (provider_id) REFERENCES Service_Providers(provider_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Emergency_Resources (
      resource_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      state TEXT NOT NULL,
      district TEXT NOT NULL,
      helpline TEXT NOT NULL,
      website TEXT NOT NULL,
      address TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      availability TEXT NOT NULL,
      verified_source TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS Legal_Queries (
      query_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      question TEXT NOT NULL,
      input_language TEXT NOT NULL,
      answer_language TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES Users(user_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Legal_Responses (
      response_id TEXT PRIMARY KEY,
      query_id TEXT NOT NULL,
      generated_answer TEXT NOT NULL,
      sources TEXT NOT NULL,
      disclaimer TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (query_id) REFERENCES Legal_Queries(query_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Uploaded_Documents (
      document_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_type TEXT NOT NULL,
      storage_path TEXT NOT NULL,
      upload_date TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES Users(user_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Document_Analysis (
      analysis_id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL,
      extracted_text TEXT NOT NULL,
      summary TEXT NOT NULL,
      analysis_date TEXT NOT NULL,
      FOREIGN KEY (document_id) REFERENCES Uploaded_Documents(document_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Legal_Sources (
      source_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      law_name TEXT NOT NULL,
      section_number TEXT NOT NULL,
      source_url TEXT NOT NULL,
      source_type TEXT NOT NULL,
      last_verified TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS Feedback (
      feedback_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      query_id TEXT NOT NULL,
      rating INTEGER NOT NULL,
      comments TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES Users(user_id) ON DELETE CASCADE,
      FOREIGN KEY (query_id) REFERENCES Legal_Queries(query_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Research_Dataset (
      dataset_id TEXT PRIMARY KEY,
      dataset_name TEXT NOT NULL,
      source TEXT NOT NULL,
      record_count INTEGER NOT NULL,
      uploaded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS Model_Results (
      result_id TEXT PRIMARY KEY,
      dataset_id TEXT NOT NULL,
      model_name TEXT NOT NULL,
      model_role TEXT NOT NULL,
      accuracy REAL NOT NULL,
      precision REAL NOT NULL,
      recall REAL NOT NULL,
      f1_score REAL NOT NULL,
      experiment_date TEXT NOT NULL,
      FOREIGN KEY (dataset_id) REFERENCES Research_Dataset(dataset_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Model_Explanations (
      explanation_id TEXT PRIMARY KEY,
      result_id TEXT NOT NULL,
      feature_name TEXT NOT NULL,
      contribution REAL NOT NULL,
      explanation_text TEXT NOT NULL,
      FOREIGN KEY (result_id) REFERENCES Model_Results(result_id) ON DELETE CASCADE
    );
  `);

  // Safe schema upgrades when opening an existing prototype SQLite file
  ensureColumn(db, 'Users', 'role', `TEXT NOT NULL DEFAULT 'citizen'`);
  ensureColumn(db, 'Users', 'district', `TEXT`);
  ensureColumn(db, 'Users', 'state', `TEXT`);
  ensureColumn(db, 'Users', 'is_demo', `INTEGER NOT NULL DEFAULT 0`);
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique ON Users(LOWER(email));`);

  seedInitialData(db);
  dbInstance = db;
  return dbInstance;
}

function seedInitialData(db: DatabaseSync): void {
  // 1. Seed real Legal_Sources from authoritative LEGAL_CORPUS
  const upsertSource = db.prepare(`
    INSERT INTO Legal_Sources (source_id, title, law_name, section_number, source_url, source_type, last_verified)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(source_id) DO UPDATE SET
      title = excluded.title,
      law_name = excluded.law_name,
      section_number = excluded.section_number,
      source_url = excluded.source_url,
      source_type = excluded.source_type
  `);
  for (const src of LEGAL_CORPUS) {
    upsertSource.run(
      src.id,
      src.title,
      src.actName,
      src.sectionRef,
      src.officialUrl,
      src.sourceType,
      '2026-03-01'
    );
  }

  // 2. Seed strictly synthetic Demonstration Citizen Records (never real user PII)
  const userCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM Users').get() as { cnt: number };
  if (userCountRow.cnt === 0) {
    const insUser = db.prepare(
      'INSERT INTO Users (user_id, name, email, password_hash, role, preferred_language, district, state, is_demo, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    insUser.run('demo_user_01', 'Asha R. (Demo Citizen)', 'asha.demo@example.org', 'OAUTH_FEDERATED_NO_PLAINTEXT', 'citizen', 'kn', 'Bengaluru Urban', 'Karnataka', 1, '2026-11-12T09:15:00Z');
    insUser.run('demo_user_02', 'Lakshmi K. (Demo Citizen)', 'lakshmi.demo@example.org', 'OAUTH_FEDERATED_NO_PLAINTEXT', 'citizen', 'te', 'Hyderabad', 'Telangana', 1, '2026-11-18T14:30:00Z');
    insUser.run('demo_user_03', 'Meera S. (Demo Researcher)', 'meera.research@example.org', 'OAUTH_FEDERATED_NO_PLAINTEXT', 'citizen', 'hi', 'New Delhi', 'Delhi', 1, '2026-11-24T11:05:00Z');

    const insQuery = db.prepare(
      'INSERT INTO Legal_Queries (query_id, user_id, question, input_language, answer_language, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    );
    insQuery.run('demo_q_01', 'demo_user_01', 'What are my residence rights if my in-laws ask me to leave the shared house?', 'kn', 'kn', '2026-11-28T10:12:00Z');
    insQuery.run('demo_q_02', 'demo_user_02', 'How can a woman claim monthly maintenance if her husband refuses support?', 'te', 'en', '2026-11-29T16:40:00Z');
    insQuery.run('demo_q_03', 'demo_user_03', 'Am I eligible for free legal aid to challenge an unfair maintenance order?', 'hi', 'hi', '2026-12-01T09:05:00Z');

    const insResp = db.prepare(
      'INSERT INTO Legal_Responses (response_id, query_id, generated_answer, sources, disclaimer, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    );
    insResp.run(
      'demo_r_01',
      'demo_q_01',
      'Under Sections 17 & 19 of the PWDVA 2005, every woman in a domestic relationship has a right to reside in the shared household and apply for a Residence Order before a Magistrate.',
      '["pwdva_2005_sec12_17_20", "sc_satish_ahuja_shared_household"]',
      'Educational legal information only. Not formal legal advice. Emergency: 112 | Women: 181 | NALSA: 15100.',
      '2026-11-28T10:12:08Z'
    );
    insResp.run(
      'demo_r_02',
      'demo_q_02',
      'Section 125 CrPC (corresponding Section 144 BNSS 2023) allows wives, children, and parents unable to maintain themselves to petition a Magistrate for monthly and interim maintenance.',
      '["crpc_125_bnss_144_maintenance", "sc_rajnesh_v_neha_maintenance"]',
      'Educational legal information only. Not formal legal advice. Emergency: 112 | Women: 181 | NALSA: 15100.',
      '2026-11-29T16:40:10Z'
    );
    insResp.run(
      'demo_r_03',
      'demo_q_03',
      'Under Section 12(c) of the Legal Services Authorities Act 1987, every woman in India qualifies for free legal services through NALSA / DLSA regardless of income.',
      '["lsa_1987_sec12_nalsa_free_aid"]',
      'Educational legal information only. Not formal legal advice. Emergency: 112 | Women: 181 | NALSA: 15100.',
      '2026-12-01T09:05:09Z'
    );

    const insDoc = db.prepare(
      'INSERT INTO Uploaded_Documents (document_id, user_id, file_name, file_type, storage_path, upload_date) VALUES (?, ?, ?, ?, ?, ?)'
    );
    insDoc.run(
      'demo_doc_01',
      'demo_user_01',
      'sample_magistrate_notice_demo.pdf',
      'application/pdf',
      'private/demo_user_01/documents/sample_magistrate_notice_demo.pdf (Access-Controlled)',
      '2026-11-28T10:25:00Z'
    );
    insDoc.run(
      'demo_doc_02',
      'demo_user_02',
      'sample_maintenance_expenses_demo.xlsx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'private/demo_user_02/documents/sample_maintenance_expenses_demo.xlsx (Access-Controlled)',
      '2026-11-29T17:10:00Z'
    );

    const insAnalysis = db.prepare(
      'INSERT INTO Document_Analysis (analysis_id, document_id, extracted_text, summary, analysis_date) VALUES (?, ?, ?, ?, ?)'
    );
    insAnalysis.run(
      'demo_ana_01',
      'demo_doc_01',
      '[Demonstration OCR Extract] Notice for appearance before JMFC Bengaluru under PWDVA Section 12 application.',
      'Plain-language summary: Explains hearing appearance schedule and right to seek free DLSA representation (Helpline 15100). Allegations are framed strictly as unverified notice claims.',
      '2026-11-28T10:25:15Z'
    );
    insAnalysis.run(
      'demo_ana_02',
      'demo_doc_02',
      '[Demonstration Sheet Extract] Monthly Child School Fee | 4500 INR | Receipt attached for maintenance petition.',
      'Plain-language summary: Organizes household/child expense line items aligned with Rajnesh v. Neha financial disclosure requirements.',
      '2026-11-29T17:10:12Z'
    );
  }

  // Ensure seeded demonstration citizen accounts always retain is_demo = 1 after column migration
  db.prepare(
    `UPDATE Users SET is_demo = 1 WHERE user_id IN ('demo_user_01', 'demo_user_02', 'demo_user_03')`
  ).run();

  // 3. Seed Demonstration Legal Aid & Private Providers + Qualifications + Services + Availability + Bookings + Reviews
  const provCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM Service_Providers').get() as { cnt: number };
  if (provCountRow.cnt === 0) {
    const insUser = db.prepare(
      `INSERT OR IGNORE INTO Users (user_id, name, email, password_hash, role, preferred_language, district, state, is_demo, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insUser.run('demo_prov_u1', 'Adv. Kavitha Deshmukh (Demo Provider)', 'kavitha.dlsa.demo@example.org', 'DEMO_ACCOUNT_NO_PLAINTEXT', 'provider', 'kn', 'Bengaluru Urban', 'Karnataka', 1, '2026-11-01T08:00:00Z');
    insUser.run('demo_prov_u2', 'Adv. Padmavathi Reddy (Demo Provider)', 'padmavathi.tslsa.demo@example.org', 'DEMO_ACCOUNT_NO_PLAINTEXT', 'provider', 'te', 'Hyderabad', 'Telangana', 1, '2026-11-02T08:00:00Z');
    insUser.run('demo_prov_u3', 'Smt. Sunita Kulkarni (Demo Provider)', 'sunita.sakhi.demo@example.org', 'DEMO_ACCOUNT_NO_PLAINTEXT', 'provider', 'kn', 'Mysuru', 'Karnataka', 1, '2026-11-03T08:00:00Z');
    insUser.run('demo_prov_u4', 'Adv. Rohini Nair (Demo Provider)', 'rohini.adv.demo@example.org', 'DEMO_ACCOUNT_NO_PLAINTEXT', 'provider', 'en', 'Bengaluru Urban', 'Karnataka', 1, '2026-11-04T08:00:00Z');
    insUser.run('demo_prov_u5', 'Adv. Meenakshi Sharma (Demo Provider)', 'meenakshi.adv.demo@example.org', 'DEMO_ACCOUNT_NO_PLAINTEXT', 'provider', 'hi', 'New Delhi', 'Delhi', 1, '2026-11-05T08:00:00Z');
    insUser.run('demo_prov_u6', 'Adv. Deepika Verma (Demo Provider)', 'deepika.applicant.demo@example.org', 'DEMO_ACCOUNT_NO_PLAINTEXT', 'provider', 'hi', 'Pune', 'Maharashtra', 1, '2026-12-01T10:00:00Z');

    const insProv = db.prepare(`
      INSERT INTO Service_Providers
        (provider_id, user_id, full_name, provider_type, service_tier, district, state, languages, experience_years, consultation_modes, bio, verification_status, verification_notes, rating_avg, is_demo, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insProv.run(
      'prov_demo_01',
      'demo_prov_u1',
      'Adv. Kavitha Deshmukh (Demo Provider)',
      'Government Legal Aid (DLSA/NALSA)',
      'Free Government Aid',
      'Bengaluru Urban',
      'Karnataka',
      'English, Kannada, Hindi',
      11,
      'Phone, Video, In-Person Office',
      'Demonstration profile modeling a DLSA Bengaluru Legal Aid Panel Advocate supporting PWDVA residence orders, maintenance petitions, and Section 12(c) free representation.',
      'Verified',
      'Verified against Karnataka SLSA Demo Panel Register.',
      4.9,
      1,
      '2026-11-01T08:00:00Z'
    );
    insProv.run(
      'prov_demo_02',
      'demo_prov_u2',
      'Adv. Padmavathi Reddy (Demo Provider)',
      'Government Legal Aid (DLSA/NALSA)',
      'Free Government Aid',
      'Hyderabad',
      'Telangana',
      'Telugu, English, Hindi',
      9,
      'Phone, Video, Safe Neutral Venue',
      'Demonstration profile modeling a TSLSA / Bharosa-linked legal aid advocate handling dowry harassment safeguards, Stridhan recovery, and interim maintenance.',
      'Verified',
      'Verified against Telangana SLSA Demo Roster.',
      4.8,
      1,
      '2026-11-02T08:00:00Z'
    );
    insProv.run(
      'prov_demo_03',
      'demo_prov_u3',
      'Smt. Sunita Kulkarni (Demo Provider)',
      'Protection Officer / NGO Counselor',
      'Free NGO Support',
      'Mysuru',
      'Karnataka',
      'Kannada, English',
      8,
      'Phone, Safe Neutral Venue, In-Person Office',
      'Demonstration profile modeling a Domestic Incident Report (DIR) counselor and women’s shelter coordinator assisting with emergency safety planning and PWDVA filings.',
      'Verified',
      'Verified Sakhi Demo Protection Officer credential.',
      4.9,
      1,
      '2026-11-03T08:00:00Z'
    );
    insProv.run(
      'prov_demo_04',
      'demo_prov_u4',
      'Adv. Rohini Nair (Demo Provider)',
      'Private Advocate',
      'Private Paid',
      'Bengaluru Urban',
      'Karnataka',
      'English, Kannada',
      14,
      'Video, In-Person Office',
      'Demonstration profile modeling a private family law and High Court advocate focused on contested child custody, maintenance enforcement, and Section 482 CrPC petitions.',
      'Verified',
      'Bar Council Demo Certificate checked.',
      4.7,
      1,
      '2026-11-04T08:00:00Z'
    );
    insProv.run(
      'prov_demo_05',
      'demo_prov_u5',
      'Adv. Meenakshi Sharma (Demo Provider)',
      'Private Advocate',
      'Private Paid',
      'New Delhi',
      'Delhi',
      'Hindi, English',
      10,
      'Phone, Video, In-Person Office',
      'Demonstration profile modeling a private matrimonial and criminal counsel advising on dowry harassment, Zero FIR, and High Court quashing safeguards.',
      'Verified',
      'Bar Council of Delhi Demo Roll verified.',
      4.6,
      1,
      '2026-11-05T08:00:00Z'
    );
    insProv.run(
      'prov_demo_06',
      'demo_prov_u6',
      'Adv. Deepika Verma (Demo Provider)',
      'Private Advocate',
      'Private Paid',
      'Pune',
      'Maharashtra',
      'Hindi, English',
      6,
      'Video, Phone',
      'Demonstration pending-verification advocate awaiting Administrator credential approval.',
      'Pending',
      'Submitted Bar enrollment proof for Admin review.',
      0,
      1,
      '2026-12-01T10:00:00Z'
    );

    const insQual = db.prepare(`
      INSERT INTO Provider_Qualifications (qualification_id, provider_id, degree_or_bar_id, issuing_authority, enrollment_year, verified_by_admin)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insQual.run('qual_d1', 'prov_demo_01', 'LL.B. · KAR/DEMO/1428 (DLSA Panel)', 'Karnataka State Bar Council (Demo)', 2015, 1);
    insQual.run('qual_d2', 'prov_demo_02', 'LL.M. Family Law · TS/DEMO/2091', 'Telangana State Bar Council (Demo)', 2017, 1);
    insQual.run('qual_d3', 'prov_demo_03', 'MSW · PWDVA Protection Officer Cert.', 'Dept. of Women & Child Dev. (Demo)', 2018, 1);
    insQual.run('qual_d4', 'prov_demo_04', 'LL.M. Constitutional & Family · KAR/DEMO/0819', 'Karnataka State Bar Council (Demo)', 2012, 1);
    insQual.run('qual_d5', 'prov_demo_05', 'LL.B. · D/DEMO/3314/2016', 'Bar Council of Delhi (Demo)', 2016, 1);
    insQual.run('qual_d6', 'prov_demo_06', 'LL.B. · MAH/DEMO/4810/2020', 'Bar Council of Maharashtra & Goa (Demo)', 2020, 0);

    const insSvc = db.prepare(`
      INSERT INTO Provider_Services (service_id, provider_id, category, title, description, fee_inr, is_free_aid)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insSvc.run('svc_d1a', 'prov_demo_01', 'Domestic Violence', 'PWDVA Protection & Residence Order Aid', 'Prepare Section 12/17/19 petitions and seek interim Magistrate relief at zero cost.', 0, 1);
    insSvc.run('svc_d1b', 'prov_demo_01', 'Maintenance', 'Section 125 CrPC / BNSS 144 Maintenance', 'Draft monthly maintenance application and income disclosure affidavit.', 0, 1);
    insSvc.run('svc_d2a', 'prov_demo_02', 'Dowry Harassment', 'Stridhan Recovery & 498A/85 BNS Guidance', 'Support for criminal complaint drafting and dowry prohibition remedies.', 0, 1);
    insSvc.run('svc_d2b', 'prov_demo_02', 'Child Custody', 'Interim Child Custody & Visitation Support', 'Free legal aid consultation under Section 12(c) LSA Act.', 0, 1);
    insSvc.run('svc_d3a', 'prov_demo_03', 'Domestic Violence', 'Sakhi Crisis Safety Plan & DIR Filing', 'Confidential Domestic Incident Report filing and shelter linkage.', 0, 1);
    insSvc.run('svc_d3b', 'prov_demo_03', 'Residence Rights', 'Shared Household Protection Coordination', 'Assist in enforcing stay/residence rights locally.', 0, 1);
    insSvc.run('svc_d4a', 'prov_demo_04', 'Child Custody', 'Family Court Guardianship & Custody Strategy', 'Private paid legal strategy and petition drafting.', 1500, 0);
    insSvc.run('svc_d4b', 'prov_demo_04', 'FIR / Quashing Safeguards', 'High Court Sec 482 CrPC / 528 BNSS Review', 'Review FIR allegations, bail protection, and High Court quashing maintainability.', 2000, 0);
    insSvc.run('svc_d5a', 'prov_demo_05', 'Dowry Harassment', 'Matrimonial & Criminal Defense / Victim Counsel', 'Structured private consultation for dowry cruelty or counter-notice defense.', 1200, 0);
    insSvc.run('svc_d5b', 'prov_demo_05', 'Maintenance', 'Maintenance & Alimony Enforcement', 'Comprehensive financial discovery & representation.', 1200, 0);
    insSvc.run('svc_d6a', 'prov_demo_06', 'Maintenance', 'Initial Family Law Consultation', 'Private paid consultation pending Admin verification.', 1000, 0);

    const insSlot = db.prepare(`
      INSERT INTO Provider_Availability (slot_id, provider_id, day_label, time_window, consultation_mode, is_available)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insSlot.run('slot_d1_1', 'prov_demo_01', 'Mon - Fri', '10:30 AM - 01:00 PM', 'Phone', 1);
    insSlot.run('slot_d1_2', 'prov_demo_01', 'Tue & Thu', '03:00 PM - 05:00 PM', 'In-Person Office', 1);
    insSlot.run('slot_d2_1', 'prov_demo_02', 'Mon, Wed, Fri', '11:00 AM - 02:00 PM', 'Video', 1);
    insSlot.run('slot_d2_2', 'prov_demo_02', 'Saturday', '10:00 AM - 12:30 PM', 'Safe Neutral Venue', 1);
    insSlot.run('slot_d3_1', 'prov_demo_03', 'Daily (Mon - Sat)', '09:30 AM - 05:30 PM', 'Safe Neutral Venue', 1);
    insSlot.run('slot_d4_1', 'prov_demo_04', 'Mon - Fri', '04:00 PM - 07:00 PM', 'Video', 1);
    insSlot.run('slot_d4_2', 'prov_demo_04', 'Saturday', '11:00 AM - 02:00 PM', 'In-Person Office', 1);
    insSlot.run('slot_d5_1', 'prov_demo_05', 'Tue - Sat', '05:00 PM - 07:30 PM', 'Video', 1);

    const insReq = db.prepare(`
      INSERT INTO Service_Requests
        (request_id, citizen_id, provider_id, slot_id, legal_category, district, summary_note, consultation_mode, safe_contact_mode, safe_time_window, consent_location_sharing, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insReq.run(
      'req_demo_01',
      'demo_user_01',
      'prov_demo_01',
      'slot_d1_1',
      'Residence Rights',
      'Bengaluru Urban',
      'Need guidance on applying for a PWDVA Section 17/19 residence order without sharing home details publicly.',
      'Phone',
      'Masked Callback Window Only',
      '11:00 AM - 12:30 PM',
      0,
      'Completed',
      '2026-11-29T09:30:00Z'
    );
    insReq.run(
      'req_demo_02',
      'demo_user_02',
      'prov_demo_02',
      'slot_d2_1',
      'Maintenance',
      'Hyderabad',
      'Seeking free TSLSA panel advocate help to prepare maintenance petition and expense sheet.',
      'Video',
      'In-App Safe Note Only',
      '01:00 PM - 02:00 PM',
      0,
      'Scheduled',
      '2026-12-01T11:20:00Z'
    );

    const insBooking = db.prepare(`
      INSERT INTO Bookings
        (booking_id, request_id, citizen_id, provider_id, slot_id, appointment_time, consultation_mode, meeting_or_office_note, status, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insBooking.run(
      'book_demo_01',
      'req_demo_01',
      'demo_user_01',
      'prov_demo_01',
      'slot_d1_1',
      'Mon · 11:30 AM (Completed)',
      'Phone',
      'Masked DLSA Bengaluru callback completed.',
      'Completed',
      '2026-11-30T12:15:00Z'
    );
    insBooking.run(
      'book_demo_02',
      'req_demo_02',
      'demo_user_02',
      'prov_demo_02',
      'slot_d2_1',
      'Wed · 01:15 PM',
      'Video',
      'Free TSLSA Legal Aid video room confirmed via safe in-app schedule.',
      'Scheduled',
      '2026-12-02T09:00:00Z'
    );

    const insHist = db.prepare(`
      INSERT INTO Booking_Status_History (history_id, booking_id, status, changed_by_role, note, changed_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insHist.run('hist_d1_1', 'book_demo_01', 'Requested', 'citizen', 'Submitted safe phone request for Residence Rights.', '2026-11-29T09:30:00Z');
    insHist.run('hist_d1_2', 'book_demo_01', 'Accepted', 'provider', 'DLSA panel advocate accepted case under Sec. 12(c).', '2026-11-29T11:00:00Z');
    insHist.run('hist_d1_3', 'book_demo_01', 'Completed', 'provider', 'Shared PWDVA Section 19 petition checklist.', '2026-11-30T12:15:00Z');
    insHist.run('hist_d2_1', 'book_demo_02', 'Requested', 'citizen', 'Requested free legal aid maintenance review.', '2026-12-01T11:20:00Z');
    insHist.run('hist_d2_2', 'book_demo_02', 'Scheduled', 'provider', 'Confirmed safe Wednesday 01:15 PM slot.', '2026-12-02T09:00:00Z');

    const insRev = db.prepare(`
      INSERT INTO Reviews (review_id, booking_id, citizen_id, provider_id, rating, comment, complaint_flag, complaint_status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insRev.run(
      'rev_demo_01',
      'book_demo_01',
      'demo_user_01',
      'prov_demo_01',
      5,
      'Explained PWDVA residence rights clearly in Kannada without judgment.',
      0,
      'None',
      '2026-11-30T14:00:00Z'
    );
    insRev.run(
      'rev_demo_02',
      'book_demo_02',
      'demo_user_02',
      'prov_demo_04',
      2,
      '[Demo Admin Complaint Test] Fee breakdown should be shown upfront before scheduling.',
      1,
      'Open',
      '2026-12-02T10:30:00Z'
    );
  }

  // 4. Seed Verified Emergency & Legal Aid Map Resources (Genuine Official Public Centres + National Helplines)
  const resMapCount = db.prepare('SELECT COUNT(*) AS cnt FROM Emergency_Resources').get() as { cnt: number };
  if (resMapCount.cnt === 0) {
    const insEr = db.prepare(`
      INSERT INTO Emergency_Resources
        (resource_id, name, category, state, district, helpline, website, address, latitude, longitude, availability, verified_source)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insEr.run(
      'er_nalsa_hq',
      'National Legal Services Authority (NALSA)',
      'Legal Aid',
      'All India',
      'All Districts',
      '15100',
      'https://nalsa.gov.in/',
      'Jaisalmer House, 26 Man Singh Road, New Delhi',
      28.6096,
      77.2248,
      '24x7 Toll-Free Legal Aid Helpline',
      'NALSA Official Portal'
    );
    insEr.run(
      'er_women_181',
      'Women Helpline (All India 181)',
      'Crisis Helpline',
      'All India',
      'All Districts',
      '181',
      'https://wcd.nic.in/',
      'Integrated Sakhi One Stop Referral Network',
      28.6139,
      77.2090,
      '24x7 Toll-Free',
      'Ministry of Women & Child Development'
    );
    insEr.run(
      'er_kslsa_blr',
      'Karnataka SLSA & DLSA Bengaluru Urban (Nyaya Degula)',
      'Legal Aid',
      'Karnataka',
      'Bengaluru Urban',
      '15100 / 080-22111714',
      'https://kslsa.kar.nic.in/',
      'Nyaya Degula Building, H. Siddaiah Road, Bengaluru 560027',
      12.9616,
      77.5898,
      'Mon-Sat 10:00 AM - 5:30 PM',
      'Karnataka State Legal Services Authority'
    );
    insEr.run(
      'er_sakhi_blr',
      'Sakhi One Stop Centre — Bengaluru Urban',
      'One Stop Centre',
      'Karnataka',
      'Bengaluru Urban',
      '181',
      'https://wcd.karnataka.gov.in/',
      'Victoria Hospital / Women Support Wing, Kalasipalya, Bengaluru',
      12.9634,
      77.5738,
      '24x7 Crisis Shelter & DIR Filing',
      'Dept. of Women & Child Dev., Karnataka'
    );
    insEr.run(
      'er_dlsa_mys',
      'DLSA Mysuru — ADR & Legal Aid Centre',
      'Legal Aid',
      'Karnataka',
      'Mysuru',
      '15100 / 0821-2330130',
      'https://kslsa.kar.nic.in/',
      'ADR Building, Malalavadi Court Complex, Mysuru 570008',
      12.2979,
      76.6393,
      'Court Working Hours',
      'Karnataka SLSA'
    );
    insEr.run(
      'er_tslsa_hyd',
      'Telangana SLSA & Nyaya Seva Sadan (Hyderabad)',
      'Legal Aid',
      'Telangana',
      'Hyderabad',
      '15100 / 040-23446723',
      'https://tslsa.telangana.gov.in/',
      'City Civil Court Complex, Purani Haveli, Hyderabad 500002',
      17.3676,
      78.4813,
      'Mon-Sat 10:30 AM - 5:00 PM',
      'Telangana SLSA'
    );
    insEr.run(
      'er_bharosa_hyd',
      'Bharosa Support Centre — Hyderabad Women Safety Wing',
      'One Stop Centre',
      'Telangana',
      'Hyderabad',
      '181 / 040-27852355',
      'https://womensafetywing.telangana.gov.in/',
      'HACA Bhavan Road, Saifabad, Lakdikapul, Hyderabad',
      17.4036,
      78.4691,
      '24x7 Support & Counseling',
      'Telangana Police Women Safety Wing'
    );
    insEr.run(
      'er_apslsa_vij',
      'Andhra Pradesh SLSA — Nyaya Seva Sadan',
      'Legal Aid',
      'Andhra Pradesh',
      'Vijayawada',
      '15100 / 0863-2376181',
      'https://apslsa.ap.nic.in/',
      'High Court & Nyaya Seva Sadan Complex, Nelapadu / Vijayawada Region',
      16.5062,
      80.6480,
      'Mon-Sat Working Hours',
      'Andhra Pradesh SLSA'
    );
    insEr.run(
      'er_dslsa_del',
      'Delhi State Legal Services Authority (DSLSA)',
      'Legal Aid',
      'Delhi',
      'New Delhi',
      '1516 / 15100',
      'https://dslsa.org/',
      'Rouse Avenue Court Complex, Deen Dayal Upadhyay Marg, New Delhi',
      28.6328,
      77.2345,
      '24x7 Legal Aid Helpline 1516',
      'DSLSA Official Portal'
    );
    insEr.run(
      'er_mslsa_mum',
      'Maharashtra SLSA & DLSA Mumbai Family Court Aid',
      'Legal Aid',
      'Maharashtra',
      'Mumbai',
      '15100',
      'https://legalservices.maharashtra.gov.in/',
      'High Court / City Civil & Family Court Complex, Fort & Bandra Kurla, Mumbai',
      19.0668,
      72.8644,
      'Mon-Sat Working Hours',
      'Maharashtra SLSA'
    );
    insEr.run(
      'er_tnslsa_chn',
      'Tamil Nadu SLSA — High Court Campus',
      'Legal Aid',
      'Tamil Nadu',
      'Chennai',
      '15100 / 044-25342441',
      'https://www.tnlegalservices.tn.gov.in/',
      'North Fort Road, High Court Campus, Chennai 600104',
      13.0878,
      80.2869,
      'Mon-Fri 10:00 AM - 5:45 PM',
      'Tamil Nadu SLSA'
    );
  }

  // 5. Seed real Research_Dataset & real saved Model_Results if available on disk
  db.exec(`
    DELETE FROM Research_Dataset
    WHERE dataset_id = 'imljd_ka_hc_29_3'
      AND EXISTS (SELECT 1 FROM Research_Dataset WHERE dataset_id = 'ds_hc_29_3_parquet');
  `);
  const dsCount = db.prepare('SELECT COUNT(*) AS cnt FROM Research_Dataset').get() as { cnt: number };
  if (dsCount.cnt === 0) {
    const parquetExists = fs.existsSync(path.resolve(process.cwd(), 'data', 'imljd', 'hc_29_3.parquet'));
    if (parquetExists) {
      db.prepare(
        'INSERT INTO Research_Dataset (dataset_id, dataset_name, source, record_count, uploaded_at) VALUES (?, ?, ?, ?, ?)'
      ).run(
        'ds_hc_29_3_parquet',
        'hc_29_3.parquet',
        'IMLJD Karnataka High Court Section 482 CrPC (2018-2024)',
        2125,
        '2026-12-02T12:00:00Z'
      );
    }
  }

  const modelsDir = path.resolve(process.cwd(), 'data', 'imljd', 'saved_models');
  const resCount = db.prepare('SELECT COUNT(*) AS cnt FROM Model_Results').get() as { cnt: number };
  if (resCount.cnt === 0 && fs.existsSync(modelsDir)) {
    const files = fs
      .readdirSync(modelsDir)
      .filter((f) => /^imljd_pipeline_exp_\d+\.json$/.test(f))
      .sort()
      .reverse();
    if (files.length > 0) {
      try {
        const latest = JSON.parse(
          fs.readFileSync(path.join(modelsDir, files[0]), 'utf-8')
        ) as SerializedModelsBundle;
        syncBundleToSqlite(db, latest);
      } catch {
        // Ignore unreadable bundle
      }
    }
  }
}

function syncBundleToSqlite(
  db: DatabaseSync,
  bundle: SerializedModelsBundle,
  shapGlobal?: ShapFeatureImportance[],
  explainedPositiveClass?: string
): void {
  const dsId = `ds_${bundle.datasetName.replace(/[^a-zA-Z0-9_]/g, '_')}`;
  db.prepare(`
    INSERT INTO Research_Dataset (dataset_id, dataset_name, source, record_count, uploaded_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(dataset_id) DO UPDATE SET
      uploaded_at = excluded.uploaded_at
  `).run(
    dsId,
    bundle.datasetName,
    bundle.datasetVersion || 'IMLJD Karnataka High Court',
    2125,
    bundle.savedAt
  );

  const insertResult = db.prepare(`
    INSERT OR REPLACE INTO Model_Results
      (result_id, dataset_id, model_name, model_role, accuracy, precision, recall, f1_score, experiment_date)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let rfResultId = '';
  for (const m of bundle.evaluationMetrics || []) {
    const resId = `${bundle.experimentId}_${m.modelName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
    if (m.modelName === 'Explainable Random Forest') {
      rfResultId = resId;
    }
    insertResult.run(
      resId,
      dsId,
      m.modelName,
      m.modelRole,
      Number(m.accuracy.toFixed(4)),
      Number(m.precisionWeighted.toFixed(4)),
      Number(m.recallWeighted.toFixed(4)),
      Number(m.f1Weighted.toFixed(4)),
      bundle.savedAt
    );
  }

  if (rfResultId && shapGlobal && shapGlobal.length > 0) {
    const insertShap = db.prepare(`
      INSERT OR REPLACE INTO Model_Explanations
        (explanation_id, result_id, feature_name, contribution, explanation_text)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (let i = 0; i < Math.min(12, shapGlobal.length); i++) {
      const s = shapGlobal[i];
      const expId = `${rfResultId}_shap_${i}`;
      const directionNote =
        s.meanSignedShap >= 0
          ? `Positive average shift toward ${explainedPositiveClass || 'predicted relief'}`
          : `Negative average shift away from ${explainedPositiveClass || 'predicted relief'}`;
      insertShap.run(
        expId,
        rfResultId,
        s.feature,
        Number(s.meanAbsShap.toFixed(4)),
        `${directionNote} (mean signed SHAP: ${s.meanSignedShap >= 0 ? '+' : ''}${s.meanSignedShap.toFixed(4)}).`
      );
    }
  } else if (rfResultId) {
    const explCount = db.prepare('SELECT COUNT(*) AS cnt FROM Model_Explanations WHERE result_id = ?').get(rfResultId) as { cnt: number };
    if (explCount.cnt === 0 && bundle.preprocessingPipeline?.encodedFeatureNames?.length > 0) {
      const featCounts = new Array(bundle.preprocessingPipeline.encodedFeatureNames.length).fill(0);
      let totalSplits = 0;
      const walk = (node: SerializedModelsBundle['trainedModels']['explainableRandomForest']['trees'][number]) => {
        if (node.isLeaf || node.featureIdx === undefined) return;
        featCounts[node.featureIdx] = (featCounts[node.featureIdx] || 0) + 1;
        totalSplits++;
        if (node.left) walk(node.left);
        if (node.right) walk(node.right);
      };
      for (const tree of bundle.trainedModels?.explainableRandomForest?.trees || []) {
        walk(tree);
      }
      if (totalSplits > 0) {
        const ranked = bundle.preprocessingPipeline.encodedFeatureNames
          .map((feature, idx) => ({ feature, ratio: featCounts[idx] / totalSplits, splits: featCounts[idx] }))
          .filter((r) => r.splits > 0)
          .sort((a, b) => b.ratio - a.ratio)
          .slice(0, 10);
        const insertShap = db.prepare(`
          INSERT OR REPLACE INTO Model_Explanations
            (explanation_id, result_id, feature_name, contribution, explanation_text)
          VALUES (?, ?, ?, ?, ?)
        `);
        ranked.forEach((item, idx) => {
          insertShap.run(
            `${rfResultId}_split_${idx}`,
            rfResultId,
            item.feature,
            Number(item.ratio.toFixed(4)),
            `Appeared in ${item.splits} decision splits (${(item.ratio * 100).toFixed(1)}% of Random Forest ensemble partitions). Run Train in Research Lab for full held-out SHAP attribution values.`
          );
        });
      }
    }
  }
}

function ensureActorUserRow(
  db: DatabaseSync,
  actor?: { userId?: string; name?: string; email?: string; preferredLanguage?: string }
): string {
  const now = new Date().toISOString();
  if (actor?.userId) {
    const existing = db.prepare('SELECT user_id FROM Users WHERE user_id = ?').get(actor.userId) as
      | { user_id: string }
      | undefined;
    if (existing) return existing.user_id;

    const safeEmail = (actor.email || `${actor.userId}@session.local`).slice(0, 180);
    const safeName = (actor.name || 'Authenticated Citizen').slice(0, 120);
    const emailConflict = db
      .prepare('SELECT user_id FROM Users WHERE LOWER(email) = LOWER(?)')
      .get(safeEmail) as { user_id: string } | undefined;
    if (emailConflict) return emailConflict.user_id;

    db.prepare(
      `INSERT INTO Users (user_id, name, email, password_hash, role, preferred_language, is_demo, created_at)
       VALUES (?, ?, ?, 'OAUTH_FEDERATED', 'citizen', ?, 0, ?)`
    ).run(actor.userId, safeName, safeEmail, actor.preferredLanguage || 'en', now);
    return actor.userId;
  }

  const anonId = 'public_citizen_session';
  const existingAnon = db.prepare('SELECT user_id FROM Users WHERE user_id = ?').get(anonId) as
    | { user_id: string }
    | undefined;
  if (!existingAnon) {
    db.prepare(
      `INSERT OR IGNORE INTO Users (user_id, name, email, password_hash, role, preferred_language, is_demo, created_at)
       VALUES (?, 'Anonymous Citizen Portal Session', 'public.session@nyayasahaya.local', 'PUBLIC_NO_AUTH_SESSION', 'citizen', 'en', 0, ?)`
    ).run(anonId, now);
  }
  return anonId;
}

export function recordLegalQueryInSqlite(params: {
  actor?: { userId?: string; name?: string; email?: string; preferredLanguage?: string } | null;
  question: string;
  inputLang: string;
  answerLang: string;
  generatedAnswerSummary: string;
  sourceIds: string[];
  disclaimer: string;
}): { queryId: string; responseId: string } {
  const db = getPrototypeSqliteDb();
  const userId = ensureActorUserRow(db, params.actor || undefined);
  const suffix = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const queryId = `qry_${suffix}`;
  const responseId = `resp_${suffix}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO Legal_Queries (query_id, user_id, question, input_language, answer_language, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    queryId,
    userId,
    params.question.slice(0, 2000),
    params.inputLang.slice(0, 16),
    params.answerLang.slice(0, 16),
    now
  );

  db.prepare(
    `INSERT INTO Legal_Responses (response_id, query_id, generated_answer, sources, disclaimer, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    responseId,
    queryId,
    params.generatedAnswerSummary.slice(0, 4000),
    JSON.stringify(params.sourceIds.slice(0, 10)),
    params.disclaimer.slice(0, 600),
    now
  );

  return { queryId, responseId };
}

export function recordDocumentAnalysisInSqlite(params: {
  actor?: { userId?: string; name?: string; email?: string; preferredLanguage?: string } | null;
  fileName: string;
  mimeType: string;
  extractedTextExcerpt: string;
  summary: string;
}): { documentId: string; analysisId: string } {
  const db = getPrototypeSqliteDb();
  const userId = ensureActorUserRow(db, params.actor || undefined);
  const suffix = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const documentId = `doc_${suffix}`;
  const analysisId = `ana_${suffix}`;
  const now = new Date().toISOString();
  const cleanFileName = params.fileName.replace(/[^\w.\-() ]+/g, '_').slice(0, 180) || 'document';

  db.prepare(
    `INSERT INTO Uploaded_Documents (document_id, user_id, file_name, file_type, storage_path, upload_date)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    documentId,
    userId,
    cleanFileName,
    (params.mimeType || 'application/octet-stream').slice(0, 120),
    `access-controlled://${userId}/documents/${documentId} (Ephemeral Memory Buffer)`,
    now
  );

  db.prepare(
    `INSERT INTO Document_Analysis (analysis_id, document_id, extracted_text, summary, analysis_date)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    analysisId,
    documentId,
    params.extractedTextExcerpt.slice(0, 2500),
    params.summary.slice(0, 3500),
    now
  );

  return { documentId, analysisId };
}

export function recordMlExperimentInSqlite(
  result: ExperimentRunResult,
  bundle: SerializedModelsBundle
): void {
  const db = getPrototypeSqliteDb();
  const dsId = `ds_${result.datasetName.replace(/[^a-zA-Z0-9_]/g, '_')}`;
  db.prepare(`
    INSERT INTO Research_Dataset (dataset_id, dataset_name, source, record_count, uploaded_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(dataset_id) DO UPDATE SET
      record_count = excluded.record_count,
      uploaded_at = excluded.uploaded_at
  `).run(dsId, result.datasetName, result.datasetVersion, result.usedRecords, bundle.savedAt);

  syncBundleToSqlite(db, bundle, result.shapGlobalImportance, result.explainedPositiveClass);
}

export function getArchitectureOverviewPayload() {
  const db = getPrototypeSqliteDb();
  const versionRow = db.prepare('SELECT sqlite_version() AS version').get() as { version: string };

  const tableStats: Record<string, number> = {};
  for (const spec of PROTOTYPE_TABLE_SPECS) {
    try {
      const row = db.prepare(`SELECT COUNT(*) AS cnt FROM ${spec.tableName}`).get() as { cnt: number };
      tableStats[spec.tableName] = row.cnt;
    } catch {
      tableStats[spec.tableName] = 0;
    }
  }

  const parquetPath = path.resolve(process.cwd(), 'data', 'imljd', 'hc_29_3.parquet');
  const modelsDir = path.resolve(process.cwd(), 'data', 'imljd', 'saved_models');
  const imljdParquetExists = fs.existsSync(parquetPath);
  const imljdParquetSizeBytes = imljdParquetExists ? fs.statSync(parquetPath).size : 0;
  const sqliteFileSizeBytes = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0;

  let savedModelsCount = 0;
  let latestSavedModelFile: string | null = null;
  let latestSavedModelAt: string | null = null;
  if (fs.existsSync(modelsDir)) {
    const files = fs
      .readdirSync(modelsDir)
      .filter((f) => /^imljd_pipeline_exp_\d+\.json$/.test(f))
      .sort()
      .reverse();
    savedModelsCount = files.length;
    if (files.length > 0) {
      latestSavedModelFile = files[0];
      latestSavedModelAt = fs.statSync(path.join(modelsDir, files[0])).mtime.toISOString();
    }
  }

  const liveNonDemoQueriesRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM Legal_Queries q JOIN Users u ON q.user_id = u.user_id WHERE u.is_demo = 0`
    )
    .get() as { cnt: number };
  const liveNonDemoDocsRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM Uploaded_Documents d JOIN Users u ON d.user_id = u.user_id WHERE u.is_demo = 0`
    )
    .get() as { cnt: number };

  return {
    databaseEngine: `SQLite ${versionRow.version}`,
    databaseFileName: 'nyayasahaya_prototype.db',
    migrationTarget: 'PostgreSQL 16 (via SQLAlchemy backend_fastapi/database.py + migrations/)',
    cloudAuthAndPersistence: 'Salted scrypt Role Auth + Firebase Auth & Cloud Firestore (Isolated Private User Data)',
    tables: PROTOTYPE_TABLE_SPECS.map((spec) => ({
      ...spec,
      rowCount: tableStats[spec.tableName] ?? 0,
    })),
    sampleQueries: SAMPLE_SQL_QUERIES,
    dataProvenance: {
      imljdParquetExists,
      imljdParquetSizeBytes,
      savedModelsCount,
      latestSavedModelFile,
      latestSavedModelAt,
      sqliteFileSizeBytes,
      liveCitizenQueriesCount: liveNonDemoQueriesRow?.cnt ?? 0,
      liveUploadedDocumentsCount: liveNonDemoDocsRow?.cnt ?? 0,
      refreshedAt: new Date().toISOString(),
    },
  };
}

function maskEmailForPublicSql(rawEmail: unknown): unknown {
  if (typeof rawEmail !== 'string' || !rawEmail.includes('@')) return rawEmail;
  const lower = rawEmail.toLowerCase();
  if (lower.endsWith('@example.org') || lower.endsWith('@nyayasahaya.local') || lower.endsWith('.local')) {
    return rawEmail;
  }
  const [local, domain] = rawEmail.split('@');
  if (!local || !domain) return '[MASKED_EMAIL]';
  const visible = local.length <= 2 ? local[0] || '*' : `${local[0]}***${local[local.length - 1]}`;
  return `${visible}@${domain}`;
}

export function executeReadOnlySql(rawSql: string): {
  columns: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
} {
  const db = getPrototypeSqliteDb();
  const trimmed = rawSql.trim().replace(/;+\s*$/, '');
  if (!trimmed) {
    throw new Error('SQL query cannot be empty.');
  }
  if (trimmed.includes(';')) {
    throw new Error('Only a single SELECT statement is permitted per execution.');
  }
  if (!/^select\s+/i.test(trimmed)) {
    throw new Error('Only read-only SELECT queries are allowed in the prototype SQL explorer.');
  }
  if (/\b(insert|update|delete|drop|alter|create|replace|attach|detach|pragma|vacuum|reindex|admin_credentials)\b/i.test(trimmed)) {
    throw new Error('Mutating, schema-altering, or credential-table SQL keywords are blocked in read-only mode.');
  }

  const finalSql = /\blimit\s+\d+\s*$/i.test(trimmed) ? trimmed : `${trimmed} LIMIT 50`;
  const stmt = db.prepare(finalSql);
  const rawRows = stmt.all() as Record<string, unknown>[];

  const rows = rawRows.map((row) => {
    const safe: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      if (/password|hash|secret/i.test(k)) {
        safe[k] = '[REDACTED_HASH]';
      } else if (/^email$/i.test(k)) {
        safe[k] = maskEmailForPublicSql(v);
      } else {
        safe[k] = v;
      }
    }
    return safe;
  });

  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
  return {
    columns,
    rows,
    rowCount: rows.length,
  };
}
