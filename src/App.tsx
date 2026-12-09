import { useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { SupportedLang } from './data/legalCorpus';
import { auth } from './lib/firebase';
import { usePlatformSession } from './lib/authSession';
import { LANGUAGE_OPTIONS, UI_TRANSLATIONS } from './lib/i18n';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppSection, HomePage } from './components/HomePage';
import { LegalChat } from './components/LegalChat';
import { ServiceMarketplace } from './components/ServiceMarketplace';
import { DocumentUpload } from './components/DocumentUpload';
import { LegalResources } from './components/LegalResources';
import { ResearchDashboard } from './components/ResearchDashboard';
import { DatabaseArchitecture } from './components/DatabaseArchitecture';
import { UserProfile } from './components/UserProfile';
import { ProviderDashboard } from './components/ProviderDashboard';
import { AdminDashboard } from './components/AdminDashboard';

export default function App() {
  const [activeSection, setActiveSection] = useState<AppSection>('home');
  const [uiLang, setUiLang] = useState<SupportedLang>('en');
  const [questionLang, setQuestionLang] = useState<SupportedLang>('en');
  const [answerLang, setAnswerLang] = useState<SupportedLang>('en');
  const [chatPrompt, setChatPrompt] = useState<string>('');
  const [startVoice, setStartVoice] = useState<boolean>(false);
  const [resourcesTab, setResourcesTab] = useState<'rights' | 'directory'>('rights');
  const [marketplaceTab, setMarketplaceTab] = useState<'discover' | 'bookings' | 'map'>('discover');
  const [marketplaceCategory, setMarketplaceCategory] = useState<string>('all');
  const [user, setUser] = useState<User | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState<boolean>(false);
  const { user: platformUser } = usePlatformSession();

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setUser(u));
    return () => unsub();
  }, []);

  useEffect(() => {
    const handleQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  const copy = UI_TRANSLATIONS[uiLang];
  const isSignedIn = Boolean(user) || Boolean(platformUser);

  const handleNavigate = (
    section: AppSection,
    options?: {
      startVoice?: boolean;
      focusTab?: 'rights' | 'directory';
      prompt?: string;
      marketplaceTab?: 'discover' | 'bookings' | 'map';
      marketplaceCategory?: string;
    }
  ) => {
    setActiveSection(section);
    setStartVoice(Boolean(options?.startVoice));
    if (options?.focusTab) setResourcesTab(options.focusTab);
    if (options?.prompt) setChatPrompt(options.prompt);
    if (options?.marketplaceTab) setMarketplaceTab(options.marketplaceTab);
    if (options?.marketplaceCategory) setMarketplaceCategory(options.marketplaceCategory);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[#FAF8F5] text-zinc-900">
        {quotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-center text-sm text-amber-800">
            Demo Google Maps quota exceeded. You can still browse all verified centres below or{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold"
            >
              use your own Google Cloud project
            </a>
            .
          </div>
        )}

        {/* Three-Zone Top Bar Contract */}
        <header className="bg-white border-b border-stone-200 sticky top-0 z-30">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
            <button
              type="button"
              onClick={() => handleNavigate('home')}
              className="font-serif text-xl font-bold tracking-tight text-blue-950 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copy.brand}
            </button>

            <nav className="hidden md:flex items-center gap-5 text-sm font-medium text-zinc-700">
              <button
                type="button"
                onClick={() => handleNavigate('home')}
                className={`whitespace-nowrap shrink-0 cursor-pointer hover:text-blue-950 transition-colors ${
                  activeSection === 'home' ? 'text-blue-950 font-semibold underline underline-offset-8' : ''
                }`}
              >
                {copy.navHome}
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('chat')}
                className={`whitespace-nowrap shrink-0 cursor-pointer hover:text-blue-950 transition-colors ${
                  activeSection === 'chat' ? 'text-blue-950 font-semibold underline underline-offset-8' : ''
                }`}
              >
                {copy.navAsk}
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('marketplace', { marketplaceTab: 'discover' })}
                className={`whitespace-nowrap shrink-0 cursor-pointer hover:text-blue-950 transition-colors ${
                  activeSection === 'marketplace' ? 'text-blue-950 font-semibold underline underline-offset-8' : ''
                }`}
              >
                {copy.navMarketplace}
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('documents')}
                className={`whitespace-nowrap shrink-0 cursor-pointer hover:text-blue-950 transition-colors ${
                  activeSection === 'documents' ? 'text-blue-950 font-semibold underline underline-offset-8' : ''
                }`}
              >
                {copy.navDocs}
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('research')}
                className={`whitespace-nowrap shrink-0 cursor-pointer hover:text-blue-950 transition-colors ${
                  activeSection === 'research' ? 'text-blue-950 font-semibold underline underline-offset-8' : ''
                }`}
              >
                {copy.navResearch}
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('architecture')}
                className={`whitespace-nowrap shrink-0 cursor-pointer hover:text-blue-950 transition-colors ${
                  activeSection === 'architecture' ? 'text-blue-950 font-semibold underline underline-offset-8' : ''
                }`}
              >
                {copy.navArchitecture}
              </button>
            </nav>

            <div className="shrink-0">
              <button
                type="button"
                onClick={() => handleNavigate('profile')}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-blue-950 text-white text-xs font-semibold hover:bg-blue-900 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {isSignedIn ? copy.profile : copy.signIn}
              </button>
            </div>
          </div>
        </header>

        {/* Secondary Role Portal Switcher, Mobile Nav & Interface Language Strip */}
        <div className="bg-[#F3EFE9] border-b border-stone-200">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3">
            {/* Mobile quick scroll nav */}
            <div className="flex md:hidden items-center gap-2 overflow-x-auto pb-1 text-xs font-medium w-full">
              {(['home', 'chat', 'marketplace', 'documents', 'resources', 'research', 'architecture', 'provider', 'admin'] as AppSection[]).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => handleNavigate(sec)}
                  className={`px-3 py-1.5 rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                    activeSection === sec ? 'bg-blue-950 text-white' : 'bg-white text-zinc-800 border border-stone-200'
                  }`}
                >
                  {sec === 'home'
                    ? copy.navHome
                    : sec === 'chat'
                    ? copy.navAsk
                    : sec === 'marketplace'
                    ? copy.navMarketplace
                    : sec === 'documents'
                    ? copy.navDocs
                    : sec === 'resources'
                    ? copy.navRights
                    : sec === 'research'
                    ? copy.navResearch
                    : sec === 'architecture'
                    ? copy.navArchitecture
                    : sec === 'provider'
                    ? 'Provider Portal'
                    : 'Admin Console'}
                </button>
              ))}
            </div>

            {/* Desktop Workspace Role Portal Switcher */}
            <div className="hidden md:flex items-center gap-2 text-xs">
              <span className="text-zinc-600 font-medium">Workspaces:</span>
              <div className="inline-flex p-0.5 bg-white border border-stone-200 rounded-md">
                <button
                  type="button"
                  onClick={() => handleNavigate('marketplace')}
                  className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                    activeSection !== 'provider' && activeSection !== 'admin'
                      ? 'bg-blue-950 text-white'
                      : 'text-zinc-700 hover:text-zinc-950'
                  }`}
                >
                  Citizen Portal
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate('provider')}
                  className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                    activeSection === 'provider' ? 'bg-blue-950 text-white' : 'text-zinc-700 hover:text-zinc-950'
                  }`}
                >
                  Provider Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate('admin')}
                  className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                    activeSection === 'admin' ? 'bg-blue-950 text-white' : 'text-zinc-700 hover:text-zinc-950'
                  }`}
                >
                  Administrator Dashboard
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleNavigate('resources', { focusTab: 'rights' })}
                className="ml-2 text-xs text-blue-950 font-medium hover:underline cursor-pointer whitespace-nowrap"
              >
                {copy.navRights}
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs ml-auto">
              <span className="text-zinc-600 font-medium">Interface:</span>
              <div className="inline-flex p-0.5 bg-white border border-stone-200 rounded-md">
                {LANGUAGE_OPTIONS.map((lang) => (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => {
                      setUiLang(lang.code);
                      setQuestionLang(lang.code);
                      setAnswerLang(lang.code);
                    }}
                    className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                      uiLang === lang.code
                        ? 'bg-blue-950 text-white'
                        : 'text-zinc-700 hover:text-zinc-950'
                    }`}
                  >
                    {lang.nativeLabel}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Active Workspace */}
        <main className="flex-1">
          {activeSection === 'home' && <HomePage uiLang={uiLang} onNavigate={handleNavigate} />}
          {activeSection === 'chat' && (
            <LegalChat
              user={user}
              initialPrompt={chatPrompt}
              autoFocusVoice={startVoice}
              defaultQuestionLang={questionLang}
              defaultAnswerLang={answerLang}
              onFindProviders={(cat) =>
                handleNavigate('marketplace', {
                  marketplaceTab: 'discover',
                  marketplaceCategory: cat || 'all',
                })
              }
            />
          )}
          {activeSection === 'marketplace' && (
            <ServiceMarketplace
              firebaseUser={user}
              quotaExceeded={quotaExceeded}
              initialCategory={marketplaceCategory}
              initialSubTab={marketplaceTab}
              onAskAiForCategory={(prompt) => handleNavigate('chat', { prompt })}
            />
          )}
          {activeSection === 'documents' && (
            <DocumentUpload
              user={user}
              defaultLang={answerLang}
              onAskFollowUp={(prompt) => handleNavigate('chat', { prompt })}
            />
          )}
          {activeSection === 'resources' && (
            <LegalResources
              initialTab={resourcesTab}
              onAskAboutTopic={(prompt) => handleNavigate('chat', { prompt })}
            />
          )}
          {activeSection === 'research' && <ResearchDashboard user={user} />}
          {activeSection === 'architecture' && <DatabaseArchitecture user={user} />}
          {activeSection === 'profile' && (
            <UserProfile
              user={user}
              questionLang={questionLang}
              answerLang={answerLang}
              onUpdateLanguages={(q, a) => {
                setQuestionLang(q);
                setAnswerLang(a);
              }}
            />
          )}
          {activeSection === 'provider' && <ProviderDashboard />}
          {activeSection === 'admin' && <AdminDashboard firebaseUser={user} />}
        </main>

        {/* Quiet Institutional Footer */}
        <footer className="bg-white border-t border-stone-200 mt-12">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-zinc-600">
            <p>
              NyayaSahaya · Women’s Legal Assistance, Service Coordination &amp; IMLJD Research Platform · Not an emergency dispatch service (Call 112 / 181 / 15100).
            </p>
            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <button type="button" onClick={() => handleNavigate('marketplace', { marketplaceTab: 'map' })} className="hover:underline cursor-pointer">
                Legal Aid Map
              </button>
              <button type="button" onClick={() => handleNavigate('provider')} className="hover:underline cursor-pointer">
                Provider Portal
              </button>
              <button type="button" onClick={() => handleNavigate('admin')} className="hover:underline cursor-pointer">
                Admin Console
              </button>
              <button type="button" onClick={() => handleNavigate('research')} className="hover:underline cursor-pointer">
                Research Lab
              </button>
              <button type="button" onClick={() => handleNavigate('architecture')} className="hover:underline cursor-pointer">
                Database &amp; Architecture
              </button>
            </div>
          </div>
        </footer>
      </div>
    </ErrorBoundary>
  );
}
