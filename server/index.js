
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const db = require("./db");
const {
  getMarketStocks,
  getStockHistory,
} = require("./marketData");

const app = express();

app.use(cors({
  origin: "http://localhost:5173"
}));

app.use(express.json());


// ==========================================
// PORTFOLIO ANALYTICS
// ==========================================

const INITIAL_CAPITAL_PAISE = 50000000;

// Calculate and save a portfolio snapshot
const recordPortfolioSnapshot = async () => {
  const stocks = await getMarketStocks();

  const wallet = db.prepare(`
    SELECT cash_balance_paise
    FROM wallet
    WHERE id = 1
  `).get();

  if (!wallet) {
    throw new Error("Virtual wallet not found.");
  }

  const holdings = db.prepare(`
    SELECT
      symbol,
      quantity,
      average_buy_price_paise
    FROM holdings
  `).all();

  let holdingsValuePaise = 0;
  let investedValuePaise = 0;

  for (const holding of holdings) {
    const stock = stocks.find(
      item => item.symbol === holding.symbol
    );

    // Do not save an incomplete portfolio valuation
    if (
      !stock ||
      !stock.available ||
      typeof stock.price !== "number"
    ) {
      return {
        success: false,
        message: `Price unavailable for ${holding.symbol}.`
      };
    }

    const currentPricePaise = Math.round(stock.price * 100);

    holdingsValuePaise +=
      holding.quantity * currentPricePaise;

    investedValuePaise +=
      holding.quantity * holding.average_buy_price_paise;
  }

  const cashBalancePaise = wallet.cash_balance_paise;

  const totalValuePaise =
    cashBalancePaise + holdingsValuePaise;

  const profitLossPaise =
    totalValuePaise - INITIAL_CAPITAL_PAISE;

  db.prepare(`
    INSERT INTO portfolio_snapshots (
      total_value_paise,
      cash_balance_paise,
      invested_value_paise,
      holdings_value_paise,
      profit_loss_paise
    )
    VALUES (?, ?, ?, ?, ?)
  `).run(
    totalValuePaise,
    cashBalancePaise,
    investedValuePaise,
    holdingsValuePaise,
    profitLossPaise
  );

  return {
    success: true,
    totalValue: totalValuePaise / 100,
    cashBalance: cashBalancePaise / 100,
    holdingsValue: holdingsValuePaise / 100,
    investedValue: investedValuePaise / 100,
    profitLoss: profitLossPaise / 100
  };
};


// Health check
app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "TradeLab API is running!",
    status: "healthy"
  });
});

// Get virtual wallet balance
app.get("/api/wallet", (req, res) => {
  const wallet = db.prepare(
    "SELECT cash_balance_paise FROM wallet WHERE id = 1"
  ).get();

  res.json({
    success: true,
    balance: wallet.cash_balance_paise / 100,
    currency: "INR"
  });
});

// Get stocks using Yahoo Finance
app.get("/api/stocks", async (req, res) => {
  try {
    const stocks = await getMarketStocks();

    const availableCount = stocks.filter(
      stock => stock.available
    ).length;

    res.json({
      success: true,
      dataType: "YAHOO_FINANCE_UNOFFICIAL",
      message: "Prices are provided by Yahoo Finance and may be delayed.",
      availableCount,
      stocks
    });

  } catch (error) {
    res.status(503).json({
      success: false,
      message: "Unable to retrieve market prices.",
      error: error.message
    });
  }
});

// Get historical stock prices
app.get("/api/stocks/:symbol/history", async (req, res) => {
  try {
    const { symbol } = req.params;
    const range = req.query.range || "1mo";

    const history = await getStockHistory(symbol, range);

    res.json({
      success: true,
      symbol: symbol.toUpperCase(),
      range,
      data: history,
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message,
    });
  }
});

