import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, LogIn, LogOut, Shield, Trash2, UserPlus } from 'lucide-react';
import { signInWithPopup, signOut, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { SupportedLang } from '../data/legalCorpus';
import { apiClient, extractApiErrorMessage } from '../lib/apiClient';
import { clearPlatformSession, setPlatformSession, usePlatformSession } from '../lib/authSession';
import { auth, db, googleAuthProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import { LANGUAGE_OPTIONS } from '../lib/i18n';

interface UserProfileProps {
  user: User | null;
  questionLang: SupportedLang;
  answerLang: SupportedLang;
  onUpdateLanguages: (qLang: SupportedLang, aLang: SupportedLang) => void;
}

export const UserProfile: React.FC<UserProfileProps> = ({
  user,
  questionLang,
  answerLang,
  onUpdateLanguages,
}) => {
  const { user: platformUser } = usePlatformSession();
  const [displayName, setDisplayName] = useState('');
  const [stateName, setStateName] = useState('Karnataka');
  const [districtName, setDistrictName] = useState('');
  const [consentExternalAi, setConsentExternalAi] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Salted scrypt email/password citizen registration & login
  const [localAuthTab, setLocalAuthTab] = useState<'login' | 'register'>('login');
  const [localName, setLocalName] = useState('');
  const [localEmail, setLocalEmail] = useState('');
  const [localPassword, setLocalPassword] = useState('');
  const [localDistrict, setLocalDistrict] = useState('Bengaluru Urban');
  const [localState, setLocalState] = useState('Karnataka');
  const [localAuthBusy, setLocalAuthBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    setDisplayName(user.displayName || 'Citizen User');

    const loadProfile = async () => {
      try {
        const profSnap = await getDoc(doc(db, `users/${user.uid}`));
        if (profSnap.exists()) {
          const data = profSnap.data();
          setDisplayName(String(data.displayName || user.displayName || 'Citizen User'));
          setConsentExternalAi(Boolean(data.consentExternalAi));
          if (data.preferredQuestionLang && data.preferredAnswerLang) {
            onUpdateLanguages(
              data.preferredQuestionLang as SupportedLang,
              data.preferredAnswerLang as SupportedLang
            );
          }
        }
        const privSnap = await getDoc(doc(db, `users/${user.uid}/private/contact`));
        if (privSnap.exists()) {
          const pData = privSnap.data();
          setStateName(String(pData.state || 'Karnataka'));
          setDistrictName(String(pData.district || ''));
        }
      } catch (err) {
        console.warn('Profile fetch skipped or initializing:', err);
      }
    };
    void loadProfile();
  }, [user]);

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google Sign-In could not be completed.');
    }
  };

  const handleSignOutAll = async () => {
    clearPlatformSession();
    if (user) {
      await signOut(auth);
    }
    setStatusMsg('Signed out securely.');
  };

  const handleLocalCitizenAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setLocalAuthBusy(true);
    try {
      const endpoint = localAuthTab === 'register' ? '/auth/register' : '/auth/login';
      const payload =
        localAuthTab === 'register'
          ? {
              name: localName,
              email: localEmail,
              password: localPassword,
              role: 'citizen',
              preferredLanguage: answerLang,
              district: localDistrict,
              state: localState,
            }
          : { email: localEmail, password: localPassword };
      const res = await apiClient.post(endpoint, payload);
      setPlatformSession(res.data.token, res.data.user);
      setLocalPassword('');
      setStatusMsg(
        localAuthTab === 'register'
          ? 'Citizen account created securely with salted scrypt password hashing.'
          : 'Signed in cleanly.'
      );
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Authentication failed.'));
    } finally {
      setLocalAuthBusy(false);
    }
  };

  const handleDemoCitizenPreview = async (demoId: string) => {
    setErrorMsg(null);
    setLocalAuthBusy(true);
    try {
      const res = await apiClient.post('/auth/demo-session', { userId: demoId });
      setPlatformSession(res.data.token, res.data.user);
      setStatusMsg(`Signed into prototype demonstration profile (${res.data.user.name}).`);
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Demo login failed.'));
    } finally {
      setLocalAuthBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.emailVerified) return;
    setIsSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);

    const profilePath = `users/${user.uid}`;
    const privatePath = `users/${user.uid}/private/contact`;

    try {
      const existing = await getDoc(doc(db, profilePath));
      if (!existing.exists()) {
        await setDoc(doc(db, profilePath), {
          uid: user.uid,
          displayName: displayName.trim().slice(0, 120) || 'Citizen User',
          preferredQuestionLang: questionLang,
          preferredAnswerLang: answerLang,
          consentExternalAi,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, profilePath), {
          uid: user.uid,
          displayName: displayName.trim().slice(0, 120) || 'Citizen User',
          preferredQuestionLang: questionLang,
          preferredAnswerLang: answerLang,
          consentExternalAi,
          createdAt: existing.data().createdAt,
          updatedAt: serverTimestamp(),
        });
      }

      await setDoc(doc(db, privatePath), {
        ownerUid: user.uid,
        email: (user.email || '').slice(0, 200),
        state: stateName.trim().slice(0, 80),
        district: districtName.trim().slice(0, 80),
        updatedAt: serverTimestamp(),
      });

      setStatusMsg('Your preferences and private state/district settings were saved.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, profilePath);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteAllSavedData = async () => {
    if (!user) return;
    setStatusMsg(null);
    try {
      const convSnap = await getDocs(
        query(collection(db, `users/${user.uid}/conversations`), where('ownerUid', '==', user.uid), limit(50))
      );
      for (const cDoc of convSnap.docs) {
        const msgSnap = await getDocs(
          query(
            collection(db, `users/${user.uid}/conversations/${cDoc.id}/messages`),
            where('ownerUid', '==', user.uid),
            limit(100)
          )
        );
        for (const mDoc of msgSnap.docs) {
          await deleteDoc(doc(db, `users/${user.uid}/conversations/${cDoc.id}/messages/${mDoc.id}`));
        }
        await deleteDoc(doc(db, `users/${user.uid}/conversations/${cDoc.id}`));
      }
      const docSnap = await getDocs(
        query(collection(db, `users/${user.uid}/documents`), where('ownerUid', '==', user.uid), limit(50))
      );
      for (const dDoc of docSnap.docs) {
        await deleteDoc(doc(db, `users/${user.uid}/documents/${dDoc.id}`));
      }
      setStatusMsg('All saved conversations and document summaries have been deleted from your private account.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}`);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-zinc-950">Citizen Account, Language &amp; Privacy</h2>
            <p className="text-xs text-zinc-600 mt-1">
              Sign in securely via Email/Password (salted scrypt hash) or Google Sign-In. Live GPS is never shared with providers.
            </p>
          </div>
          {(user || platformUser) ? (
            <button
              type="button"
              onClick={() => void handleSignOutAll()}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-zinc-900 hover:bg-stone-100 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={handleGoogleSignIn}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-950 text-white text-sm font-semibold hover:bg-blue-900 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              Sign In with Google
            </button>
          )}
        </div>

        {/* Platform Session Summary Card */}
        {platformUser && (
          <div className="p-4 rounded-lg bg-[#FAF8F5] border border-stone-200 text-xs space-y-1">
            <p className="font-semibold text-zinc-950">
              Active Platform Session: {platformUser.name} ({platformUser.role.toUpperCase()})
            </p>
            <p className="text-zinc-600">
              Email: {platformUser.email} · District: {platformUser.district || 'Not specified'} ·{' '}
              {platformUser.isDemo ? 'Prototype Demonstration Account' : 'Registered Account'}
            </p>
          </div>
        )}

        {/* Email & Password Citizen Registration / Login */}
        {!platformUser && (
          <div className="border border-stone-200 rounded-xl p-5 space-y-4 bg-[#FAF8F5]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950">
                <KeyRound className="w-4 h-4 text-blue-950" />
                <span>Citizen Email Registration &amp; Secure Login</span>
              </div>
              <div className="inline-flex p-0.5 bg-white border border-stone-200 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setLocalAuthTab('login')}
                  className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
                    localAuthTab === 'login' ? 'bg-blue-950 text-white' : 'text-zinc-700'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setLocalAuthTab('register')}
                  className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
                    localAuthTab === 'register' ? 'bg-blue-950 text-white' : 'text-zinc-700'
                  }`}
                >
                  Register
                </button>
              </div>
            </div>

            <form onSubmit={handleLocalCitizenAuth} className="space-y-3 text-xs">
              {localAuthTab === 'register' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    value={localName}
                    onChange={(e) => setLocalName(e.target.value)}
                    placeholder="Display Name / Safe Alias"
                    className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300 bg-white"
                  />
                  <input
                    type="text"
                    value={localDistrict}
                    onChange={(e) => setLocalDistrict(e.target.value)}
                    placeholder="District (e.g., Bengaluru Urban)"
                    className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300 bg-white"
                  />
                  <input
                    type="text"
                    value={localState}
                    onChange={(e) => setLocalState(e.target.value)}
                    placeholder="State (e.g., Karnataka)"
                    className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300 bg-white"
                  />
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="email"
                  required
                  value={localEmail}
                  onChange={(e) => setLocalEmail(e.target.value)}
                  placeholder="Email address"
                  className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300 bg-white"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={localPassword}
                  onChange={(e) => setLocalPassword(e.target.value)}
                  placeholder="Password (min 8 characters)"
                  className="min-h-[40px] px-3 py-2 rounded-lg border border-stone-300 bg-white"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="submit"
                  disabled={localAuthBusy}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-950 text-white font-semibold cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {localAuthBusy ? 'Processing...' : localAuthTab === 'register' ? 'Create Citizen Account' : 'Sign In'}
                </button>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={localAuthBusy}
                    onClick={() => void handleDemoCitizenPreview('demo_user_01')}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-zinc-800 font-medium hover:bg-stone-100 cursor-pointer"
                  >
                    Demo Citizen: Asha R. (KN)
                  </button>
                  <button
                    type="button"
                    disabled={localAuthBusy}
                    onClick={() => void handleDemoCitizenPreview('demo_user_02')}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-zinc-800 font-medium hover:bg-stone-100 cursor-pointer"
                  >
                    Demo Citizen: Lakshmi K. (TE)
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}

        {statusMsg && (
          <p className="text-xs text-emerald-800 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {statusMsg}
          </p>
        )}
        {errorMsg && <p className="text-xs text-red-700">{errorMsg}</p>}

        {/* Firebase Google Cloud Sync Preferences */}
        {user && (
          <form onSubmit={handleSaveProfile} className="space-y-4 pt-2 border-t border-stone-200">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Google Cloud Firestore Preferences ({user.email})
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="profile-name" className="block text-xs font-semibold text-zinc-700 mb-1">
                  Display Name
                </label>
                <input
                  id="profile-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300 bg-white text-sm text-zinc-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">Verified Email</label>
                <p className="min-h-[42px] px-3 py-2 rounded-lg border border-stone-200 bg-[#FAF8F5] text-sm text-zinc-700 flex items-center">
                  {user.email}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="pref-q-lang" className="block text-xs font-semibold text-zinc-700 mb-1">
                  Preferred Question Language
                </label>
                <select
                  id="pref-q-lang"
                  value={questionLang}
                  onChange={(e) => onUpdateLanguages(e.target.value as SupportedLang, answerLang)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300 bg-white text-sm text-zinc-900"
                >
                  {LANGUAGE_OPTIONS.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.nativeLabel} ({l.label})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="pref-a-lang" className="block text-xs font-semibold text-zinc-700 mb-1">
                  Preferred Answer Language
                </label>
                <select
                  id="pref-a-lang"
                  value={answerLang}
                  onChange={(e) => onUpdateLanguages(questionLang, e.target.value as SupportedLang)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300 bg-white text-sm text-zinc-900"
                >
                  {LANGUAGE_OPTIONS.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.nativeLabel} ({l.label})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="pref-state" className="block text-xs font-semibold text-zinc-700 mb-1">
                  State (Private — for DLSA Lookup)
                </label>
                <input
                  id="pref-state"
                  type="text"
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300 bg-white text-sm text-zinc-900"
                />
              </div>
              <div>
                <label htmlFor="pref-district" className="block text-xs font-semibold text-zinc-700 mb-1">
                  District (Private)
                </label>
                <input
                  id="pref-district"
                  type="text"
                  value={districtName}
                  onChange={(e) => setDistrictName(e.target.value)}
                  placeholder="e.g., Bengaluru Urban"
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300 bg-white text-sm text-zinc-900"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#FAF8F5] border border-stone-200 text-xs text-zinc-700 cursor-pointer">
              <input
                type="checkbox"
                checked={consentExternalAi}
                onChange={(e) => setConsentExternalAi(e.target.checked)}
                className="w-4 h-4 mt-0.5 rounded border-stone-300 shrink-0"
              />
              <span>
                Allow grounded legal Q&amp;A processing via server-side Gemini API. You can revoke or delete your saved records anytime.
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-stone-200">
              <button
                type="button"
                onClick={handleDeleteAllSavedData}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-red-200 text-red-800 text-xs font-semibold hover:bg-red-50 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                Delete My Saved Chats &amp; Documents
              </button>

              <button
                type="submit"
                disabled={isSaving}
                className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-blue-950 text-white text-sm font-semibold hover:bg-blue-900 cursor-pointer"
              >
                <Shield className="w-4 h-4" />
                {isSaving ? 'Saving...' : 'Save Preferences'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
