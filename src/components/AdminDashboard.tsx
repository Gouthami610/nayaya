import React, { useCallback, useEffect, useState } from 'react';
import { signInWithPopup, User } from 'firebase/auth';
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  Plus,
  Shield,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiClient, extractApiErrorMessage } from '../lib/apiClient';
import { clearPlatformSession, setPlatformSession, usePlatformSession } from '../lib/authSession';
import { auth, googleAuthProvider } from '../lib/firebase';

interface AdminOverviewResponse {
  stats: {
    totalProviders: number;
    pendingVerifications: number;
    openComplaints: number;
    totalBookings: number;
    officialResources: number;
  };
  providers: Array<{
    providerId: string;
    fullName: string;
    providerType: string;
    serviceTier: string;
    district: string;
    state: string;
    languages: string;
    experienceYears: number;
    verificationStatus: string;
    verificationNotes: string;
    ratingAvg: number;
    isDemo: boolean;
    qualifications: Array<{
      qualification_id: string;
      degree_or_bar_id: string;
      issuing_authority: string;
      enrollment_year: number;
    }>;
  }>;
  bookings: Array<{
    booking_id: string;
    status: string;
    appointment_time: string;
    consultation_mode: string;
    legal_category: string;
    district: string;
    safe_contact_mode: string;
    provider_name: string;
    service_tier: string;
    updated_at: string;
  }>;
  complaints: Array<{
    review_id: string;
    booking_id: string;
    rating: number;
    comment: string;
    complaint_flag: number;
    complaint_status: string;
    provider_name: string;
    created_at: string;
  }>;
  resources: Array<{
    resource_id: string;
    name: string;
    category: string;
    state: string;
    district: string;
    helpline: string;
    website: string;
    address: string;
    availability: string;
  }>;
}