// Execute a virtual buy or sell trade
app.post("/api/trade", async (req, res) => {
  try {
    const { symbol, quantity, type } = req.body;

    const tradeType = String(type || "").toUpperCase();
    const normalizedSymbol = String(symbol || "").toUpperCase();

    if (
      !normalizedSymbol ||
      !Number.isSafeInteger(quantity) ||
      quantity <= 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid stock symbol and quantity."
      });
    }

    if (!["BUY", "SELL"].includes(tradeType)) {
      return res.status(400).json({
        success: false,
        message: "Trade type must be BUY or SELL."
      });
    }

    // Get the latest available cached market prices
    const stocks = await getMarketStocks();

    const stock = stocks.find(
      item => item.symbol === normalizedSymbol
    );

    if (!stock) {
      return res.status(404).json({
        success: false,
        message: "Stock not found."
      });
    }

    if (!stock.available || typeof stock.price !== "number") {
      return res.status(503).json({
        success: false,
        message: "Price unavailable. Please try again later."
      });
    }

    // Convert rupees into paise
    const pricePaise = Math.round(stock.price * 100);
    const totalPaise = pricePaise * quantity;

    if (
      !Number.isSafeInteger(pricePaise) ||
      !Number.isSafeInteger(totalPaise)
    ) {
      return res.status(400).json({
        success: false,
        message: "Trade amount is too large."
      });
    }

    const executeTrade = db.transaction(() => {
      const wallet = db.prepare(
        "SELECT cash_balance_paise FROM wallet WHERE id = 1"
      ).get();

      const holding = db.prepare(`
        SELECT quantity, average_buy_price_paise
        FROM holdings
        WHERE symbol = ?
      `).get(stock.symbol);

      if (tradeType === "BUY") {
        if (wallet.cash_balance_paise < totalPaise) {
          throw new Error("Insufficient virtual balance.");
        }

        const oldQuantity = holding ? holding.quantity : 0;
        const oldAverage = holding
          ? holding.average_buy_price_paise
          : 0;

        const newQuantity = oldQuantity + quantity;

        const newAverage = Math.round(
          (
            oldQuantity * oldAverage +
            quantity * pricePaise
          ) / newQuantity
        );

        db.prepare(`
          UPDATE wallet
          SET cash_balance_paise = cash_balance_paise - ?
          WHERE id = 1
        `).run(totalPaise);

        db.prepare(`
          INSERT INTO holdings (
            symbol, quantity, average_buy_price_paise
          )
          VALUES (?, ?, ?)
          ON CONFLICT(symbol) DO UPDATE SET
            quantity = excluded.quantity,
            average_buy_price_paise = excluded.average_buy_price_paise
        `).run(stock.symbol, newQuantity, newAverage);

      } else {
        if (!holding || holding.quantity < quantity) {
          throw new Error("Insufficient stock quantity to sell.");
        }

        db.prepare(`
          UPDATE wallet
          SET cash_balance_paise = cash_balance_paise + ?
          WHERE id = 1
        `).run(totalPaise);

        const remainingQuantity = holding.quantity - quantity;

        if (remainingQuantity === 0) {
          db.prepare(
            "DELETE FROM holdings WHERE symbol = ?"
          ).run(stock.symbol);
        } else {
          db.prepare(
            "UPDATE holdings SET quantity = ? WHERE symbol = ?"
          ).run(remainingQuantity, stock.symbol);
        }
      }

      db.prepare(`
        INSERT INTO transactions (
          type, symbol, quantity, price_paise, total_paise
        )
        VALUES (?, ?, ?, ?, ?)
      `).run(
        tradeType,
        stock.symbol,
        quantity,
        pricePaise,
        totalPaise
      );

      const updatedWallet = db.prepare(
        "SELECT cash_balance_paise FROM wallet WHERE id = 1"
      ).get();

      return {
        balance: updatedWallet.cash_balance_paise / 100
      };
    });

   const result = executeTrade();

// Record portfolio value after a successful trade
try {
  await recordPortfolioSnapshot();
} catch (snapshotError) {
  console.error(
    "Portfolio snapshot recording failed:",
    snapshotError.message
  );
}

    res.json({
      success: true,
      message: `${tradeType} order executed successfully!`,
      symbol: stock.symbol,
      quantity,
      price: pricePaise / 100,
      total: totalPaise / 100,
      balance: result.balance,
      currency: "INR",
      dataSource: stock.dataSource,
      quoteTimestamp: stock.quoteTimestamp
    });

  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message || "Trade execution failed."
    });
  }
});

