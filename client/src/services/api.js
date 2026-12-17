
const API_BASE_URL = "http://localhost:5000/api";

const fetchAPI = async (endpoint, options = {}) => {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, options);
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || `Request failed: ${endpoint}`);
  }

  return data;
};

export const checkBackend = () => fetchAPI("/health");

export const getWallet = () => fetchAPI("/wallet");

export const getStocks = () => fetchAPI("/stocks");

export const executeTrade = (symbol, quantity, type) =>
  fetchAPI("/trade", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      symbol,
      quantity: Number(quantity),
      type
    })
  });

export const getHoldings = () => fetchAPI("/holdings");

export const getTransactions = () => fetchAPI("/transactions");

export const getStockHistory = (symbol, range = "1mo") =>
  fetchAPI(`/stocks/${symbol}/history?range=${range}`);

// Get portfolio performance history
export const getPortfolioPerformance = (range = "1M") =>
  fetchAPI(`/portfolio/performance?range=${range}`);