
import { useEffect, useState } from "react";

import {
  getWallet,
  getStocks,
  executeTrade,
  getHoldings,
  getTransactions,
  getStockHistory,
  getPortfolioPerformance
} from "./services/api";

function App() {
  const [wallet, setWallet] = useState(null);
  const [stocks, setStocks] = useState([]);
  const [performance, setPerformance] = useState([]);
  const [performanceRange, setPerformanceRange] = useState("1M");
  const [performanceLoading, setPerformanceLoading] = useState(false);
  const [watchlist, setWatchlist] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("tradelab_watchlist")) || [];
    } catch {
      return [];
    }
  });
  const [holdingsTab, setHoldingsTab] = useState("OVERVIEW");
  const [holdings, setHoldings] = useState([]);
  const [transactions, setTransactions] = useState([]);

  const [transactionFilter, setTransactionFilter] = useState("ALL");
  const [transactionDateFilter, setTransactionDateFilter] = useState("ALL");

  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("default");
  const [selectedStock, setSelectedStock] = useState(null);
  const [quantity, setQuantity] = useState(1);

  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("");
  const [loading, setLoading] = useState(false);

  const [activeTab, setActiveTab] = useState("MARKET");
  const [marketSource, setMarketSource] = useState("");
  const [availableCount, setAvailableCount] = useState(0);

  // Historical chart states
  const [history, setHistory] = useState([]);
  const [historyRange, setHistoryRange] = useState("1mo");
  const [historyLoading, setHistoryLoading] = useState(false);

  // Load dashboard data
  const loadData = async () => {
    const [walletData, stockData, holdingData, transactionData] =
      await Promise.all([
        getWallet(),
        getStocks(),
        getHoldings(),
        getTransactions()
      ]);

    setWallet(walletData);
    setStocks(stockData.stocks || []);
    setHoldings(holdingData.data || []);
    setTransactions(transactionData.data || []);
    setMarketSource(stockData.dataType || "");
    setAvailableCount(stockData.availableCount || 0);

    setSelectedStock(current => {
      if (!current) return null;

      return stockData.stocks.find(
        stock => stock.symbol === current.symbol
      ) || null;
    });
  };

  // Automatically refresh dashboard every 60 seconds
  useEffect(() => {
    const refreshData = () => {
      loadData().catch(() => {
        setMessage("Unable to refresh TradeLab data.");
        setMessageType("error");
      });
    };

    refreshData();

    const interval = setInterval(refreshData, 60000);

    return () => clearInterval(interval);
  }, []);

  // Load portfolio performance history
  useEffect(() => {
    let isActive = true;

    const loadPerformance = async () => {
      try {
        setPerformanceLoading(true);

        const response = await getPortfolioPerformance(performanceRange);

        if (isActive && response.success) {
          setPerformance(response.data || []);
        }
      } catch (error) {
        console.error("Failed to load portfolio performance:", error);

        if (isActive) {
          setPerformance([]);
        }
      } finally {
        if (isActive) {
          setPerformanceLoading(false);
        }
      }
    };

    loadPerformance();

    return () => {
      isActive = false;
    };
  }, [performanceRange]);


  // Automatically dismiss trade notification after 5 seconds
  useEffect(() => {
    if (!message) return;

    const timer = setTimeout(() => {
      setMessage("");
      setMessageType("");
    }, 5000);

    return () => clearTimeout(timer);
  }, [message]);

  // Load historical prices when stock or range changes
  useEffect(() => {
    if (!selectedStock) {
      setHistory([]);
      return;
    }

    let cancelled = false;

    const loadHistory = async () => {
      setHistoryLoading(true);
      setHistory([]);

      try {
        const result = await getStockHistory(
          selectedStock.symbol,
          historyRange
        );

        if (!cancelled) {
          setHistory(result.data || []);
        }
      } catch (error) {
        if (!cancelled) {
          setHistory([]);
          console.error("Historical data error:", error);
        }
      } finally {
        if (!cancelled) {
          setHistoryLoading(false);
        }
      }
    };

    loadHistory();

    return () => {
      cancelled = true;
    };
  }, [selectedStock?.symbol, historyRange]);

  // Save watchlist whenever it changes
  useEffect(() => {
    localStorage.setItem(
      "tradelab_watchlist",
      JSON.stringify(watchlist)
    );
  }, [watchlist]);

  // Currency formatting
  const formatCurrency = (value) => {
    if (
      value === null ||
      value === undefined ||
      !Number.isFinite(Number(value))
    ) {
      return "Unavailable";
    }

    return `₹${Number(value).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;
  };

  // Search and sort stocks
  const filteredStocks = stocks
    .filter(stock =>
      stock.name.toLowerCase().includes(search.toLowerCase()) ||
      stock.symbol.toLowerCase().includes(search.toLowerCase())
    )
    .sort((a, b) => {
      if (sortBy === "gainers") {
        return (b.changePercent ?? -Infinity) -
          (a.changePercent ?? -Infinity);
      }

      if (sortBy === "losers") {
        return (a.changePercent ?? Infinity) -
          (b.changePercent ?? Infinity);
      }

      if (sortBy === "price-low") {
        return (a.price ?? Infinity) - (b.price ?? Infinity);
      }

      if (sortBy === "price-high") {
        return (b.price ?? -Infinity) - (a.price ?? -Infinity);
      }

      return 0;
    });

  // Portfolio calculations
  const investedAmount = holdings.reduce(
    (sum, item) => sum + (item.investedValue || 0),
    0
  );

  const currentValue = holdings.reduce(
    (sum, item) => sum + (item.currentValue ?? 0),
    0
  );

  const totalProfitLoss = holdings.reduce(
    (sum, item) => sum + (item.profitLoss ?? 0),
    0
  );

  // Today's profit or loss
  const todayProfitLoss = holdings.reduce((sum, item) => {
    const stock = stocks.find(
      stock => stock.symbol === item.symbol
    );

    if (!stock || !stock.available || stock.change == null) {
      return sum;
    }

    return sum + (item.quantity * stock.change);
  }, 0);

  const unavailableHoldings = holdings.some(
    item => !item.priceAvailable
  );

  // Portfolio allocation analytics
  const portfolioAllocation = holdings
    .filter(item =>
      item.currentValue != null &&
      Number(item.currentValue) > 0
    )
    .map(item => ({
      symbol: item.symbol,
      name: item.name,
      value: Number(item.currentValue),
      percentage: currentValue > 0
        ? (Number(item.currentValue) / currentValue) * 100
        : 0
    }))
    .sort((a, b) => b.value - a.value);

  // Portfolio performance chart calculations
  const performanceValues = performance.map(item =>
    Number(item.totalValue)
  );

  const performanceMin = performanceValues.length
    ? Math.min(...performanceValues)
    : 0;

  const performanceMax = performanceValues.length
    ? Math.max(...performanceValues)
    : 0;

  const performanceRangeValue = performanceMax - performanceMin || 1;

  const performanceChartPoints = performance.map((item, index) => {
    const x = performance.length === 1
      ? 400
      : 30 + (index / (performance.length - 1)) * 740;

    const y = 210 -
      ((Number(item.totalValue) - performanceMin) /
        performanceRangeValue) * 180;

    return {
      x,
      y,
      value: Number(item.totalValue),
      date: item.date
    };
  });

  const performanceLine = performanceChartPoints
    .map(point => `${point.x},${point.y}`)
    .join(" ");

  const performanceChange =
    performanceChartPoints.length >= 2
      ? performanceChartPoints[
        performanceChartPoints.length - 1
      ].value - performanceChartPoints[0].value
      : 0;

  const performanceChangePercent =
    performanceChartPoints.length >= 2 &&
      performanceChartPoints[0].value !== 0
      ? (performanceChange /
        performanceChartPoints[0].value) * 100
      : 0;

  // Individual stock performance analytics
  const individualStockPerformance = holdings
    .filter(item =>
      item.currentValue != null &&
      item.investedValue > 0
    )
    .map(item => ({
      symbol: item.symbol,
      name: item.name,
      quantity: item.quantity,
      investedValue: Number(item.investedValue),
      currentValue: Number(item.currentValue),
      profitLoss: Number(item.profitLoss),
      profitLossPercent:
        (Number(item.profitLoss) /
          Number(item.investedValue)) * 100
    }))
    .sort((a, b) => b.profitLossPercent - a.profitLossPercent);

  const bestPerformingStock = individualStockPerformance[0] || null;

  const worstPerformingStock =
    individualStockPerformance.length
      ? individualStockPerformance[
      individualStockPerformance.length - 1
      ]
      : null;
  // ==========================================
  // PORTFOLIO INSIGHTS
  // ==========================================

  const profitableHoldingsCount = individualStockPerformance.filter(
    stock => stock.profitLoss > 0
  ).length;

  const lossMakingHoldingsCount = individualStockPerformance.filter(
    stock => stock.profitLoss < 0
  ).length;

  const neutralHoldingsCount = individualStockPerformance.filter(
    stock => stock.profitLoss === 0
  ).length;

  const insightTotalProfitLoss = individualStockPerformance.reduce(
    (sum, stock) => sum + stock.profitLoss,
    0
  );

  const largestAllocation = portfolioAllocation[0] || null;

  const topProfitContributor = [...individualStockPerformance]
    .sort((a, b) => b.profitLoss - a.profitLoss)[0] || null;

  const biggestLossContributor = [...individualStockPerformance]
    .sort((a, b) => a.profitLoss - b.profitLoss)[0] || null;

  const largestAllocationPercent =
    largestAllocation?.percentage || 0;

  const diversificationStatus =
    portfolioAllocation.length === 0
      ? "No data"
      : portfolioAllocation.length === 1
        ? "Highly concentrated"
        : largestAllocationPercent >= 50
          ? "Highly concentrated"
          : largestAllocationPercent >= 30
            ? "Moderately concentrated"
            : portfolioAllocation.length >= 5
              ? "More distributed"
              : "Limited holdings";

  const diversificationColor =
    diversificationStatus === "More distributed"
      ? "#57D6A1"
      : diversificationStatus === "No data"
        ? "#9BA3B4"
        : "#E7B96A";

  const allocationColors = [
    "#57D6A1",
    "#6C9EFF",
    "#F5C451",
    "#C18AFF",
    "#FF7777",
    "#50C4D8",
    "#F29E74",
    "#A6CF70",
    "#E58BC1",
    "#A5A5A5"
  ];
  // Filter transactions
  const filteredTransactions = transactions
    .filter(transaction =>
      transactionFilter === "ALL" ||
      transaction.type?.toUpperCase() === transactionFilter
    )
    .filter(transaction => {
      if (transactionDateFilter === "ALL") return true;

      const rawDate = transaction.created_at || transaction.date;

      if (!rawDate) return false;

      const rawDateString = String(rawDate);
      const hasTimezone =
        rawDateString.includes("Z") ||
        /[+-]\d{2}:?\d{2}$/.test(rawDateString);
      const transactionDate = new Date(
        hasTimezone
          ? rawDateString
          : rawDateString.replace(" ", "T") + "Z"
      );

      if (Number.isNaN(transactionDate.getTime())) {
        return false;
      }

      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      const startOfTomorrow = new Date(startOfToday);
      startOfTomorrow.setDate(startOfTomorrow.getDate() + 1);

      if (transactionDateFilter === "TODAY") {
        return transactionDate >= startOfToday && transactionDate < startOfTomorrow;
      }

      if (transactionDateFilter === "YESTERDAY") {
        const startOfYesterday = new Date(startOfToday);
        startOfYesterday.setDate(startOfYesterday.getDate() - 1);
        return transactionDate >= startOfYesterday && transactionDate < startOfToday;
      }

      if (transactionDateFilter === "30D") {
        const cutoff = new Date(startOfToday);
        cutoff.setDate(cutoff.getDate() - 29);
        return transactionDate >= cutoff && transactionDate < startOfTomorrow;
      }

      const days = transactionDateFilter === "7D" ? 7 : 30;
      const cutoff = new Date(startOfToday);
      cutoff.setDate(cutoff.getDate() - (days - 1));

      return transactionDate >= cutoff && transactionDate < startOfTomorrow;
    });

  // Add or remove stocks from watchlist
  const toggleWatchlist = (symbol) => {
    setWatchlist(current =>
      current.includes(symbol)
        ? current.filter(item => item !== symbol)
        : [...current, symbol]
    );
  };

  // Execute virtual trades

  // Execute virtual trades
  const handleTrade = async (type) => {
    if (!selectedStock) return;

    if (!selectedStock.available) {
      setMessage("A valid market price is not available for this stock.");
      setMessageType("error");
      return;
    }

    const tradeQuantity = Number(quantity);

    if (
      !Number.isSafeInteger(tradeQuantity) ||
      tradeQuantity <= 0
    ) {
      setMessage("Please enter a valid quantity.");
      setMessageType("error");
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      const result = await executeTrade(
        selectedStock.symbol,
        tradeQuantity,
        type
      );

      await loadData();

      const total = result.price * result.quantity;

      const action = type.toUpperCase() === "BUY"
        ? "Bought"
        : "Sold";

      setMessage(
        `${action} ${result.quantity} shares of ${result.symbol} successfully at ${formatCurrency(result.price)} each. Total: ${formatCurrency(total)}.`
      );

      setMessageType("success");
      setQuantity(1);

    } catch (error) {
      setMessage(
        error.message || "Trade failed. Please try again."
      );
      setMessageType("error");
    } finally {
      setLoading(false);
    }
  };


  // Navigation tabs
  const tabs = [
    ["MARKET", "Market"],
    ["WATCHLIST", "★ Watchlist"],
    ["HOLDINGS", "My Holdings"],
    ["HISTORY", "Transactions"]
  ];

  const buttonStyle = (tab) => ({
    padding: "12px 20px",
    border: "none",
    borderRadius: "8px",
    background: activeTab === tab ? "#57D6A1" : "#1A202B",
    color: activeTab === tab ? "#10131A" : "#FFFFFF",
    cursor: "pointer",
    fontWeight: "bold"
  });

  // Chart calculations
  const chartWidth = 600;
  const chartHeight = 220;
  const chartPadding = 35;

  const chartPrices = history.map(item => Number(item.price));

  const minPrice = chartPrices.length
    ? Math.min(...chartPrices)
    : 0;

  const maxPrice = chartPrices.length
    ? Math.max(...chartPrices)
    : 0;

  const priceRange = maxPrice - minPrice || 1;

  const chartCoordinates = history.map((item, index) => {
    const x = chartPadding +
      (index / Math.max(history.length - 1, 1)) *
      (chartWidth - chartPadding * 2);

    const y = chartHeight - chartPadding -
      ((Number(item.price) - minPrice) / priceRange) *
      (chartHeight - chartPadding * 2);

    return { x, y };
  });

  const chartIsPositive =
    chartPrices.length < 2 ||
    chartPrices[chartPrices.length - 1] >= chartPrices[0];

  const chartColor = chartIsPositive ? "#57D6A1" : "#FF7777";

  // Create smooth curved SVG path
  const chartPath = chartCoordinates.reduce((path, point, index, points) => {
    if (index === 0) {
      return `M ${point.x} ${point.y}`;
    }

    const previous = points[index - 1];
    const beforePrevious = points[Math.max(index - 2, 0)];
    const next = points[Math.min(index + 1, points.length - 1)];

    const control1X = previous.x +
      (point.x - beforePrevious.x) / 6;

    const control1Y = previous.y +
      (point.y - beforePrevious.y) / 6;

    const control2X = point.x -
      (next.x - previous.x) / 6;

    const control2Y = point.y -
      (next.y - previous.y) / 6;

    return path +
      ` C ${control1X} ${control1Y}, ${control2X} ${control2Y}, ${point.x} ${point.y}`;
  }, "");

  const latestPoint = chartCoordinates.length
    ? chartCoordinates[chartCoordinates.length - 1]
    : null;

  const areaPath = chartCoordinates.length
    ? `${chartPath} L ${latestPoint.x} ${chartHeight - chartPadding} L ${chartCoordinates[0].x} ${chartHeight - chartPadding} Z`
    : "";

  const chartRanges = [
    ["1mo", "1M"],
    ["3mo", "3M"],
    ["6mo", "6M"],
    ["1y", "1Y"],
    ["5y", "5Y"]
  ];

  return (
    <div style={{
      minHeight: "100vh",
      background: "#10131A",
      color: "#FFFFFF",
      fontFamily: "Arial, sans-serif",
      padding: "30px 6%"
    }}>

      {/* Header */}
      <header style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        borderBottom: "1px solid #292E39",
        paddingBottom: "20px",
        flexWrap: "wrap",
        gap: "12px"
      }}>
        <h1 style={{ color: "#57D6A1", margin: 0 }}>
          TradeLab
        </h1>

        <span style={{ color: "#9BA3B4" }}>
          NSE / BSE · Paper Trading
        </span>
      </header>

      <main>

        {/* Trade Notification Popup */}
        {message && (
          <div
            role="alert"
            style={{
              position: "fixed",
              top: "24px",
              right: "24px",
              zIndex: 9999,
              width: "min(380px, calc(100vw - 32px))",
              padding: "18px",
              borderRadius: "14px",
              background: "#1A202B",
              border: `1px solid ${messageType === "success" ? "#57D6A1" : "#FF7777"
                }`,
              boxShadow: "0 12px 40px rgba(0,0,0,0.4)",
              animation: "tradePopupIn 0.25s ease-out"
            }}
          >
            <div style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "10px"
            }}>
              <div style={{
                display: "flex",
                alignItems: "center",
                gap: "9px",
                color: messageType === "success" ? "#57D6A1" : "#FF7777",
                fontWeight: "700",
                fontSize: "15px"
              }}>
                <span>{messageType === "success" ? "✓" : "⚠"}</span>
                {messageType === "success" ? "Trade Successful" : "Trade Failed"}
              </div>

              <button
                onClick={() => {
                  setMessage("");
                  setMessageType("");
                }}
                aria-label="Close notification"
                style={{
                  background: "transparent",
                  border: "none",
                  color: "#9BA3B4",
                  fontSize: "22px",
                  cursor: "pointer",
                  padding: "0 4px"
                }}
              >
                ×
              </button>
            </div>

            <div style={{
              color: "#D4D9E2",
              fontSize: "13px",
              lineHeight: "1.6"
            }}>
              {message}
            </div>
          </div>
        )}

        {/* Dashboard */}
        <h2 style={{ marginTop: "35px" }}>
          Dashboard
        </h2>

        <p style={{ color: "#9BA3B4" }}>
          Your virtual trading overview
        </p>

        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: "15px"
        }}>
          {[
            {
              label: "Available Balance",
              value: wallet ? formatCurrency(wallet.balance) : "Loading...",
              color: "#57D6A1"
            },
            {
              label: "Invested Amount",
              value: formatCurrency(investedAmount),
              color: "#FFFFFF"
            },
            {
              label: "Current Holdings Value",
              value: unavailableHoldings
                ? "Partially unavailable"
                : formatCurrency(currentValue),
              color: "#FFFFFF"
            },
            {
              label: "Unrealized P&L",
              value: unavailableHoldings
                ? "Partially unavailable"
                : formatCurrency(totalProfitLoss),
              color: totalProfitLoss >= 0 ? "#57D6A1" : "#FF7777"
            },
            {
              label: "Today's P&L",
              value: formatCurrency(todayProfitLoss),
              color: todayProfitLoss >= 0 ? "#57D6A1" : "#FF7777"
            }
          ].map(item => (
            <div
              key={item.label}
              style={{
                background: "#1A202B",
                border: "1px solid #303847",
                borderRadius: "12px",
                padding: "20px"
              }}
            >
              <p style={{ color: "#9BA3B4", fontSize: "13px" }}>
                {item.label}
              </p>

              <h2 style={{ color: item.color, fontSize: "22px" }}>
                {item.value}
              </h2>
            </div>
          ))}
        </div>

        {/* Navigation */}
        <nav style={{
          display: "flex",
          gap: "12px",
          flexWrap: "wrap",
          marginTop: "35px",
          marginBottom: "25px"
        }}>
          {tabs.map(([key, label]) => (
            <button
              key={key}
              style={buttonStyle(key)}
              onClick={() => setActiveTab(key)}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* MARKET TAB */}
        {activeTab === "MARKET" && (
          <section>
            <h2>Indian Stock Market</h2>

            <div style={{
              background: "#1A202B",
              border: "1px solid #303847",
              borderRadius: "10px",
              padding: "15px",
              marginBottom: "20px"
            }}>
              <p style={{ color: "#57D6A1", margin: "0 0 8px" }}>
                {marketSource === "YAHOO_FINANCE_UNOFFICIAL"
                  ? "YAHOO FINANCE · UNOFFICIAL DATA"
                  : "MARKET DATA SOURCE"}
              </p>

              <p style={{
                color: "#9BA3B4",
                fontSize: "13px",
                margin: 0
              }}>
                Prices may be delayed or unavailable. They are not guaranteed
                live exchange quotes.
              </p>

              <p style={{ color: "#9BA3B4", fontSize: "13px" }}>
                Available quotes: {availableCount} / {stocks.length}
              </p>
            </div>

            {/* Search */}
            <input
              placeholder="Search stocks by name or symbol..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{
                width: "100%",
                maxWidth: "450px",
                boxSizing: "border-box",
                padding: "13px",
                marginBottom: "20px",
                background: "#1A202B",
                color: "#FFFFFF",
                border: "1px solid #303847",
                borderRadius: "8px"
              }}
            />

            {/* Sorting */}
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value)}
              style={{
                padding: "13px",
                marginBottom: "20px",
                background: "#1A202B",
                color: "#FFFFFF",
                border: "1px solid #303847",
                borderRadius: "8px",
                cursor: "pointer"
              }}
            >
              <option value="default">Default order</option>
              <option value="gainers">Top gainers</option>
              <option value="losers">Top losers</option>
              <option value="price-low">Lowest price first</option>
              <option value="price-high">Highest price first</option>
            </select>

            {/* Stock cards */}
            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
              gap: "15px"
            }}>
              {filteredStocks.map(stock => (
                <div
                  key={stock.symbol}
                  onClick={() => {
                    setSelectedStock(stock);
                    setMessage("");
                  }}
                  style={{
                    background: "#1A202B",
                    border: selectedStock?.symbol === stock.symbol
                      ? "1px solid #57D6A1"
                      : "1px solid #303847",
                    borderRadius: "12px",
                    padding: "20px",
                    cursor: "pointer"
                  }}
                >
                  <div style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center"
                  }}>
                    <strong>{stock.symbol}</strong>

                    <button
                      onClick={e => {
                        e.stopPropagation();
                        toggleWatchlist(stock.symbol);
                      }}
                      title={
                        watchlist.includes(stock.symbol)
                          ? "Remove from watchlist"
                          : "Add to watchlist"
                      }
                      style={{
                        background: "transparent",
                        border: "none",
                        color: watchlist.includes(stock.symbol)
                          ? "#F5C451"
                          : "#9BA3B4",
                        fontSize: "23px",
                        cursor: "pointer"
                      }}
                    >
                      {watchlist.includes(stock.symbol) ? "★" : "☆"}
                    </button>
                  </div>

                  <p style={{ color: "#9BA3B4" }}>
                    {stock.name}
                  </p>

                  <h2 style={{
                    color: stock.available ? "#57D6A1" : "#E7B96A"
                  }}>
                    {stock.available
                      ? formatCurrency(stock.price)
                      : "Price unavailable"}
                  </h2>

                  {stock.available && stock.changePercent != null && (
                    <p style={{
                      color: stock.changePercent >= 0
                        ? "#57D6A1"
                        : "#FF7777",
                      fontSize: "14px"
                    }}>
                      {stock.changePercent >= 0 ? "+" : ""}
                      {stock.changePercent.toFixed(2)}% vs previous close
                    </p>
                  )}

                  <small style={{ color: "#9BA3B4" }}>
                    {stock.available
                      ? "Select to trade"
                      : "Trading unavailable"}
                  </small>
                </div>
              ))}
            </div>

            {filteredStocks.length === 0 && (
              <p style={{ color: "#9BA3B4" }}>
                No matching stocks found.
              </p>
            )}

            {/* Selected stock modal */}
            {selectedStock && (
              <div
                onClick={() => setSelectedStock(null)}
                style={{
                  position: "fixed",
                  inset: 0,
                  zIndex: 1000,
                  background: "rgba(0, 0, 0, 0.75)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "20px",
                  boxSizing: "border-box"
                }}
              >
                <div
                  onClick={e => e.stopPropagation()}
                  style={{
                    width: "100%",
                    maxWidth: "600px",
                    maxHeight: "90vh",
                    overflowY: "auto",
                    padding: "25px",
                    boxSizing: "border-box",
                    background: "#1A202B",
                    border: "1px solid #57D6A1",
                    borderRadius: "14px",
                    position: "relative"
                  }}
                >
                  <button
                    onClick={() => setSelectedStock(null)}
                    style={{
                      position: "absolute",
                      top: "15px",
                      right: "15px",
                      width: "34px",
                      height: "34px",
                      borderRadius: "50%",
                      border: "1px solid #3A4352",
                      background: "#10131A",
                      color: "#FFFFFF",
                      fontSize: "20px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center"
                    }}
                    aria-label="Close stock details"
                  >
                    ×
                  </button>

                  <h2 style={{ paddingRight: "35px", marginTop: "5px" }}>
                    {selectedStock.name}
                  </h2>

                  <p style={{ color: "#9BA3B4" }}>
                    {selectedStock.symbol}
                  </p>

                  <h2 style={{ color: "#57D6A1" }}>
                    {selectedStock.available
                      ? formatCurrency(selectedStock.price)
                      : "Price unavailable"}
                  </h2>

                  {/* Historical chart */}
                  <div style={{
                    marginTop: "25px",
                    padding: "18px",
                    background: "#101722",
                    border: "1px solid #303847",
                    borderRadius: "12px"
                  }}>
                    <div style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "10px"
                    }}>
                      <h3 style={{ margin: 0 }}>
                        Price History
                      </h3>

                      <span style={{
                        color: "#9BA3B4",
                        fontSize: "12px"
                      }}>
                        Historical data
                      </span>
                    </div>

                    {/* Chart ranges */}
                    <div style={{
                      display: "flex",
                      gap: "8px",
                      marginTop: "18px",
                      marginBottom: "15px",
                      flexWrap: "wrap"
                    }}>
                      {chartRanges.map(([value, label]) => (
                        <button
                          key={value}
                          onClick={() => setHistoryRange(value)}
                          style={{
                            padding: "8px 14px",
                            borderRadius: "7px",
                            border: historyRange === value
                              ? "1px solid #57D6A1"
                              : "1px solid #303847",
                            background: historyRange === value
                              ? "#57D6A1"
                              : "#1A202B",
                            color: historyRange === value
                              ? "#10131A"
                              : "#FFFFFF",
                            cursor: "pointer",
                            fontWeight: "bold"
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    {historyLoading && (
                      <p style={{
                        color: "#9BA3B4",
                        textAlign: "center",
                        padding: "35px 0"
                      }}>
                        Loading historical prices...
                      </p>
                    )}

                    {!historyLoading && history.length > 0 && (
                      <>
                        <div style={{
                          display: "flex",
                          justifyContent: "space-between",
                          marginBottom: "5px"
                        }}>
                          <span style={{
                            color: "#9BA3B4",
                            fontSize: "12px"
                          }}>
                            High: {formatCurrency(maxPrice)}
                          </span>

                          <span style={{
                            color: "#9BA3B4",
                            fontSize: "12px"
                          }}>
                            Low: {formatCurrency(minPrice)}
                          </span>
                        </div>

                        <svg
                          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                          width="100%"
                          role="img"
                          aria-label={`${selectedStock.symbol} historical price chart`}
                          style={{
                            display: "block",
                            overflow: "visible"
                          }}
                        >
                          <defs>
                            <linearGradient
                              id="chartFill"
                              x1="0"
                              y1="0"
                              x2="0"
                              y2="1"
                            >
                              <stop
                                offset="0%"
                                stopColor={chartColor}
                                stopOpacity="0.28"
                              />
                              <stop
                                offset="100%"
                                stopColor={chartColor}
                                stopOpacity="0.01"
                              />
                            </linearGradient>
                          </defs>

                          {[0, 1, 2, 3].map(index => {
                            const y = chartPadding +
                              index * ((chartHeight - chartPadding * 2) / 3);

                            return (
                              <line
                                key={index}
                                x1={chartPadding}
                                y1={y}
                                x2={chartWidth - chartPadding}
                                y2={y}
                                stroke="#303847"
                                strokeWidth="1"
                                strokeDasharray="4 5"
                              />
                            );
                          })}

                          {history.length > 1 && (
                            <path
                              d={areaPath}
                              fill="url(#chartFill)"
                            />
                          )}

                          <path
                            d={chartPath}
                            fill="none"
                            stroke={chartColor}
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />

                          {latestPoint && (
                            <>
                              <circle
                                cx={latestPoint.x}
                                cy={latestPoint.y}
                                r="9"
                                fill={chartColor}
                                opacity="0.18"
                              />

                              <circle
                                cx={latestPoint.x}
                                cy={latestPoint.y}
                                r="4.5"
                                fill={chartColor}
                                stroke="#101722"
                                strokeWidth="2"
                              />
                            </>
                          )}
                        </svg>

                        <div style={{
                          display: "flex",
                          justifyContent: "space-between",
                          color: "#9BA3B4",
                          fontSize: "11px",
                          marginTop: "5px"
                        }}>
                          <span>
                            {new Date(history[0].date).toLocaleDateString(
                              "en-IN",
                              { day: "numeric", month: "short", year: "2-digit" }
                            )}
                          </span>

                          <span>
                            {new Date(
                              history[history.length - 1].date
                            ).toLocaleDateString(
                              "en-IN",
                              { day: "numeric", month: "short", year: "2-digit" }
                            )}
                          </span>
                        </div>

                        <p style={{
                          color: "#9BA3B4",
                          fontSize: "12px",
                          marginBottom: 0
                        }}>
                          {history.length} historical price points · Daily data
                        </p>
                      </>
                    )}

                    {!historyLoading && history.length === 0 && (
                      <p style={{
                        color: "#E7B96A",
                        textAlign: "center",
                        padding: "30px 0"
                      }}>
                        Historical price data is currently unavailable.
                      </p>
                    )}
                  </div>

                  {/* Trading controls */}
                  <div style={{ marginTop: "25px" }}>
                    {!selectedStock.available && (
                      <p style={{ color: "#E7B96A" }}>
                        A price is currently unavailable. Trading is disabled.
                      </p>
                    )}

                    <label>Quantity</label>

                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={quantity}
                      onChange={e => setQuantity(e.target.value)}
                      style={{
                        display: "block",
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "12px",
                        marginTop: "10px",
                        background: "#10131A",
                        color: "#FFFFFF",
                        border: "1px solid #303847",
                        borderRadius: "8px"
                      }}
                    />

                    <p>
                      Estimated value:{" "}
                      <strong>
                        {selectedStock.available
                          ? formatCurrency(
                            selectedStock.price * Number(quantity || 0)
                          )
                          : "Unavailable"}
                      </strong>
                    </p>

                    <div style={{
                      display: "flex",
                      gap: "12px"
                    }}>
                      <button
                        disabled={loading || !selectedStock.available}
                        onClick={() => handleTrade("BUY")}
                        style={{
                          flex: 1,
                          padding: "14px",
                          background: "#159B70",
                          color: "#FFFFFF",
                          border: "none",
                          borderRadius: "8px",
                          cursor: "pointer",
                          opacity: loading || !selectedStock.available ? 0.5 : 1
                        }}
                      >
                        {loading ? "Processing..." : "Buy"}
                      </button>

                      <button
                        disabled={loading || !selectedStock.available}
                        onClick={() => handleTrade("SELL")}
                        style={{
                          flex: 1,
                          padding: "14px",
                          background: "#D65353",
                          color: "#FFFFFF",
                          border: "none",
                          borderRadius: "8px",
                          cursor: "pointer",
                          opacity: loading || !selectedStock.available ? 0.5 : 1
                        }}
                      >
                        {loading ? "Processing..." : "Sell"}
                      </button>




                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* WATCHLIST TAB */}
        {activeTab === "WATCHLIST" && (
          <section>
            <h2>My Watchlist</h2>

            <p style={{ color: "#9BA3B4" }}>
              Your favourite stocks in one place.
            </p>

            {watchlist.length === 0 ? (
              <p style={{ color: "#9BA3B4" }}>
                Your watchlist is empty. Go to Market and click ☆
                to add stocks.
              </p>
            ) : (
              <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
                gap: "15px"
              }}>
                {stocks
                  .filter(stock => watchlist.includes(stock.symbol))
                  .map(stock => (
                    <div
                      key={stock.symbol}
                      onClick={() => {
                        setSelectedStock(stock);
                        setActiveTab("MARKET");
                        setMessage("");
                      }}
                      style={{
                        background: "#1A202B",
                        border: "1px solid #303847",
                        borderRadius: "12px",
                        padding: "20px",
                        cursor: "pointer"
                      }}
                    >
                      <div style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center"
                      }}>
                        <strong>{stock.symbol}</strong>

                        <button
                          onClick={e => {
                            e.stopPropagation();
                            toggleWatchlist(stock.symbol);
                          }}
                          style={{
                            background: "transparent",
                            border: "none",
                            color: "#F5C451",
                            fontSize: "23px",
                            cursor: "pointer"
                          }}
                          title="Remove from watchlist"
                        >
                          ★
                        </button>
                      </div>

                      <p style={{ color: "#9BA3B4" }}>
                        {stock.name}
                      </p>

                      <h2 style={{
                        color: stock.available ? "#57D6A1" : "#E7B96A"
                      }}>
                        {stock.available
                          ? formatCurrency(stock.price)
                          : "Price unavailable"}
                      </h2>

                      <small style={{ color: "#9BA3B4" }}>
                        Click to view chart and trade
                      </small>
                    </div>
                  ))}
              </div>
            )}
          </section>
        )}


        {/* HOLDINGS TAB */}
        {activeTab === "HOLDINGS" && (
          <section>
            <h2>My Portfolio</h2>

            <p style={{ color: "#9BA3B4" }}>
              Monitor your holdings and portfolio analytics.
            </p>

            {/* Holdings sub-navigation */}
            <div style={{
              display: "flex",
              gap: "10px",
              flexWrap: "wrap",
              padding: "8px",
              background: "#1A202B",
              border: "1px solid #303847",
              borderRadius: "12px",
              marginBottom: "24px"
            }}>
              {[
                ["OVERVIEW", "My Holdings"],
                ["ALLOCATION", "Allocation"],
                ["PERFORMANCE", "Performance"],
                ["ANALYSIS", "Stock Analysis"],
                ["INSIGHTS", "Insights"]
              ].map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setHoldingsTab(key)}
                  style={{
                    flex: "1 1 130px",
                    padding: "12px 16px",
                    border: "none",
                    borderRadius: "8px",
                    background: holdingsTab === key
                      ? "#57D6A1"
                      : "transparent",
                    color: holdingsTab === key
                      ? "#10131A"
                      : "#D5D9E2",
                    cursor: "pointer",
                    fontWeight: "bold",
                    transition: "0.2s"
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* OVERVIEW TAB */}
            {holdingsTab === "OVERVIEW" && (
              <div>
                <div style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                  gap: "14px",
                  marginBottom: "24px"
                }}>
                  {[
                    {
                      label: "Invested Amount",
                      value: formatCurrency(investedAmount)
                    },
                    {
                      label: "Current Value",
                      value: unavailableHoldings
                        ? "Partially unavailable"
                        : formatCurrency(currentValue)
                    },
                    {
                      label: "Unrealized P&L",
                      value: unavailableHoldings
                        ? "Partially unavailable"
                        : formatCurrency(totalProfitLoss),
                      color: totalProfitLoss >= 0
                        ? "#57D6A1"
                        : "#FF7777"
                    }
                  ].map(item => (
                    <div
                      key={item.label}
                      style={{
                        background: "#1A202B",
                        border: "1px solid #303847",
                        borderRadius: "12px",
                        padding: "18px"
                      }}
                    >
                      <p style={{
                        color: "#9BA3B4",
                        fontSize: "13px",
                        marginTop: 0
                      }}>
                        {item.label}
                      </p>

                      <h3 style={{
                        marginBottom: 0,
                        color: item.color || "#FFFFFF",
                        fontSize: "19px"
                      }}>
                        {item.value}
                      </h3>
                    </div>
                  ))}
                </div>

                <div style={{
                  background: "#1A202B",
                  border: "1px solid #303847",
                  borderRadius: "14px",
                  padding: "22px"
                }}>
                  <h3 style={{ marginTop: 0 }}>
                    Your Holdings
                  </h3>

                  {holdings.length === 0 ? (
                    <p style={{ color: "#9BA3B4" }}>
                      You haven't purchased any stocks yet.
                      Visit Market to make your first virtual trade.
                    </p>
                  ) : (
                    <div style={{ overflowX: "auto" }}>
                      <table style={{
                        width: "100%",
                        borderCollapse: "collapse",
                        textAlign: "left",
                        minWidth: "750px"
                      }}>
                        <thead>
                          <tr style={{
                            color: "#9BA3B4",
                            borderBottom: "1px solid #303847"
                          }}>
                            <th style={{ padding: "12px 8px" }}>Stock</th>
                            <th>Qty</th>
                            <th>Avg Buy</th>
                            <th>Current Price</th>
                            <th>Current Value</th>
                            <th>P&L</th>
                          </tr>
                        </thead>

                        <tbody>
                          {holdings.map(item => (
                            <tr
                              key={item.symbol}
                              style={{
                                borderBottom: "1px solid #303847"
                              }}
                            >
                              <td style={{ padding: "15px 8px" }}>
                                <strong>{item.symbol}</strong>
                                <br />
                                <small style={{ color: "#9BA3B4" }}>
                                  {item.name}
                                </small>
                              </td>

                              <td>{item.quantity}</td>
                              <td>{formatCurrency(item.averageBuyPrice)}</td>
                              <td>{formatCurrency(item.currentPrice)}</td>
                              <td>{formatCurrency(item.currentValue)}</td>

                              <td style={{
                                color: item.profitLoss == null
                                  ? "#E7B96A"
                                  : item.profitLoss >= 0
                                    ? "#57D6A1"
                                    : "#FF7777"
                              }}>
                                {formatCurrency(item.profitLoss)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ALLOCATION TAB */}
            {holdingsTab === "ALLOCATION" && (
              <div style={{
                background: "#1A202B",
                border: "1px solid #303847",
                borderRadius: "16px",
                padding: "22px"
              }}>
                <h3 style={{ marginTop: 0 }}>
                  Portfolio Allocation
                </h3>

                <p style={{
                  color: "#9BA3B4",
                  fontSize: "13px"
                }}>
                  Distribution of your investments by current market value.
                </p>

                {portfolioAllocation.length === 0 ? (
                  <p style={{ color: "#9BA3B4", padding: "25px 0" }}>
                    No portfolio allocation data available yet.
                  </p>
                ) : (
                  <div style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
                    alignItems: "center",
                    gap: "25px",
                    marginTop: "20px"
                  }}>
                    <div style={{
                      display: "flex",
                      justifyContent: "center"
                    }}>
                      <svg viewBox="0 0 220 220" width="220">
                        {(() => {
                          let accumulated = 0;
                          const radius = 80;
                          const circumference = 2 * Math.PI * radius;

                          return portfolioAllocation.map((item, index) => {
                            const segment =
                              (item.value / currentValue) * circumference;

                            const offset = accumulated;
                            accumulated += segment;

                            return (
                              <circle
                                key={item.symbol}
                                cx="110"
                                cy="110"
                                r={radius}
                                fill="none"
                                stroke={allocationColors[
                                  index % allocationColors.length
                                ]}
                                strokeWidth="24"
                                strokeDasharray={`${segment} ${circumference - segment}`}
                                strokeDashoffset={-offset}
                                transform="rotate(-90 110 110)"
                              />
                            );
                          });
                        })()}

                        <text
                          x="110"
                          y="103"
                          textAnchor="middle"
                          fill="#9BA3B4"
                          fontSize="11"
                        >
                          Total Value
                        </text>

                        <text
                          x="110"
                          y="125"
                          textAnchor="middle"
                          fill="#FFFFFF"
                          fontSize="15"
                          fontWeight="bold"
                        >
                          {formatCurrency(currentValue)}
                        </text>
                      </svg>
                    </div>

                    <div>
                      {portfolioAllocation.map((item, index) => (
                        <div
                          key={item.symbol}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "12px",
                            padding: "12px 0",
                            borderBottom: "1px solid #303847"
                          }}
                        >
                          <div style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "10px"
                          }}>
                            <span style={{
                              width: "11px",
                              height: "11px",
                              borderRadius: "3px",
                              background: allocationColors[
                                index % allocationColors.length
                              ],
                              flexShrink: 0
                            }} />

                            <div>
                              <strong>{item.symbol}</strong>
                              <div style={{
                                color: "#9BA3B4",
                                fontSize: "11px"
                              }}>
                                {item.name}
                              </div>
                            </div>
                          </div>

                          <div style={{ textAlign: "right" }}>
                            <strong>
                              {item.percentage.toFixed(1)}%
                            </strong>
                            <div style={{
                              color: "#9BA3B4",
                              fontSize: "11px"
                            }}>
                              {formatCurrency(item.value)}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* PERFORMANCE TAB */}
            {holdingsTab === "PERFORMANCE" && (
              <div style={{
                background: "#1A202B",
                border: "1px solid #303847",
                borderRadius: "16px",
                padding: "22px"
              }}>
                <div style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "12px"
                }}>
                  <div>
                    <h3 style={{ margin: 0 }}>
                      Portfolio Performance
                    </h3>
                    <p style={{
                      color: "#9BA3B4",
                      fontSize: "13px"
                    }}>
                      Track your portfolio value over time.
                    </p>
                  </div>

                  <div style={{
                    display: "flex",
                    gap: "6px",
                    flexWrap: "wrap"
                  }}>
                    {["1W", "1M", "3M", "6M", "1Y"].map(range => (
                      <button
                        key={range}
                        onClick={() => setPerformanceRange(range)}
                        style={{
                          padding: "8px 12px",
                          borderRadius: "8px",
                          border: "1px solid #303847",
                          background: performanceRange === range
                            ? "#57D6A1"
                            : "#252D3A",
                          color: performanceRange === range
                            ? "#10131A"
                            : "#D5D9E2",
                          cursor: "pointer",
                          fontWeight: 600
                        }}
                      >
                        {range}
                      </button>
                    ))}
                  </div>
                </div>

                {performanceLoading ? (
                  <p style={{
                    color: "#9BA3B4",
                    padding: "40px 0"
                  }}>
                    Loading portfolio performance...
                  </p>
                ) : performance.length === 0 ? (
                  <div style={{
                    textAlign: "center",
                    padding: "50px 15px",
                    color: "#9BA3B4"
                  }}>
                    <h3>No performance history yet</h3>
                    <p style={{ fontSize: "13px" }}>
                      Your chart will appear as portfolio snapshots are collected.
                    </p>
                  </div>
                ) : (
                  <>
                    <div style={{ margin: "25px 0" }}>
                      <span style={{
                        color: "#9BA3B4",
                        fontSize: "13px"
                      }}>
                        Portfolio value change
                      </span>

                      <div style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "12px",
                        marginTop: "7px",
                        flexWrap: "wrap"
                      }}>
                        <strong style={{ fontSize: "26px" }}>
                          {performanceChange >= 0 ? "+" : ""}
                          {formatCurrency(performanceChange)}
                        </strong>

                        <span style={{
                          color: performanceChange >= 0
                            ? "#57D6A1"
                            : "#FF7777",
                          fontWeight: 600
                        }}>
                          {performanceChangePercent >= 0 ? "+" : ""}
                          {performanceChangePercent.toFixed(2)}%
                        </span>
                      </div>
                    </div>

                    <div style={{
                      width: "100%",
                      overflow: "hidden"
                    }}>
                      <svg
                        viewBox="0 0 800 240"
                        style={{
                          width: "100%",
                          display: "block"
                        }}
                        preserveAspectRatio="none"
                      >
                        {[30, 90, 150, 210].map(y => (
                          <line
                            key={y}
                            x1="30"
                            y1={y}
                            x2="770"
                            y2={y}
                            stroke="#303847"
                            strokeDasharray="4 5"
                          />
                        ))}

                        {performanceChartPoints.length > 1 && (
                          <polyline
                            points={performanceLine}
                            fill="none"
                            stroke="#57D6A1"
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        )}

                        {performanceChartPoints.map((point, index) => (
                          <circle
                            key={index}
                            cx={point.x}
                            cy={point.y}
                            r="4"
                            fill="#57D6A1"
                            stroke="#1A202B"
                            strokeWidth="2"
                          >
                            <title>
                              {formatCurrency(point.value)}
                            </title>
                          </circle>
                        ))}
                      </svg>
                    </div>

                    <div style={{
                      display: "flex",
                      justifyContent: "space-between",
                      color: "#9BA3B4",
                      fontSize: "11px",
                      marginTop: "8px"
                    }}>
                      <span>
                        {new Date(
                          performance[0].date.replace(" ", "T") + "Z"
                        ).toLocaleDateString("en-IN")}
                      </span>

                      <span>
                        {new Date(
                          performance[performance.length - 1].date.replace(" ", "T") + "Z"
                        ).toLocaleDateString("en-IN")}
                      </span>
                    </div>

                    <p style={{
                      color: "#9BA3B4",
                      fontSize: "12px",
                      marginTop: "18px"
                    }}>
                      {performance.length} recorded portfolio snapshots.
                    </p>
                  </>
                )}
              </div>
            )}

            {/* STOCK ANALYSIS TAB */}
            {holdingsTab === "ANALYSIS" && (
              <div style={{
                background: "#1A202B",
                border: "1px solid #303847",
                borderRadius: "16px",
                padding: "22px"
              }}>
                <h3 style={{ marginTop: 0 }}>
                  Individual Stock Performance
                </h3>

                <p style={{
                  color: "#9BA3B4",
                  fontSize: "13px"
                }}>
                  Compare returns across your holdings.
                </p>

                {!individualStockPerformance.length ? (
                  <p style={{
                    color: "#9BA3B4",
                    padding: "30px 0"
                  }}>
                    No stock performance data available yet.
                  </p>
                ) : (
                  <>
                    <div style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                      gap: "14px",
                      margin: "22px 0"
                    }}>
                      <div style={{
                        background: "#202936",
                        borderRadius: "12px",
                        padding: "18px"
                      }}>
                        <span style={{
                          color: "#9BA3B4",
                          fontSize: "12px"
                        }}>
                          Best Performer
                        </span>

                        <h3 style={{ margin: "10px 0" }}>
                          {bestPerformingStock.symbol}
                        </h3>

                        <strong style={{
                          color: bestPerformingStock.profitLossPercent >= 0
                            ? "#57D6A1"
                            : "#FF7777"
                        }}>
                          {bestPerformingStock.profitLossPercent >= 0 ? "+" : ""}
                          {bestPerformingStock.profitLossPercent.toFixed(2)}%
                        </strong>
                      </div>

                      <div style={{
                        background: "#202936",
                        borderRadius: "12px",
                        padding: "18px"
                      }}>
                        <span style={{
                          color: "#9BA3B4",
                          fontSize: "12px"
                        }}>
                          Worst Performer
                        </span>

                        <h3 style={{ margin: "10px 0" }}>
                          {worstPerformingStock.symbol}
                        </h3>

                        <strong style={{
                          color: worstPerformingStock.profitLossPercent >= 0
                            ? "#57D6A1"
                            : "#FF7777"
                        }}>
                          {worstPerformingStock.profitLossPercent >= 0 ? "+" : ""}
                          {worstPerformingStock.profitLossPercent.toFixed(2)}%
                        </strong>
                      </div>
                    </div>

                    <h4 style={{ marginTop: "30px" }}>
                      Returns by Stock
                    </h4>

                    <div style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "20px"
                    }}>
                      {individualStockPerformance.map(stock => (
                        <div key={stock.symbol}>
                          <div style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "12px",
                            flexWrap: "wrap",
                            marginBottom: "9px"
                          }}>
                            <div>
                              <strong>{stock.symbol}</strong>
                              <span style={{
                                color: "#9BA3B4",
                                fontSize: "12px",
                                marginLeft: "8px"
                              }}>
                                {stock.quantity} shares
                              </span>
                            </div>

                            <div style={{ textAlign: "right" }}>
                              <strong style={{
                                color: stock.profitLoss >= 0
                                  ? "#57D6A1"
                                  : "#FF7777"
                              }}>
                                {stock.profitLoss >= 0 ? "+" : ""}
                                {formatCurrency(stock.profitLoss)}
                              </strong>

                              <div style={{
                                color: "#9BA3B4",
                                fontSize: "12px"
                              }}>
                                {stock.profitLossPercent >= 0 ? "+" : ""}
                                {stock.profitLossPercent.toFixed(2)}%
                              </div>
                            </div>
                          </div>

                          <div style={{
                            height: "9px",
                            background: "#303847",
                            borderRadius: "10px",
                            overflow: "hidden"
                          }}>
                            <div style={{
                              width: `${Math.min(
                                Math.abs(stock.profitLossPercent), 100
                              )}%`,
                              height: "100%",
                              background: stock.profitLoss >= 0
                                ? "#57D6A1"
                                : "#FF7777",
                              borderRadius: "10px"
                            }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </section>
        )}


        {/* TRANSACTION HISTORY TAB */}
        {activeTab === "HISTORY" && (
          <section>
            <h2>Transaction History</h2>

            <p style={{ color: "#9BA3B4" }}>
              Review and filter your virtual trades.
            </p>

            {/* Transaction type filters */}
            <div style={{
              display: "flex",
              gap: "10px",
              marginBottom: "15px",
              flexWrap: "wrap"
            }}>
              {["ALL", "BUY", "SELL"].map(filter => (
                <button
                  key={filter}
                  onClick={() => setTransactionFilter(filter)}
                  style={{
                    padding: "10px 20px",
                    borderRadius: "8px",
                    border: "1px solid #303847",
                    background: transactionFilter === filter
                      ? "#57D6A1"
                      : "#1A202B",
                    color: transactionFilter === filter
                      ? "#10131A"
                      : "#FFFFFF",
                    cursor: "pointer",
                    fontWeight: "600"
                  }}
                >
                  {filter === "ALL" ? "All Transactions" : filter}
                </button>
              ))}
            </div>

            {/* Date filters */}
            <div style={{
              display: "flex",
              gap: "10px",
              marginBottom: "25px",
              flexWrap: "wrap"
            }}>
              {[
                ["ALL", "All Time"],
                ["TODAY", "Today"],
                ["YESTERDAY", "Yesterday"],
                ["7D", "Last 7 Days"],
                ["30D", "Last 30 Days"]
              ].map(([value, label]) => (
                <button
                  key={value}
                  onClick={() => setTransactionDateFilter(value)}
                  style={{
                    padding: "8px 16px",
                    borderRadius: "8px",
                    border: "1px solid #303847",
                    background: transactionDateFilter === value
                      ? "#B89A68"
                      : "#1A202B",
                    color: "#FFFFFF",
                    cursor: "pointer"
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Transaction table */}
            {transactions.length === 0 ? (
              <p style={{ color: "#9BA3B4" }}>
                No transactions recorded yet.
              </p>
            ) : filteredTransactions.length === 0 ? (
              <p style={{
                color: "#9BA3B4",
                background: "#1A202B",
                padding: "25px",
                borderRadius: "10px"
              }}>
                No transactions match the selected filters.
              </p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  textAlign: "left"
                }}>
                  <thead>
                    <tr style={{ color: "#9BA3B4" }}>
                      <th>Type</th>
                      <th>Stock</th>
                      <th>Qty</th>
                      <th>Price</th>
                      <th>Total</th>
                      <th>Date</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredTransactions.map(item => (
                      <tr key={item.id}>
                        <td style={{
                          padding: "15px 5px",
                          color: item.type?.toUpperCase() === "BUY"
                            ? "#57D6A1"
                            : "#FF7777"
                        }}>
                          <strong>{item.type}</strong>
                        </td>

                        <td>{item.symbol}</td>
                        <td>{item.quantity}</td>
                        <td>{formatCurrency(item.price)}</td>
                        <td>{formatCurrency(item.total)}</td>
                        <td>
                          {item.created_at
                            ? new Date(
                              item.created_at.includes?.("Z") ||
                                item.created_at.includes?.("+")
                                ? item.created_at
                                : item.created_at.replace(" ", "T") + "Z"
                            ).toLocaleString("en-IN")
                            : item.date || "Unavailable"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}


            {/* PORTFOLIO INSIGHTS TAB */}
            {holdingsTab === "INSIGHTS" && (
              <div>
                <div style={{
                  background: "#1A202B",
                  border: "1px solid #303847",
                  borderRadius: "16px",
                  padding: "22px",
                  marginBottom: "20px"
                }}>
                  <h3 style={{ marginTop: 0 }}>
                    Portfolio Insights
                  </h3>

                  <p style={{
                    color: "#9BA3B4",
                    fontSize: "13px"
                  }}>
                    A snapshot of your portfolio's current composition and performance.
                  </p>

                  {individualStockPerformance.length === 0 ? (
                    <p style={{
                      color: "#9BA3B4",
                      padding: "25px 0"
                    }}>
                      Make your first virtual investment to start seeing portfolio insights.
                    </p>
                  ) : (
                    <>
                      {/* Insight KPI cards */}
                      <div style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
                        gap: "14px",
                        marginTop: "24px"
                      }}>
                        {[
                          {
                            label: "Profitable Holdings",
                            value: profitableHoldingsCount,
                            description: "Stocks currently in profit",
                            color: "#57D6A1"
                          },
                          {
                            label: "Loss-Making Holdings",
                            value: lossMakingHoldingsCount,
                            description: "Stocks currently in loss",
                            color: "#FF7777"
                          },
                          {
                            label: "Neutral Holdings",
                            value: neutralHoldingsCount,
                            description: "Stocks with no unrealized P&L",
                            color: "#E7B96A"
                          },
                          {
                            label: "Total Unrealized P&L",
                            value: formatCurrency(insightTotalProfitLoss),
                            description: "Across available holdings",
                            color: insightTotalProfitLoss >= 0
                              ? "#57D6A1"
                              : "#FF7777"
                          }
                        ].map(item => (
                          <div
                            key={item.label}
                            style={{
                              background: "#202936",
                              border: "1px solid #303847",
                              borderRadius: "12px",
                              padding: "18px"
                            }}
                          >
                            <p style={{
                              color: "#9BA3B4",
                              fontSize: "12px",
                              marginTop: 0
                            }}>
                              {item.label}
                            </p>

                            <h2 style={{
                              color: item.color,
                              margin: "10px 0",
                              fontSize: "23px"
                            }}>
                              {item.value}
                            </h2>

                            <small style={{ color: "#9BA3B4" }}>
                              {item.description}
                            </small>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                {individualStockPerformance.length > 0 && (
                  <>
                    {/* Diversification overview */}
                    <div style={{
                      background: "#1A202B",
                      border: "1px solid #303847",
                      borderRadius: "16px",
                      padding: "22px",
                      marginBottom: "20px"
                    }}>
                      <h3 style={{ marginTop: 0 }}>
                        Portfolio Diversification
                      </h3>

                      <div style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                        gap: "20px",
                        alignItems: "center"
                      }}>
                        <div>
                          <p style={{
                            color: "#9BA3B4",
                            fontSize: "13px"
                          }}>
                            Diversification indicator
                          </p>

                          <h2 style={{
                            color: diversificationColor,
                            margin: "8px 0"
                          }}>
                            {diversificationStatus}
                          </h2>

                          <p style={{
                            color: "#9BA3B4",
                            fontSize: "12px"
                          }}>
                            Based on the largest individual stock allocation.
                          </p>
                        </div>

                        <div>
                          <p style={{
                            color: "#9BA3B4",
                            fontSize: "13px"
                          }}>
                            Number of available holdings
                          </p>

                          <h2 style={{ margin: "8px 0" }}>
                            {portfolioAllocation.length}
                          </h2>

                          <p style={{
                            color: "#9BA3B4",
                            fontSize: "12px"
                          }}>
                            Stocks with available market values.
                          </p>
                        </div>

                        <div>
                          <p style={{
                            color: "#9BA3B4",
                            fontSize: "13px"
                          }}>
                            Largest allocation
                          </p>

                          <h2 style={{ margin: "8px 0" }}>
                            {largestAllocation
                              ? largestAllocation.symbol
                              : "Unavailable"}
                          </h2>

                          <strong style={{
                            color: "#E7B96A",
                            fontSize: "18px"
                          }}>
                            {largestAllocationPercent.toFixed(2)}%
                          </strong>
                        </div>
                      </div>

                      {largestAllocation && (
                        <div style={{
                          height: "10px",
                          background: "#303847",
                          borderRadius: "10px",
                          overflow: "hidden",
                          marginTop: "22px"
                        }}>
                          <div style={{
                            width: `${Math.min(largestAllocationPercent, 100)}%`,
                            height: "100%",
                            background: "#E7B96A",
                            borderRadius: "10px"
                          }} />
                        </div>
                      )}

                      <p style={{
                        color: "#9BA3B4",
                        fontSize: "11px",
                        marginBottom: 0
                      }}>
                        This is a descriptive concentration indicator, not an investment recommendation.
                      </p>
                    </div>

                    {/* Top contributors */}
                    <div style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
                      gap: "16px",
                      marginBottom: "20px"
                    }}>
                      {[
                        {
                          title: "Highest Profit Contribution",
                          stock: topProfitContributor,
                          color: "#57D6A1"
                        },
                        {
                          title: "Largest Loss Contribution",
                          stock: biggestLossContributor,
                          color: "#FF7777"
                        }
                      ].map(item => (
                        <div
                          key={item.title}
                          style={{
                            background: "#1A202B",
                            border: "1px solid #303847",
                            borderRadius: "14px",
                            padding: "22px"
                          }}
                        >
                          <p style={{
                            color: "#9BA3B4",
                            fontSize: "13px"
                          }}>
                            {item.title}
                          </p>

                          <h2 style={{ margin: "12px 0" }}>
                            {item.stock?.symbol || "Unavailable"}
                          </h2>

                          <strong style={{
                            color: item.color,
                            fontSize: "21px"
                          }}>
                            {item.stock
                              ? formatCurrency(item.stock.profitLoss)
                              : "Unavailable"}
                          </strong>

                          {item.stock && (
                            <p style={{
                              color: "#9BA3B4",
                              fontSize: "12px",
                              marginBottom: 0
                            }}>
                              {item.stock.name}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Profit and loss distribution */}
                    <div style={{
                      background: "#1A202B",
                      border: "1px solid #303847",
                      borderRadius: "16px",
                      padding: "22px"
                    }}>
                      <h3 style={{ marginTop: 0 }}>
                        Profit & Loss Distribution
                      </h3>

                      <p style={{
                        color: "#9BA3B4",
                        fontSize: "13px"
                      }}>
                        Breakdown of your currently available stock holdings.
                      </p>

                      <div style={{
                        display: "flex",
                        height: "16px",
                        overflow: "hidden",
                        borderRadius: "10px",
                        background: "#303847",
                        margin: "22px 0"
                      }}>
                        {individualStockPerformance.length > 0 && (
                          <>
                            <div style={{
                              width: `${profitableHoldingsCount / individualStockPerformance.length * 100}%`,
                              background: "#57D6A1"
                            }} />

                            <div style={{
                              width: `${neutralHoldingsCount / individualStockPerformance.length * 100}%`,
                              background: "#E7B96A"
                            }} />

                            <div style={{
                              width: `${lossMakingHoldingsCount / individualStockPerformance.length * 100}%`,
                              background: "#FF7777"
                            }} />
                          </>
                        )}
                      </div>

                      {[
                        {
                          label: "Profitable",
                          count: profitableHoldingsCount,
                          color: "#57D6A1"
                        },
                        {
                          label: "Neutral",
                          count: neutralHoldingsCount,
                          color: "#E7B96A"
                        },
                        {
                          label: "Loss-making",
                          count: lossMakingHoldingsCount,
                          color: "#FF7777"
                        }
                      ].map(item => (
                        <div
                          key={item.label}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            padding: "12px 0",
                            borderBottom: "1px solid #303847"
                          }}
                        >
                          <div style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "10px"
                          }}>
                            <span style={{
                              width: "10px",
                              height: "10px",
                              borderRadius: "50%",
                              background: item.color
                            }} />

                            <span>{item.label}</span>
                          </div>

                          <strong style={{ color: item.color }}>
                            {item.count} stocks
                          </strong>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}


          </section>
        )}

        {/* Notifications */}




      </main>
    </div>
  );
}

export default App;
