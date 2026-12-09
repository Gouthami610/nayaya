import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  BadgeCheck,
  Calendar,
  CheckCircle2,
  Clock,
  Filter,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  Phone,
  Scale,
  Search,
  Shield,
  ShieldAlert,
  Star,
  UserCheck,
  X,
} from 'lucide-react';
import { apiClient, extractApiErrorMessage } from '../lib/apiClient';
import { setPlatformSession, usePlatformSession } from '../lib/authSession';
import { EmergencyResourceItem, LegalAidMap } from './LegalAidMap';

export interface MarketplaceProvider {
  providerId: string;
  fullName: string;
  providerType: string;
  serviceTier: string;
  isFreeAid: boolean;
  district: string;
  state: string;
  languages: string;
  experienceYears: number;
  consultationModes: string;
  bio: string;
  verificationStatus: string;
  ratingAvg: number;
  isDemo: boolean;
  qualifications: Array<{
    qualificationId: string;
    degreeOrBarId: string;
    issuingAuthority: string;
    enrollmentYear: number;
    verifiedByAdmin: boolean;
  }>;
  services: Array<{
    serviceId: string;
    category: string;
    title: string;
    description: string;
    feeInr: number;
    isFreeAid: boolean;
  }>;
  slots: Array<{
    slotId: string;
    dayLabel: string;
    timeWindow: string;
    consultationMode: string;
    isAvailable: boolean;
  }>;
}

interface CitizenBooking {
  bookingId: string;
  requestId: string;
  providerId: string;
  providerName: string;
  providerType: string;
  serviceTier: string;
  providerDistrict: string;
  legalCategory: string;
  district: string;
  summaryNote: string;
  consultationMode: string;
  appointmentTime: string;
  meetingOrOfficeNote: string;
  safeContactMode: string;
  safeTimeWindow: string;
  consentLocationSharing: boolean;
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
  review: {
    review_id: string;
    rating: number;
    comment: string;
    complaint_flag: number;
    complaint_status: string;
  } | null;
}

interface ServiceMarketplaceProps {
  firebaseUser: User | null;
  quotaExceeded: boolean;
  initialCategory?: string;
  initialSubTab?: 'discover' | 'bookings' | 'map';
  onAskAiForCategory?: (prompt: string) => void;
}

const GUIDED_CATEGORIES = [
  'Domestic Violence',
  'Dowry Harassment',
  'Maintenance',
  'Residence Rights',
  'Child Custody',
  'FIR / Quashing Safeguards',
];

const STATUS_SEQUENCE = ['Requested', 'Accepted', 'Scheduled', 'Completed'];

