import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Compass,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  PhoneCall,
  Scale,
  Search,
} from 'lucide-react';
import { LEGAL_AID_RESOURCES, LEGAL_CORPUS, LegalAidResource, LegalKnowledgeDoc } from '../data/legalCorpus';
import { apiClient, extractApiErrorMessage } from '../lib/apiClient';

interface LegalResourcesProps {
  initialTab?: 'rights' | 'directory';
  onAskAboutTopic: (prompt: string) => void;
}

export const LegalResources: React.FC<LegalResourcesProps> = ({ initialTab = 'rights', onAskAboutTopic }) => {
  const [activeTab, setActiveTab] = useState<'rights' | 'directory'>(initialTab);
  const [selectedState, setSelectedState] = useState<string>('All');
  const [districtFilter, setDistrictFilter] = useState<string>('');
  const [resources, setResources] = useState<LegalAidResource[]>(LEGAL_AID_RESOURCES);
  const [corpus, setCorpus] = useState<LegalKnowledgeDoc[]>(LEGAL_CORPUS);
  const [imgErr1, setImgErr1] = useState(false);
  const [imgErr2, setImgErr2] = useState(false);

  // Maps Grounded Nearby Support Finder
  const [nearbyCity, setNearbyCity] = useState('');
  const [nearbyCategory, setNearbyCategory] = useState('Sakhi One Stop Centre');
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbyError, setNearbyError] = useState<string | null>(null);
  const [nearbyFallback, setNearbyFallback] = useState<{
    directMapsUrl?: string;
    verifiedDirectoryMatches?: LegalAidResource[];
  } | null>(null);
  const [nearbyResult, setNearbyResult] = useState<{
    summaryText: string;
    places: Array<{ title: string; uri: string; snippet?: string }>;
  } | null>(null);

  // Google Search Grounded Official Legal Web Search
  const [portalQuery, setPortalQuery] = useState('');
  const [portalLoading, setPortalLoading] = useState(false);
  const [portalError, setPortalError] = useState<string | null>(null);
  const [portalFallbackLinks, setPortalFallbackLinks] = useState<Array<{ title: string; uri: string }>>([]);
  const [portalResult, setPortalResult] = useState<{
    summaryText: string;
    sources: Array<{ title: string; uri: string }>;
  } | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    let active = true;
    apiClient
      .get<{ resources: LegalAidResource[]; corpus: LegalKnowledgeDoc[] }>('/resources', {
        params: {
          state: selectedState === 'All' ? '' : selectedState,
          district: districtFilter,
        },
      })
      .then(({ data }) => {
        if (active) {
          setResources(data.resources);
          setCorpus(data.corpus);
        }
      })
      .catch(() => {
        // Fallback to local verified constants if offline
      });
    return () => {
      active = false;
    };
  }, [selectedState, districtFilter]);

  const handleNearbyErrorPayload = (err: unknown) => {
    setNearbyError(extractApiErrorMessage(err, 'Unable to look up nearby centres.'));
    const data = (err as { response?: { data?: { directMapsUrl?: string; verifiedDirectoryMatches?: LegalAidResource[] } } })
      ?.response?.data;
    if (data?.directMapsUrl || data?.verifiedDirectoryMatches?.length) {
      setNearbyFallback({
        directMapsUrl: data.directMapsUrl,
        verifiedDirectoryMatches: data.verifiedDirectoryMatches,
      });
    } else {
      const target = nearbyCity.trim()
        ? `${nearbyCategory} near ${nearbyCity.trim()}, India`
        : `${nearbyCategory} India`;
      setNearbyFallback({
        directMapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(target)}`,
        verifiedDirectoryMatches: LEGAL_AID_RESOURCES.slice(0, 3),
      });
    }
  };

  const handleNearbyLookup = async (useCoords: boolean) => {
    setNearbyError(null);
    setNearbyFallback(null);

    if (useCoords) {
      if (!navigator.geolocation) {
        setNearbyError('Browser location is unavailable. Please type your city or district name.');
        return;
      }
      setNearbyLoading(true);
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          try {
            const { data } = await apiClient.post<{
              summaryText: string;
              places: Array<{ title: string; uri: string; snippet?: string }>;
            }>('/resources/nearby', {
              locationQuery: nearbyCity.trim(),
              category: nearbyCategory,
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
            });
            setNearbyResult(data);
          } catch (err) {
            handleNearbyErrorPayload(err);
          } finally {
            setNearbyLoading(false);
          }
        },
        () => {
          setNearbyLoading(false);
          setNearbyError('Location permission denied. Please enter a city or district name instead.');
        },
        { timeout: 10000 }
      );
      return;
    }

    if (!nearbyCity.trim()) {
      setNearbyError('Please enter your city or district name, or tap GPS.');
      return;
    }

    setNearbyLoading(true);
    try {
      const { data } = await apiClient.post<{
        summaryText: string;
        places: Array<{ title: string; uri: string; snippet?: string }>;
      }>('/resources/nearby', {
        locationQuery: nearbyCity.trim(),
        category: nearbyCategory,
      });
      setNearbyResult(data);
    } catch (err) {
      handleNearbyErrorPayload(err);
    } finally {
      setNearbyLoading(false);
    }
  };

  const handlePortalSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!portalQuery.trim() || portalLoading) return;
    setPortalError(null);
    setPortalFallbackLinks([]);
    setPortalLoading(true);
    try {
      const { data } = await apiClient.post<{
        summaryText: string;
        sources: Array<{ title: string; uri: string }>;
      }>('/resources/search', { query: portalQuery.trim() });
      setPortalResult(data);
    } catch (err) {
      setPortalError(extractApiErrorMessage(err, 'Unable to search official portals right now.'));
      const data = (err as { response?: { data?: { verifiedPortalLinks?: Array<{ title: string; uri: string }> } } })
        ?.response?.data;
      if (Array.isArray(data?.verifiedPortalLinks)) {
        setPortalFallbackLinks(data.verifiedPortalLinks);
      }
    } finally {
      setPortalLoading(false);
    }
  };

  const states = ['All', 'Karnataka', 'Telangana', 'Andhra Pradesh', 'Delhi', 'Maharashtra', 'Tamil Nadu'];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-stone-200 pb-6">
        <div>
          <h2 className="font-serif text-3xl font-semibold text-zinc-950">
            Know Your Rights & Verified Legal Aid
          </h2>
          <p className="text-sm text-zinc-600 mt-1 max-w-2xl">
            Plain-language explanations of Indian women’s legal protections alongside verified NALSA, State, and District Legal Services Authorities.
          </p>
        </div>

        <div className="inline-flex p-1 bg-stone-200/70 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setActiveTab('rights')}
            className={`min-h-[40px] px-4 py-1.5 rounded-md text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'rights' ? 'bg-white text-zinc-950 shadow-sm' : 'text-zinc-700 hover:text-zinc-950'
            }`}
          >
            Learn Women’s Rights
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('directory')}
            className={`min-h-[40px] px-4 py-1.5 rounded-md text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'directory' ? 'bg-white text-zinc-950 shadow-sm' : 'text-zinc-700 hover:text-zinc-950'
            }`}
          >
            Find Legal Help (NALSA / DLSA)
          </button>
        </div>
      </div>

      {activeTab === 'rights' ? (
        <div className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white border border-stone-200 rounded-xl overflow-hidden flex flex-col">
              <div className="h-52 bg-stone-100 overflow-hidden">
                {!imgErr1 ? (
                  <img
                    src="/src/assets/images/rights_counselor_support_1796270942253.jpg"
                    alt="Legal aid advocate explaining rights clearly"
                    referrerPolicy="no-referrer"
                    onError={() => setImgErr1(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-stone-100">
                    <Scale className="w-10 h-10 text-blue-900" />
                  </div>
                )}
              </div>
              <div className="p-6 space-y-2">
                <p className="text-xs text-zinc-500">Section 12(c) · Legal Services Authorities Act, 1987</p>
                <h3 className="text-xl font-semibold text-zinc-950">Every Woman Has a Right to Free Legal Aid</h3>
                <p className="text-sm text-zinc-700 leading-relaxed">
                  Regardless of income, every woman in India is entitled to free legal representation, court fee exemptions, and assistance through NALSA and District Legal Services Authorities.
                </p>
              </div>
            </div>

            <div className="bg-white border border-stone-200 rounded-xl overflow-hidden flex flex-col">
              <div className="h-52 bg-stone-100 overflow-hidden">
                {!imgErr2 ? (
                  <img
                    src="/src/assets/images/community_legal_clinic_1796270943632.jpg"
                    alt="Community legal awareness clinic in India"
                    referrerPolicy="no-referrer"
                    onError={() => setImgErr2(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-stone-100">
                    <BookOpen className="w-10 h-10 text-blue-900" />
                  </div>
                )}
              </div>
              <div className="p-6 space-y-2">
                <p className="text-xs text-zinc-500">PWDVA 2005 · BNSS 2023 · BNS 2023</p>
                <h3 className="text-xl font-semibold text-zinc-950">Protection, Residence, Maintenance & Dignity</h3>
                <p className="text-sm text-zinc-700 leading-relaxed">
                  Laws cover physical, emotional, verbal, and economic abuse, right to live in the shared household, monthly maintenance, Stridhan return, and child welfare.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {corpus.map((doc) => (
              <article key={doc.id} className="bg-white border border-stone-200 rounded-xl p-6 flex flex-col justify-between space-y-4">
                <div className="space-y-2.5">
                  <div className="text-xs text-zinc-500">
                    <span>{doc.sourceType}</span>
                    <span className="mx-1.5">·</span>
                    <span className="font-mono">{doc.sectionRef}</span>
                  </div>
                  <h3 className="text-lg font-semibold text-zinc-950">{doc.title}</h3>
                  <p className="text-sm text-zinc-700 leading-relaxed">{doc.plainLanguageExplanation}</p>
                  <div className="pt-2">
                    <p className="text-xs font-semibold text-zinc-800 mb-1">Practical Remedies:</p>
                    <ul className="list-disc pl-5 space-y-1 text-xs text-zinc-700">
                      {doc.practicalRemedies.map((rem, idx) => (
                        <li key={idx}>{rem}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="pt-4 border-t border-stone-200 flex flex-wrap items-center justify-between gap-3">
                  <a
                    href={doc.officialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-900 hover:underline"
                  >
                    <span>Official Source ({doc.authority.split('—')[0].trim()})</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>

                  <button
                    type="button"
                    onClick={() => onAskAboutTopic(`Explain ${doc.actName} (${doc.sectionRef}) and how it protects my rights.`)}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#F3EFE9] text-zinc-900 text-xs font-semibold hover:bg-stone-200 transition-colors cursor-pointer"
                  >
                    Ask About This Right
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Maps-Grounded Nearby Legal Aid & Safety Centres */}
          <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-serif text-xl font-semibold text-zinc-950 flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-blue-900" />
                  <span>Find Nearby Support Centres (Google Maps Grounded)</span>
                </h3>
                <p className="text-xs text-zinc-600 mt-1">
                  Locate Sakhi One Stop Centres, District Legal Services Authorities (DLSA), Family Courts, and Mahila Police Stations near you.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-5">
                <label htmlFor="nearby-city" className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  City or District
                </label>
                <input
                  id="nearby-city"
                  type="text"
                  value={nearbyCity}
                  onChange={(e) => setNearbyCity(e.target.value)}
                  placeholder="e.g., Bengaluru, Mysuru, Vijayawada, Warangal..."
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300 bg-[#FAF8F5] text-sm text-zinc-900"
                />
              </div>

              <div className="md:col-span-4">
                <label htmlFor="nearby-cat" className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Centre Category
                </label>
                <select
                  id="nearby-cat"
                  value={nearbyCategory}
                  onChange={(e) => setNearbyCategory(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300 bg-white text-sm text-zinc-900"
                >
                  <option value="Sakhi One Stop Centre">Sakhi One Stop Centre</option>
                  <option value="District Legal Services Authority (DLSA)">District Legal Services Authority (DLSA)</option>
                  <option value="Mahila Police Station">Mahila Police Station</option>
                  <option value="Family Court">Family Court</option>
                </select>
              </div>

              <div className="md:col-span-3 flex gap-2">
                <button
                  type="button"
                  disabled={nearbyLoading}
                  onClick={() => handleNearbyLookup(false)}
                  className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-blue-950 text-white text-xs font-semibold hover:bg-blue-900 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {nearbyLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  <span>Find</span>
                </button>
                <button
                  type="button"
                  disabled={nearbyLoading}
                  onClick={() => handleNearbyLookup(true)}
                  title="Use my browser GPS coordinates"
                  className="min-h-[42px] inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg border border-stone-300 bg-[#FAF8F5] text-xs font-semibold text-zinc-800 hover:bg-stone-200/70 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Compass className="w-4 h-4 text-blue-900" />
                  <span>GPS</span>
                </button>
              </div>
            </div>

            {nearbyError && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-3">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-800" />
                  <div className="space-y-1">
                    <p className="font-semibold">Live Maps AI Grounding Unavailable</p>
                    <p>{nearbyError}</p>
                  </div>
                </div>
                {nearbyFallback && (
                  <div className="pt-2 border-t border-amber-200/80 space-y-2.5">
                    {nearbyFallback.directMapsUrl && (
                      <a
                        href={nearbyFallback.directMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-950 text-white font-semibold hover:bg-blue-900 transition-colors"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span>Search Directly on Google Maps</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    {nearbyFallback.verifiedDirectoryMatches && nearbyFallback.verifiedDirectoryMatches.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="font-semibold text-zinc-900">Verified Official Directory Matches:</p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {nearbyFallback.verifiedDirectoryMatches.map((m) => (
                            <div key={m.id} className="p-2.5 rounded-lg bg-white border border-amber-200 flex items-center justify-between gap-2">
                              <div>
                                <p className="font-semibold text-zinc-900">{m.name}</p>
                                <p className="text-[11px] text-zinc-600 font-mono">{m.helpline} · {m.state}</p>
                              </div>
                              <a
                                href={m.website}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-900 font-semibold hover:underline shrink-0 inline-flex items-center gap-1"
                              >
                                <span>Portal</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {nearbyResult && (
              <div className="rounded-xl bg-[#FAF8F5] border border-stone-200 p-4 space-y-4">
                {nearbyResult.summaryText && (
                  <p className="text-sm text-zinc-900 whitespace-pre-wrap leading-relaxed">
                    {nearbyResult.summaryText}
                  </p>
                )}
                {nearbyResult.places.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-stone-200">
                    {nearbyResult.places.map((p, idx) => (
                      <a
                        key={idx}
                        href={p.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-3.5 rounded-lg bg-white border border-stone-200 hover:border-blue-900/50 transition-colors space-y-1 block"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-semibold text-blue-950">{p.title}</span>
                          <ExternalLink className="w-3.5 h-3.5 text-blue-900 shrink-0 mt-0.5" />
                        </div>
                        {p.snippet && <p className="text-xs text-zinc-600 line-clamp-2">{p.snippet}</p>}
                        <p className="text-[11px] font-medium text-blue-900">Open Verified Google Maps Listing</p>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Google Search Grounded Official Legal Portal Search */}
          <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
            <div>
              <h3 className="font-serif text-xl font-semibold text-zinc-950 flex items-center gap-2">
                <Globe className="w-5 h-5 text-blue-900" />
                <span>Search Official Indian Legal & Welfare Portals</span>
              </h3>
              <p className="text-xs text-zinc-600 mt-1">
                Look up current Government of India, NALSA, SLSA, NCW, and India Code legal aid schemes or portal links.
              </p>
            </div>

            <form onSubmit={handlePortalSearch} className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={portalQuery}
                onChange={(e) => setPortalQuery(e.target.value)}
                placeholder="e.g., How to apply for free legal aid online on NALSA portal or Karnataka SLSA?"
                className="flex-1 min-h-[42px] px-3.5 py-2 rounded-lg border border-stone-300 bg-[#FAF8F5] text-sm text-zinc-900"
              />
              <button
                type="submit"
                disabled={portalLoading || !portalQuery.trim()}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-lg bg-blue-950 text-white text-xs font-semibold hover:bg-blue-900 transition-colors cursor-pointer disabled:opacity-50"
              >
                {portalLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                <span>Search Official Web</span>
              </button>
            </form>

            {portalError && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-3">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-800" />
                  <div className="space-y-1">
                    <p className="font-semibold">Live Web Search Grounding Unavailable</p>
                    <p>{portalError}</p>
                  </div>
                </div>
                {portalFallbackLinks.length > 0 && (
                  <div className="pt-2 border-t border-amber-200/80 space-y-2">
                    <p className="font-semibold text-zinc-900">Verified Official Statutory Portals Matching Your Topic:</p>
                    <div className="flex flex-wrap gap-2">
                      {portalFallbackLinks.map((src, idx) => (
                        <a
                          key={idx}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-blue-900 hover:underline bg-white px-2.5 py-1.5 rounded-md border border-amber-200"
                        >
                          <span>{src.title}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {portalResult && (
              <div className="rounded-xl bg-[#FAF8F5] border border-stone-200 p-4 space-y-3">
                <p className="text-sm text-zinc-900 whitespace-pre-wrap leading-relaxed">
                  {portalResult.summaryText}
                </p>
                {portalResult.sources.length > 0 && (
                  <div className="pt-2 border-t border-stone-200 flex flex-wrap gap-3 text-xs">
                    {portalResult.sources.map((src, idx) => (
                      <a
                        key={idx}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-blue-900 hover:underline bg-white px-2.5 py-1.5 rounded-md border border-stone-200"
                      >
                        <span className="truncate max-w-[240px]">{src.title}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col sm:flex-row gap-4 items-stretch sm:items-end">
            <div className="flex-1">
              <label htmlFor="state-filter" className="block text-xs font-semibold text-zinc-700 mb-1.5">
                Filter Verified Directory by State
              </label>
              <select
                id="state-filter"
                value={selectedState}
                onChange={(e) => setSelectedState(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300 bg-white text-sm text-zinc-900"
              >
                {states.map((s) => (
                  <option key={s} value={s}>
                    {s === 'All' ? 'All States & National Helplines' : s}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1">
              <label htmlFor="district-filter" className="block text-xs font-semibold text-zinc-700 mb-1.5">
                Search Directory by District or Authority Name
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="district-filter"
                  type="text"
                  value={districtFilter}
                  onChange={(e) => setDistrictFilter(e.target.value)}
                  placeholder="e.g., Bengaluru, Hyderabad, Mysuru..."
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-lg border border-stone-300 bg-white text-sm text-zinc-900"
                />
              </div>
            </div>
          </div>

          <p className="text-xs text-zinc-500">
            All listed helplines and authorities below are sourced strictly from official Government of India, NALSA, and State Legal Services portals. No unverified phone numbers or private lawyers are listed.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {resources.map((res) => (
              <div key={res.id} className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-2">
                  <div className="text-xs text-zinc-500">
                    <span>{res.category}</span>
                    <span className="mx-1.5">·</span>
                    <span>{res.state}</span>
                    {res.district && res.district !== 'All Districts' && (
                      <>
                        <span className="mx-1.5">·</span>
                        <span>{res.district}</span>
                      </>
                    )}
                  </div>
                  <h3 className="text-base font-semibold text-zinc-950">{res.name}</h3>
                  <ul className="list-disc pl-5 text-xs text-zinc-700 space-y-1">
                    {res.services.map((srv, i) => (
                      <li key={i}>{srv}</li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-stone-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-950 font-mono tabular-nums">
                    <PhoneCall className="w-4 h-4 text-blue-900" />
                    <span>{res.helpline}</span>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <span className="text-zinc-500 inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      {res.availability}
                    </span>
                    <a
                      href={res.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-blue-900 hover:underline"
                    >
                      <span>Official Portal</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
