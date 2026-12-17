
const STOCKS = [
  { symbol: "RELIANCE", name: "Reliance Industries", exchange: "NSE", yahooSymbol: "RELIANCE.NS" },
  { symbol: "TCS", name: "Tata Consultancy Services", exchange: "NSE", yahooSymbol: "TCS.NS" },
  { symbol: "INFY", name: "Infosys", exchange: "NSE", yahooSymbol: "INFY.NS" },
  { symbol: "HDFCBANK", name: "HDFC Bank", exchange: "NSE", yahooSymbol: "HDFCBANK.NS" },
  { symbol: "ICICIBANK", name: "ICICI Bank", exchange: "NSE", yahooSymbol: "ICICIBANK.NS" },
  { symbol: "SBIN", name: "State Bank of India", exchange: "NSE", yahooSymbol: "SBIN.NS" },
  { symbol: "BHARTIARTL", name: "Bharti Airtel", exchange: "NSE", yahooSymbol: "BHARTIARTL.NS" },
  { symbol: "ITC", name: "ITC Limited", exchange: "NSE", yahooSymbol: "ITC.NS" },
  { symbol: "LT", name: "Larsen & Toubro", exchange: "NSE", yahooSymbol: "LT.NS" },
  { symbol: "KOTAKBANK", name: "Kotak Mahindra Bank", exchange: "NSE", yahooSymbol: "KOTAKBANK.NS" },
  { symbol: "AXISBANK", name: "Axis Bank", exchange: "NSE", yahooSymbol: "AXISBANK.NS" },
  { symbol: "WIPRO", name: "Wipro", exchange: "NSE", yahooSymbol: "WIPRO.NS" },
  { symbol: "HCLTECH", name: "HCL Technologies", exchange: "NSE", yahooSymbol: "HCLTECH.NS" },
  { symbol: "MARUTI", name: "Maruti Suzuki", exchange: "NSE", yahooSymbol: "MARUTI.NS" },
  { symbol: "TATAMOTORS", name: "Tata Motors", exchange: "NSE", yahooSymbol: "TATAMOTORS.NS" },
  { symbol: "SUNPHARMA", name: "Sun Pharmaceutical", exchange: "NSE", yahooSymbol: "SUNPHARMA.NS" },
  { symbol: "TITAN", name: "Titan Company", exchange: "NSE", yahooSymbol: "TITAN.NS" },
  { symbol: "ASIANPAINT", name: "Asian Paints", exchange: "NSE", yahooSymbol: "ASIANPAINT.NS" },
  { symbol: "ULTRACEMCO", name: "UltraTech Cement", exchange: "NSE", yahooSymbol: "ULTRACEMCO.NS" },
  { symbol: "NTPC", name: "NTPC Limited", exchange: "NSE", yahooSymbol: "NTPC.NS" },
  { symbol: "POWERGRID", name: "Power Grid Corporation", exchange: "NSE", yahooSymbol: "POWERGRID.NS" },
  { symbol: "TATASTEEL", name: "Tata Steel", exchange: "NSE", yahooSymbol: "TATASTEEL.NS" },
  { symbol: "ONGC", name: "Oil and Natural Gas Corporation", exchange: "NSE", yahooSymbol: "ONGC.NS" },
  { symbol: "COALINDIA", name: "Coal India", exchange: "NSE", yahooSymbol: "COALINDIA.NS" },
  { symbol: "BAJFINANCE", name: "Bajaj Finance", exchange: "NSE", yahooSymbol: "BAJFINANCE.NS" },
  { symbol: "ADANIENT", name: "Adani Enterprises", exchange: "NSE", yahooSymbol: "ADANIENT.NS" },
  { symbol: "ADANIPORTS", name: "Adani Ports", exchange: "NSE", yahooSymbol: "ADANIPORTS.NS" },
  { symbol: "TATACONSUM", name: "Tata Consumer Products", exchange: "NSE", yahooSymbol: "TATACONSUM.NS" },
  { symbol: "TECHM", name: "Tech Mahindra", exchange: "NSE", yahooSymbol: "TECHM.NS" },
  { symbol: "BAJAJFINSV", name: "Bajaj Finserv", exchange: "NSE", yahooSymbol: "BAJAJFINSV.NS" }
];


let cachedStocks = null;
let lastFetchedAt = 0;

const CACHE_DURATION = 60 * 1000;

async function fetchStockPrice(stock) {
  const url =
    `https://query1.finance.yahoo.com/v8/finance/chart/${stock.yahooSymbol}?range=1d&interval=1d`;

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "Mozilla/5.0",
    },
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    throw new Error(`Yahoo Finance returned status ${response.status}`);
  }

  const result = await response.json();
  const quote = result?.chart?.result?.[0];

  if (!quote?.meta) {
    throw new Error("No quote data received");
  }

  const meta = quote.meta;
  const price = meta.regularMarketPrice;

  if (typeof price !== "number" || !Number.isFinite(price)) {
    throw new Error("Stock price is unavailable");
  }

  const previousClose =
    meta.chartPreviousClose ?? meta.previousClose ?? null;

  return {
    ...stock,
    price,
    previousClose,
    change:
      typeof previousClose === "number"
        ? price - previousClose
        : null,
    changePercent:
      typeof previousClose === "number" && previousClose !== 0
        ? ((price - previousClose) / previousClose) * 100
        : null,
    currency: meta.currency || "INR",
    quoteTimestamp: meta.regularMarketTime
      ? new Date(meta.regularMarketTime * 1000).toISOString()
      : null,
    dataSource: "YAHOO_FINANCE_UNOFFICIAL",
    available: true,
  };
}

async function getMarketStocks() {
  const now = Date.now();

  if (cachedStocks && now - lastFetchedAt < CACHE_DURATION) {
    return cachedStocks;
  }

  const results = await Promise.all(
    STOCKS.map(async (stock) => {
      try {
        return await fetchStockPrice(stock);
      } catch (error) {
        return {
          ...stock,
          price: null,
          available: false,
          error: error.message,
          dataSource: "YAHOO_FINANCE_UNOFFICIAL",
        };
      }
    })
  );

  cachedStocks = results;
  lastFetchedAt = now;

  return results;
}

module.exports = {
  getMarketStocks,
  getStockHistory,
};


async function getStockHistory(symbol, range = "1mo") {
  const stock = STOCKS.find(
    (item) => item.symbol === symbol.toUpperCase()
  );

  if (!stock) {
    throw new Error("Stock not found");
  }

  const allowedRanges = ["1mo", "3mo", "6mo", "1y", "5y"];

  if (!allowedRanges.includes(range)) {
    throw new Error("Invalid historical range");
  }

  const url =
    `https://query1.finance.yahoo.com/v8/finance/chart/${stock.yahooSymbol}?range=${range}&interval=1d`;

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "Mozilla/5.0",
    },
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    throw new Error(`Yahoo Finance returned status ${response.status}`);
  }

  const result = await response.json();
  const quote = result?.chart?.result?.[0];

  if (!quote?.timestamp || !quote?.indicators?.quote?.[0]?.close) {
    throw new Error("Historical price data is unavailable");
  }

  const timestamps = quote.timestamp;
  const prices = quote.indicators.quote[0].close;

  return timestamps
    .map((timestamp, index) => ({
      date: new Date(timestamp * 1000).toISOString(),
      price: prices[index],
    }))
    .filter((item) => typeof item.price === "number");
}