export const ServiceMarketplace: React.FC<ServiceMarketplaceProps> = ({
  firebaseUser,
  quotaExceeded,
  initialCategory = 'all',
  initialSubTab = 'discover',
  onAskAiForCategory,
}) => {
  const { user: platformUser } = usePlatformSession();
  const isCitizenAuthed =
    Boolean(firebaseUser) || (platformUser !== null && (platformUser.role === 'citizen' || platformUser.role === 'admin'));

  const [subTab, setSubTab] = useState<'discover' | 'bookings' | 'map'>(initialSubTab);
  const [providers, setProviders] = useState<MarketplaceProvider[]>([]);
  const [resources, setResources] = useState<EmergencyResourceItem[]>([]);
  const [loadingProviders, setLoadingProviders] = useState(true);
  const [bookings, setBookings] = useState<CitizenBooking[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(false);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [districtFilter, setDistrictFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState(initialCategory);
  const [modeFilter, setModeFilter] = useState('all');
  const [tierFilter, setTierFilter] = useState<'all' | 'free' | 'paid'>('all');
  const [availableOnly, setAvailableOnly] = useState(false);

  // Booking drawer state
  const [selectedProvider, setSelectedProvider] = useState<MarketplaceProvider | null>(null);
  const [reqCategory, setReqCategory] = useState('Domestic Violence');
  const [reqSlotId, setReqSlotId] = useState('');
  const [reqMode, setReqMode] = useState('Phone');
  const [reqDistrict, setReqDistrict] = useState('Bengaluru Urban');
  const [reqSafeContact, setReqSafeContact] = useState('Masked Callback Window Only');
  const [reqSafeWindow, setReqSafeWindow] = useState('11:00 AM - 01:00 PM');
  const [reqSummary, setReqSummary] = useState('');
  const [reqLocationConsent, setReqLocationConsent] = useState(false);
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [requestNotice, setRequestNotice] = useState<string | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);

  // Inline quick citizen auth if needed
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Review state
  const [reviewTargetId, setReviewTargetId] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewComplaintFlag, setReviewComplaintFlag] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);

  useEffect(() => {
    if (initialCategory && initialCategory !== 'all') {
      setCategoryFilter(initialCategory);
      setReqCategory(initialCategory);
    }
  }, [initialCategory]);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const fetchProviders = useCallback(async () => {
    setLoadingProviders(true);
    try {
      const res = await apiClient.get<{ providers: MarketplaceProvider[] }>('/marketplace/providers', {
        params: {
          district: districtFilter !== 'all' ? districtFilter : undefined,
          category: categoryFilter !== 'all' ? categoryFilter : undefined,
          mode: modeFilter !== 'all' ? modeFilter : undefined,
          tier: tierFilter !== 'all' ? tierFilter : undefined,
          availableOnly: availableOnly ? 'true' : undefined,
          search: searchTerm.trim() || undefined,
        },
      });
      setProviders(res.data.providers);
    } catch {
      setProviders([]);
    } finally {
      setLoadingProviders(false);
    }
  }, [districtFilter, categoryFilter, modeFilter, tierFilter, availableOnly, searchTerm]);

  const fetchResources = useCallback(async () => {
    try {
      const res = await apiClient.get<{ resources: EmergencyResourceItem[] }>('/emergency-resources');
      setResources(res.data.resources);
    } catch {
      setResources([]);
    }
  }, []);

  const fetchBookings = useCallback(async () => {
    if (!isCitizenAuthed) {
      setBookings([]);
      return;
    }
    setLoadingBookings(true);
    try {
      const res = await apiClient.get<{ bookings: CitizenBooking[] }>('/citizen/bookings');
      setBookings(res.data.bookings);
    } catch {
      setBookings([]);
    } finally {
      setLoadingBookings(false);
    }
  }, [isCitizenAuthed]);

  useEffect(() => {
    void fetchProviders();
  }, [fetchProviders]);

  useEffect(() => {
    void fetchResources();
  }, [fetchResources]);

  useEffect(() => {
    void fetchBookings();
  }, [fetchBookings]);

  const distinctDistricts = useMemo(() => {
    const set = new Set<string>(['Bengaluru Urban', 'Mysuru', 'Hyderabad', 'New Delhi', 'Vijayawada', 'Mumbai']);
    providers.forEach((p) => set.add(p.district));
    return Array.from(set).sort();
  }, [providers]);

  const openBookingDrawer = (p: MarketplaceProvider) => {
    setSelectedProvider(p);
    setRequestError(null);
    setRequestNotice(null);
    const firstSlot = p.slots.find((s) => s.isAvailable);
    setReqSlotId(firstSlot?.slotId || '');
    setReqMode(firstSlot?.consultationMode || p.consultationModes.split(',')[0]?.trim() || 'Phone');
    setReqDistrict(p.district);
    if (categoryFilter !== 'all') {
      setReqCategory(categoryFilter);
    } else if (p.services[0]?.category) {
      setReqCategory(p.services[0].category);
    }
  };

  const handleCitizenAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const endpoint = authMode === 'register' ? '/auth/register' : '/auth/login';
      const payload =
        authMode === 'register'
          ? { name: authName, email: authEmail, password: authPassword, role: 'citizen', district: reqDistrict }
          : { email: authEmail, password: authPassword };
      const res = await apiClient.post(endpoint, payload);
      setPlatformSession(res.data.token, res.data.user);
      setAuthPassword('');
    } catch (err) {
      setAuthError(extractApiErrorMessage(err, 'Authentication failed.'));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleDemoCitizenSwitch = async (demoUserId: string) => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await apiClient.post('/auth/demo-session', { userId: demoUserId });
      setPlatformSession(res.data.token, res.data.user);
    } catch (err) {
      setAuthError(extractApiErrorMessage(err, 'Unable to start demo citizen session.'));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProvider) return;
    setRequestError(null);
    setSubmittingRequest(true);
    try {
      await apiClient.post('/citizen/requests', {
        providerId: selectedProvider.providerId,
        slotId: reqSlotId || undefined,
        legalCategory: reqCategory,
        district: reqDistrict,
        summaryNote: reqSummary,
        consultationMode: reqMode,
        safeContactMode: reqSafeContact,
        safeTimeWindow: reqSafeWindow,
        consentLocationSharing: reqLocationConsent,
      });
      setRequestNotice('Consultation request submitted cleanly. You can track live acceptance & scheduling in My Requests & Bookings.');
      setReqSummary('');
      await fetchBookings();
      setTimeout(() => {
        setSelectedProvider(null);
        setSubTab('bookings');
      }, 900);
    } catch (err) {
      setRequestError(extractApiErrorMessage(err, 'Unable to submit request.'));
    } finally {
      setSubmittingRequest(false);
    }
  };

  const handleCancelBooking = async (bookingId: string) => {
    try {
      await apiClient.patch(`/citizen/bookings/${bookingId}/cancel`, {
        reason: 'Cancelled by citizen from My Bookings.',
      });
      await fetchBookings();
    } catch {
      // ignore
    }
  };

  const handleSubmitReview = async (bookingId: string) => {
    setReviewBusy(true);
    try {
      await apiClient.post(`/citizen/bookings/${bookingId}/review`, {
        rating: reviewRating,
        comment: reviewComment,
        complaintFlag: reviewComplaintFlag,
      });
      setReviewTargetId(null);
      setReviewComment('');
      setReviewComplaintFlag(false);
      await fetchBookings();
      await fetchProviders();
    } catch {
      // ignore
    } finally {
      setReviewBusy(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Header & Workspace Switcher */}
      <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
              Verified Legal Aid · Private Counsel · Women Support Coordination
            </p>
            <h2 className="font-serif text-2xl sm:text-3xl font-bold text-blue-950">
              Legal Service Marketplace &amp; Consultation Booking
            </h2>
            <p className="text-sm text-zinc-600 max-w-2xl">
              Discover free government legal aid (<span className="font-semibold text-emerald-900">NALSA / DLSA</span>)
              alongside private advocates, book a safe consultation slot, and locate nearby official centres.
            </p>
          </div>

          <div className="inline-flex p-1 bg-stone-100 border border-stone-200 rounded-lg self-start shrink-0">
            <button
              type="button"
              onClick={() => setSubTab('discover')}
              className={`min-h-[40px] px-3.5 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'discover' ? 'bg-blue-950 text-white' : 'text-zinc-700 hover:text-zinc-950'
              }`}
            >
              Find Providers ({providers.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('bookings')}
              className={`min-h-[40px] px-3.5 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'bookings' ? 'bg-blue-950 text-white' : 'text-zinc-700 hover:text-zinc-950'
              }`}
            >
              My Bookings ({bookings.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('map')}
              className={`min-h-[40px] px-3.5 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'map' ? 'bg-blue-950 text-white' : 'text-zinc-700 hover:text-zinc-950'
              }`}
            >
              Support Centres Map
            </button>
          </div>
        </div>

        {/* Prototype Disclosure Banner */}
        <div className="p-3.5 rounded-lg bg-[#FAF8F5] border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-zinc-700">
          <span>
            <strong>Demonstration Notice:</strong> Providers listed in this prototype are{' '}
            <strong>Demo Providers</strong> illustrating free government legal aid vs. private fee transparency.
          </span>
          <span className="inline-flex items-center gap-1.5 text-emerald-900 font-medium shrink-0">
            <Lock className="w-3.5 h-3.5" />
            Live user GPS never exposed to providers
          </span>
        </div>
      </div>

      {/* TAB 1: DISCOVERY MARKETPLACE */}
      {subTab === 'discover' && (
        <div className="space-y-6">
          {/* Guided Legal Categories */}
          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-700">
                Step 1 · Select Your Legal Support Category
              </p>
              {categoryFilter !== 'all' && onAskAiForCategory && (
                <button
                  type="button"
                  onClick={() =>
                    onAskAiForCategory(`What are my verified Indian legal rights regarding ${categoryFilter}?`)
                  }
                  className="text-xs font-semibold text-blue-900 hover:underline cursor-pointer"
                >
                  Ask AI Legal Assistant about {categoryFilter} →
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`min-h-[40px] px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                  categoryFilter === 'all'
                    ? 'bg-blue-950 text-white border-blue-950'
                    : 'bg-[#FAF8F5] text-zinc-800 border-stone-200 hover:border-stone-400'
                }`}
              >
                All Categories
              </button>
              {GUIDED_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    categoryFilter === cat
                      ? 'bg-blue-950 text-white border-blue-950'
                      : 'bg-[#FAF8F5] text-zinc-800 border-stone-200 hover:border-stone-400'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Filter Bar */}
          <div className="bg-white border border-stone-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div className="lg:col-span-2">
              <label htmlFor="mp-search" className="block text-xs font-semibold text-zinc-700 mb-1">
                Search Advocate, Language, or District
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-3" />
                <input
                  id="mp-search"
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="e.g., Kannada, DLSA, Bengaluru, Maintenance..."
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-lg border border-stone-300 text-sm text-zinc-900"
                />
              </div>
            </div>

            <div>
              <label htmlFor="mp-district" className="block text-xs font-semibold text-zinc-700 mb-1">
                District
              </label>
              <select
                id="mp-district"
                value={districtFilter}
                onChange={(e) => setDistrictFilter(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300 bg-white text-sm text-zinc-900"
              >
                <option value="all">All Districts</option>
                {distinctDistricts.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="mp-mode" className="block text-xs font-semibold text-zinc-700 mb-1">
                Consultation Method
              </label>
              <select
                id="mp-mode"
                value={modeFilter}
                onChange={(e) => setModeFilter(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300 bg-white text-sm text-zinc-900"
              >
                <option value="all">Any Method</option>
                <option value="Phone">Phone Callback</option>
                <option value="Video">Video Call</option>
                <option value="In-Person Office">In-Person Office</option>
                <option value="Safe Neutral Venue">Safe Neutral Venue</option>
              </select>
            </div>

            <div>
              <label htmlFor="mp-tier" className="block text-xs font-semibold text-zinc-700 mb-1">
                Free Aid vs Paid
              </label>
              <select
                id="mp-tier"
                value={tierFilter}
                onChange={(e) => setTierFilter(e.target.value as 'all' | 'free' | 'paid')}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300 bg-white text-sm text-zinc-900"
              >
                <option value="all">All Providers</option>
                <option value="free">Free Govt / NGO Legal Aid Only</option>
                <option value="paid">Private Paid Counsel Only</option>
              </select>
            </div>

            <div className="lg:col-span-5 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100">
              <label className="inline-flex items-center gap-2 text-xs text-zinc-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={availableOnly}
                  onChange={(e) => setAvailableOnly(e.target.checked)}
                  className="w-4 h-4 rounded border-stone-300"
                />
                Show providers with open consultation slots only
              </label>
              <span className="text-xs text-zinc-500 inline-flex items-center gap-1">
                <Filter className="w-3.5 h-3.5" />
                {providers.length} verified provider(s) matched
              </span>
            </div>
          </div>

          {/* Providers Grid */}
          {loadingProviders ? (
            <div className="p-12 text-center bg-white border border-stone-200 rounded-xl">
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-blue-950" />
              <p className="text-sm text-zinc-600 mt-2">Loading verified legal aid &amp; advocates...</p>
            </div>
          ) : providers.length === 0 ? (
            <div className="p-10 text-center bg-white border border-stone-200 rounded-xl space-y-2">
              <p className="font-serif text-lg font-semibold text-zinc-900">
                No verified providers match those exact filters
              </p>
              <p className="text-sm text-zinc-600">
                Try clearing the district filter or call NALSA Free Legal Aid on <strong>15100</strong>.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {providers.map((p) => {
                const lowestFee = p.services.length > 0 ? Math.min(...p.services.map((s) => s.feeInr)) : 0;
                const openSlotsCount = p.slots.filter((s) => s.isAvailable).length;
                return (
                  <article
                    key={p.providerId}
                    className="bg-white border border-stone-200 rounded-xl p-6 flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-3">
                      {/* Tier Header Row (Zero-Pill clean indicator) */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-100">
                        <span
                          className={`text-xs font-bold uppercase tracking-wider px-2 py-1 rounded border ${
                            p.isFreeAid
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                              : 'border-stone-300 bg-stone-50 text-zinc-800'
                          }`}
                        >
                          {p.isFreeAid ? 'Free Government / NGO Legal Aid' : `Private Paid · From ₹${lowestFee}`}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-950">
                          <BadgeCheck className="w-4 h-4 text-blue-800" />
                          Verified {p.isDemo ? '· Demo Provider' : ''}
                        </span>
                      </div>

                      <div>
                        <h3 className="font-serif text-xl font-bold text-zinc-950">{p.fullName}</h3>
                        <p className="text-xs font-medium text-zinc-600 mt-0.5">
                          {p.providerType} · {p.district}, {p.state} · {p.experienceYears} yrs exp
                        </p>
                      </div>

                      <p className="text-sm text-zinc-700 leading-relaxed">{p.bio}</p>

                      {/* Metadata rows with quiet separators */}
                      <div className="text-xs text-zinc-700 space-y-1.5 bg-[#FAF8F5] border border-stone-200 rounded-lg p-3.5">
                        <p>
                          <strong>Languages:</strong> {p.languages}
                        </p>
                        <p>
                          <strong>Consultation Modes:</strong> {p.consultationModes}
                        </p>
                        {p.qualifications[0] && (
                          <p>
                            <strong>Credential:</strong> {p.qualifications[0].degreeOrBarId} (
                            {p.qualifications[0].issuingAuthority})
                          </p>
                        )}
                        <p>
                          <strong>Services:</strong>{' '}
                          {p.services.map((s) => `${s.category} (${s.isFreeAid ? 'Free' : `₹${s.feeInr}`})`).join(' · ')}
                        </p>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-stone-200 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-4 text-xs text-zinc-600">
                        <span className="inline-flex items-center gap-1 font-mono font-semibold text-zinc-900 tabular-nums">
                          <Star className="w-3.5 h-3.5 text-amber-600 fill-amber-500" />
                          {p.ratingAvg > 0 ? p.ratingAvg.toFixed(1) : 'New'}
                        </span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Calendar className="w-3.5 h-3.5 text-blue-950" />
                          {openSlotsCount} open slot(s)
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => openBookingDrawer(p)}
                        className="min-h-[44px] px-5 py-2.5 rounded-lg bg-blue-950 text-white text-xs font-semibold hover:bg-blue-900 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Request Consultation
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MY BOOKINGS & REQUEST HISTORY */}
      {subTab === 'bookings' && (
        <div className="space-y-5">
          {!isCitizenAuthed ? (
            <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4 max-w-xl">
              <h3 className="font-serif text-xl font-bold text-zinc-950">
                Sign In to View Your Private Requests &amp; Bookings
              </h3>
              <p className="text-sm text-zinc-600">
                Sign in with your Citizen account (or switch to a Demonstration Citizen profile below to preview how consultation tracking works).
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleDemoCitizenSwitch('demo_user_01')}
                  disabled={authBusy}
                  className="min-h-[42px] px-4 py-2 rounded-lg bg-blue-950 text-white text-xs font-semibold cursor-pointer"
                >
                  Preview as Demo Citizen (Asha R.)
                </button>
                <button
                  type="button"
                  onClick={() => void handleDemoCitizenSwitch('demo_user_02')}
                  disabled={authBusy}
                  className="min-h-[42px] px-4 py-2 rounded-lg border border-stone-300 bg-white text-zinc-900 text-xs font-semibold cursor-pointer"
                >
                  Preview as Demo Citizen (Lakshmi K.)
                </button>
              </div>
              {authError && <p className="text-xs text-red-700">{authError}</p>}
            </div>
          ) : loadingBookings ? (
            <div className="p-10 text-center bg-white border border-stone-200 rounded-xl">
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-blue-950" />
            </div>
          ) : bookings.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-xl p-8 text-center space-y-3">
              <p className="font-serif text-lg font-semibold text-zinc-900">
                No consultation bookings yet
              </p>
              <p className="text-sm text-zinc-600">
                Find a verified free government legal aid advocate or private counsel to request your first safe consultation.
              </p>
              <button
                type="button"
                onClick={() => setSubTab('discover')}
                className="min-h-[42px] px-5 py-2 rounded-lg bg-blue-950 text-white text-xs font-semibold cursor-pointer"
              >
                Browse Legal Providers
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {bookings.map((b) => {
                const currentIdx = STATUS_SEQUENCE.indexOf(b.status);
                const canReview =
                  !b.review && (b.status === 'Completed' || b.status === 'Follow-up Required' || b.status === 'Cancelled');
                const canCancel = b.status === 'Requested' || b.status === 'Accepted' || b.status === 'Scheduled';

                return (
                  <div key={b.bookingId} className="bg-white border border-stone-200 rounded-xl p-5 sm:p-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 pb-4">
                      <div>
                        <p className="text-xs font-mono text-zinc-500">
                          {b.bookingId} · {b.legalCategory}
                        </p>
                        <h3 className="font-serif text-xl font-bold text-zinc-950 mt-0.5">{b.providerName}</h3>
                        <p className="text-xs text-zinc-600">
                          {b.serviceTier} · {b.consultationMode} · {b.appointmentTime}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-bold px-3 py-1.5 rounded-lg border self-start sm:self-center ${
                          b.status === 'Completed'
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                            : b.status === 'Cancelled'
                            ? 'border-red-200 bg-red-50 text-red-900'
                            : b.status === 'Follow-up Required'
                            ? 'border-amber-300 bg-amber-50 text-amber-900'
                            : 'border-blue-300 bg-blue-50 text-blue-950'
                        }`}
                      >
                        Status: {b.status}
                      </span>
                    </div>

                    {/* Visual Progress Bar */}
                    {b.status !== 'Cancelled' && (
                      <div className="grid grid-cols-4 gap-2 text-center text-[11px]">
                        {STATUS_SEQUENCE.map((step, idx) => {
                          const reached = b.status === 'Follow-up Required' ? idx <= 2 : currentIdx >= idx;
                          return (
                            <div
                              key={step}
                              className={`py-2 px-1 rounded border font-semibold ${
                                reached
                                  ? 'border-blue-950 bg-blue-950 text-white'
                                  : 'border-stone-200 bg-stone-50 text-zinc-500'
                              }`}
                            >
                              {step}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-zinc-700">
                      <div className="p-3.5 rounded-lg bg-[#FAF8F5] border border-stone-200 space-y-1.5">
                        <p className="font-semibold text-zinc-900">Safe Communication &amp; Privacy Settings</p>
                        <p>Preferred Contact: {b.safeContactMode}</p>
                        <p>Safe Time Window: {b.safeTimeWindow}</p>
                        <p>District Shared: {b.district} (Live GPS strictly hidden)</p>
                        {b.meetingOrOfficeNote && (
                          <p className="pt-1 text-blue-950 font-medium">Note: {b.meetingOrOfficeNote}</p>
                        )}
                      </div>

                      <div className="p-3.5 rounded-lg bg-white border border-stone-200 space-y-1.5">
                        <p className="font-semibold text-zinc-900">Booking Status Timeline</p>
                        <div className="space-y-1.5 max-h-32 overflow-y-auto">
                          {b.statusHistory.map((h) => (
                            <div key={h.history_id} className="text-[11px] border-l-2 border-stone-300 pl-2.5">
                              <span className="font-semibold text-zinc-900">{h.status}</span>{' '}
                              <span className="text-zinc-500">({h.changed_by_role})</span> — {h.note}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Actions: Cancel or Submit Review / Complaint */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100">
                      {b.review ? (
                        <div className="text-xs text-zinc-700 flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                          <span>
                            Feedback submitted ({b.review.rating}/5)
                            {b.review.complaint_flag === 1 && ` · Complaint Status: ${b.review.complaint_status}`}
                          </span>
                        </div>
                      ) : canReview ? (
                        <button
                          type="button"
                          onClick={() => setReviewTargetId(reviewTargetId === b.bookingId ? null : b.bookingId)}
                          className="min-h-[40px] px-4 py-2 rounded-lg border border-blue-900 text-blue-950 text-xs font-semibold hover:bg-blue-50 cursor-pointer"
                        >
                          Rate Consultation / Report Concern
                        </button>
                      ) : (
                        <span className="text-xs text-zinc-500">Review opens once consultation completes.</span>
                      )}

                      {canCancel && (
                        <button
                          type="button"
                          onClick={() => void handleCancelBooking(b.bookingId)}
                          className="min-h-[40px] px-4 py-2 rounded-lg border border-red-200 text-red-800 text-xs font-semibold hover:bg-red-50 cursor-pointer"
                        >
                          Cancel Request
                        </button>
                      )}
                    </div>

                    {/* Inline Review / Complaint Form */}
                    {reviewTargetId === b.bookingId && (
                      <div className="p-4 rounded-lg bg-[#FAF8F5] border border-stone-300 space-y-3">
                        <p className="text-xs font-semibold text-zinc-900">Share Consultation Feedback or Escalate an Issue</p>
                        <div className="flex flex-wrap items-center gap-4">
                          <label className="text-xs text-zinc-700">
                            Rating:
                            <select
                              value={reviewRating}
                              onChange={(e) => setReviewRating(Number(e.target.value))}
                              className="ml-2 px-2 py-1 rounded border border-stone-300 bg-white text-xs"
                            >
                              {[5, 4, 3, 2, 1].map((n) => (
                                <option key={n} value={n}>
                                  {n} Star{n > 1 ? 's' : ''}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="inline-flex items-center gap-2 text-xs text-red-900 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={reviewComplaintFlag}
                              onChange={(e) => setReviewComplaintFlag(e.target.checked)}
                              className="w-4 h-4 rounded border-red-300"
                            />
                            Flag for Administrator Complaint Review
                          </label>
                        </div>
                        <textarea
                          rows={2}
                          value={reviewComment}
                          onChange={(e) => setReviewComment(e.target.value)}
                          placeholder="Share feedback on clarity, fee transparency, or safety..."
                          className="w-full p-2.5 rounded-lg border border-stone-300 bg-white text-xs text-zinc-900"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={reviewBusy}
                            onClick={() => void handleSubmitReview(b.bookingId)}
                            className="min-h-[38px] px-4 py-1.5 rounded-lg bg-blue-950 text-white text-xs font-semibold cursor-pointer"
                          >
                            {reviewBusy ? 'Submitting...' : 'Submit Feedback'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setReviewTargetId(null)}
                            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-xs cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: INTERACTIVE MAP & EMERGENCY RESOURCES */}
      {subTab === 'map' && (
        <LegalAidMap resources={resources} quotaExceeded={quotaExceeded} />
      )}

      {/* BOOKING MODAL / DRAWER */}
      {selectedProvider && (
        <div
          className="fixed inset-0 z-50 bg-zinc-950/50 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Request Consultation"
        >
          <div className="bg-white border border-stone-300 rounded-xl max-w-xl w-full p-6 space-y-5 my-8">
            <div className="flex items-start justify-between gap-3 border-b border-stone-200 pb-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-950">
                  {selectedProvider.isFreeAid ? 'Free Legal Aid Request' : 'Private Consultation Request'}
                </p>
                <h3 className="font-serif text-xl font-bold text-zinc-950">{selectedProvider.fullName}</h3>
                <p className="text-xs text-zinc-600">
                  {selectedProvider.providerType} · {selectedProvider.district}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProvider(null)}
                aria-label="Close booking dialog"
                className="p-2 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5 text-zinc-600" />
              </button>
            </div>

            {!isCitizenAuthed ? (
              <div className="space-y-4">
                <div className="p-3.5 rounded-lg bg-[#FAF8F5] border border-stone-200 text-xs text-zinc-700 space-y-2">
                  <p className="font-semibold text-zinc-950">Sign in as a Citizen to submit &amp; track your consultation safely</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={() => void handleDemoCitizenSwitch('demo_user_01')}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-blue-950 text-white text-xs font-semibold cursor-pointer"
                    >
                      Quick Demo Citizen (Asha R.)
                    </button>
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={() => void handleDemoCitizenSwitch('demo_user_02')}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-stone-300 bg-white text-zinc-900 text-xs font-semibold cursor-pointer"
                    >
                      Quick Demo Citizen (Lakshmi K.)
                    </button>
                  </div>
                </div>

                <form onSubmit={handleCitizenAuth} className="space-y-3 border-t border-stone-200 pt-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-zinc-900">
                      {authMode === 'login' ? 'Or Sign In with Email' : 'Or Create a Citizen Account'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}
                      className="text-xs font-semibold text-blue-900 hover:underline cursor-pointer"
                    >
                      {authMode === 'login' ? 'Create Account' : 'Existing User Sign In'}
                    </button>
                  </div>
                  {authMode === 'register' && (
                    <input
                      type="text"
                      required
                      value={authName}
                      onChange={(e) => setAuthName(e.target.value)}
                      placeholder="Your Display Name or Safe Alias"
                      className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-stone-300 text-xs"
                    />
                  )}
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="Email address"
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-stone-300 text-xs"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="Password (min 8 characters)"
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-stone-300 text-xs"
                  />
                  {authError && <p className="text-xs text-red-700">{authError}</p>}
                  <button
                    type="submit"
                    disabled={authBusy}
                    className="w-full min-h-[42px] rounded-lg bg-blue-950 text-white text-xs font-semibold cursor-pointer"
                  >
                    {authBusy ? 'Authenticating...' : authMode === 'login' ? 'Sign In & Continue' : 'Register & Continue'}
                  </button>
                </form>
              </div>
            ) : (
              <form onSubmit={handleSubmitBooking} className="space-y-3.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">Legal Category</label>
                    <select
                      value={reqCategory}
                      onChange={(e) => setReqCategory(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-stone-300 bg-white"
                    >
                      {GUIDED_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">Consultation Method</label>
                    <select
                      value={reqMode}
                      onChange={(e) => setReqMode(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-stone-300 bg-white"
                    >
                      {selectedProvider.consultationModes.split(',').map((m) => (
                        <option key={m.trim()} value={m.trim()}>
                          {m.trim()}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {selectedProvider.slots.filter((s) => s.isAvailable).length > 0 && (
                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">Select Available Slot</label>
                    <select
                      value={reqSlotId}
                      onChange={(e) => setReqSlotId(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-stone-300 bg-white"
                    >
                      {selectedProvider.slots
                        .filter((s) => s.isAvailable)
                        .map((sl) => (
                          <option key={sl.slotId} value={sl.slotId}>
                            {sl.dayLabel} · {sl.timeWindow} ({sl.consultationMode})
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">Safe Communication Preference</label>
                    <select
                      value={reqSafeContact}
                      onChange={(e) => setReqSafeContact(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-stone-300 bg-white"
                    >
                      <option value="In-App Safe Note Only">In-App Safe Note Only (No calls)</option>
                      <option value="Masked Callback Window Only">Masked Callback During Safe Hours</option>
                      <option value="Visit DLSA / Safe Office Only">In-Person Office / DLSA Only</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">Safe Contact Hours</label>
                    <input
                      type="text"
                      value={reqSafeWindow}
                      onChange={(e) => setReqSafeWindow(e.target.value)}
                      placeholder="e.g., 11:00 AM - 01:00 PM"
                      className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-stone-300"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">
                    Brief Description of Support Needed (Avoid sensitive personal IDs)
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={reqSummary}
                    onChange={(e) => setReqSummary(e.target.value)}
                    placeholder="Briefly explain what legal guidance you need (e.g., applying for maintenance or residence order)..."
                    className="w-full p-3 rounded-lg border border-stone-300 text-zinc-900"
                  />
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-lg bg-[#FAF8F5] border border-stone-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reqLocationConsent}
                    onChange={(e) => setReqLocationConsent(e.target.checked)}
                    className="w-4 h-4 mt-0.5 rounded border-stone-300 shrink-0"
                  />
                  <span className="text-zinc-700 leading-snug">
                    Share my general district (<strong>{reqDistrict}</strong>) to match local court jurisdiction. Live home address &amp; exact GPS are <strong>never exposed</strong> to providers.
                  </span>
                </label>

                {requestError && <p className="text-red-700">{requestError}</p>}
                {requestNotice && <p className="text-emerald-800 font-semibold">{requestNotice}</p>}

                <div className="flex items-center justify-end gap-3 pt-2 border-t border-stone-200">
                  <button
                    type="button"
                    onClick={() => setSelectedProvider(null)}
                    className="min-h-[42px] px-4 py-2 rounded-lg border border-stone-300 bg-white font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingRequest}
                    className="min-h-[42px] px-5 py-2 rounded-lg bg-blue-950 text-white font-semibold hover:bg-blue-900 cursor-pointer"
                  >
                    {submittingRequest ? 'Submitting Request...' : 'Confirm Booking Request'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
