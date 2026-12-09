import crypto from 'crypto';
import { Express, NextFunction, Request, Response } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import {
  getPrototypeSqliteDb,
  hashPasswordScrypt,
  verifyPasswordScrypt,
} from './sqlitePrototypeDb.ts';

if (!getApps().length && firebaseConfig?.projectId) {
  initializeApp({
    projectId: firebaseConfig.projectId,
  });
}

const firebaseAdminAuth = getAuth();

// In-memory runtime signing key fallback (never hardcoded in source or .env.example)
const SESSION_SECRET = process.env.AUTH_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const FIREBASE_ADMIN_EMAIL = 'gouthamivemula610@gmail.com';

export type PlatformRole = 'citizen' | 'provider' | 'admin';

export interface PlatformSessionUser {
  userId: string;
  email: string;
  name: string;
  role: PlatformRole;
  preferredLanguage: string;
  district?: string;
  state?: string;
  isDemo: boolean;
  providerId?: string;
  authSource: 'platform' | 'firebase';
}

export interface PlatformAuthedRequest extends Request {
  platformUser?: PlatformSessionUser;
}

const VALID_BOOKING_STATUSES = new Set([
  'Requested',
  'Accepted',
  'Scheduled',
  'Completed',
  'Cancelled',
  'Follow-up Required',
]);

function signToken(payload: PlatformSessionUser): string {
  const fullPayload = {
    ...payload,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyPlatformToken(token: string): PlatformSessionUser | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as PlatformSessionUser & {
      exp?: number;
    };
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function resolveBearerUser(req: Request): Promise<PlatformSessionUser | null> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token) return null;

  // 1. Check platform HMAC session token
  const localUser = verifyPlatformToken(token);
  if (localUser) return localUser;

  // 2. Fallback: verify Firebase ID token (for Google Sign-In Citizens & Verified Admin)
  try {
    const decoded = await firebaseAdminAuth.verifyIdToken(token);
    const db = getPrototypeSqliteDb();
    const email = (decoded.email || '').toLowerCase();
    const isAdminEmail = Boolean(decoded.email_verified && email === FIREBASE_ADMIN_EMAIL);

    const existing = db
      .prepare('SELECT user_id, name, email, role, preferred_language, district, state, is_demo FROM Users WHERE user_id = ? OR LOWER(email) = ?')
      .get(decoded.uid, email) as
      | {
          user_id: string;
          name: string;
          email: string;
          role: PlatformRole;
          preferred_language: string;
          district: string | null;
          state: string | null;
          is_demo: number;
        }
      | undefined;

    if (existing) {
      const prov = db
        .prepare('SELECT provider_id FROM Service_Providers WHERE user_id = ?')
        .get(existing.user_id) as { provider_id: string } | undefined;
      return {
        userId: existing.user_id,
        email: existing.email,
        name: existing.name,
        role: isAdminEmail ? 'admin' : existing.role,
        preferredLanguage: existing.preferred_language || 'en',
        district: existing.district || undefined,
        state: existing.state || undefined,
        isDemo: existing.is_demo === 1,
        providerId: prov?.provider_id,
        authSource: 'firebase',
      };
    }

    const now = new Date().toISOString();
    const name = (decoded.name || decoded.email?.split('@')[0] || 'Citizen User').slice(0, 120);
    const assignedRole: PlatformRole = isAdminEmail ? 'admin' : 'citizen';
    db.prepare(
      `INSERT INTO Users (user_id, name, email, password_hash, role, preferred_language, is_demo, created_at)
       VALUES (?, ?, ?, 'OAUTH_FEDERATED', ?, 'en', 0, ?)`
    ).run(decoded.uid, name, email || `${decoded.uid}@firebase.local`, assignedRole, now);

    return {
      userId: decoded.uid,
      email: email || `${decoded.uid}@firebase.local`,
      name,
      role: assignedRole,
      preferredLanguage: 'en',
      isDemo: false,
      authSource: 'firebase',
    };
  } catch {
    return null;
  }
}

function requireRole(...allowedRoles: PlatformRole[]) {
  return async (req: PlatformAuthedRequest, res: Response, next: NextFunction) => {
    const user = await resolveBearerUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
      return;
    }
    if (!allowedRoles.includes(user.role)) {
      res.status(403).json({
        error: `Access denied. This action requires ${allowedRoles.join(' or ')} authorization.`,
      });
      return;
    }
    req.platformUser = user;
    next();
  };
}

function sanitizeText(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLen);
}

function formatMaskedCitizenLabel(fullName: string): string {
  const cleaned = fullName.replace(/\(Demo.*\)/gi, '').trim();
  const first = cleaned.split(/\s+/)[0] || 'Citizen';
  return `${first} (Private Citizen)`;
}

function sha256TimingEqual(a: string, b: string): boolean {
  const da = crypto.createHash('sha256').update(a, 'utf8').digest();
  const db = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(da, db);
}

