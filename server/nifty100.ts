export interface NiftyConstituent {
  symbol: string;
  yahooSymbol: string;
  name: string;
  sector: string;
  indexTier: 'NIFTY 50' | 'NIFTY NEXT 50';
}

export interface NiftyQuote extends NiftyConstituent {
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

export interface NiftyHistoryPoint {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  sma20: number | null;
}

// 100 real, distinct NSE large-cap NIFTY 100 constituents (NIFTY 50 + NIFTY Next 50)
// Official reference: NSE Indices Ltd. (niftyindices.com / nseindia.com)
export const NIFTY_100_CONSTITUENTS: NiftyConstituent[] = [
  // NIFTY 50 (50 constituents)
  { symbol: 'RELIANCE', yahooSymbol: 'RELIANCE.NS', name: 'Reliance Industries Ltd', sector: 'Oil, Gas & Consumable Fuels', indexTier: 'NIFTY 50' },
  { symbol: 'TCS', yahooSymbol: 'TCS.NS', name: 'Tata Consultancy Services Ltd', sector: 'Information Technology', indexTier: 'NIFTY 50' },
  { symbol: 'HDFCBANK', yahooSymbol: 'HDFCBANK.NS', name: 'HDFC Bank Ltd', sector: 'Financial Services', indexTier: 'NIFTY 50' },
  { symbol: 'BHARTIARTL', yahooSymbol: 'BHARTIARTL.NS', name: 'Bharti Airtel Ltd', sector: 'Telecommunication', indexTier: 'NIFTY 50' },
  { symbol: 'ICICIBANK', yahooSymbol: 'ICICIBANK.NS', name: 'ICICI Bank Ltd', sector: 'Financial Services', indexTier: 'NIFTY 50' },
  { symbol: 'INFY', yahooSymbol: 'INFY.NS', name: 'Infosys Ltd', sector: 'Information Technology', indexTier: 'NIFTY 50' },
  { symbol: 'SBIN', yahooSymbol: 'SBIN.NS', name: 'State Bank of India', sector: 'Financial Services', indexTier: 'NIFTY 50' },
  { symbol: 'HINDUNILVR', yahooSymbol: 'HINDUNILVR.NS', name: 'Hindustan Unilever Ltd', sector: 'FMCG', indexTier: 'NIFTY 50' },
  { symbol: 'ITC', yahooSymbol: 'ITC.NS', name: 'ITC Ltd', sector: 'FMCG', indexTier: 'NIFTY 50' },
  { symbol: 'LT', yahooSymbol: 'LT.NS', name: 'Larsen & Toubro Ltd', sector: 'Construction', indexTier: 'NIFTY 50' },
  { symbol: 'HCLTECH', yahooSymbol: 'HCLTECH.NS', name: 'HCL Technologies Ltd', sector: 'Information Technology', indexTier: 'NIFTY 50' },
  { symbol: 'BAJFINANCE', yahooSymbol: 'BAJFINANCE.NS', name: 'Bajaj Finance Ltd', sector: 'Financial Services', indexTier: 'NIFTY 50' },
  { symbol: 'SUNPHARMA', yahooSymbol: 'SUNPHARMA.NS', name: 'Sun Pharmaceutical Industries Ltd', sector: 'Healthcare', indexTier: 'NIFTY 50' },
  { symbol: 'M&M', yahooSymbol: 'M&M.NS', name: 'Mahindra & Mahindra Ltd', sector: 'Automobile & Auto Components', indexTier: 'NIFTY 50' },
  { symbol: 'MARUTI', yahooSymbol: 'MARUTI.NS', name: 'Maruti Suzuki India Ltd', sector: 'Automobile & Auto Components', indexTier: 'NIFTY 50' },
  { symbol: 'KOTAKBANK', yahooSymbol: 'KOTAKBANK.NS', name: 'Kotak Mahindra Bank Ltd', sector: 'Financial Services', indexTier: 'NIFTY 50' },
  { symbol: 'AXISBANK', yahooSymbol: 'AXISBANK.NS', name: 'Axis Bank Ltd', sector: 'Financial Services', indexTier: 'NIFTY 50' },
  { symbol: 'ULTRACEMCO', yahooSymbol: 'ULTRACEMCO.NS', name: 'UltraTech Cement Ltd', sector: 'Construction Materials', indexTier: 'NIFTY 50' },
  { symbol: 'NTPC', yahooSymbol: 'NTPC.NS', name: 'NTPC Ltd', sector: 'Power', indexTier: 'NIFTY 50' },
  { symbol: 'TITAN', yahooSymbol: 'TITAN.NS', name: 'Titan Company Ltd', sector: 'Consumer Durables', indexTier: 'NIFTY 50' },
  { symbol: 'ONGC', yahooSymbol: 'ONGC.NS', name: 'Oil & Natural Gas Corporation Ltd', sector: 'Oil, Gas & Consumable Fuels', indexTier: 'NIFTY 50' },
  { symbol: 'ADANIPORTS', yahooSymbol: 'ADANIPORTS.NS', name: 'Adani Ports and SEZ Ltd', sector: 'Services', indexTier: 'NIFTY 50' },
  { symbol: 'ADANIENT', yahooSymbol: 'ADANIENT.NS', name: 'Adani Enterprises Ltd', sector: 'Metals & Mining', indexTier: 'NIFTY 50' },
  { symbol: 'BEL', yahooSymbol: 'BEL.NS', name: 'Bharat Electronics Ltd', sector: 'Capital Goods', indexTier: 'NIFTY 50' },
  { symbol: 'POWERGRID', yahooSymbol: 'POWERGRID.NS', name: 'Power Grid Corporation of India Ltd', sector: 'Power', indexTier: 'NIFTY 50' },
  { symbol: 'BAJAJFINSV', yahooSymbol: 'BAJAJFINSV.NS', name: 'Bajaj Finserv Ltd', sector: 'Financial Services', indexTier: 'NIFTY 50' },
  { symbol: 'BAJAJ-AUTO', yahooSymbol: 'BAJAJ-AUTO.NS', name: 'Bajaj Auto Ltd', sector: 'Automobile & Auto Components', indexTier: 'NIFTY 50' },
  { symbol: 'WIPRO', yahooSymbol: 'WIPRO.NS', name: 'Wipro Ltd', sector: 'Information Technology', indexTier: 'NIFTY 50' },
  { symbol: 'ASIANPAINT', yahooSymbol: 'ASIANPAINT.NS', name: 'Asian Paints Ltd', sector: 'Consumer Durables', indexTier: 'NIFTY 50' },
  { symbol: 'NESTLEIND', yahooSymbol: 'NESTLEIND.NS', name: 'Nestle India Ltd', sector: 'FMCG', indexTier: 'NIFTY 50' },
  { symbol: 'COALINDIA', yahooSymbol: 'COALINDIA.NS', name: 'Coal India Ltd', sector: 'Oil, Gas & Consumable Fuels', indexTier: 'NIFTY 50' },
  { symbol: 'JSWSTEEL', yahooSymbol: 'JSWSTEEL.NS', name: 'JSW Steel Ltd', sector: 'Metals & Mining', indexTier: 'NIFTY 50' },
  { symbol: 'TATASTEEL', yahooSymbol: 'TATASTEEL.NS', name: 'Tata Steel Ltd', sector: 'Metals & Mining', indexTier: 'NIFTY 50' },
  { symbol: 'HINDALCO', yahooSymbol: 'HINDALCO.NS', name: 'Hindalco Industries Ltd', sector: 'Metals & Mining', indexTier: 'NIFTY 50' },
  { symbol: 'GRASIM', yahooSymbol: 'GRASIM.NS', name: 'Grasim Industries Ltd', sector: 'Construction Materials', indexTier: 'NIFTY 50' },
  { symbol: 'TECHM', yahooSymbol: 'TECHM.NS', name: 'Tech Mahindra Ltd', sector: 'Information Technology', indexTier: 'NIFTY 50' },
  { symbol: 'EICHERMOT', yahooSymbol: 'EICHERMOT.NS', name: 'Eicher Motors Ltd', sector: 'Automobile & Auto Components', indexTier: 'NIFTY 50' },
  { symbol: 'TRENT', yahooSymbol: 'TRENT.NS', name: 'Trent Ltd', sector: 'Consumer Services', indexTier: 'NIFTY 50' },
  { symbol: 'SBILIFE', yahooSymbol: 'SBILIFE.NS', name: 'SBI Life Insurance Company Ltd', sector: 'Financial Services', indexTier: 'NIFTY 50' },
  { symbol: 'HDFCLIFE', yahooSymbol: 'HDFCLIFE.NS', name: 'HDFC Life Insurance Company Ltd', sector: 'Financial Services', indexTier: 'NIFTY 50' },
  { symbol: 'DRREDDY', yahooSymbol: 'DRREDDY.NS', name: "Dr. Reddy's Laboratories Ltd", sector: 'Healthcare', indexTier: 'NIFTY 50' },
  { symbol: 'CIPLA', yahooSymbol: 'CIPLA.NS', name: 'Cipla Ltd', sector: 'Healthcare', indexTier: 'NIFTY 50' },
  { symbol: 'APOLLOHOSP', yahooSymbol: 'APOLLOHOSP.NS', name: 'Apollo Hospitals Enterprise Ltd', sector: 'Healthcare', indexTier: 'NIFTY 50' },
  { symbol: 'TATACONSUM', yahooSymbol: 'TATACONSUM.NS', name: 'Tata Consumer Products Ltd', sector: 'FMCG', indexTier: 'NIFTY 50' },
  { symbol: 'INDUSINDBK', yahooSymbol: 'INDUSINDBK.NS', name: 'IndusInd Bank Ltd', sector: 'Financial Services', indexTier: 'NIFTY 50' },
  { symbol: 'SHRIRAMFIN', yahooSymbol: 'SHRIRAMFIN.NS', name: 'Shriram Finance Ltd', sector: 'Financial Services', indexTier: 'NIFTY 50' },
  { symbol: 'JIOFIN', yahooSymbol: 'JIOFIN.NS', name: 'Jio Financial Services Ltd', sector: 'Financial Services', indexTier: 'NIFTY 50' },
  { symbol: 'ETERNAL', yahooSymbol: 'ETERNAL.NS', name: 'Eternal Ltd (formerly Zomato)', sector: 'Consumer Services', indexTier: 'NIFTY 50' },
  { symbol: 'HEROMOTOCO', yahooSymbol: 'HEROMOTOCO.NS', name: 'Hero MotoCorp Ltd', sector: 'Automobile & Auto Components', indexTier: 'NIFTY 50' },
  { symbol: 'BPCL', yahooSymbol: 'BPCL.NS', name: 'Bharat Petroleum Corporation Ltd', sector: 'Oil, Gas & Consumable Fuels', indexTier: 'NIFTY 50' },

  // NIFTY Next 50 (50 constituents)
  { symbol: 'HAL', yahooSymbol: 'HAL.NS', name: 'Hindustan Aeronautics Ltd', sector: 'Capital Goods', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'DMART', yahooSymbol: 'DMART.NS', name: 'Avenue Supermarts Ltd', sector: 'Consumer Services', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'SIEMENS', yahooSymbol: 'SIEMENS.NS', name: 'Siemens Ltd', sector: 'Capital Goods', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'ABB', yahooSymbol: 'ABB.NS', name: 'ABB India Ltd', sector: 'Capital Goods', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'ADANIGREEN', yahooSymbol: 'ADANIGREEN.NS', name: 'Adani Green Energy Ltd', sector: 'Power', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'ADANIPOWER', yahooSymbol: 'ADANIPOWER.NS', name: 'Adani Power Ltd', sector: 'Power', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'ADANIENSOL', yahooSymbol: 'ADANIENSOL.NS', name: 'Adani Energy Solutions Ltd', sector: 'Power', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'AMBUJACEM', yahooSymbol: 'AMBUJACEM.NS', name: 'Ambuja Cements Ltd', sector: 'Construction Materials', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'BAJAJHLDNG', yahooSymbol: 'BAJAJHLDNG.NS', name: 'Bajaj Holdings & Investment Ltd', sector: 'Financial Services', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'BANKBARODA', yahooSymbol: 'BANKBARODA.NS', name: 'Bank of Baroda', sector: 'Financial Services', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'BOSCHLTD', yahooSymbol: 'BOSCHLTD.NS', name: 'Bosch Ltd', sector: 'Automobile & Auto Components', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'BRITANNIA', yahooSymbol: 'BRITANNIA.NS', name: 'Britannia Industries Ltd', sector: 'FMCG', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'CANBK', yahooSymbol: 'CANBK.NS', name: 'Canara Bank', sector: 'Financial Services', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'CGPOWER', yahooSymbol: 'CGPOWER.NS', name: 'CG Power and Industrial Solutions Ltd', sector: 'Capital Goods', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'CHOLAFIN', yahooSymbol: 'CHOLAFIN.NS', name: 'Cholamandalam Investment & Finance Ltd', sector: 'Financial Services', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'DIVISLAB', yahooSymbol: 'DIVISLAB.NS', name: "Divi's Laboratories Ltd", sector: 'Healthcare', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'DLF', yahooSymbol: 'DLF.NS', name: 'DLF Ltd', sector: 'Realty', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'GAIL', yahooSymbol: 'GAIL.NS', name: 'GAIL (India) Ltd', sector: 'Oil, Gas & Consumable Fuels', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'GODREJCP', yahooSymbol: 'GODREJCP.NS', name: 'Godrej Consumer Products Ltd', sector: 'FMCG', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'HAVELLS', yahooSymbol: 'HAVELLS.NS', name: 'Havells India Ltd', sector: 'Consumer Durables', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'HDFCAMC', yahooSymbol: 'HDFCAMC.NS', name: 'HDFC Asset Management Company Ltd', sector: 'Financial Services', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'HINDZINC', yahooSymbol: 'HINDZINC.NS', name: 'Hindustan Zinc Ltd', sector: 'Metals & Mining', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'HYUNDAI', yahooSymbol: 'HYUNDAI.NS', name: 'Hyundai Motor India Ltd', sector: 'Automobile & Auto Components', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'ICICIGI', yahooSymbol: 'ICICIGI.NS', name: 'ICICI Lombard General Insurance Ltd', sector: 'Financial Services', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'LODHA', yahooSymbol: 'LODHA.NS', name: 'Macrotech Developers Ltd (Lodha)', sector: 'Realty', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'INDHOTEL', yahooSymbol: 'INDHOTEL.NS', name: 'The Indian Hotels Company Ltd', sector: 'Consumer Services', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'INDIGO', yahooSymbol: 'INDIGO.NS', name: 'InterGlobe Aviation Ltd', sector: 'Services', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'IOC', yahooSymbol: 'IOC.NS', name: 'Indian Oil Corporation Ltd', sector: 'Oil, Gas & Consumable Fuels', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'IRCTC', yahooSymbol: 'IRCTC.NS', name: 'IRCTC Ltd', sector: 'Consumer Services', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'IRFC', yahooSymbol: 'IRFC.NS', name: 'Indian Railway Finance Corporation Ltd', sector: 'Financial Services', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'JINDALSTEL', yahooSymbol: 'JINDALSTEL.NS', name: 'Jindal Steel & Power Ltd', sector: 'Metals & Mining', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'JSWENERGY', yahooSymbol: 'JSWENERGY.NS', name: 'JSW Energy Ltd', sector: 'Power', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'LUPIN', yahooSymbol: 'LUPIN.NS', name: 'Lupin Ltd', sector: 'Healthcare', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'MARICO', yahooSymbol: 'MARICO.NS', name: 'Marico Ltd', sector: 'FMCG', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'MOTHERSON', yahooSymbol: 'MOTHERSON.NS', name: 'Samvardhana Motherson International Ltd', sector: 'Automobile & Auto Components', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'NAUKRI', yahooSymbol: 'NAUKRI.NS', name: 'Info Edge (India) Ltd', sector: 'Consumer Services', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'NHPC', yahooSymbol: 'NHPC.NS', name: 'NHPC Ltd', sector: 'Power', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'NMDC', yahooSymbol: 'NMDC.NS', name: 'NMDC Ltd', sector: 'Metals & Mining', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'PFC', yahooSymbol: 'PFC.NS', name: 'Power Finance Corporation Ltd', sector: 'Financial Services', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'PIDILITIND', yahooSymbol: 'PIDILITIND.NS', name: 'Pidilite Industries Ltd', sector: 'Chemicals', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'PNB', yahooSymbol: 'PNB.NS', name: 'Punjab National Bank', sector: 'Financial Services', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'RECLTD', yahooSymbol: 'RECLTD.NS', name: 'REC Ltd', sector: 'Financial Services', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'SBICARD', yahooSymbol: 'SBICARD.NS', name: 'SBI Cards and Payment Services Ltd', sector: 'Financial Services', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'SHREECEM', yahooSymbol: 'SHREECEM.NS', name: 'Shree Cement Ltd', sector: 'Construction Materials', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'SRF', yahooSymbol: 'SRF.NS', name: 'SRF Ltd', sector: 'Chemicals', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'TORNTPHARM', yahooSymbol: 'TORNTPHARM.NS', name: 'Torrent Pharmaceuticals Ltd', sector: 'Healthcare', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'TVSMOTOR', yahooSymbol: 'TVSMOTOR.NS', name: 'TVS Motor Company Ltd', sector: 'Automobile & Auto Components', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'UNITDSPR', yahooSymbol: 'UNITDSPR.NS', name: 'United Spirits Ltd', sector: 'FMCG', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'VBL', yahooSymbol: 'VBL.NS', name: 'Varun Beverages Ltd', sector: 'FMCG', indexTier: 'NIFTY NEXT 50' },
  { symbol: 'ZYDUSLIFE', yahooSymbol: 'ZYDUSLIFE.NS', name: 'Zydus Lifesciences Ltd', sector: 'Healthcare', indexTier: 'NIFTY NEXT 50' },
];

const CONSTITUENT_MAP = new Map(NIFTY_100_CONSTITUENTS.map((c) => [c.symbol, c]));

// Strict allowlisted base URL (prevents SSRF — never accepts user-supplied URLs)
const YF_BASE = 'https://query1.finance.yahoo.com/v8/finance/chart/';
const CACHE_TTL_MS = 60_000; // 60 seconds

let quoteCache: {
  fetchedAt: number;
  quotes: NiftyQuote[];
  indexQuote: {
    price: number | null;
    previousClose: number | null;
    change: number | null;
    changePct: number | null;
    marketTime: string | null;
  };
} | null = null;

function round2(n: number | null | undefined): number | null {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

async function fetchYahooChart(yahooSymbol: string, range = '5d', interval = '1d') {
  const url = `${YF_BASE}${encodeURIComponent(yahooSymbol)}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; InsightForge/1.0)' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchSingleQuote(item: NiftyConstituent): Promise<NiftyQuote> {
  try {
    const json = await fetchYahooChart(item.yahooSymbol, '5d', '1d');
    const result = json?.chart?.result?.[0];
    const meta = result?.meta;
    if (!meta || typeof meta.regularMarketPrice !== 'number') {
      throw new Error('Missing quote meta');
    }
    const price = round2(meta.regularMarketPrice);
    // Use previousClose from meta (preferring previous session close over multi-day chartPreviousClose)
    const closes: (number | null)[] = result?.indicators?.quote?.[0]?.close || [];
    const validCloses = closes.filter((c): c is number => typeof c === 'number' && Number.isFinite(c));
    const prevClose = round2(
      typeof meta.previousClose === 'number'
        ? meta.previousClose
        : validCloses.length >= 2
          ? validCloses[validCloses.length - 2]
          : meta.chartPreviousClose
    );
    const change = price !== null && prevClose !== null ? round2(price - prevClose) : null;
    const changePct =
      typeof meta.regularMarketChangePercent === 'number'
        ? round2(meta.regularMarketChangePercent)
        : change !== null && prevClose
          ? round2((change / prevClose) * 100)
          : null;

    const marketTime =
      typeof meta.regularMarketTime === 'number'
        ? new Date(meta.regularMarketTime * 1000).toISOString()
        : null;

    return {
      ...item,
      price,
      previousClose: prevClose,
      change,
      changePct,
      dayHigh: round2(meta.regularMarketDayHigh),
      dayLow: round2(meta.regularMarketDayLow),
      fiftyTwoWeekHigh: round2(meta.fiftyTwoWeekHigh),
      fiftyTwoWeekLow: round2(meta.fiftyTwoWeekLow),
      volume: typeof meta.regularMarketVolume === 'number' ? meta.regularMarketVolume : null,
      currency: String(meta.currency || 'INR'),
      marketTime,
      exchange: String(meta.fullExchangeName || meta.exchangeName || 'NSE'),
      status: 'ok',
    };
  } catch (err: any) {
    return {
      ...item,
      price: null,
      previousClose: null,
      change: null,
      changePct: null,
      dayHigh: null,
      dayLow: null,
      fiftyTwoWeekHigh: null,
      fiftyTwoWeekLow: null,
      volume: null,
      currency: 'INR',
      marketTime: null,
      exchange: 'NSE',
      status: 'unavailable',
      error: err?.message || 'Quote unavailable',
    };
  }
}

async function runWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let idx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await fn(items[current]);
    }
  });
  await Promise.all(workers);
  return results;
}

export async function getNifty100LiveSnapshot(forceRefresh = false) {
  if (!forceRefresh && quoteCache && Date.now() - quoteCache.fetchedAt < CACHE_TTL_MS) {
    return {
      cached: true,
      fetchedAt: new Date(quoteCache.fetchedAt).toISOString(),
      indexQuote: quoteCache.indexQuote,
      quotes: quoteCache.quotes,
    };
  }

  const [quotes, idxResult] = await Promise.all([
    runWithConcurrency(NIFTY_100_CONSTITUENTS, 14, fetchSingleQuote),
    fetchYahooChart('^CNX100', '5d', '1d').catch(() => null),
  ]);

  const idxRes = idxResult?.chart?.result?.[0];
  const idxMeta = idxRes?.meta;
  const idxCloses: (number | null)[] = idxRes?.indicators?.quote?.[0]?.close || [];
  const validIdxCloses = idxCloses.filter((c): c is number => typeof c === 'number' && Number.isFinite(c));
  const idxPrice = round2(idxMeta?.regularMarketPrice);
  const idxPrev = round2(
    typeof idxMeta?.previousClose === 'number'
      ? idxMeta.previousClose
      : validIdxCloses.length >= 2
        ? validIdxCloses[validIdxCloses.length - 2]
        : idxMeta?.chartPreviousClose
  );
  const idxChange = idxPrice !== null && idxPrev !== null ? round2(idxPrice - idxPrev) : null;
  const idxChangePct =
    typeof idxMeta?.regularMarketChangePercent === 'number'
      ? round2(idxMeta.regularMarketChangePercent)
      : idxChange !== null && idxPrev
        ? round2((idxChange / idxPrev) * 100)
        : null;

  const indexQuote = {
    price: idxPrice,
    previousClose: idxPrev,
    change: idxChange,
    changePct: idxChangePct,
    marketTime: typeof idxMeta?.regularMarketTime === 'number' ? new Date(idxMeta.regularMarketTime * 1000).toISOString() : null,
  };

  quoteCache = { fetchedAt: Date.now(), quotes, indexQuote };

  return {
    cached: false,
    fetchedAt: new Date(quoteCache.fetchedAt).toISOString(),
    indexQuote,
    quotes,
  };
}

export async function getNiftyCompanyHistory(symbol: string, range: string = '6mo') {
  const upper = symbol.toUpperCase();
  const constituent = CONSTITUENT_MAP.get(upper);
  if (!constituent) return null;

  const allowedRanges = new Set(['1mo', '3mo', '6mo', '1y']);
  const safeRange = allowedRanges.has(range) ? range : '6mo';

  const json = await fetchYahooChart(constituent.yahooSymbol, safeRange, '1d');
  const result = json?.chart?.result?.[0];
  const timestamps: number[] = result?.timestamp || [];
  const q = result?.indicators?.quote?.[0] || {};
  const history: NiftyHistoryPoint[] = [];

  for (let i = 0; i < timestamps.length; i++) {
    const close = q.close?.[i];
    if (typeof close !== 'number' || !Number.isFinite(close)) continue;
    history.push({
      date: new Date(timestamps[i] * 1000).toISOString().slice(0, 10),
      open: round2(q.open?.[i]) ?? round2(close)!,
      high: round2(q.high?.[i]) ?? round2(close)!,
      low: round2(q.low?.[i]) ?? round2(close)!,
      close: round2(close)!,
      volume: typeof q.volume?.[i] === 'number' ? q.volume[i] : 0,
      sma20: null,
    });
  }

  for (let i = 0; i < history.length; i++) {
    if (i >= 19) {
      const sum = history.slice(i - 19, i + 1).reduce((s, d) => s + d.close, 0);
      history[i].sma20 = round2(sum / 20);
    }
  }

  const first = history[0]?.close ?? 0;
  const last = history[history.length - 1]?.close ?? 0;
  const periodReturnPct = first > 0 ? round2(((last - first) / first) * 100) : 0;

  // Daily return volatility (annualized sqrt(252))
  const dailyReturns: number[] = [];
  for (let i = 1; i < history.length; i++) {
    const prev = history[i - 1].close;
    if (prev > 0) dailyReturns.push((history[i].close - prev) / prev);
  }
  const meanRet = dailyReturns.length > 0 ? dailyReturns.reduce((a, b) => a + b, 0) / dailyReturns.length : 0;
  const variance =
    dailyReturns.length > 1
      ? dailyReturns.reduce((s, r) => s + (r - meanRet) ** 2, 0) / (dailyReturns.length - 1)
      : 0;
  const annualizedVolatilityPct = round2(Math.sqrt(variance * 252) * 100);

  // Max drawdown %
  let peak = -Infinity;
  let maxDrawdownPct = 0;
  for (const h of history) {
    if (h.close > peak) peak = h.close;
    if (peak > 0) {
      const dd = ((h.close - peak) / peak) * 100;
      if (dd < maxDrawdownPct) maxDrawdownPct = dd;
    }
  }

  return {
    constituent,
    range: safeRange,
    periodReturnPct,
    annualizedVolatilityPct,
    maxDrawdownPct: round2(maxDrawdownPct),
    history,
  };
}