// Get current stock holdings
app.get("/api/holdings", async (req, res) => {
  try {
    const stocks = await getMarketStocks();

    const holdings = db.prepare(`
      SELECT
        symbol,
        quantity,
        average_buy_price_paise
      FROM holdings
      ORDER BY symbol
    `).all();

    const result = holdings.map(holding => {
      const stock = stocks.find(
        item => item.symbol === holding.symbol
      );

      const priceAvailable = Boolean(
        stock && stock.available && typeof stock.price === "number"
      );

      const currentPricePaise = priceAvailable
        ? Math.round(stock.price * 100)
        : null;

      const investedValue =
        holding.quantity * holding.average_buy_price_paise;

      const currentValue = priceAvailable
        ? holding.quantity * currentPricePaise
        : null;

      return {
        symbol: holding.symbol,
        name: stock ? stock.name : holding.symbol,
        quantity: holding.quantity,
        averageBuyPrice:
          holding.average_buy_price_paise / 100,
        currentPrice:
          priceAvailable ? currentPricePaise / 100 : null,
        investedValue: investedValue / 100,
        currentValue:
          priceAvailable ? currentValue / 100 : null,
        profitLoss:
          priceAvailable
            ? (currentValue - investedValue) / 100
            : null,
        priceAvailable
      };
    });

    res.json({
      success: true,
      data: result
    });

  } catch (error) {
    res.status(503).json({
      success: false,
      message: "Unable to retrieve holdings prices."
    });
  }
});

// ==========================================
// GET PORTFOLIO PERFORMANCE HISTORY
// ==========================================

app.get("/api/portfolio/performance", (req, res) => {
  try {
    const range = String(req.query.range || "1M").toUpperCase();

    const rangeModifiers = {
      "1W": "-7 days",
      "1M": "-1 month",
      "3M": "-3 months",
      "6M": "-6 months",
      "1Y": "-1 year"
    };

    if (!rangeModifiers[range]) {
      return res.status(400).json({
        success: false,
        message: "Invalid performance range."
      });
    }

    const snapshots = db.prepare(`
      SELECT
        id,
        total_value_paise,
        cash_balance_paise,
        invested_value_paise,
        holdings_value_paise,
        profit_loss_paise,
        created_at
      FROM portfolio_snapshots
      WHERE datetime(created_at) >= datetime('now', ?)
      ORDER BY datetime(created_at) ASC, id ASC
    `).all(rangeModifiers[range]);

    res.json({
      success: true,
      range,
      count: snapshots.length,
      data: snapshots.map(snapshot => ({
        id: snapshot.id,
        date: snapshot.created_at,
        totalValue: snapshot.total_value_paise / 100,
        cashBalance: snapshot.cash_balance_paise / 100,
        investedValue: snapshot.invested_value_paise / 100,
        holdingsValue: snapshot.holdings_value_paise / 100,
        profitLoss: snapshot.profit_loss_paise / 100
      }))
    });

  } catch (error) {
    console.error("Portfolio performance error:", error.message);

    res.status(500).json({
      success: false,
      message: "Unable to retrieve portfolio performance."
    });
  }
});

// Get transaction history
app.get("/api/transactions", (req, res) => {
  const transactions = db.prepare(`
    SELECT
      id,
      type,
      symbol,
      quantity,
      price_paise,
      total_paise,
      created_at
    FROM transactions
    ORDER BY id DESC
  `).all();

  res.json({
    success: true,
    data: transactions.map(transaction => ({
      id: transaction.id,
      type: transaction.type,
      symbol: transaction.symbol,
      quantity: transaction.quantity,
      price: transaction.price_paise / 100,
      total: transaction.total_paise / 100,
      date: transaction.created_at
    }))
  });
});

// ==========================================
// SCHEDULED PORTFOLIO SNAPSHOTS
// ==========================================

const takeScheduledSnapshot = async () => {
  try {
    const result = await recordPortfolioSnapshot();

    if (result.success) {
      console.log(
        "Portfolio snapshot saved:",
        `₹${result.totalValue.toLocaleString("en-IN")}`
      );
    }
  } catch (error) {
    console.error(
      "Scheduled portfolio snapshot failed:",
      error.message
    );
  }
};

// Take an initial snapshot when the backend starts
takeScheduledSnapshot();

// Take another snapshot every 15 minutes
setInterval(takeScheduledSnapshot, 15 * 60 * 1000);

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`TradeLab backend running at http://localhost:${PORT}`);
});