interface AdminDashboardProps {
  firebaseUser: User | null;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ firebaseUser }) => {
  const { user: platformUser } = usePlatformSession();
  const isFirebaseAdmin = Boolean(
    firebaseUser?.emailVerified && firebaseUser.email?.toLowerCase() === 'gouthamivemula610@gmail.com'
  );
  const isAdminAuthed = platformUser?.role === 'admin' || isFirebaseAdmin;

  const [adminStatus, setAdminStatus] = useState<{
    isConfigured: boolean;
    mode: 'env_passcode' | 'claimed_account' | 'unclaimed_setup_required';
  } | null>(null);
  const [adminEmail, setAdminEmail] = useState('admin@nyayasahaya.org');
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [activeTab, setActiveTab] = useState<'providers' | 'complaints' | 'requests' | 'resources'>('providers');
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});

  // New resource form
  const [resName, setResName] = useState('');
  const [resCat, setResCat] = useState('Legal Aid');
  const [resState, setResState] = useState('Karnataka');
  const [resDistrict, setResDistrict] = useState('Bengaluru Urban');
  const [resHelpline, setResHelpline] = useState('15100');
  const [resWebsite, setResWebsite] = useState('https://nalsa.gov.in/');
  const [resAddress, setResAddress] = useState('');
  const [resLat, setResLat] = useState('');
  const [resLng, setResLng] = useState('');

  useEffect(() => {
    apiClient
      .get('/admin/status')
      .then((res) => setAdminStatus(res.data))
      .catch(() => setAdminStatus({ isConfigured: false, mode: 'unclaimed_setup_required' }));
  }, []);

  const fetchOverview = useCallback(async () => {
    if (!isAdminAuthed) return;
    setLoading(true);
    try {
      const res = await apiClient.get<AdminOverviewResponse>('/admin/overview');
      setOverview(res.data);
    } catch {
      setOverview(null);
    } finally {
      setLoading(false);
    }
  }, [isAdminAuthed]);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  const handleAdminAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const endpoint =
        adminStatus?.mode === 'unclaimed_setup_required' ? '/admin/claim-setup' : '/admin/login';
      const payload =
        adminStatus?.mode === 'unclaimed_setup_required'
          ? { email: adminEmail, passcode }
          : { passcode };
      const res = await apiClient.post(endpoint, payload);
      setPlatformSession(res.data.token, res.data.user);
      setPasscode('');
    } catch (err) {
      setAuthError(extractApiErrorMessage(err, 'Administrator verification failed.'));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAdminGoogleSignIn = async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      if (cred.user.email?.toLowerCase() !== 'gouthamivemula610@gmail.com') {
        setAuthError(
          `Signed in as ${cred.user.email || 'user'}, which does not have primary Administrator privileges. Use the Administrator passphrase or sign in with the primary admin Google account.`
        );
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In could not be completed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleVerifyProvider = async (providerId: string, status: 'Verified' | 'Rejected') => {
    setNotice(null);
    try {
      await apiClient.patch(`/admin/providers/${providerId}/verify`, {
        status,
        notes: noteMap[providerId] || `Marked ${status} by Administrator`,
      });
      setNotice(`Provider ${providerId} marked as ${status}.`);
      await fetchOverview();
    } catch (err) {
      setNotice(extractApiErrorMessage(err, 'Unable to update verification status.'));
    }
  };

  const handleUpdateComplaint = async (reviewId: string, status: string) => {
    setNotice(null);
    try {
      await apiClient.patch(`/admin/complaints/${reviewId}`, { status });
      setNotice(`Complaint ${reviewId} updated to ${status}.`);
      await fetchOverview();
    } catch (err) {
      setNotice(extractApiErrorMessage(err, 'Failed to update complaint.'));
    }
  };

  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      await apiClient.post('/admin/emergency-resources', {
        name: resName,
        category: resCat,
        state: resState,
        district: resDistrict,
        helpline: resHelpline,
        website: resWebsite,
        address: resAddress,
        latitude: resLat ? Number(resLat) : undefined,
        longitude: resLng ? Number(resLng) : undefined,
      });
      setResName('');
      setResAddress('');
      setResLat('');
      setResLng('');
      setNotice('Official Legal Aid / Emergency resource added and published to Map Locator.');
      await fetchOverview();
    } catch (err) {
      setNotice(extractApiErrorMessage(err, 'Unable to add resource.'));
    }
  };

  const handleDeleteResource = async (resourceId: string) => {
    try {
      await apiClient.delete(`/admin/emergency-resources/${resourceId}`);
      await fetchOverview();
    } catch {
      // ignore
    }
  };

  if (!isAdminAuthed) {
    const isClaimMode = adminStatus?.mode === 'unclaimed_setup_required';
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-10">
        <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-5">
          <div className="space-y-1 border-b border-stone-200 pb-4">
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
              Restricted Governance Console
            </p>
            <h2 className="font-serif text-2xl font-bold text-blue-950 flex items-center gap-2">
              <Shield className="w-6 h-6" />
              Administrator Dashboard
            </h2>
            <p className="text-xs text-zinc-600 leading-relaxed">
              {isClaimMode
                ? 'First-run Administrator Claim: choose a strong passphrase (stored with salted scrypt hashing) to activate credential verification, complaint review, and map directory governance.'
                : 'Sign in with your Administrator passphrase (or use your verified primary admin Google account).'}
            </p>
          </div>

          <form onSubmit={handleAdminAuth} className="space-y-3.5 text-xs">
            {isClaimMode && (
              <div>
                <label className="block font-semibold text-zinc-700 mb-1">Administrator Email</label>
                <input
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300"
                />
              </div>
            )}
            <div>
              <label className="block font-semibold text-zinc-700 mb-1">
                {isClaimMode ? 'Create Administrator Passphrase (min 8 characters)' : 'Administrator Passphrase'}
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Enter secure passphrase..."
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300"
              />
            </div>

            {authError && <p className="text-red-700">{authError}</p>}

            <button
              type="submit"
              disabled={authBusy}
              className="w-full min-h-[44px] rounded-lg bg-blue-950 text-white font-semibold hover:bg-blue-900 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              {authBusy
                ? 'Verifying...'
                : isClaimMode
                ? 'Claim & Activate Administrator Console'
                : 'Sign In as Administrator'}
            </button>
          </form>

          {!isClaimMode && (
            <div className="pt-3 border-t border-stone-200 space-y-2">
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleAdminGoogleSignIn()}
                className="w-full min-h-[42px] rounded-lg border border-stone-300 bg-[#FAF8F5] text-zinc-900 text-xs font-semibold hover:border-blue-950 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogIn className="w-4 h-4 text-blue-950" />
                Sign In with Primary Admin Google Account
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Header & KPI Strip */}
      <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 pb-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
              Platform Governance &amp; Credential Audit
            </p>
            <h2 className="font-serif text-2xl sm:text-3xl font-bold text-blue-950">
              Administrator Dashboard
            </h2>
          </div>
          {platformUser?.role === 'admin' && (
            <button
              type="button"
              onClick={() => clearPlatformSession()}
              className="min-h-[40px] px-4 py-2 rounded-lg border border-stone-300 bg-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer self-start"
            >
              <LogOut className="w-4 h-4" /> Lock Admin Session
            </button>
          )}
        </div>

        {overview && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <div className="p-3.5 rounded-lg bg-[#FAF8F5] border border-stone-200">
              <p className="text-zinc-500">Total Providers</p>
              <p className="font-mono text-2xl font-bold text-zinc-950 tabular-nums mt-0.5">
                {overview.stats.totalProviders}
              </p>
            </div>
            <div className="p-3.5 rounded-lg bg-amber-50/50 border border-amber-200">
              <p className="text-amber-900 font-medium">Pending Verification</p>
              <p className="font-mono text-2xl font-bold text-amber-950 tabular-nums mt-0.5">
                {overview.stats.pendingVerifications}
              </p>
            </div>
            <div className="p-3.5 rounded-lg bg-red-50/50 border border-red-200">
              <p className="text-red-900 font-medium">Open Complaints</p>
              <p className="font-mono text-2xl font-bold text-red-950 tabular-nums mt-0.5">
                {overview.stats.openComplaints}
              </p>
            </div>
            <div className="p-3.5 rounded-lg bg-[#FAF8F5] border border-stone-200">
              <p className="text-zinc-500">Monitored Bookings</p>
              <p className="font-mono text-2xl font-bold text-zinc-950 tabular-nums mt-0.5">
                {overview.stats.totalBookings}
              </p>
            </div>
            <div className="p-3.5 rounded-lg bg-[#FAF8F5] border border-stone-200">
              <p className="text-zinc-500">Official Map Centres</p>
              <p className="font-mono text-2xl font-bold text-zinc-950 tabular-nums mt-0.5">
                {overview.stats.officialResources}
              </p>
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {(['providers', 'complaints', 'requests', 'resources'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setActiveTab(t)}
              className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                activeTab === t ? 'bg-blue-950 text-white' : 'bg-stone-100 text-zinc-800 hover:bg-stone-200'
              }`}
            >
              {t === 'providers'
                ? 'Verify Provider Credentials'
                : t === 'complaints'
                ? 'Complaints & Reviews'
                : t === 'requests'
                ? 'Monitor Service Requests'
                : 'Manage Official Map Resources'}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <div className="p-10 text-center bg-white border border-stone-200 rounded-xl">
          <Loader2 className="w-6 h-6 animate-spin mx-auto text-blue-950" />
        </div>
      ) : activeTab === 'providers' ? (
        <div className="space-y-4">
          {(overview?.providers || []).map((p) => (
            <div key={p.providerId} className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-100 pb-3">
                <div>
                  <h3 className="font-serif text-lg font-bold text-zinc-950">
                    {p.fullName}{' '}
                    {p.isDemo && <span className="text-xs font-sans font-normal text-zinc-500">(Demo)</span>}
                  </h3>
                  <p className="text-xs text-zinc-600">
                    {p.providerType} · {p.serviceTier} · {p.district}, {p.state} · {p.experienceYears} yrs
                  </p>
                </div>
                <span
                  className={`text-xs font-bold px-2.5 py-1 rounded border self-start ${
                    p.verificationStatus === 'Verified'
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                      : p.verificationStatus === 'Rejected'
                      ? 'border-red-300 bg-red-50 text-red-900'
                      : 'border-amber-300 bg-amber-50 text-amber-900'
                  }`}
                >
                  {p.verificationStatus}
                </span>
              </div>

              <div className="text-xs text-zinc-700 space-y-1">
                <p className="font-semibold text-zinc-900">Submitted Qualifications:</p>
                {p.qualifications.length === 0 ? (
                  <p className="text-amber-800">No credential ID entered yet.</p>
                ) : (
                  p.qualifications.map((q) => (
                    <p key={q.qualification_id} className="font-mono">
                      {q.degree_or_bar_id} · {q.issuing_authority} ({q.enrollment_year})
                    </p>
                  ))
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-stone-100">
                <input
                  type="text"
                  value={noteMap[p.providerId] ?? p.verificationNotes}
                  onChange={(e) => setNoteMap((prev) => ({ ...prev, [p.providerId]: e.target.value }))}
                  placeholder="Admin audit remark (e.g., Verified Bar Council Roll)..."
                  className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg border border-stone-300 text-xs"
                />
                <button
                  type="button"
                  onClick={() => void handleVerifyProvider(p.providerId, 'Verified')}
                  className="min-h-[38px] px-4 py-1.5 rounded-lg bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <BadgeCheck className="w-3.5 h-3.5" /> Approve
                </button>
                <button
                  type="button"
                  onClick={() => void handleVerifyProvider(p.providerId, 'Rejected')}
                  className="min-h-[38px] px-4 py-1.5 rounded-lg border border-red-200 text-red-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5" /> Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : activeTab === 'complaints' ? (
        <div className="space-y-4">
          {(overview?.complaints || []).length === 0 ? (
            <div className="p-8 bg-white border border-stone-200 rounded-xl text-sm text-zinc-600 text-center">
              No escalated citizen complaints or low-rating flags.
            </div>
          ) : (
            overview?.complaints.map((c) => (
              <div key={c.review_id} className="bg-white border border-stone-200 rounded-xl p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-mono text-zinc-500">
                      {c.review_id} · Booking {c.booking_id}
                    </p>
                    <p className="text-sm font-bold text-zinc-950 mt-0.5">
                      Provider: {c.provider_name} · Rating: {c.rating}/5
                    </p>
                  </div>
                  <span className="font-bold px-2.5 py-1 rounded border border-red-200 bg-red-50 text-red-900">
                    Complaint Status: {c.complaint_status}
                  </span>
                </div>
                <p className="p-3 rounded-lg bg-[#FAF8F5] border border-stone-200 text-zinc-800">
                  {c.comment || '(No written comment)'}
                </p>
                <div className="flex flex-wrap gap-2">
                  {(['Under Review', 'Resolved', 'Dismissed'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => void handleUpdateComplaint(c.review_id, st)}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-lg border border-stone-300 bg-white hover:border-blue-950 font-semibold cursor-pointer"
                    >
                      Mark {st}
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      ) : activeTab === 'requests' ? (
        <div className="bg-white border border-stone-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-stone-50 border-b border-stone-200 text-zinc-700">
              <tr>
                <th className="py-3 px-4 font-semibold">Booking ID</th>
                <th className="py-3 px-4 font-semibold">Category</th>
                <th className="py-3 px-4 font-semibold">District</th>
                <th className="py-3 px-4 font-semibold">Provider</th>
                <th className="py-3 px-4 font-semibold">Tier</th>
                <th className="py-3 px-4 font-semibold">Safe Channel</th>
                <th className="py-3 px-4 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {(overview?.bookings || []).map((b) => (
                <tr key={b.booking_id}>
                  <td className="py-3 px-4 font-mono">{b.booking_id}</td>
                  <td className="py-3 px-4 font-medium">{b.legal_category}</td>
                  <td className="py-3 px-4">{b.district}</td>
                  <td className="py-3 px-4">{b.provider_name}</td>
                  <td className="py-3 px-4">{b.service_tier}</td>
                  <td className="py-3 px-4">{b.safe_contact_mode}</td>
                  <td className="py-3 px-4 font-semibold text-blue-950">{b.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-5">
          <form onSubmit={handleAddResource} className="bg-white border border-stone-200 rounded-xl p-5 space-y-4 text-xs">
            <h3 className="font-serif text-lg font-bold text-zinc-950 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-blue-950" />
              Publish Official Legal Aid or Support Centre
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={resName}
                onChange={(e) => setResName(e.target.value)}
                placeholder="Official Centre Name"
                className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
              />
              <select
                value={resCat}
                onChange={(e) => setResCat(e.target.value)}
                className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300 bg-white"
              >
                <option value="Legal Aid">Legal Aid (DLSA/SLSA)</option>
                <option value="One Stop Centre">Sakhi One Stop Centre</option>
                <option value="Crisis Helpline">Crisis Helpline</option>
              </select>
              <input
                type="text"
                required
                value={resHelpline}
                onChange={(e) => setResHelpline(e.target.value)}
                placeholder="Verified Helpline Number"
                className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
              />
              <input
                type="text"
                required
                value={resState}
                onChange={(e) => setResState(e.target.value)}
                placeholder="State"
                className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
              />
              <input
                type="text"
                required
                value={resDistrict}
                onChange={(e) => setResDistrict(e.target.value)}
                placeholder="District"
                className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
              />
              <input
                type="url"
                required
                value={resWebsite}
                onChange={(e) => setResWebsite(e.target.value)}
                placeholder="Official Government URL"
                className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={resAddress}
                onChange={(e) => setResAddress(e.target.value)}
                placeholder="Full Court / Support Centre Address"
                className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
              />
              <input
                type="number"
                step="any"
                value={resLat}
                onChange={(e) => setResLat(e.target.value)}
                placeholder="Latitude (optional)"
                className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
              />
              <input
                type="number"
                step="any"
                value={resLng}
                onChange={(e) => setResLng(e.target.value)}
                placeholder="Longitude (optional)"
                className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
              />
            </div>
            <button
              type="submit"
              className="min-h-[40px] px-4 py-2 rounded-lg bg-blue-950 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Publish Official Resource
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {(overview?.resources || []).map((r) => (
              <div key={r.resource_id} className="bg-white border border-stone-200 rounded-xl p-4 flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-blue-950">
                    {r.category} · {r.district}, {r.state}
                  </p>
                  <p className="text-sm font-bold text-zinc-950 mt-0.5">{r.name}</p>
                  <p className="text-zinc-600 mt-1">{r.address}</p>
                  <p className="font-mono text-zinc-800 mt-1">Tel: {r.helpline}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteResource(r.resource_id)}
                  aria-label="Delete resource"
                  className="p-2 text-red-700 hover:bg-red-50 rounded cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
