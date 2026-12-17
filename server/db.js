
const Database = require("better-sqlite3");
const path = require("path");

// Database connection
const db = new Database(
  path.join(__dirname, "tradelab.db")
);

// Performance and reliability
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");

// Create database tables
db.exec(`
  -- Virtual wallet
  CREATE TABLE IF NOT EXISTS wallet (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    cash_balance_paise INTEGER NOT NULL
  );

  -- Current stock holdings
  CREATE TABLE IF NOT EXISTS holdings (
    symbol TEXT PRIMARY KEY,
    quantity INTEGER NOT NULL DEFAULT 0,
    average_buy_price_paise INTEGER NOT NULL DEFAULT 0
  );

  -- Complete trading history
  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    symbol TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    price_paise INTEGER NOT NULL,
    total_paise INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  -- Historical portfolio snapshots
  CREATE TABLE IF NOT EXISTS portfolio_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    total_value_paise INTEGER NOT NULL,
    cash_balance_paise INTEGER NOT NULL,
    invested_value_paise INTEGER NOT NULL,
    holdings_value_paise INTEGER NOT NULL,
    profit_loss_paise INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  -- Watchlist storage for future backend persistence
  CREATE TABLE IF NOT EXISTS watchlist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    symbol TEXT NOT NULL UNIQUE,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  -- Daily portfolio performance
  CREATE TABLE IF NOT EXISTS daily_portfolio_performance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    performance_date TEXT NOT NULL UNIQUE,
    opening_value_paise INTEGER NOT NULL,
    closing_value_paise INTEGER NOT NULL,
    profit_loss_paise INTEGER NOT NULL,
    profit_loss_percent REAL NOT NULL DEFAULT 0
  );

  -- Faster transaction queries
  CREATE INDEX IF NOT EXISTS idx_transactions_created_at
  ON transactions(created_at);

  CREATE INDEX IF NOT EXISTS idx_transactions_symbol
  ON transactions(symbol);

  -- Faster portfolio history queries
  CREATE INDEX IF NOT EXISTS idx_portfolio_snapshots_created_at
  ON portfolio_snapshots(created_at);
`);

// Initialize wallet only when it does not already exist
const initializeWallet = db.prepare(`
  INSERT OR IGNORE INTO wallet (
    id,
    cash_balance_paise
  )
  VALUES (1, ?)
`);

initializeWallet.run(50000000);

console.log("TradeLab database initialized successfully!");

module.exports = db;
