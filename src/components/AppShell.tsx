import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Boxes,
  Compass,
  Database,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  GitBranch,
  LayoutDashboard,
  LineChart,
  LogOut,
  Menu,
  Settings,
  Sliders,
  Table2,
  TrendingUp,
  Truck,
  Users,
  UserCheck,
  X,
} from 'lucide-react';
import type { NavRoute, UserProfile } from '../types/domain';

interface NavGroup {
  label: string;
  items: { id: NavRoute; label: string; icon: React.ComponentType<{ className?: string }> }[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Intelligence',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'problem-solver', label: 'Business Problem Solver', icon: Compass },
      { id: 'nifty-100', label: 'NIFTY 100 Live', icon: LineChart },
      { id: 'universal-analyzer', label: 'Universal Data Analyzer', icon: Table2 },
    ],
  },
  {
    label: 'Domain Analytics',
    items: [
      { id: 'sales', label: 'Sales Analytics', icon: BarChart3 },
      { id: 'inventory', label: 'Inventory Analytics', icon: Boxes },
      { id: 'supply-chain', label: 'Supply Chain Analytics', icon: Truck },
      { id: 'customers', label: 'Customer Analytics', icon: Users },
      { id: 'hr', label: 'HR Analytics', icon: UserCheck },
      { id: 'operations', label: 'Operations Analytics', icon: Activity },
    ],
  },
  {
    label: 'Modeling & Data',
    items: [
      { id: 'predictive', label: 'Predictive Analytics', icon: TrendingUp },
      { id: 'scenario', label: 'Scenario Simulator', icon: Sliders },
      { id: 'data-lab', label: 'Data Lab', icon: Database },
    ],
  },
  {
    label: 'BI & Reporting',
    items: [
      { id: 'power-bi', label: 'Power BI & Python', icon: GitBranch },
      { id: 'excel-reports', label: 'Excel Reports', icon: FileSpreadsheet },
      { id: 'report-generator', label: 'Report Generator', icon: FileText },
    ],
  },
  {
    label: 'Workspace',
    items: [
      { id: 'projects', label: 'My Projects', icon: FolderKanban },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

const ROUTE_TITLES: Record<NavRoute, string> = {
  overview: 'Executive Business Dashboard',
  'problem-solver': 'Business Problem Solver',
  'nifty-100': 'NIFTY 100 Live Market Intelligence',
  'universal-analyzer': 'Universal CSV & Excel Analyzer',
  sales: 'Sales Analytics',
  inventory: 'Inventory Analytics',
  'supply-chain': 'Supply Chain Analytics',
  customers: 'Customer Analytics',
  hr: 'HR & Workforce Analytics',
  operations: 'Operations Analytics',
  predictive: 'Predictive Analytics',
  scenario: 'Scenario Simulator',
  'data-lab': 'Data Lab',
  'power-bi': 'Power BI & Python Architecture',
  'excel-reports': 'Excel Reports',
  'report-generator': 'Report Generator',
  projects: 'My Projects',
  settings: 'Settings & Documentation',
};

interface AppShellProps {
  route: NavRoute;
  onNavigate: (r: NavRoute) => void;
  user: UserProfile;
  activeProjectName: string;
  activeDatasetLabel: string;
  isUploadedActive?: boolean;
  onOpenDatasetMapper?: () => void;
  onLogout: () => void;
  onOpenAuth: () => void;
  children: React.ReactNode;
}

export function AppShell({
  route,
  onNavigate,
  user,
  activeProjectName,
  activeDatasetLabel,
  isUploadedActive = false,
  onOpenDatasetMapper,
  onLogout,
  onOpenAuth,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-[252px]">
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 shrink-0">
        <button
          onClick={() => onNavigate('overview')}
          className="text-base font-display font-bold tracking-tight text-slate-900 whitespace-nowrap"
        >
          InsightForge
        </button>
        <button
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1 text-slate-500 hover:text-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-2.5" aria-label="Workspace Navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="px-2.5 mb-0.5 text-[10px] font-semibold text-slate-400 tracking-wide uppercase">
              {group.label}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = route === item.id;
                return (
                  <li key={item.id}>
                    <button
                      onClick={() => {
                        onNavigate(item.id);
                        setMobileOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors text-left ${
                        active
                          ? 'bg-blue-50 text-blue-800'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-slate-200 shrink-0">
        <div className="flex items-center gap-2.5 px-2 py-2">
          {!avatarFailed ? (
            <img
              src="/src/assets/images/analyst_executive_avatar_1798182129962.jpg"
              alt={user.fullName}
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-slate-900 text-white text-xs font-semibold flex items-center justify-center shrink-0">
              {user.fullName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-900 truncate">{user.fullName}</p>
            <p className="text-[11px] text-slate-500 truncate">{user.isDemo ? 'Demo Sandbox' : user.email}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 mt-1 px-2">
          {user.isDemo && (
            <button
              onClick={onOpenAuth}
              className="flex-1 py-1.5 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded transition-colors"
            >
              Sign In
            </button>
          )}
          <button
            onClick={onLogout}
            className="inline-flex items-center justify-center gap-1 flex-1 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 rounded transition-colors"
          >
            <LogOut className="w-3 h-3" />
            Exit
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block fixed inset-y-0 left-0 z-30">{sidebarContent}</aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-[252px] flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-14 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
              <span className="hidden sm:inline truncate max-w-[280px]">{activeProjectName}</span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">{ROUTE_TITLES[route]}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {onOpenDatasetMapper && (
              <button
                type="button"
                onClick={onOpenDatasetMapper}
                data-testid="open-dataset-mapper-btn"
                className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                  isUploadedActive
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Database className="w-3.5 h-3.5 shrink-0" />
                <span className="max-w-[170px] truncate">{activeDatasetLabel}</span>
              </button>
            )}
            <button
              onClick={() => onNavigate('problem-solver')}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Ask Problem Solver
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1400px] w-full mx-auto min-w-0">{children}</main>
      </div>
    </div>
  );
}