export function registerPlatformRoutes(app: Express): void {
  // =========================================================================
  // 1. AUTHENTICATION & DEMO ROLE SESSIONS (Salted scrypt + HMAC Bearer)
  // =========================================================================

  app.post('/api/auth/register', (req: Request, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const name = sanitizeText(req.body?.name, 100);
      const email = sanitizeText(req.body?.email, 180).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const requestedRole = sanitizeText(req.body?.role, 20, 'citizen');
      const preferredLanguage = ['en', 'te', 'hi', 'kn'].includes(req.body?.preferredLanguage)
        ? req.body.preferredLanguage
        : 'en';
      const district = sanitizeText(req.body?.district, 100, 'Bengaluru Urban');
      const state = sanitizeText(req.body?.state, 100, 'Karnataka');

      // Security gate: never allow self-registration as admin
      const role: PlatformRole = requestedRole === 'provider' ? 'provider' : 'citizen';

      if (!name || name.length < 2) {
        res.status(400).json({ error: 'Please enter a valid display name (at least 2 characters).' });
        return;
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters long.' });
        return;
      }

      const existing = db.prepare('SELECT user_id FROM Users WHERE LOWER(email) = ?').get(email) as
        | { user_id: string }
        | undefined;
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
        return;
      }

      const now = new Date().toISOString();
      const userId = `${role}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const passwordHash = hashPasswordScrypt(password);

      db.prepare(
        `INSERT INTO Users (user_id, name, email, password_hash, role, preferred_language, district, state, is_demo, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      ).run(userId, name, email, passwordHash, role, preferredLanguage, district, state, now);

      let providerId: string | undefined;
      if (role === 'provider') {
        providerId = `prov_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        const providerType = sanitizeText(req.body?.providerType, 80, 'Private Advocate');
        const serviceTier = providerType.toLowerCase().includes('government')
          ? 'Free Government Aid'
          : providerType.toLowerCase().includes('ngo') || providerType.toLowerCase().includes('protection')
          ? 'Free NGO Support'
          : 'Private Paid';
        const languages = sanitizeText(req.body?.languages, 160, 'English');
        const experienceYears = Math.max(0, Math.min(60, Number(req.body?.experienceYears) || 1));
        const consultationModes = sanitizeText(req.body?.consultationModes, 160, 'Phone, Video');
        const bio = sanitizeText(
          req.body?.bio,
          800,
          'Registered legal practitioner awaiting Administrator verification.'
        );
        const degreeOrBarId = sanitizeText(req.body?.degreeOrBarId, 160);
        const issuingAuthority = sanitizeText(req.body?.issuingAuthority, 160, 'State Bar Council');
        const enrollmentYear = Math.max(1960, Math.min(2026, Number(req.body?.enrollmentYear) || 2020));

        db.prepare(
          `INSERT INTO Service_Providers
            (provider_id, user_id, full_name, provider_type, service_tier, district, state, languages, experience_years, consultation_modes, bio, verification_status, verification_notes, rating_avg, is_demo, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 'Awaiting Admin credential review.', 0, 0, ?)`
        ).run(
          providerId,
          userId,
          name,
          providerType,
          serviceTier,
          district || 'Bengaluru Urban',
          state || 'Karnataka',
          languages,
          experienceYears,
          consultationModes,
          bio,
          now
        );

        if (degreeOrBarId) {
          db.prepare(
            `INSERT INTO Provider_Qualifications (qualification_id, provider_id, degree_or_bar_id, issuing_authority, enrollment_year, verified_by_admin)
             VALUES (?, ?, ?, ?, ?, 0)`
          ).run(`qual_${crypto.randomBytes(5).toString('hex')}`, providerId, degreeOrBarId, issuingAuthority, enrollmentYear);
        }

        const primaryCategory = sanitizeText(req.body?.primaryCategory, 80, 'Domestic Violence');
        const feeInr = serviceTier === 'Private Paid' ? Math.max(0, Number(req.body?.feeInr) || 1000) : 0;
        db.prepare(
          `INSERT INTO Provider_Services (service_id, provider_id, category, title, description, fee_inr, is_free_aid)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `svc_${crypto.randomBytes(5).toString('hex')}`,
          providerId,
          primaryCategory,
          `${primaryCategory} Consultation`,
          bio.slice(0, 200),
          feeInr,
          feeInr === 0 ? 1 : 0
        );
      }

      const sessionUser: PlatformSessionUser = {
        userId,
        email,
        name,
        role,
        preferredLanguage,
        district,
        state,
        isDemo: false,
        providerId,
        authSource: 'platform',
      };
      const token = signToken(sessionUser);
      res.status(201).json({ token, user: sessionUser });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
    }
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const email = sanitizeText(req.body?.email, 180).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!email || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const row = db
        .prepare(
          `SELECT user_id, name, email, password_hash, role, preferred_language, district, state, is_demo
           FROM Users WHERE LOWER(email) = ?`
        )
        .get(email) as
        | {
            user_id: string;
            name: string;
            email: string;
            password_hash: string;
            role: PlatformRole;
            preferred_language: string;
            district: string | null;
            state: string | null;
            is_demo: number;
          }
        | undefined;

      if (!row || !verifyPasswordScrypt(password, row.password_hash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const prov = db
        .prepare('SELECT provider_id FROM Service_Providers WHERE user_id = ?')
        .get(row.user_id) as { provider_id: string } | undefined;

      const sessionUser: PlatformSessionUser = {
        userId: row.user_id,
        email: row.email,
        name: row.name,
        role: row.role,
        preferredLanguage: row.preferred_language || 'en',
        district: row.district || undefined,
        state: row.state || undefined,
        isDemo: row.is_demo === 1,
        providerId: prov?.provider_id,
        authSource: 'platform',
      };
      const token = signToken(sessionUser);
      res.json({ token, user: sessionUser });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Sign-in failed.' });
    }
  });

  // Strictly scoped demonstration session switcher for prototype Citizen & Provider evaluation ONLY
  app.post('/api/auth/demo-session', (req: Request, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const demoUserId = sanitizeText(req.body?.userId, 100);
      if (!demoUserId) {
        res.status(400).json({ error: 'Select a demonstration profile to preview.' });
        return;
      }
      const row = db
        .prepare(
          `SELECT user_id, name, email, role, preferred_language, district, state, is_demo
           FROM Users WHERE user_id = ? AND is_demo = 1 AND role IN ('citizen', 'provider')`
        )
        .get(demoUserId) as
        | {
            user_id: string;
            name: string;
            email: string;
            role: PlatformRole;
            preferred_language: string;
            district: string | null;
            state: string | null;
            is_demo: number;
          }
        | undefined;

      if (!row) {
        res.status(403).json({ error: 'Requested demonstration profile is unavailable or not permitted.' });
        return;
      }

      const prov = db
        .prepare('SELECT provider_id FROM Service_Providers WHERE user_id = ?')
        .get(row.user_id) as { provider_id: string } | undefined;

      const sessionUser: PlatformSessionUser = {
        userId: row.user_id,
        email: row.email,
        name: row.name,
        role: row.role,
        preferredLanguage: row.preferred_language || 'en',
        district: row.district || undefined,
        state: row.state || undefined,
        isDemo: true,
        providerId: prov?.provider_id,
        authSource: 'platform',
      };
      const token = signToken(sessionUser);
      res.json({ token, user: sessionUser });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to start demo session.' });
    }
  });

  app.get('/api/auth/demo-accounts', (_req: Request, res: Response) => {
    const db = getPrototypeSqliteDb();
    const accounts = db
      .prepare(
        `SELECT u.user_id, u.name, u.role, u.preferred_language, u.district, u.state, p.provider_id, p.service_tier, p.verification_status
         FROM Users u
         LEFT JOIN Service_Providers p ON u.user_id = p.user_id
         WHERE u.is_demo = 1 AND u.role IN ('citizen', 'provider')
         ORDER BY u.role, u.user_id`
      )
      .all();
    res.json({ accounts });
  });

  app.get('/api/auth/me', async (req: Request, res: Response) => {
    const user = await resolveBearerUser(req);
    if (!user) {
      res.status(401).json({ error: 'Not authenticated.' });
      return;
    }
    res.json({ user });
  });

  // =========================================================================
  // 2. ADMIN AUTHENTICATION (Firebase Admin OR Env Passcode OR First-Run Claim)
  // =========================================================================

  app.get('/api/admin/status', (_req: Request, res: Response) => {
    const db = getPrototypeSqliteDb();
    const envPass = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPass) {
      res.json({ isConfigured: true, mode: 'env_passcode' });
      return;
    }
    const row = db.prepare('SELECT COUNT(*) AS cnt FROM Admin_Credentials').get() as { cnt: number };
    res.json({
      isConfigured: row.cnt > 0,
      mode: row.cnt > 0 ? 'claimed_account' : 'unclaimed_setup_required',
    });
  });

  app.post('/api/admin/claim-setup', (req: Request, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const envPass = (process.env.ADMIN_PASSCODE || '').trim();
      if (envPass) {
        res.status(403).json({ error: 'Admin access is already configured via server environment.' });
        return;
      }
      const existing = db.prepare('SELECT COUNT(*) AS cnt FROM Admin_Credentials').get() as { cnt: number };
      if (existing.cnt > 0) {
        res.status(409).json({ error: 'Administrator credentials have already been claimed. Please sign in.' });
        return;
      }

      const email = sanitizeText(req.body?.email, 180, 'admin@nyayasahaya.local').toLowerCase();
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
      if (passcode.length < 8) {
        res.status(400).json({ error: 'Administrator passcode must be at least 8 characters.' });
        return;
      }

      const hash = hashPasswordScrypt(passcode);
      const now = new Date().toISOString();
      const adminId = `admin_${crypto.randomBytes(4).toString('hex')}`;
      db.prepare('INSERT INTO Admin_Credentials (admin_id, email, password_hash, claimed_at) VALUES (?, ?, ?, ?)').run(
        adminId,
        email,
        hash,
        now
      );

      const sessionUser: PlatformSessionUser = {
        userId: adminId,
        email,
        name: 'Platform Administrator',
        role: 'admin',
        preferredLanguage: 'en',
        isDemo: false,
        authSource: 'platform',
      };
      res.status(201).json({ token: signToken(sessionUser), user: sessionUser });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Admin setup failed.' });
    }
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    try {
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
      if (!passcode) {
        res.status(400).json({ error: 'Administrator passcode is required.' });
        return;
      }

      const envPass = (process.env.ADMIN_PASSCODE || '').trim();
      if (envPass) {
        if (!sha256TimingEqual(passcode, envPass)) {
          res.status(401).json({ error: 'Invalid administrator passcode.' });
          return;
        }
        const sessionUser: PlatformSessionUser = {
          userId: 'admin_env',
          email: 'admin@nyayasahaya.org',
          name: 'Platform Administrator',
          role: 'admin',
          preferredLanguage: 'en',
          isDemo: false,
          authSource: 'platform',
        };
        res.json({ token: signToken(sessionUser), user: sessionUser });
        return;
      }

      const db = getPrototypeSqliteDb();
      const adminRow = db.prepare('SELECT admin_id, email, password_hash FROM Admin_Credentials LIMIT 1').get() as
        | { admin_id: string; email: string; password_hash: string }
        | undefined;
      if (!adminRow) {
        res.status(400).json({ error: 'No administrator account has been claimed yet.' });
        return;
      }
      if (!verifyPasswordScrypt(passcode, adminRow.password_hash)) {
        res.status(401).json({ error: 'Invalid administrator passcode.' });
        return;
      }

      const sessionUser: PlatformSessionUser = {
        userId: adminRow.admin_id,
        email: adminRow.email,
        name: 'Platform Administrator',
        role: 'admin',
        preferredLanguage: 'en',
        isDemo: false,
        authSource: 'platform',
      };
      res.json({ token: signToken(sessionUser), user: sessionUser });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Admin sign-in failed.' });
    }
  });

  // =========================================================================
  // 3. PUBLIC MARKETPLACE DISCOVERY & EMERGENCY RESOURCES MAP DATA
  // =========================================================================

  app.get('/api/marketplace/providers', (req: Request, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const district = sanitizeText(req.query.district, 100).toLowerCase();
      const category = sanitizeText(req.query.category, 100).toLowerCase();
      const mode = sanitizeText(req.query.mode, 80).toLowerCase();
      const tier = sanitizeText(req.query.tier, 80).toLowerCase(); // 'free' | 'paid'
      const availableOnly = req.query.availableOnly === 'true';
      const search = sanitizeText(req.query.search, 120).toLowerCase();

      const providers = db
        .prepare(
          `SELECT * FROM Service_Providers
           WHERE verification_status = 'Verified'
           ORDER BY CASE WHEN service_tier LIKE 'Free%' THEN 0 ELSE 1 END, rating_avg DESC, experience_years DESC`
        )
        .all() as Array<Record<string, unknown>>;

      const quals = db.prepare('SELECT * FROM Provider_Qualifications').all() as Array<Record<string, unknown>>;
      const svcs = db.prepare('SELECT * FROM Provider_Services').all() as Array<Record<string, unknown>>;
      const slots = db.prepare('SELECT * FROM Provider_Availability').all() as Array<Record<string, unknown>>;

      const enriched = providers
        .map((p) => {
          const pid = String(p.provider_id);
          const pQuals = quals.filter((q) => q.provider_id === pid);
          const pSvcs = svcs.filter((s) => s.provider_id === pid);
          const pSlots = slots.filter((sl) => sl.provider_id === pid);
          return {
            providerId: pid,
            fullName: String(p.full_name),
            providerType: String(p.provider_type),
            serviceTier: String(p.service_tier),
            isFreeAid: String(p.service_tier).toLowerCase().includes('free'),
            district: String(p.district),
            state: String(p.state),
            languages: String(p.languages),
            experienceYears: Number(p.experience_years),
            consultationModes: String(p.consultation_modes),
            bio: String(p.bio),
            verificationStatus: String(p.verification_status),
            ratingAvg: Number(p.rating_avg || 0),
            isDemo: Number(p.is_demo) === 1,
            qualifications: pQuals.map((q) => ({
              qualificationId: String(q.qualification_id),
              degreeOrBarId: String(q.degree_or_bar_id),
              issuingAuthority: String(q.issuing_authority),
              enrollmentYear: Number(q.enrollment_year),
              verifiedByAdmin: Number(q.verified_by_admin) === 1,
            })),
            services: pSvcs.map((s) => ({
              serviceId: String(s.service_id),
              category: String(s.category),
              title: String(s.title),
              description: String(s.description),
              feeInr: Number(s.fee_inr),
              isFreeAid: Number(s.is_free_aid) === 1,
            })),
            slots: pSlots.map((sl) => ({
              slotId: String(sl.slot_id),
              dayLabel: String(sl.day_label),
              timeWindow: String(sl.time_window),
              consultationMode: String(sl.consultation_mode),
              isAvailable: Number(sl.is_available) === 1,
            })),
          };
        })
        .filter((item) => {
          if (district && district !== 'all' && !item.district.toLowerCase().includes(district) && !item.state.toLowerCase().includes(district)) {
            return false;
          }
          if (category && category !== 'all') {
            const hasCat = item.services.some((s) => s.category.toLowerCase().includes(category));
            if (!hasCat) return false;
          }
          if (mode && mode !== 'all' && !item.consultationModes.toLowerCase().includes(mode)) {
            return false;
          }
          if (tier === 'free' && !item.isFreeAid) return false;
          if (tier === 'paid' && item.isFreeAid) return false;
          if (availableOnly && !item.slots.some((s) => s.isAvailable)) return false;
          if (search) {
            const hay = `${item.fullName} ${item.providerType} ${item.district} ${item.state} ${item.languages} ${item.bio} ${item.services.map((s) => `${s.category} ${s.title}`).join(' ')}`.toLowerCase();
            if (!hay.includes(search)) return false;
          }
          return true;
        });

      res.json({ providers: enriched });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load marketplace providers.' });
    }
  });

  app.get('/api/emergency-resources', (req: Request, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const state = sanitizeText(req.query.state, 80).toLowerCase();
      const district = sanitizeText(req.query.district, 80).toLowerCase();
      const category = sanitizeText(req.query.category, 80).toLowerCase();

      const rows = db.prepare('SELECT * FROM Emergency_Resources ORDER BY state, name').all() as Array<
        Record<string, unknown>
      >;
      const filtered = rows
        .map((r) => ({
          resourceId: String(r.resource_id),
          name: String(r.name),
          category: String(r.category),
          state: String(r.state),
          district: String(r.district),
          helpline: String(r.helpline),
          website: String(r.website),
          address: String(r.address),
          latitude: typeof r.latitude === 'number' ? r.latitude : null,
          longitude: typeof r.longitude === 'number' ? r.longitude : null,
          availability: String(r.availability),
          verifiedSource: String(r.verified_source),
        }))
        .filter((r) => {
          const okState = !state || state === 'all' || r.state.toLowerCase() === 'all india' || r.state.toLowerCase().includes(state);
          const okDist = !district || district === 'all' || r.district.toLowerCase().includes(district) || r.district.toLowerCase().includes('all');
          const okCat = !category || category === 'all' || r.category.toLowerCase().includes(category);
          return okState && okDist && okCat;
        });

      res.json({ resources: filtered });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load map resources.' });
    }
  });

  // =========================================================================
  // 4. CITIZEN BOOKING WORKFLOW (Requested -> Accepted/Scheduled/Completed...)
  // =========================================================================

  app.post('/api/citizen/requests', requireRole('citizen', 'admin'), (req: PlatformAuthedRequest, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const citizen = req.platformUser!;
      const providerId = sanitizeText(req.body?.providerId, 128);
      const slotId = sanitizeText(req.body?.slotId, 128) || null;
      const legalCategory = sanitizeText(req.body?.legalCategory, 80, 'Domestic Violence');
      const district = sanitizeText(req.body?.district, 100, citizen.district || 'Bengaluru Urban');
      const summaryNote = sanitizeText(req.body?.summaryNote, 1200);
      const consultationMode = sanitizeText(req.body?.consultationMode, 60, 'Phone');
      const safeContactMode = sanitizeText(req.body?.safeContactMode, 80, 'In-App Safe Note Only');
      const safeTimeWindow = sanitizeText(req.body?.safeTimeWindow, 80, '11:00 AM - 01:00 PM');
      const consentLocationSharing = req.body?.consentLocationSharing === true ? 1 : 0;

      if (!providerId || !summaryNote) {
        res.status(400).json({ error: 'Select a provider and briefly describe how they can help.' });
        return;
      }

      const provider = db
        .prepare(`SELECT provider_id, full_name, verification_status FROM Service_Providers WHERE provider_id = ?`)
        .get(providerId) as { provider_id: string; full_name: string; verification_status: string } | undefined;
      if (!provider || provider.verification_status !== 'Verified') {
        res.status(400).json({ error: 'Selected provider is unavailable or not yet verified.' });
        return;
      }

      let appointmentTime = safeTimeWindow;
      if (slotId) {
        const slotRow = db
          .prepare('SELECT slot_id, day_label, time_window, consultation_mode FROM Provider_Availability WHERE slot_id = ? AND provider_id = ?')
          .get(slotId, providerId) as
          | { slot_id: string; day_label: string; time_window: string; consultation_mode: string }
          | undefined;
        if (slotRow) {
          appointmentTime = `${slotRow.day_label} · ${slotRow.time_window}`;
        }
      }

      const now = new Date().toISOString();
      const requestId = `req_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const bookingId = `book_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const historyId = `hist_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

      db.prepare(
        `INSERT INTO Service_Requests
          (request_id, citizen_id, provider_id, slot_id, legal_category, district, summary_note, consultation_mode, safe_contact_mode, safe_time_window, consent_location_sharing, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Requested', ?)`
      ).run(
        requestId,
        citizen.userId,
        providerId,
        slotId,
        legalCategory,
        district,
        summaryNote,
        consultationMode,
        safeContactMode,
        safeTimeWindow,
        consentLocationSharing,
        now
      );

      db.prepare(
        `INSERT INTO Bookings
          (booking_id, request_id, citizen_id, provider_id, slot_id, appointment_time, consultation_mode, meeting_or_office_note, status, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Requested', ?)`
      ).run(
        bookingId,
        requestId,
        citizen.userId,
        providerId,
        slotId,
        appointmentTime,
        consultationMode,
        `Requested via ${safeContactMode}. Live coordinates remain private.`,
        now
      );

      db.prepare(
        `INSERT INTO Booking_Status_History (history_id, booking_id, status, changed_by_role, note, changed_at)
         VALUES (?, ?, 'Requested', 'citizen', ?, ?)`
      ).run(
        historyId,
        bookingId,
        `Citizen requested ${legalCategory} (${consultationMode}); preferred safe contact: ${safeContactMode}.`,
        now
      );

      res.status(201).json({ requestId, bookingId, status: 'Requested' });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to submit booking request.' });
    }
  });

  app.get('/api/citizen/bookings', requireRole('citizen', 'admin'), (req: PlatformAuthedRequest, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const citizen = req.platformUser!;
      const rows = db
        .prepare(
          `SELECT b.booking_id, b.request_id, b.provider_id, b.appointment_time, b.consultation_mode, b.meeting_or_office_note, b.status, b.updated_at,
                  r.legal_category, r.district, r.summary_note, r.safe_contact_mode, r.safe_time_window, r.consent_location_sharing, r.created_at,
                  p.full_name AS provider_name, p.provider_type, p.service_tier, p.district AS provider_district
           FROM Bookings b
           JOIN Service_Requests r ON b.request_id = r.request_id
           JOIN Service_Providers p ON b.provider_id = p.provider_id
           WHERE b.citizen_id = ?
           ORDER BY b.updated_at DESC`
        )
        .all(citizen.userId) as Array<Record<string, unknown>>;

      const historyStmt = db.prepare(
        'SELECT history_id, status, changed_by_role, note, changed_at FROM Booking_Status_History WHERE booking_id = ? ORDER BY changed_at ASC'
      );
      const revStmt = db.prepare('SELECT review_id, rating, comment, complaint_flag, complaint_status, created_at FROM Reviews WHERE booking_id = ? LIMIT 1');

      const bookings = rows.map((row) => {
        const bookingId = String(row.booking_id);
        return {
          bookingId,
          requestId: String(row.request_id),
          providerId: String(row.provider_id),
          providerName: String(row.provider_name),
          providerType: String(row.provider_type),
          serviceTier: String(row.service_tier),
          providerDistrict: String(row.provider_district),
          legalCategory: String(row.legal_category),
          district: String(row.district),
          summaryNote: String(row.summary_note),
          consultationMode: String(row.consultation_mode),
          appointmentTime: String(row.appointment_time),
          meetingOrOfficeNote: row.meeting_or_office_note ? String(row.meeting_or_office_note) : '',
          safeContactMode: String(row.safe_contact_mode),
          safeTimeWindow: String(row.safe_time_window),
          consentLocationSharing: Number(row.consent_location_sharing) === 1,
          status: String(row.status),
          createdAt: String(row.created_at),
          updatedAt: String(row.updated_at),
          statusHistory: historyStmt.all(bookingId),
          review: revStmt.get(bookingId) || null,
        };
      });

      res.json({ bookings });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch bookings.' });
    }
  });

  app.patch('/api/citizen/bookings/:bookingId/cancel', requireRole('citizen', 'admin'), (req: PlatformAuthedRequest, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const citizen = req.platformUser!;
      const bookingId = sanitizeText(req.params.bookingId, 128);
      const reason = sanitizeText(req.body?.reason, 300, 'Cancelled by citizen.');

      const booking = db
        .prepare('SELECT booking_id, request_id, citizen_id, status FROM Bookings WHERE booking_id = ?')
        .get(bookingId) as { booking_id: string; request_id: string; citizen_id: string; status: string } | undefined;

      if (!booking || (booking.citizen_id !== citizen.userId && citizen.role !== 'admin')) {
        res.status(404).json({ error: 'Booking not found.' });
        return;
      }
      if (booking.status === 'Completed' || booking.status === 'Cancelled') {
        res.status(400).json({ error: `Cannot cancel a booking already marked ${booking.status}.` });
        return;
      }

      const now = new Date().toISOString();
      db.prepare(`UPDATE Bookings SET status = 'Cancelled', updated_at = ? WHERE booking_id = ?`).run(now, bookingId);
      db.prepare(`UPDATE Service_Requests SET status = 'Cancelled' WHERE request_id = ?`).run(booking.request_id);
      db.prepare(
        `INSERT INTO Booking_Status_History (history_id, booking_id, status, changed_by_role, note, changed_at)
         VALUES (?, ?, 'Cancelled', 'citizen', ?, ?)`
      ).run(`hist_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, bookingId, reason, now);

      res.json({ bookingId, status: 'Cancelled' });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to cancel booking.' });
    }
  });

  app.post('/api/citizen/bookings/:bookingId/review', requireRole('citizen', 'admin'), (req: PlatformAuthedRequest, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const citizen = req.platformUser!;
      const bookingId = sanitizeText(req.params.bookingId, 128);
      const rating = Math.max(1, Math.min(5, Math.round(Number(req.body?.rating) || 5)));
      const comment = sanitizeText(req.body?.comment, 800);
      const complaintFlag = req.body?.complaintFlag === true ? 1 : 0;

      const booking = db
        .prepare('SELECT booking_id, citizen_id, provider_id, status FROM Bookings WHERE booking_id = ?')
        .get(bookingId) as { booking_id: string; citizen_id: string; provider_id: string; status: string } | undefined;

      if (!booking || (booking.citizen_id !== citizen.userId && citizen.role !== 'admin')) {
        res.status(404).json({ error: 'Booking not found.' });
        return;
      }

      const existing = db.prepare('SELECT review_id FROM Reviews WHERE booking_id = ?').get(bookingId) as
        | { review_id: string }
        | undefined;
      if (existing) {
        res.status(409).json({ error: 'Feedback has already been submitted for this consultation.' });
        return;
      }

      const now = new Date().toISOString();
      const reviewId = `rev_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const complaintStatus = complaintFlag === 1 ? 'Open' : 'None';

      db.prepare(
        `INSERT INTO Reviews (review_id, booking_id, citizen_id, provider_id, rating, comment, complaint_flag, complaint_status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(reviewId, bookingId, citizen.userId, booking.provider_id, rating, comment, complaintFlag, complaintStatus, now);

      const avgRow = db
        .prepare('SELECT ROUND(AVG(rating), 2) AS avg_rating FROM Reviews WHERE provider_id = ?')
        .get(booking.provider_id) as { avg_rating: number | null };
      if (avgRow?.avg_rating !== null) {
        db.prepare('UPDATE Service_Providers SET rating_avg = ? WHERE provider_id = ?').run(
          avgRow.avg_rating,
          booking.provider_id
        );
      }

      res.status(201).json({ reviewId, rating, complaintFlag: complaintFlag === 1, complaintStatus });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to save review.' });
    }
  });

  // =========================================================================
  // 5. PROVIDER DASHBOARD APIs (Strictly Isolated Citizen Privacy)
  // =========================================================================

  app.get('/api/provider/me', requireRole('provider'), (req: PlatformAuthedRequest, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const u = req.platformUser!;
      const provider = db.prepare('SELECT * FROM Service_Providers WHERE user_id = ?').get(u.userId) as
        | Record<string, unknown>
        | undefined;
      if (!provider) {
        res.status(404).json({ error: 'Provider profile not found for this account.' });
        return;
      }
      const pid = String(provider.provider_id);
      const qualifications = db.prepare('SELECT * FROM Provider_Qualifications WHERE provider_id = ?').all(pid);
      const services = db.prepare('SELECT * FROM Provider_Services WHERE provider_id = ?').all(pid);
      const slots = db.prepare('SELECT * FROM Provider_Availability WHERE provider_id = ? ORDER BY slot_id DESC').all(pid);
      const reviews = db
        .prepare(
          `SELECT r.review_id, r.rating, r.comment, r.complaint_flag, r.complaint_status, r.created_at, b.appointment_time
           FROM Reviews r JOIN Bookings b ON r.booking_id = b.booking_id
           WHERE r.provider_id = ? ORDER BY r.created_at DESC`
        )
        .all(pid);

      res.json({
        provider: {
          providerId: pid,
          userId: u.userId,
          fullName: String(provider.full_name),
          providerType: String(provider.provider_type),
          serviceTier: String(provider.service_tier),
          district: String(provider.district),
          state: String(provider.state),
          languages: String(provider.languages),
          experienceYears: Number(provider.experience_years),
          consultationModes: String(provider.consultation_modes),
          bio: String(provider.bio),
          verificationStatus: String(provider.verification_status),
          verificationNotes: provider.verification_notes ? String(provider.verification_notes) : '',
          ratingAvg: Number(provider.rating_avg || 0),
          isDemo: Number(provider.is_demo) === 1,
        },
        qualifications,
        services,
        slots,
        reviews,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load provider profile.' });
    }
  });

  app.put('/api/provider/profile', requireRole('provider'), (req: PlatformAuthedRequest, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const u = req.platformUser!;
      const provider = db.prepare('SELECT provider_id FROM Service_Providers WHERE user_id = ?').get(u.userId) as
        | { provider_id: string }
        | undefined;
      if (!provider) {
        res.status(404).json({ error: 'Provider profile not found.' });
        return;
      }

      const district = sanitizeText(req.body?.district, 100);
      const state = sanitizeText(req.body?.state, 100);
      const languages = sanitizeText(req.body?.languages, 160);
      const experienceYears = Math.max(0, Math.min(60, Number(req.body?.experienceYears) || 1));
      const consultationModes = sanitizeText(req.body?.consultationModes, 180);
      const bio = sanitizeText(req.body?.bio, 1000);

      db.prepare(
        `UPDATE Service_Providers
         SET district = COALESCE(NULLIF(?, ''), district),
             state = COALESCE(NULLIF(?, ''), state),
             languages = COALESCE(NULLIF(?, ''), languages),
             experience_years = ?,
             consultation_modes = COALESCE(NULLIF(?, ''), consultation_modes),
             bio = COALESCE(NULLIF(?, ''), bio)
         WHERE provider_id = ?`
      ).run(district, state, languages, experienceYears, consultationModes, bio, provider.provider_id);

      // Optional new qualification append
      const newDegree = sanitizeText(req.body?.newDegreeOrBarId, 160);
      const newAuthority = sanitizeText(req.body?.newIssuingAuthority, 160);
      const newYear = Number(req.body?.newEnrollmentYear) || 2020;
      if (newDegree && newAuthority) {
        db.prepare(
          `INSERT INTO Provider_Qualifications (qualification_id, provider_id, degree_or_bar_id, issuing_authority, enrollment_year, verified_by_admin)
           VALUES (?, ?, ?, ?, ?, 0)`
        ).run(`qual_${crypto.randomBytes(5).toString('hex')}`, provider.provider_id, newDegree, newAuthority, newYear);
      }

      res.json({ updated: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to update provider profile.' });
    }
  });

  app.post('/api/provider/slots', requireRole('provider'), (req: PlatformAuthedRequest, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const u = req.platformUser!;
      const provider = db.prepare('SELECT provider_id FROM Service_Providers WHERE user_id = ?').get(u.userId) as
        | { provider_id: string }
        | undefined;
      if (!provider) {
        res.status(404).json({ error: 'Provider profile not found.' });
        return;
      }

      const dayLabel = sanitizeText(req.body?.dayLabel, 60);
      const timeWindow = sanitizeText(req.body?.timeWindow, 60);
      const consultationMode = sanitizeText(req.body?.consultationMode, 60, 'Phone');
      if (!dayLabel || !timeWindow) {
        res.status(400).json({ error: 'Day label and time window are required.' });
        return;
      }

      const slotId = `slot_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      db.prepare(
        `INSERT INTO Provider_Availability (slot_id, provider_id, day_label, time_window, consultation_mode, is_available)
         VALUES (?, ?, ?, ?, ?, 1)`
      ).run(slotId, provider.provider_id, dayLabel, timeWindow, consultationMode);

      res.status(201).json({ slotId });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to add slot.' });
    }
  });

  app.delete('/api/provider/slots/:slotId', requireRole('provider'), (req: PlatformAuthedRequest, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const u = req.platformUser!;
      const slotId = sanitizeText(req.params.slotId, 128);
      const provider = db.prepare('SELECT provider_id FROM Service_Providers WHERE user_id = ?').get(u.userId) as
        | { provider_id: string }
        | undefined;
      if (!provider) {
        res.status(404).json({ error: 'Provider profile not found.' });
        return;
      }
      db.prepare('DELETE FROM Provider_Availability WHERE slot_id = ? AND provider_id = ?').run(
        slotId,
        provider.provider_id
      );
      res.json({ deleted: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to remove slot.' });
    }
  });

  // Strict privacy guard: NEVER return raw citizen email, phone, or GPS coordinates to Provider
  app.get('/api/provider/requests', requireRole('provider'), (req: PlatformAuthedRequest, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const u = req.platformUser!;
      const provider = db.prepare('SELECT provider_id FROM Service_Providers WHERE user_id = ?').get(u.userId) as
        | { provider_id: string }
        | undefined;
      if (!provider) {
        res.status(404).json({ error: 'Provider profile not found.' });
        return;
      }

      const rows = db
        .prepare(
          `SELECT b.booking_id, b.request_id, b.appointment_time, b.consultation_mode, b.meeting_or_office_note, b.status, b.updated_at,
                  r.legal_category, r.district, r.summary_note, r.safe_contact_mode, r.safe_time_window, r.consent_location_sharing, r.created_at,
                  u.name AS citizen_name
           FROM Bookings b
           JOIN Service_Requests r ON b.request_id = r.request_id
           JOIN Users u ON b.citizen_id = u.user_id
           WHERE b.provider_id = ?
           ORDER BY b.updated_at DESC`
        )
        .all(provider.provider_id) as Array<Record<string, unknown>>;

      const historyStmt = db.prepare(
        'SELECT history_id, status, changed_by_role, note, changed_at FROM Booking_Status_History WHERE booking_id = ? ORDER BY changed_at ASC'
      );

      const items = rows.map((row) => ({
        bookingId: String(row.booking_id),
        requestId: String(row.request_id),
        citizenAlias: formatMaskedCitizenLabel(String(row.citizen_name || 'Citizen')),
        legalCategory: String(row.legal_category),
        district: String(row.district),
        locationPrivacyNote:
          Number(row.consent_location_sharing) === 1
            ? 'District shared with consent; exact live GPS withheld by safety policy.'
            : 'Citizen opted out of location sharing; exact address & GPS private.',
        summaryNote: String(row.summary_note),
        consultationMode: String(row.consultation_mode),
        appointmentTime: String(row.appointment_time),
        meetingOrOfficeNote: row.meeting_or_office_note ? String(row.meeting_or_office_note) : '',
        safeContactMode: String(row.safe_contact_mode),
        safeTimeWindow: String(row.safe_time_window),
        status: String(row.status),
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at),
        statusHistory: historyStmt.all(String(row.booking_id)),
      }));

      res.json({ requests: items });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch provider requests.' });
    }
  });

  app.post('/api/provider/requests/:bookingId/respond', requireRole('provider'), (req: PlatformAuthedRequest, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const u = req.platformUser!;
      const bookingId = sanitizeText(req.params.bookingId, 128);
      const decision = req.body?.decision === 'accept' ? 'Accepted' : 'Cancelled';
      const note = sanitizeText(
        req.body?.note,
        400,
        decision === 'Accepted' ? 'Accepted by provider. Ready to schedule.' : 'Declined by provider due to slot conflict.'
      );

      const provider = db.prepare('SELECT provider_id FROM Service_Providers WHERE user_id = ?').get(u.userId) as
        | { provider_id: string }
        | undefined;
      const booking = db
        .prepare('SELECT booking_id, request_id, provider_id FROM Bookings WHERE booking_id = ?')
        .get(bookingId) as { booking_id: string; request_id: string; provider_id: string } | undefined;

      if (!provider || !booking || booking.provider_id !== provider.provider_id) {
        res.status(404).json({ error: 'Booking request not found for this provider.' });
        return;
      }

      const now = new Date().toISOString();
      db.prepare('UPDATE Bookings SET status = ?, meeting_or_office_note = ?, updated_at = ? WHERE booking_id = ?').run(
        decision,
        note,
        now,
        bookingId
      );
      db.prepare('UPDATE Service_Requests SET status = ? WHERE request_id = ?').run(decision, booking.request_id);
      db.prepare(
        `INSERT INTO Booking_Status_History (history_id, booking_id, status, changed_by_role, note, changed_at)
         VALUES (?, ?, ?, 'provider', ?, ?)`
      ).run(`hist_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, bookingId, decision, note, now);

      res.json({ bookingId, status: decision });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to respond to request.' });
    }
  });

  app.patch('/api/provider/bookings/:bookingId/status', requireRole('provider'), (req: PlatformAuthedRequest, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const u = req.platformUser!;
      const bookingId = sanitizeText(req.params.bookingId, 128);
      const newStatus = sanitizeText(req.body?.status, 40);
      const appointmentTime = sanitizeText(req.body?.appointmentTime, 120);
      const note = sanitizeText(req.body?.note, 400, `Updated to ${newStatus}`);

      if (!VALID_BOOKING_STATUSES.has(newStatus)) {
        res.status(400).json({ error: 'Invalid booking status value.' });
        return;
      }

      const provider = db.prepare('SELECT provider_id FROM Service_Providers WHERE user_id = ?').get(u.userId) as
        | { provider_id: string }
        | undefined;
      const booking = db
        .prepare('SELECT booking_id, request_id, provider_id FROM Bookings WHERE booking_id = ?')
        .get(bookingId) as { booking_id: string; request_id: string; provider_id: string } | undefined;

      if (!provider || !booking || booking.provider_id !== provider.provider_id) {
        res.status(404).json({ error: 'Booking not found for this provider.' });
        return;
      }

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE Bookings
         SET status = ?,
             appointment_time = COALESCE(NULLIF(?, ''), appointment_time),
             meeting_or_office_note = ?,
             updated_at = ?
         WHERE booking_id = ?`
      ).run(newStatus, appointmentTime, note, now, bookingId);
      db.prepare('UPDATE Service_Requests SET status = ? WHERE request_id = ?').run(newStatus, booking.request_id);
      db.prepare(
        `INSERT INTO Booking_Status_History (history_id, booking_id, status, changed_by_role, note, changed_at)
         VALUES (?, ?, ?, 'provider', ?, ?)`
      ).run(`hist_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, bookingId, newStatus, note, now);

      res.json({ bookingId, status: newStatus });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to update booking status.' });
    }
  });

  // =========================================================================
  // 6. ADMINISTRATOR DASHBOARD APIs (Verify Providers, Complaints, Resources)
  // =========================================================================

  app.get('/api/admin/overview', requireRole('admin'), (_req: PlatformAuthedRequest, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const providersRaw = db.prepare('SELECT * FROM Service_Providers ORDER BY CASE WHEN verification_status = \'Pending\' THEN 0 ELSE 1 END, created_at DESC').all() as Array<Record<string, unknown>>;
      const quals = db.prepare('SELECT * FROM Provider_Qualifications').all() as Array<Record<string, unknown>>;

      const providers = providersRaw.map((p) => ({
        providerId: String(p.provider_id),
        fullName: String(p.full_name),
        providerType: String(p.provider_type),
        serviceTier: String(p.service_tier),
        district: String(p.district),
        state: String(p.state),
        languages: String(p.languages),
        experienceYears: Number(p.experience_years),
        verificationStatus: String(p.verification_status),
        verificationNotes: p.verification_notes ? String(p.verification_notes) : '',
        ratingAvg: Number(p.rating_avg || 0),
        isDemo: Number(p.is_demo) === 1,
        qualifications: quals.filter((q) => q.provider_id === p.provider_id),
      }));

      const bookings = db
        .prepare(
          `SELECT b.booking_id, b.status, b.appointment_time, b.consultation_mode, b.updated_at,
                  r.legal_category, r.district, r.safe_contact_mode,
                  p.full_name AS provider_name, p.service_tier
           FROM Bookings b
           JOIN Service_Requests r ON b.request_id = r.request_id
           JOIN Service_Providers p ON b.provider_id = p.provider_id
           ORDER BY b.updated_at DESC LIMIT 50`
        )
        .all();

      const complaints = db
        .prepare(
          `SELECT rv.review_id, rv.booking_id, rv.rating, rv.comment, rv.complaint_flag, rv.complaint_status, rv.created_at,
                  p.full_name AS provider_name
           FROM Reviews rv
           JOIN Service_Providers p ON rv.provider_id = p.provider_id
           WHERE rv.complaint_flag = 1 OR rv.rating <= 2
           ORDER BY rv.created_at DESC`
        )
        .all();

      const resources = db.prepare('SELECT * FROM Emergency_Resources ORDER BY state, name').all();

      res.json({
        stats: {
          totalProviders: providers.length,
          pendingVerifications: providers.filter((p) => p.verificationStatus === 'Pending').length,
          openComplaints: complaints.filter((c: Record<string, unknown>) => c.complaint_status === 'Open' || c.complaint_status === 'Under Review').length,
          totalBookings: bookings.length,
          officialResources: resources.length,
        },
        providers,
        bookings,
        complaints,
        resources,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load admin overview.' });
    }
  });

  app.patch('/api/admin/providers/:providerId/verify', requireRole('admin'), (req: PlatformAuthedRequest, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const providerId = sanitizeText(req.params.providerId, 128);
      const status = req.body?.status === 'Verified' ? 'Verified' : req.body?.status === 'Rejected' ? 'Rejected' : 'Pending';
      const notes = sanitizeText(req.body?.notes, 500, `Reviewed by Administrator -> ${status}`);

      const info = db
        .prepare('UPDATE Service_Providers SET verification_status = ?, verification_notes = ? WHERE provider_id = ?')
        .run(status, notes, providerId);
      if (info.changes === 0) {
        res.status(404).json({ error: 'Provider profile not found.' });
        return;
      }

      db.prepare('UPDATE Provider_Qualifications SET verified_by_admin = ? WHERE provider_id = ?').run(
        status === 'Verified' ? 1 : 0,
        providerId
      );
      res.json({ providerId, verificationStatus: status });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Verification update failed.' });
    }
  });

  app.patch('/api/admin/complaints/:reviewId', requireRole('admin'), (req: PlatformAuthedRequest, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const reviewId = sanitizeText(req.params.reviewId, 128);
      const status = ['Open', 'Under Review', 'Resolved', 'Dismissed'].includes(req.body?.status)
        ? req.body.status
        : 'Under Review';

      const info = db
        .prepare('UPDATE Reviews SET complaint_status = ? WHERE review_id = ?')
        .run(status, reviewId);
      if (info.changes === 0) {
        res.status(404).json({ error: 'Complaint record not found.' });
        return;
      }
      res.json({ reviewId, complaintStatus: status });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Complaint status update failed.' });
    }
  });

  app.post('/api/admin/emergency-resources', requireRole('admin'), (req: PlatformAuthedRequest, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const name = sanitizeText(req.body?.name, 180);
      const category = sanitizeText(req.body?.category, 80, 'Legal Aid');
      const state = sanitizeText(req.body?.state, 80, 'Karnataka');
      const district = sanitizeText(req.body?.district, 80, 'Bengaluru Urban');
      const helpline = sanitizeText(req.body?.helpline, 100, '15100');
      const website = sanitizeText(req.body?.website, 260, 'https://nalsa.gov.in/');
      const address = sanitizeText(req.body?.address, 300);
      const availability = sanitizeText(req.body?.availability, 100, 'Mon-Sat Working Hours');
      const verifiedSource = sanitizeText(req.body?.verifiedSource, 140, 'Administrator Verified');
      const latitude = typeof req.body?.latitude === 'number' && Number.isFinite(req.body.latitude) ? req.body.latitude : null;
      const longitude = typeof req.body?.longitude === 'number' && Number.isFinite(req.body.longitude) ? req.body.longitude : null;

      if (!name || !address) {
        res.status(400).json({ error: 'Centre name and official address are required.' });
        return;
      }

      const resourceId = `er_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      db.prepare(
        `INSERT INTO Emergency_Resources
          (resource_id, name, category, state, district, helpline, website, address, latitude, longitude, availability, verified_source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(resourceId, name, category, state, district, helpline, website, address, latitude, longitude, availability, verifiedSource);

      res.status(201).json({ resourceId });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create official resource.' });
    }
  });

  app.delete('/api/admin/emergency-resources/:resourceId', requireRole('admin'), (req: PlatformAuthedRequest, res: Response) => {
    try {
      const db = getPrototypeSqliteDb();
      const resourceId = sanitizeText(req.params.resourceId, 128);
      db.prepare('DELETE FROM Emergency_Resources WHERE resource_id = ?').run(resourceId);
      res.json({ deleted: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to remove resource.' });
    }
  });
}
