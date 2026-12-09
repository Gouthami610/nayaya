import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  FileText,
  MapPin,
  MessageSquare,
  Mic,
  PhoneCall,
  Scale,
  ShieldAlert,
} from 'lucide-react';
import { SupportedLang } from '../data/legalCorpus';
import { UI_TRANSLATIONS } from '../lib/i18n';

export type AppSection =
  | 'home'
  | 'chat'
  | 'marketplace'
  | 'documents'
  | 'resources'
  | 'research'
  | 'architecture'
  | 'profile'
  | 'provider'
  | 'admin';

interface HomePageProps {
  uiLang: SupportedLang;
  onNavigate: (
    section: AppSection,
    options?: {
      startVoice?: boolean;
      focusTab?: 'rights' | 'directory';
      marketplaceTab?: 'discover' | 'bookings' | 'map';
      marketplaceCategory?: string;
    }
  ) => void;
}

export const HomePage: React.FC<HomePageProps> = ({ uiLang, onNavigate }) => {
  const copy = UI_TRANSLATIONS[uiLang];
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const actions = [
    {
      id: 'ask',
      title: copy.action1Title,
      desc: copy.action1Desc,
      icon: MessageSquare,
      onClick: () => onNavigate('chat'),
    },
    {
      id: 'speak',
      title: copy.action2Title,
      desc: copy.action2Desc,
      icon: Mic,
      onClick: () => onNavigate('chat', { startVoice: true }),
    },
    {
      id: 'upload',
      title: copy.action3Title,
      desc: copy.action3Desc,
      icon: FileText,
      onClick: () => onNavigate('documents'),
    },
    {
      id: 'understand',
      title: copy.action4Title,
      desc: copy.action4Desc,
      icon: Scale,
      onClick: () => onNavigate('resources', { focusTab: 'rights' }),
    },
    {
      id: 'help',
      title: copy.action5Title,
      desc: copy.action5Desc,
      icon: MapPin,
      onClick: () => onNavigate('marketplace', { marketplaceTab: 'discover' }),
    },
    {
      id: 'learn',
      title: copy.action6Title,
      desc: copy.action6Desc,
      icon: BookOpen,
      onClick: () => onNavigate('marketplace', { marketplaceTab: 'map' }),
    },
  ];

  return (
    <div className="space-y-16 pb-16">
      {/* Hero Section */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-xs font-medium tracking-wider uppercase text-zinc-500">
              India Code Grounded · Multilingual Voice & Text · NALSA Verified
            </p>
            <h1 className="font-serif text-4xl sm:text-5xl font-semibold tracking-tight text-zinc-950 leading-[1.12]">
              {copy.heroTitle}
            </h1>
            <p className="text-base sm:text-lg text-zinc-700 leading-relaxed max-w-xl">
              {copy.heroSubtitle}
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('chat')}
                className="min-h-[48px] inline-flex items-center gap-2.5 px-6 py-3 rounded-lg bg-blue-950 text-white text-base font-semibold hover:bg-blue-900 transition-colors cursor-pointer whitespace-nowrap"
              >
                {copy.heroPrimaryCta}
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('chat', { startVoice: true })}
                className="min-h-[48px] inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-stone-300 bg-white text-zinc-900 text-base font-medium hover:bg-stone-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Mic className="w-4 h-4 text-blue-900" />
                {copy.heroSecondaryCta}
              </button>
            </div>
            <p className="text-xs text-zinc-500 pt-1">
              {copy.notEmergencyNotice}
            </p>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[280px] rounded-xl overflow-hidden border border-stone-200 bg-stone-100">
              {!heroImgFailed ? (
                <img
                  src="/src/assets/images/hero_justice_pillar_1796270942172.jpg"
                  alt="Indian civic legal aid desk with open statutory volumes and calm daylight"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover min-h-[280px] lg:max-h-[420px]"
                />
              ) : (
                <div className="w-full h-full min-h-[280px] flex flex-col items-center justify-center p-8 bg-gradient-to-br from-stone-100 to-stone-200 text-center">
                  <Scale className="w-12 h-12 text-blue-950 mb-3" />
                  <p className="font-serif text-lg font-medium text-zinc-900">Verified Indian Legal Information Center</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 6 Main Citizen Actions */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="border-t border-stone-200 pt-12">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-zinc-950">
                {copy.actionsHeading}
              </h2>
              <p className="text-sm text-zinc-600 mt-1">
                Large, plain-language tools designed for clarity on mobile and desktop.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {actions.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className="group text-left bg-white border border-stone-200 rounded-xl p-6 hover:border-blue-900/50 transition-colors cursor-pointer flex flex-col justify-between min-h-[168px]"
                >
                  <div>
                    <div className="w-11 h-11 rounded-lg bg-[#F3EFE9] text-blue-950 flex items-center justify-center mb-4">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="text-lg font-semibold text-zinc-950 group-hover:text-blue-950 transition-colors">
                      {item.title}
                    </h3>
                    <p className="text-sm text-zinc-600 mt-2 leading-relaxed">{item.desc}</p>
                  </div>
                  <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-900">
                    <span>Open</span>
                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Verified Emergency Support Section */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="bg-white border border-red-200 rounded-xl p-6 sm:p-8">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-stone-200">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 text-red-800 font-semibold text-sm">
                <ShieldAlert className="w-5 h-5 shrink-0" />
                <span>{copy.emergencyHeading}</span>
              </div>
              <p className="text-sm text-zinc-700 leading-relaxed">{copy.emergencyDisclaimer}</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('marketplace', { marketplaceTab: 'map' })}
              className="min-h-[44px] px-5 py-2.5 rounded-lg border border-stone-300 bg-[#FAF8F5] text-zinc-900 text-sm font-semibold hover:bg-stone-200/70 transition-colors cursor-pointer whitespace-nowrap self-start lg:self-center"
            >
              Open Legal Aid Map &amp; DLSA
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-6">
            <a
              href="tel:112"
              className="flex items-center justify-between p-4 rounded-lg bg-[#FAF8F5] border border-stone-200 hover:border-red-300 transition-colors"
            >
              <div>
                <p className="text-xs text-zinc-500">Police & Emergency</p>
                <p className="text-2xl font-bold text-red-800 font-mono tabular-nums mt-0.5">112</p>
                <p className="text-xs text-zinc-600 mt-0.5">24x7 Emergency ERSS</p>
              </div>
              <PhoneCall className="w-5 h-5 text-red-700 shrink-0" />
            </a>

            <a
              href="tel:181"
              className="flex items-center justify-between p-4 rounded-lg bg-[#FAF8F5] border border-stone-200 hover:border-red-300 transition-colors"
            >
              <div>
                <p className="text-xs text-zinc-500">Women Helpline</p>
                <p className="text-2xl font-bold text-red-800 font-mono tabular-nums mt-0.5">181</p>
                <p className="text-xs text-zinc-600 mt-0.5">24x7 Crisis & Sakhi Referral</p>
              </div>
              <PhoneCall className="w-5 h-5 text-red-700 shrink-0" />
            </a>

            <a
              href="tel:15100"
              className="flex items-center justify-between p-4 rounded-lg bg-[#FAF8F5] border border-stone-200 hover:border-blue-300 transition-colors"
            >
              <div>
                <p className="text-xs text-zinc-500">Free Legal Aid (NALSA)</p>
                <p className="text-2xl font-bold text-blue-950 font-mono tabular-nums mt-0.5">15100</p>
                <p className="text-xs text-zinc-600 mt-0.5">Sec. 12(c) Free Advocate</p>
              </div>
              <PhoneCall className="w-5 h-5 text-blue-900 shrink-0" />
            </a>

            <a
              href="tel:7827170170"
              className="flex items-center justify-between p-4 rounded-lg bg-[#FAF8F5] border border-stone-200 hover:border-blue-300 transition-colors"
            >
              <div>
                <p className="text-xs text-zinc-500">NCW 24x7 Helpline</p>
                <p className="text-xl font-bold text-blue-950 font-mono tabular-nums mt-0.5">7827170170</p>
                <p className="text-xs text-zinc-600 mt-0.5">National Commission for Women</p>
              </div>
              <PhoneCall className="w-5 h-5 text-blue-900 shrink-0" />
            </a>
          </div>
        </div>
      </section>
    </div>
  );
};
