import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiUrl } from '../../lib/api';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpDown, Compass, Download, ExternalLink, RefreshCw, Search, X } from 'lucide-react';
import type { DataRow } from '../../types/domain';
import { downloadCSV } from '../../lib/exportClient';
import { KpiMetric, PageHeader, Panel } from '../ui/Primitives';

interface NiftyQuote {
  symbol: string;
  yahooSymbol: string;
  name: string;
  sector: string;
  indexTier: 'NIFTY 50' | 'NIFTY NEXT 50';
  price: number | null;
  previousClose: number | null;
  change: number | null;
  changePct: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  volume: number | null;
  currency: string;
  marketTime: string | null;
  exchange: string;
  status: 'ok' | 'unavailable';
  error?: string;
}

interface NiftyIndexQuote {
  price: number | null;
  previousClose: number | null;
  change: number | null;
  changePct: number | null;
  marketTime: string | null;
}

interface NiftySourceRef {
  name: string;
  url: string;
  role: string;
}

interface NiftyHistoryDetail {
  constituent: {
    symbol: string;
    name: string;
    sector: string;
    indexTier: string;
  };
  range: string;
  periodReturnPct: number | null;
  annualizedVolatilityPct: number | null;
  maxDrawdownPct: number | null;
  history: {
    date: string;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
    sma20: number | null;
  }[];
}

type SortKey = 'symbol' | 'price' | 'changePct' | 'volume' | 'position52w';

function formatINR(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return '—';
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatVolume(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return '—';
  if (v >= 1_00_00_000) return `${(v / 1_00_00_000).toFixed(2)} Cr`;
  if (v >= 1_00_000) return `${(v / 1_00_000).toFixed(2)} L`;
  return v.toLocaleString('en-IN');
}

function formatIST(iso: string | null): string {
  if (!iso) return 'Unavailable';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso)) + ' IST';
  } catch {
    return iso;
  }
}

function pos52w(q: NiftyQuote): number | null {
  if (
    q.price === null ||
    q.fiftyTwoWeekLow === null ||
    q.fiftyTwoWeekHigh === null ||
    q.fiftyTwoWeekHigh <= q.fiftyTwoWeekLow
  ) {
    return null;
  }
  return Math.max(0, Math.min(100, Math.round(((q.price - q.fiftyTwoWeekLow) / (q.fiftyTwoWeekHigh - q.fiftyTwoWeekLow)) * 100)));
}

interface Nifty100ViewProps {
  onAnalyzeInExplorer: (name: string, rows: DataRow[]) => void;
}

