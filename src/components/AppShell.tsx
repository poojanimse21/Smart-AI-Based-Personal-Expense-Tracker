import React, { useState } from 'react';
import {
  BarChart3,
  ChevronRight,
  LayoutDashboard,
  Menu,
  PieChart,
  Plus,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import type { ScreenKey, UserProfile } from '../types';
import { getInitials } from '../lib/format';

interface AppShellProps {
  activeScreen: ScreenKey;
  onNavigate: (screen: ScreenKey) => void;
  user: UserProfile;
  mobileTitle: string;
  onMobilePrimaryAction?: () => void;
  mobilePrimaryLabel?: string;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ key: ScreenKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'transactions', label: 'Transactions', icon: ReceiptText },
  { key: 'budgets', label: 'Budgets', icon: PieChart },
  { key: 'ai-insights', label: 'AI Insights', icon: Sparkles },
  { key: 'reports', label: 'Reports', icon: BarChart3 },
];

export function AppShell({
  activeScreen,
  onNavigate,
  user,
  mobileTitle,
  onMobilePrimaryAction,
  mobilePrimaryLabel = 'Add',
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const initials = getInitials(user.displayName);

  const handleNav = (screen: ScreenKey) => {
    setMobileMenuOpen(false);
    onNavigate(screen);
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F9F9FA] text-[#1A1C1D]">
      {/* Persistent Left Navigation Rail (Desktop) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 min-h-screen bg-white border-r border-[#CCC3D7] justify-between">
        <div className="flex flex-col gap-6 p-4">
          {/* Brand Mark */}
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#CCC3D7]">
            <button
              type="button"
              onClick={() => handleNav('dashboard')}
              className="flex items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5300B7] rounded"
            >
              <div className="w-8 h-8 rounded bg-[#5300B7] text-white flex items-center justify-center shrink-0">
                <Wallet className="w-[18px] h-[18px]" aria-hidden="true" />
              </div>
              <div className="flex flex-col">
                <span className="font-headline text-[15px] leading-5 font-semibold text-[#1A1C1D] whitespace-nowrap">
                  RupeeLedger
                </span>
                <span className="font-mono text-[12px] leading-4 text-[#4A4455] whitespace-nowrap">
                  INR · IST
                </span>
              </div>
            </button>
            <span className="px-1.5 py-0.5 rounded bg-[#E9DFF4] text-[#4A4455] font-mono text-[12px] leading-4 shrink-0">
              AI
            </span>
          </div>

          {/* Primary Navigation */}
          <nav aria-label="Primary navigation" className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeScreen === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleNav(item.key)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex items-center gap-3 px-3 py-2 rounded text-[14px] leading-5 font-semibold transition-colors duration-100 whitespace-nowrap shrink-0 text-left ${
                    isActive
                      ? 'bg-[#E9DFF4] text-[#5300B7]'
                      : 'text-[#4A4455] hover:bg-[#F3F3F4] hover:text-[#1A1C1D]'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom User & Privacy Isolation Block */}
        <div className="p-4 border-t border-[#CCC3D7] flex flex-col gap-3">
          <div className="flex items-center gap-2 px-2 py-1.5 rounded bg-[#F3F3F4]">
            <ShieldCheck className="w-4 h-4 text-[#146C43] shrink-0" aria-hidden="true" />
            <span className="text-[12px] leading-4 text-[#4A4455]">Local AI · Private ledger</span>
          </div>
          <button
            type="button"
            onClick={() => handleNav('profile')}
            aria-current={activeScreen === 'profile' ? 'page' : undefined}
            className={`flex items-center justify-between gap-2 p-2 rounded transition-colors duration-100 text-left ${
              activeScreen === 'profile'
                ? 'bg-[#E9DFF4]'
                : 'hover:bg-[#F3F3F4]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-full bg-[#5300B7] text-white flex items-center justify-center shrink-0">
                <span className="text-[12px] leading-4 font-medium">{initials}</span>
              </div>
              <div className="flex flex-col min-w-0">
                <span
                  className={`text-[12px] leading-4 font-medium truncate ${
                    activeScreen === 'profile' ? 'text-[#5300B7]' : 'text-[#1A1C1D]'
                  }`}
                >
                  {user.displayName}
                </span>
                <span className="text-[12px] leading-4 text-[#4A4455] truncate">
                  Profile &amp; Privacy
                </span>
              </div>
            </div>
            <ChevronRight
              className={`w-[18px] h-[18px] shrink-0 ${
                activeScreen === 'profile' ? 'text-[#5300B7]' : 'text-[#4A4455]'
              }`}
              aria-hidden="true"
            />
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="lg:hidden flex items-center justify-between gap-3 px-4 py-3 bg-white border-b border-[#CCC3D7]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="inline-flex items-center justify-center w-9 h-9 rounded border border-[#CCC3D7] text-[#1A1C1D] hover:bg-[#F3F3F4]"
          >
            <Menu className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
          <span className="font-headline text-[18px] leading-6 font-semibold text-[#1A1C1D]">
            {mobileTitle}
          </span>
        </div>
        {onMobilePrimaryAction && (
          <button
            type="button"
            onClick={onMobilePrimaryAction}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#5300B7] text-white text-[12px] leading-4 font-medium whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{mobilePrimaryLabel}</span>
          </button>
        )}
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-[#1A1C1D]/40 flex">
          <div className="w-64 max-w-[80vw] bg-white min-h-screen border-r border-[#CCC3D7] p-4 flex flex-col justify-between">
            <div className="flex flex-col gap-5">
              <div className="flex items-center justify-between pb-3 border-b border-[#CCC3D7]">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded bg-[#5300B7] text-white flex items-center justify-center">
                    <Wallet className="w-[18px] h-[18px]" aria-hidden="true" />
                  </div>
                  <span className="font-headline text-[15px] font-semibold">RupeeLedger</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="w-8 h-8 rounded border border-[#CCC3D7] inline-flex items-center justify-center text-[#4A4455]"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeScreen === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => handleNav(item.key)}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded text-[14px] font-semibold text-left ${
                        isActive
                          ? 'bg-[#E9DFF4] text-[#5300B7]'
                          : 'text-[#4A4455] hover:bg-[#F3F3F4]'
                      }`}
                    >
                      <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            <button
              type="button"
              onClick={() => handleNav('profile')}
              className="flex items-center justify-between gap-2 p-2 rounded border border-[#CCC3D7] text-left"
            >
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-full bg-[#5300B7] text-white flex items-center justify-center shrink-0 text-[12px] font-medium">
                  {initials}
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[12px] font-medium text-[#1A1C1D] truncate">{user.displayName}</span>
                  <span className="text-[12px] text-[#4A4455] truncate">Profile &amp; Privacy</span>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#4A4455] shrink-0" aria-hidden="true" />
            </button>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">{children}</div>
    </div>
  );
}
