import React, { useCallback, useEffect, useState } from 'react';
import {
  BadgeCheck,
  Calendar,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Plus,
  Star,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { apiClient, extractApiErrorMessage } from '../lib/apiClient';
import { clearPlatformSession, setPlatformSession, usePlatformSession } from '../lib/authSession';

interface ProviderMeResponse {
  provider: {
    providerId: string;
    userId: string;
    fullName: string;
    providerType: string;
    serviceTier: string;
    district: string;
    state: string;
    languages: string;
    experienceYears: number;
    consultationModes: string;
    bio: string;
    verificationStatus: string;
    verificationNotes: string;
    ratingAvg: number;
    isDemo: boolean;
  };
  qualifications: Array<{
    qualification_id: string;
    degree_or_bar_id: string;
    issuing_authority: string;
    enrollment_year: number;
    verified_by_admin: number;
  }>;
  services: Array<{
    service_id: string;
    category: string;
    title: string;
    fee_inr: number;
    is_free_aid: number;
  }>;
  slots: Array<{
    slot_id: string;
    day_label: string;
    time_window: string;
    consultation_mode: string;
    is_available: number;
  }>;
  reviews: Array<{
    review_id: string;
    rating: number;
    comment: string;
    complaint_flag: number;
    complaint_status: string;
    appointment_time: string;
    created_at: string;
  }>;
}

interface ProviderRequestItem {
  bookingId: string;
  requestId: string;
  citizenAlias: string;
  legalCategory: string;
  district: string;
  locationPrivacyNote: string;
  summaryNote: string;
  consultationMode: string;
  appointmentTime: string;
  meetingOrOfficeNote: string;
  safeContactMode: string;
  safeTimeWindow: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  statusHistory: Array<{
    history_id: string;
    status: string;
    changed_by_role: string;
    note: string;
    changed_at: string;
  }>;
}

const DEMO_PROVIDERS = [
  { userId: 'demo_prov_u1', label: 'Adv. Kavitha Deshmukh · DLSA Bengaluru (Free Govt Aid)' },
  { userId: 'demo_prov_u2', label: 'Adv. Padmavathi Reddy · TSLSA Hyderabad (Free Govt Aid)' },
  { userId: 'demo_prov_u3', label: 'Smt. Sunita Kulkarni · Sakhi Mysuru (Free NGO Support)' },
  { userId: 'demo_prov_u4', label: 'Adv. Rohini Nair · Private Advocate Bengaluru' },
  { userId: 'demo_prov_u6', label: 'Adv. Deepika Verma · Pending Verification Applicant' },
];

export const ProviderDashboard: React.FC = () => {
  const { user: platformUser } = usePlatformSession();
  const isProviderAuthed = platformUser?.role === 'provider';

  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [regName, setRegName] = useState('');
  const [regType, setRegType] = useState('Private Advocate');
  const [regDistrict, setRegDistrict] = useState('Bengaluru Urban');
  const [regState, setRegState] = useState('Karnataka');
  const [regLanguages, setRegLanguages] = useState('English, Kannada');
  const [regBarId, setRegBarId] = useState('');
  const [regAuthority, setRegAuthority] = useState('Karnataka State Bar Council');
  const [regCategory, setRegCategory] = useState('Domestic Violence');
  const [regFee, setRegFee] = useState(1000);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'requests' | 'slots' | 'profile' | 'reviews'>('requests');
  const [me, setMe] = useState<ProviderMeResponse | null>(null);
  const [requests, setRequests] = useState<ProviderRequestItem[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Slot form
  const [dayLabel, setDayLabel] = useState('Mon - Wed');
  const [timeWindow, setTimeWindow] = useState('02:00 PM - 04:00 PM');
  const [slotMode, setSlotMode] = useState('Video');

  // Profile edit form
  const [editDistrict, setEditDistrict] = useState('');
  const [editLanguages, setEditLanguages] = useState('');
  const [editModes, setEditModes] = useState('');
  const [editExp, setEditExp] = useState(5);
  const [editBio, setEditBio] = useState('');
  const [newBarId, setNewBarId] = useState('');
  const [newAuthority, setNewAuthority] = useState('');

  // Status update note per booking
  const [statusNoteMap, setStatusNoteMap] = useState<Record<string, string>>({});

  const loadProviderData = useCallback(async () => {
    if (!isProviderAuthed) return;
    setLoadingData(true);
    try {
      const [meRes, reqRes] = await Promise.all([
        apiClient.get<ProviderMeResponse>('/provider/me'),
        apiClient.get<{ requests: ProviderRequestItem[] }>('/provider/requests'),
      ]);
      setMe(meRes.data);
      setRequests(reqRes.data.requests);
      setEditDistrict(meRes.data.provider.district);
      setEditLanguages(meRes.data.provider.languages);
      setEditModes(meRes.data.provider.consultationModes);
      setEditExp(meRes.data.provider.experienceYears);
      setEditBio(meRes.data.provider.bio);
    } catch {
      setMe(null);
    } finally {
      setLoadingData(false);
    }
  }, [isProviderAuthed]);

  useEffect(() => {
    void loadProviderData();
  }, [loadProviderData]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const endpoint = authTab === 'register' ? '/auth/register' : '/auth/login';
      const payload =
        authTab === 'register'
          ? {
              name: regName,
              email: authEmail,
              password: authPassword,
              role: 'provider',
              providerType: regType,
              district: regDistrict,
              state: regState,
              languages: regLanguages,
              degreeOrBarId: regBarId,
              issuingAuthority: regAuthority,
              primaryCategory: regCategory,
              feeInr: regFee,
            }
          : { email: authEmail, password: authPassword };
      const res = await apiClient.post(endpoint, payload);
      if (res.data.user.role !== 'provider') {
        setAuthError('Please use a Legal Provider account or Demo Provider preview.');
        return;
      }
      setPlatformSession(res.data.token, res.data.user);
      setAuthPassword('');
    } catch (err) {
      setAuthError(extractApiErrorMessage(err, 'Provider authentication failed.'));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleDemoProviderSwitch = async (userId: string) => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await apiClient.post('/auth/demo-session', { userId });
      setPlatformSession(res.data.token, res.data.user);
    } catch (err) {
      setAuthError(extractApiErrorMessage(err, 'Unable to open Demo Provider workspace.'));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRespond = async (bookingId: string, decision: 'accept' | 'decline') => {
    setActionNotice(null);
    try {
      await apiClient.post(`/provider/requests/${bookingId}/respond`, {
        decision,
        note: statusNoteMap[bookingId] || undefined,
      });
      setActionNotice(
        decision === 'accept'
          ? 'Consultation accepted cleanly. You can now schedule or complete it.'
          : 'Request declined and citizen notified.'
      );
      await loadProviderData();
    } catch (err) {
      setActionNotice(extractApiErrorMessage(err, 'Unable to update request.'));
    }
  };

  const handleStatusChange = async (bookingId: string, status: string) => {
    setActionNotice(null);
    try {
      await apiClient.patch(`/provider/bookings/${bookingId}/status`, {
        status,
        note: statusNoteMap[bookingId] || `Updated status to ${status}`,
      });
      setActionNotice(`Booking status updated to ${status}.`);
      await loadProviderData();
    } catch (err) {
      setActionNotice(extractApiErrorMessage(err, 'Status update failed.'));
    }
  };

  const handleAddSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/provider/slots', { dayLabel, timeWindow, consultationMode: slotMode });
      setActionNotice('Availability slot added.');
      await loadProviderData();
    } catch (err) {
      setActionNotice(extractApiErrorMessage(err, 'Unable to add slot.'));
    }
  };

  const handleDeleteSlot = async (slotId: string) => {
    try {
      await apiClient.delete(`/provider/slots/${slotId}`);
      await loadProviderData();
    } catch {
      // ignore
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.put('/provider/profile', {
        district: editDistrict,
        languages: editLanguages,
        consultationModes: editModes,
        experienceYears: editExp,
        bio: editBio,
        newDegreeOrBarId: newBarId || undefined,
        newIssuingAuthority: newAuthority || undefined,
      });
      setNewBarId('');
      setNewAuthority('');
      setActionNotice('Provider profile & qualifications updated.');
      await loadProviderData();
    } catch (err) {
      setActionNotice(extractApiErrorMessage(err, 'Update failed.'));
    }
  };

  if (!isProviderAuthed) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-5">
          <div className="space-y-1 border-b border-stone-200 pb-4">
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
              Advocates · DLSA Panel Counsel · Sakhi Protection Officers
            </p>
            <h2 className="font-serif text-2xl sm:text-3xl font-bold text-blue-950">
              Legal Provider Dashboard
            </h2>
            <p className="text-sm text-zinc-600">
              Manage credentials, consultation slots, and respond to citizen requests safely (citizen home GPS &amp; raw contact details remain hidden by default).
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Prototype Demo Provider Preview */}
            <div className="lg:col-span-5 bg-[#FAF8F5] border border-stone-200 rounded-xl p-5 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-blue-950">
                Preview Prototype Demo Provider
              </p>
              <p className="text-xs text-zinc-600 leading-relaxed">
                Select any seeded demonstration profile below to inspect live consultation requests, scheduling, and citizen feedback:
              </p>
              <div className="space-y-2">
                {DEMO_PROVIDERS.map((dp) => (
                  <button
                    key={dp.userId}
                    type="button"
                    disabled={authBusy}
                    onClick={() => void handleDemoProviderSwitch(dp.userId)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300 bg-white hover:border-blue-950 text-left text-xs font-medium text-zinc-900 cursor-pointer transition-colors"
                  >
                    {dp.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Real Salted scrypt Provider Login & Application */}
            <div className="lg:col-span-7 border border-stone-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-zinc-950 inline-flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-blue-950" />
                  Provider Sign In / Registration
                </span>
                <div className="inline-flex p-0.5 bg-stone-100 border border-stone-200 rounded-lg text-xs">
                  <button
                    type="button"
                    onClick={() => setAuthTab('login')}
                    className={`px-3 py-1 rounded font-semibold cursor-pointer ${
                      authTab === 'login' ? 'bg-blue-950 text-white' : 'text-zinc-700'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthTab('register')}
                    className={`px-3 py-1 rounded font-semibold cursor-pointer ${
                      authTab === 'register' ? 'bg-blue-950 text-white' : 'text-zinc-700'
                    }`}
                  >
                    Apply as Provider
                  </button>
                </div>
              </div>

              <form onSubmit={handleAuthSubmit} className="space-y-3 text-xs">
                {authTab === 'register' && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="Full Name / Advocate Title"
                        className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
                      />
                      <select
                        value={regType}
                        onChange={(e) => setRegType(e.target.value)}
                        className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300 bg-white"
                      >
                        <option value="Government Legal Aid (DLSA/NALSA)">Government Legal Aid (DLSA/NALSA)</option>
                        <option value="Protection Officer / NGO Counselor">Protection Officer / NGO Counselor</option>
                        <option value="Private Advocate">Private Advocate</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        required
                        value={regDistrict}
                        onChange={(e) => setRegDistrict(e.target.value)}
                        placeholder="District"
                        className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
                      />
                      <input
                        type="text"
                        required
                        value={regState}
                        onChange={(e) => setRegState(e.target.value)}
                        placeholder="State"
                        className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
                      />
                      <input
                        type="text"
                        required
                        value={regLanguages}
                        onChange={(e) => setRegLanguages(e.target.value)}
                        placeholder="Languages (e.g. English, Kannada)"
                        className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        value={regBarId}
                        onChange={(e) => setRegBarId(e.target.value)}
                        placeholder="Bar Council / DLSA Empanelment ID"
                        className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
                      />
                      <input
                        type="text"
                        required
                        value={regAuthority}
                        onChange={(e) => setRegAuthority(e.target.value)}
                        placeholder="Issuing Bar Council / Authority"
                        className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <select
                        value={regCategory}
                        onChange={(e) => setRegCategory(e.target.value)}
                        className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300 bg-white"
                      >
                        <option value="Domestic Violence">Domestic Violence</option>
                        <option value="Dowry Harassment">Dowry Harassment</option>
                        <option value="Maintenance">Maintenance</option>
                        <option value="Residence Rights">Residence Rights</option>
                        <option value="Child Custody">Child Custody</option>
                      </select>
                      {regType === 'Private Advocate' && (
                        <input
                          type="number"
                          min={0}
                          value={regFee}
                          onChange={(e) => setRegFee(Number(e.target.value))}
                          placeholder="Consultation Fee (INR)"
                          className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
                        />
                      )}
                    </div>
                  </>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="Provider Email"
                    className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="Password (min 8 chars)"
                    className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
                  />
                </div>

                {authError && <p className="text-red-700">{authError}</p>}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="min-h-[42px] px-5 py-2 rounded-lg bg-blue-950 text-white font-semibold cursor-pointer"
                >
                  {authBusy
                    ? 'Please wait...'
                    : authTab === 'login'
                    ? 'Sign In to Provider Portal'
                    : 'Submit Application for Admin Verification'}
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Provider Top Header */}
      <div className="bg-white border border-stone-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`font-bold px-2.5 py-0.5 rounded border ${
                me?.provider.verificationStatus === 'Verified'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : me?.provider.verificationStatus === 'Rejected'
                  ? 'border-red-300 bg-red-50 text-red-900'
                  : 'border-amber-300 bg-amber-50 text-amber-900'
              }`}
            >
              Credential Status: {me?.provider.verificationStatus || 'Loading...'}
            </span>
            <span className="text-zinc-600">{me?.provider.serviceTier}</span>
          </div>
          <h2 className="font-serif text-2xl font-bold text-zinc-950">
            {me?.provider.fullName || platformUser.name}
          </h2>
          <p className="text-xs text-zinc-600">
            {me?.provider.providerType} · {me?.provider.district}, {me?.provider.state} · Rating:{' '}
            {me?.provider.ratingAvg ? `${me.provider.ratingAvg.toFixed(1)}/5` : 'No ratings yet'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['requests', 'slots', 'profile', 'reviews'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                activeTab === tab ? 'bg-blue-950 text-white' : 'bg-stone-100 text-zinc-800 hover:bg-stone-200'
              }`}
            >
              {tab === 'requests'
                ? `Requests & Bookings (${requests.length})`
                : tab === 'slots'
                ? `Slots (${me?.slots.length || 0})`
                : tab === 'profile'
                ? 'Profile & Credentials'
                : `Feedback (${me?.reviews.length || 0})`}
            </button>
          ))}
          <button
            type="button"
            onClick={() => clearPlatformSession()}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-zinc-800 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </div>

      {actionNotice && (
        <div className="p-3.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{actionNotice}</span>
        </div>
      )}

      {loadingData ? (
        <div className="p-10 text-center bg-white border border-stone-200 rounded-xl">
          <Loader2 className="w-6 h-6 animate-spin mx-auto text-blue-950" />
        </div>
      ) : activeTab === 'requests' ? (
        <div className="space-y-4">
          <div className="p-3.5 rounded-lg border border-stone-200 bg-white text-xs text-zinc-700 flex items-center gap-2">
            <Lock className="w-4 h-4 text-blue-950 shrink-0" />
            <span>
              <strong>Citizen Safety Guard:</strong> Citizens’ personal emails, residential addresses, and live GPS coordinates are never exposed in provider views. Use their selected safe communication window below.
            </span>
          </div>

          {requests.length === 0 ? (
            <div className="p-8 text-center bg-white border border-stone-200 rounded-xl text-sm text-zinc-600">
              No consultation requests assigned to this provider yet.
            </div>
          ) : (
            requests.map((r) => (
              <div key={r.bookingId} className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-100 pb-3">
                  <div>
                    <p className="font-mono text-xs text-zinc-500">
                      {r.bookingId} · {r.legalCategory} · {r.district}
                    </p>
                    <h3 className="font-serif text-lg font-bold text-zinc-950 mt-0.5">{r.citizenAlias}</h3>
                    <p className="text-xs text-zinc-600">
                      Method: {r.consultationMode} · Slot: {r.appointmentTime}
                    </p>
                  </div>
                  <span className="text-xs font-bold px-3 py-1 rounded border border-blue-200 bg-blue-50 text-blue-950 self-start">
                    {r.status}
                  </span>
                </div>

                <p className="text-sm text-zinc-800 bg-[#FAF8F5] border border-stone-200 rounded-lg p-3.5">
                  {r.summaryNote}
                </p>

                <div className="text-xs text-zinc-600 space-y-1">
                  <p>
                    <strong>Safe Contact Preference:</strong> {r.safeContactMode} ({r.safeTimeWindow})
                  </p>
                  <p className="text-emerald-900">{r.locationPrivacyNote}</p>
                </div>

                <div className="space-y-2 pt-2 border-t border-stone-100">
                  <input
                    type="text"
                    value={statusNoteMap[r.bookingId] || ''}
                    onChange={(e) => setStatusNoteMap((prev) => ({ ...prev, [r.bookingId]: e.target.value }))}
                    placeholder="Add scheduling instructions or safe office/callback note..."
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-stone-300 text-xs"
                  />

                  <div className="flex flex-wrap gap-2">
                    {r.status === 'Requested' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleRespond(r.bookingId, 'accept')}
                          className="min-h-[38px] px-4 py-1.5 rounded-lg bg-blue-950 text-white text-xs font-semibold cursor-pointer"
                        >
                          Accept Consultation
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRespond(r.bookingId, 'decline')}
                          className="min-h-[38px] px-4 py-1.5 rounded-lg border border-red-200 text-red-800 text-xs font-semibold cursor-pointer"
                        >
                          Decline
                        </button>
                      </>
                    ) : (
                      (['Scheduled', 'Completed', 'Follow-up Required', 'Cancelled'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={r.status === st}
                          onClick={() => void handleStatusChange(r.bookingId, st)}
                          className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer disabled:opacity-40 ${
                            st === 'Completed'
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                              : st === 'Cancelled'
                              ? 'border-red-200 text-red-800 bg-white'
                              : 'border-stone-300 bg-stone-50 text-zinc-900 hover:border-blue-950'
                          }`}
                        >
                          Mark {st}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      ) : activeTab === 'slots' ? (
        <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-5">
          <h3 className="font-serif text-xl font-bold text-zinc-950">Manage Consultation Availability Slots</h3>
          <form onSubmit={handleAddSlot} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end text-xs">
            <div>
              <label className="block font-semibold text-zinc-700 mb-1">Days / Schedule</label>
              <input
                type="text"
                required
                value={dayLabel}
                onChange={(e) => setDayLabel(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-zinc-700 mb-1">Time Window</label>
              <input
                type="text"
                required
                value={timeWindow}
                onChange={(e) => setTimeWindow(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-zinc-700 mb-1">Mode</label>
              <select
                value={slotMode}
                onChange={(e) => setSlotMode(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-stone-300 bg-white"
              >
                <option value="Phone">Phone</option>
                <option value="Video">Video</option>
                <option value="In-Person Office">In-Person Office</option>
                <option value="Safe Neutral Venue">Safe Neutral Venue</option>
              </select>
            </div>
            <button
              type="submit"
              className="min-h-[40px] px-4 py-2 rounded-lg bg-blue-950 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add Slot
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {(me?.slots || []).map((sl) => (
              <div key={sl.slot_id} className="p-3.5 rounded-lg border border-stone-200 bg-[#FAF8F5] flex items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-semibold text-zinc-900">{sl.day_label}</p>
                  <p className="text-zinc-600">{sl.time_window} · {sl.consultation_mode}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteSlot(sl.slot_id)}
                  aria-label="Remove slot"
                  className="p-2 text-red-700 hover:bg-red-50 rounded cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : activeTab === 'profile' ? (
        <form onSubmit={handleSaveProfile} className="bg-white border border-stone-200 rounded-xl p-6 space-y-4 text-xs">
          <h3 className="font-serif text-xl font-bold text-zinc-950">Profile &amp; Bar/Panel Qualifications</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-zinc-700 mb-1">District</label>
              <input
                type="text"
                value={editDistrict}
                onChange={(e) => setEditDistrict(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-zinc-700 mb-1">Languages</label>
              <input
                type="text"
                value={editLanguages}
                onChange={(e) => setEditLanguages(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-zinc-700 mb-1">Consultation Modes</label>
              <input
                type="text"
                value={editModes}
                onChange={(e) => setEditModes(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-zinc-700 mb-1">Years of Experience</label>
              <input
                type="number"
                value={editExp}
                onChange={(e) => setEditExp(Number(e.target.value))}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-zinc-700 mb-1">Practice Summary &amp; Trauma-Informed Approach</label>
            <textarea
              rows={3}
              value={editBio}
              onChange={(e) => setEditBio(e.target.value)}
              className="w-full p-3 rounded-lg border border-stone-300"
            />
          </div>

          <div className="pt-3 border-t border-stone-200 space-y-2">
            <p className="font-semibold text-zinc-900">Recorded Qualifications</p>
            {(me?.qualifications || []).map((q) => (
              <div key={q.qualification_id} className="p-2.5 rounded border border-stone-200 bg-[#FAF8F5] flex items-center justify-between">
                <span>
                  {q.degree_or_bar_id} — {q.issuing_authority} ({q.enrollment_year})
                </span>
                <span className={q.verified_by_admin ? 'text-emerald-800 font-semibold' : 'text-amber-800'}>
                  {q.verified_by_admin ? 'Admin Verified' : 'Pending Review'}
                </span>
              </div>
            ))}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <input
                type="text"
                value={newBarId}
                onChange={(e) => setNewBarId(e.target.value)}
                placeholder="Add Additional Degree or Panel ID"
                className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
              />
              <input
                type="text"
                value={newAuthority}
                onChange={(e) => setNewAuthority(e.target.value)}
                placeholder="Issuing Bar Council / Authority"
                className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
              />
            </div>
          </div>

          <button
            type="submit"
            className="min-h-[42px] px-5 py-2 rounded-lg bg-blue-950 text-white font-semibold cursor-pointer"
          >
            Save Provider Profile
          </button>
        </form>
      ) : (
        <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
          <h3 className="font-serif text-xl font-bold text-zinc-950">Citizen Ratings &amp; Feedback</h3>
          {(me?.reviews || []).length === 0 ? (
            <p className="text-sm text-zinc-600">No consultation reviews submitted yet.</p>
          ) : (
            <div className="space-y-3">
              {me?.reviews.map((rev) => (
                <div key={rev.review_id} className="p-4 rounded-lg border border-stone-200 bg-[#FAF8F5] space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-zinc-900 inline-flex items-center gap-1">
                      <Star className="w-3.5 h-3.5 text-amber-600 fill-amber-500" />
                      {rev.rating} / 5
                    </span>
                    <span className="text-zinc-500">{rev.appointment_time}</span>
                  </div>
                  <p className="text-sm text-zinc-800">{rev.comment}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