export function Nifty100View({ onAnalyzeInExplorer }: Nifty100ViewProps) {
  const [quotes, setQuotes] = useState<NiftyQuote[]>([]);
  const [indexQuote, setIndexQuote] = useState<NiftyIndexQuote | null>(null);
  const [sources, setSources] = useState<NiftySourceRef[]>([]);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [cached, setCached] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Filters & sorting
  const [query, setQuery] = useState('');
  const [sectorFilter, setSectorFilter] = useState('ALL');
  const [tierFilter, setTierFilter] = useState<'ALL' | 'NIFTY 50' | 'NIFTY NEXT 50'>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('changePct');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Drill-down drawer
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [histRange, setHistRange] = useState<'1mo' | '3mo' | '6mo' | '1y'>('6mo');
  const [historyDetail, setHistoryDetail] = useState<NiftyHistoryDetail | null>(null);
  const [histLoading, setHistLoading] = useState(false);
  const [histError, setHistError] = useState('');

  const fetchSnapshot = useCallback(async (force = false) => {
    setErrorMsg('');
    if (force) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await fetch(apiUrl(`/api/market/nifty100${force ? '?refresh=1' : ''}`));
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not load live NIFTY 100 quotes.');
        return;
      }
      setQuotes(data.quotes || []);
      setIndexQuote(data.indexQuote || null);
      setSources(data.sources || []);
      setFetchedAt(data.fetchedAt || null);
      setCached(Boolean(data.cached));
    } catch {
      setErrorMsg('Network error reaching the InsightForge live market proxy.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchSnapshot(false);
  }, [fetchSnapshot]);

  const fetchHistory = useCallback(async (symbol: string, range: '1mo' | '3mo' | '6mo' | '1y') => {
    setHistLoading(true);
    setHistError('');
    try {
      const res = await fetch(apiUrl(`/api/market/nifty100/${encodeURIComponent(symbol)}?range=${range}`));
      const data = await res.json();
      if (!res.ok) {
        setHistError(data.error || 'Could not load price history.');
        setHistoryDetail(null);
        return;
      }
      setHistoryDetail(data);
    } catch {
      setHistError('Unable to reach historical price service.');
    } finally {
      setHistLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedSymbol) {
      fetchHistory(selectedSymbol, histRange);
    }
  }, [selectedSymbol, histRange, fetchHistory]);

  const liveQuotes = useMemo(() => quotes.filter((q) => q.status === 'ok' && q.price !== null), [quotes]);

  const sectors = useMemo(() => {
    const uniq = new Set(quotes.map((q) => q.sector));
    return ['ALL', ...[...uniq].sort()];
  }, [quotes]);

  const summary = useMemo(() => {
    const advancing = liveQuotes.filter((q) => (q.changePct ?? 0) > 0).length;
    const declining = liveQuotes.filter((q) => (q.changePct ?? 0) < 0).length;
    const unchanged = liveQuotes.length - advancing - declining;
    const avgChange =
      liveQuotes.length > 0
        ? liveQuotes.reduce((s, q) => s + (q.changePct ?? 0), 0) / liveQuotes.length
        : 0;
    const byPct = [...liveQuotes].sort((a, b) => (b.changePct ?? -999) - (a.changePct ?? -999));
    const topGainer = byPct[0] || null;
    const topLoser = byPct[byPct.length - 1] || null;

    const sectorBuckets = new Map<string, { sum: number; count: number }>();
    for (const q of liveQuotes) {
      if (q.changePct === null) continue;
      const cur = sectorBuckets.get(q.sector) || { sum: 0, count: 0 };
      sectorBuckets.set(q.sector, { sum: cur.sum + q.changePct, count: cur.count + 1 });
    }
    const sectorPerf = [...sectorBuckets.entries()]
      .map(([sector, v]) => ({
        sector: sector.length > 22 ? sector.slice(0, 21) + '…' : sector,
        fullSector: sector,
        avgChangePct: Math.round((v.sum / v.count) * 100) / 100,
        count: v.count,
      }))
      .sort((a, b) => b.avgChangePct - a.avgChangePct);

    return { advancing, declining, unchanged, avgChange, topGainer, topLoser, sectorPerf };
  }, [liveQuotes]);

  const filteredQuotes = useMemo(() => {
    const qLower = query.trim().toLowerCase();
    const list = quotes.filter((item) => {
      if (tierFilter !== 'ALL' && item.indexTier !== tierFilter) return false;
      if (sectorFilter !== 'ALL' && item.sector !== sectorFilter) return false;
      if (qLower && !item.symbol.toLowerCase().includes(qLower) && !item.name.toLowerCase().includes(qLower) && !item.sector.toLowerCase().includes(qLower)) {
        return false;
      }
      return true;
    });

    list.sort((a, b) => {
      let av: number | string = 0;
      let bv: number | string = 0;
      if (sortKey === 'symbol') {
        av = a.symbol;
        bv = b.symbol;
        return sortDir === 'asc' ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
      }
      if (sortKey === 'position52w') {
        av = pos52w(a) ?? -999;
        bv = pos52w(b) ?? -999;
      } else {
        av = (a[sortKey] as number | null) ?? -999999999;
        bv = (b[sortKey] as number | null) ?? -999999999;
      }
      return sortDir === 'asc' ? Number(av) - Number(bv) : Number(bv) - Number(av);
    });
    return list;
  }, [quotes, query, sectorFilter, tierFilter, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(key === 'symbol' ? 'asc' : 'desc');
    }
  };

  const toExportRows = (): DataRow[] =>
    quotes.map((q) => ({
      Symbol: q.symbol,
      Company: q.name,
      Sector: q.sector,
      Index_Tier: q.indexTier,
      Price_INR: q.price ?? '',
      Previous_Close_INR: q.previousClose ?? '',
      Day_Change_INR: q.change ?? '',
      Day_Change_Pct: q.changePct ?? '',
      Day_High_INR: q.dayHigh ?? '',
      Day_Low_INR: q.dayLow ?? '',
      High_52W_INR: q.fiftyTwoWeekHigh ?? '',
      Low_52W_INR: q.fiftyTwoWeekLow ?? '',
      Position_52W_Pct: pos52w(q) ?? '',
      Volume: q.volume ?? '',
      Currency: q.currency,
      Exchange: q.exchange,
      Market_Timestamp_UTC: q.marketTime ?? '',
      Status: q.status,
    }));

  const selectedQuote = quotes.find((q) => q.symbol === selectedSymbol) || null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="NIFTY 100 Live Market Intelligence"
        subtitle="Real-time/last-traded market quotes for all 100 NSE large-cap constituents (NIFTY 50 + NIFTY Next 50) proxied server-side from Yahoo Finance Chart API v8 with 60-second caching and strict source attribution."
        datasetLabel={`${liveQuotes.length}/${quotes.length || 100} live NSE quotes`}
        periodLabel={indexQuote?.marketTime ? `Market: ${formatIST(indexQuote.marketTime)}` : undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => fetchSnapshot(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              {refreshing ? 'Refreshing…' : 'Refresh Live'}
            </button>
            <button
              onClick={() => downloadCSV(toExportRows(), 'Fact_Nifty100_Live.csv')}
              disabled={quotes.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV / Power BI
            </button>
            <button
              onClick={() => onAnalyzeInExplorer(`NIFTY 100 Live Snapshot (${new Date().toISOString().slice(0, 10)})`, toExportRows())}
              disabled={liveQuotes.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-60"
            >
              <Compass className="w-3.5 h-3.5" />
              Analyze in Universal Explorer
            </button>
          </div>
        }
      />

      {errorMsg && (
        <div className="px-4 py-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800">{errorMsg}</div>
      )}

      {/* Index Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <KpiMetric
          label="NIFTY 100 (^CNX100)"
          value={indexQuote?.price ? indexQuote.price.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '—'}
          trend={
            indexQuote?.changePct !== null && indexQuote?.changePct !== undefined
              ? {
                  text: `${indexQuote.change !== null ? `${indexQuote.change >= 0 ? '+' : ''}${indexQuote.change.toFixed(2)} pts ` : ''}(${indexQuote.changePct >= 0 ? '+' : ''}${indexQuote.changePct.toFixed(2)}%)`,
                  tone: indexQuote.changePct >= 0 ? 'positive' : 'negative',
                }
              : { text: 'Live benchmark quote', tone: 'neutral' }
          }
        />
        <KpiMetric
          label="Market Breadth"
          value={`${summary.advancing} / ${summary.declining}`}
          context={`Advancing · Declining (${summary.unchanged} flat)`}
        />
        <KpiMetric
          label="Equal-Weight Avg Day %"
          value={`${summary.avgChange >= 0 ? '+' : ''}${summary.avgChange.toFixed(2)}%`}
          trend={{ text: `Across ${liveQuotes.length} active symbols`, tone: summary.avgChange >= 0 ? 'positive' : 'negative' }}
        />
        <KpiMetric
          label="Top Gainer"
          value={summary.topGainer ? `${summary.topGainer.symbol}` : '—'}
          trend={
            summary.topGainer && summary.topGainer.changePct !== null
              ? { text: `+${summary.topGainer.changePct.toFixed(2)}% · ${formatINR(summary.topGainer.price)}`, tone: 'positive' }
              : undefined
          }
        />
        <KpiMetric
          label="Top Loser"
          value={summary.topLoser ? `${summary.topLoser.symbol}` : '—'}
          trend={
            summary.topLoser && summary.topLoser.changePct !== null
              ? { text: `${summary.topLoser.changePct.toFixed(2)}% · ${formatINR(summary.topLoser.price)}`, tone: 'negative' }
              : undefined
          }
        />
      </div>

      {/* Sector Performance Chart */}
      <Panel
        title="Sector Average Daily Performance (%)"
        subtitle={
          fetchedAt
            ? `Fetched ${formatIST(fetchedAt)}${cached ? ' (served from 60s server cache)' : ' (fresh live fetch)'} · NSE trading hours: 09:15–15:30 IST`
            : 'Loading live market quotes…'
        }
      >
        {loading ? (
          <div className="h-[240px] flex items-center justify-center text-xs text-slate-500">
            Fetching live quotes for all 100 NSE NIFTY 100 constituents…
          </div>
        ) : (
          <div style={{ height: Math.max(300, summary.sectorPerf.length * 24) }} className="w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.sectorPerf} layout="vertical" margin={{ top: 4, right: 28, left: 8, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis
                  type="number"
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="sector"
                  width={185}
                  interval={0}
                  tick={{ fontSize: 11, fill: '#334155' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(v: any) => [`${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(2)}%`, 'Avg Day Change']}
                  contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }}
                />
                <Bar dataKey="avgChangePct" radius={[0, 4, 4, 0]}>
                  {summary.sectorPerf.map((entry) => (
                    <Cell key={entry.fullSector} fill={entry.avgChangePct >= 0 ? '#047857' : '#B91C1C'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Panel>

      {/* Main Filterable Constituents Table */}
      <Panel
        title="NIFTY 100 Constituents Table"
        subtitle="Click any company row to inspect OHLCV price history, 20-day SMA, volatility, and max drawdown"
        right={
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            Showing {filteredQuotes.length} of {quotes.length}
          </span>
        }
      >
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ticker, company, or sector…"
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none"
            />
          </div>
          <select
            aria-label="Filter by sector"
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
          >
            {sectors.map((s) => (
              <option key={s} value={s}>
                {s === 'ALL' ? 'All Sectors' : s}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by index tier"
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value as any)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
          >
            <option value="ALL">All Tiers (100)</option>
            <option value="NIFTY 50">NIFTY 50 (50)</option>
            <option value="NIFTY NEXT 50">NIFTY Next 50 (50)</option>
          </select>
        </div>

        <div className="overflow-x-auto max-h-[540px] overflow-y-auto border border-slate-200 rounded-md">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 z-10">
              <tr>
                <th className="py-2.5 px-3 font-semibold">
                  <button onClick={() => toggleSort('symbol')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    Symbol <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3 font-semibold">Company</th>
                <th className="py-2.5 px-3 font-semibold">Sector</th>
                <th className="py-2.5 px-3 font-semibold">Tier</th>
                <th className="py-2.5 px-3 font-semibold text-right">
                  <button onClick={() => toggleSort('price')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    Price (INR) <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3 font-semibold text-right">
                  <button onClick={() => toggleSort('changePct')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    Day % <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3 font-semibold text-right">Day Range</th>
                <th className="py-2.5 px-3 font-semibold">
                  <button onClick={() => toggleSort('position52w')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    52W Position <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3 font-semibold text-right">
                  <button onClick={() => toggleSort('volume')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    Volume <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    Loading all 100 live quotes from NSE via Yahoo Finance…
                  </td>
                </tr>
              ) : filteredQuotes.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    No constituents match your current filters.
                  </td>
                </tr>
              ) : (
                filteredQuotes.map((q) => {
                  const pct52 = pos52w(q);
                  const isPos = (q.changePct ?? 0) >= 0;
                  const active = q.symbol === selectedSymbol;
                  return (
                    <tr
                      key={q.symbol}
                      onClick={() => setSelectedSymbol(q.symbol)}
                      className={`cursor-pointer transition-colors ${active ? 'bg-blue-50' : 'hover:bg-slate-50'}`}
                    >
                      <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">{q.symbol}</td>
                      <td className="py-2.5 px-3 text-slate-800 max-w-[220px] truncate">{q.name}</td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{q.sector}</td>
                      <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">{q.indexTier === 'NIFTY 50' ? 'Nifty 50' : 'Next 50'}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {q.status === 'ok' ? formatINR(q.price) : 'Unavailable'}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          q.changePct === null ? 'text-slate-400' : isPos ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {q.changePct !== null ? `${isPos ? '+' : ''}${q.changePct.toFixed(2)}%` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {q.dayLow !== null && q.dayHigh !== null ? `${q.dayLow.toFixed(1)} – ${q.dayHigh.toFixed(1)}` : '—'}
                      </td>
                      <td className="py-2.5 px-3 min-w-[120px]">
                        {pct52 !== null ? (
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                              <div className="h-full bg-blue-700 rounded-full" style={{ width: `${pct52}%` }} />
                            </div>
                            <span className="font-mono text-[11px] tabular-nums text-slate-600 w-8 text-right">{pct52}%</span>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatVolume(q.volume)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Company Historical Drill-Down Panel */}
      {selectedSymbol && selectedQuote && (
        <Panel
          title={`${selectedQuote.name} (${selectedQuote.symbol}.NS)`}
          subtitle={`${selectedQuote.sector} · ${selectedQuote.indexTier} · Previous Close ${formatINR(selectedQuote.previousClose)} · 52W Range ${formatINR(selectedQuote.fiftyTwoWeekLow)} – ${formatINR(selectedQuote.fiftyTwoWeekHigh)}`}
          right={
            <div className="flex items-center gap-2">
              {(['1mo', '3mo', '6mo', '1y'] as const).map((r) => (
                <button
                  key={r}
                  onClick={() => setHistRange(r)}
                  className={`px-2.5 py-1 text-xs font-medium rounded border ${
                    histRange === r
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {r.toUpperCase()}
                </button>
              ))}
              <button
                aria-label="Close company drill-down"
                onClick={() => setSelectedSymbol(null)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          }
        >
          {histLoading ? (
            <p className="py-8 text-center text-xs text-slate-500">Loading historical OHLCV data for {selectedSymbol}.NS…</p>
          ) : histError ? (
            <p className="py-6 text-center text-xs text-red-700">{histError}</p>
          ) : historyDetail ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <KpiMetric label="Latest Price" value={formatINR(selectedQuote.price)} context={`Market time: ${formatIST(selectedQuote.marketTime)}`} />
                <KpiMetric
                  label={`${histRange.toUpperCase()} Return`}
                  value={`${(historyDetail.periodReturnPct ?? 0) >= 0 ? '+' : ''}${historyDetail.periodReturnPct ?? 0}%`}
                  trend={{
                    text: `${histRange.toUpperCase()} price return`,
                    tone: (historyDetail.periodReturnPct ?? 0) >= 0 ? 'positive' : 'negative',
                  }}
                />
                <KpiMetric
                  label="Annualized Volatility"
                  value={`${historyDetail.annualizedVolatilityPct ?? 0}%`}
                  context="Std. dev. of daily returns × √252"
                />
                <KpiMetric
                  label="Max Drawdown"
                  value={`${historyDetail.maxDrawdownPct ?? 0}%`}
                  trend={{ text: 'Peak-to-trough inside window', tone: 'negative' }}
                />
              </div>
              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={historyDetail.history} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} minTickGap={28} />
                    <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11, fill: '#64748B' }} width={64} />
                    <Tooltip
                      formatter={(val: any, name: any) => [formatINR(Number(val)), name]}
                      contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }}
                    />
                    <Line type="monotone" dataKey="close" name="Close Price" stroke="#1D4ED8" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="sma20" name="20-Day SMA" stroke="#64748B" strokeWidth={1.5} strokeDasharray="4 4" dot={false} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          ) : null}
        </Panel>
      )}

      {/* Explicit Data Sources & Attribution */}
      <Panel
        title="Data Sources, Methodology & Attribution"
        subtitle="Transparent citation of live market resources powering this module (no simulated or hardcoded stock prices)"
      >
        <div className="grid md:grid-cols-3 gap-5 text-xs">
          {(sources.length > 0
            ? sources
            : [
                {
                  name: 'Yahoo Finance Chart API (v8)',
                  url: 'https://query1.finance.yahoo.com/v8/finance/chart/RELIANCE.NS',
                  role: 'Live/last-traded NSE equity & ^CNX100 index quotes, 52W range, volume, OHLCV history',
                },
                {
                  name: 'NSE Indices Ltd. (Official Reference)',
                  url: 'https://www.niftyindices.com/indices/equity/broad-based-indices/nifty-100',
                  role: 'NIFTY 100 constituent universe methodology (NIFTY 50 + NIFTY Next 50)',
                },
                {
                  name: 'National Stock Exchange of India (NSE)',
                  url: 'https://www.nseindia.com/',
                  role: 'Primary exchange reference (direct API blocks automated clients via HTTP 403)',
                },
              ]
          ).map((s) => (
            <div key={s.name} className="space-y-1.5">
              <a
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
              >
                {s.name}
                <ExternalLink className="w-3 h-3" />
              </a>
              <p className="text-slate-600 leading-relaxed">{s.role}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-500 leading-relaxed">
          Data Scope Notice: Prices are fetched live via InsightForge&apos;s server-side proxy using strictly allowlisted <span className="font-mono">.NS</span> tickers (cached for 60 seconds). Outside NSE trading hours (09:15–15:30 IST, Mon–Fri), quotes reflect the latest official session close. Index constituents are reviewed semi-annually by NSE Indices Ltd. This module provides descriptive market data and analytics only — it does not issue buy/sell recommendations or equity price predictions.
        </p>
      </Panel>
    </div>
  );
}
