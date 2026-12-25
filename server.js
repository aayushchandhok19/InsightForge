// server.ts
import crypto2 from "node:crypto";
import fs2 from "node:fs";
import path2 from "node:path";
import dotenv from "dotenv";
import express from "express";
import ExcelJS from "exceljs";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

// server/db.ts
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
var DATA_DIR = path.resolve(process.cwd(), "data");
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
var DB_PATH = path.join(DATA_DIR, "insightforge.sqlite");
var db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA foreign_keys = ON;");
db.exec("PRAGMA journal_mode = WAL;");
function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_profiles (
      user_id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      organization TEXT NOT NULL DEFAULT '',
      role_title TEXT NOT NULL DEFAULT 'Business Analyst',
      pii_masking_default INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      owner_user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      industry TEXT NOT NULL DEFAULT 'Multi-Channel Operations',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS data_sources (
      id TEXT PRIMARY KEY,
      source_type TEXT NOT NULL,
      name TEXT NOT NULL,
      url TEXT,
      license TEXT,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS datasets (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      owner_user_id TEXT NOT NULL,
      data_source_id TEXT,
      name TEXT NOT NULL,
      domain TEXT NOT NULL,
      source_type TEXT NOT NULL,
      source_name TEXT NOT NULL,
      source_url TEXT,
      license TEXT,
      description TEXT NOT NULL DEFAULT '',
      date_range_start TEXT,
      date_range_end TEXT,
      row_count INTEGER NOT NULL DEFAULT 0,
      column_count INTEGER NOT NULL DEFAULT 0,
      columns_json TEXT NOT NULL,
      is_original INTEGER NOT NULL DEFAULT 1,
      parent_dataset_id TEXT,
      quality_score REAL NOT NULL DEFAULT 0,
      rows_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (data_source_id) REFERENCES data_sources(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS dataset_columns (
      id TEXT PRIMARY KEY,
      dataset_id TEXT NOT NULL,
      column_name TEXT NOT NULL,
      detected_type TEXT NOT NULL,
      missing_count INTEGER NOT NULL DEFAULT 0,
      unique_count INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (dataset_id) REFERENCES datasets(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS uploaded_files (
      id TEXT PRIMARY KEY,
      dataset_id TEXT NOT NULL,
      owner_user_id TEXT NOT NULL,
      original_filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      uploaded_at TEXT NOT NULL,
      FOREIGN KEY (dataset_id) REFERENCES datasets(id) ON DELETE CASCADE,
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS analysis_sessions (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      owner_user_id TEXT NOT NULL,
      dataset_id TEXT,
      domain TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS business_problems (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      question TEXT NOT NULL,
      detected_domain TEXT NOT NULL,
      sufficient_data INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES analysis_sessions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS analysis_results (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      owner_user_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      dataset_id TEXT NOT NULL,
      dataset_name TEXT NOT NULL,
      domain TEXT NOT NULL,
      question TEXT NOT NULL,
      summary TEXT NOT NULL,
      sufficient_data INTEGER NOT NULL DEFAULT 1,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES analysis_sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS recommendations (
      id TEXT PRIMARY KEY,
      analysis_result_id TEXT NOT NULL,
      problem TEXT NOT NULL,
      evidence TEXT NOT NULL,
      kpi TEXT NOT NULL,
      action TEXT NOT NULL,
      priority TEXT NOT NULL,
      expected_direction TEXT NOT NULL,
      dependencies TEXT NOT NULL,
      risks TEXT NOT NULL,
      limitations TEXT NOT NULL,
      FOREIGN KEY (analysis_result_id) REFERENCES analysis_results(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      owner_user_id TEXT NOT NULL,
      dataset_id TEXT NOT NULL,
      dataset_name TEXT NOT NULL,
      title TEXT NOT NULL,
      format TEXT NOT NULL,
      sections_included INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS companies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      plan_tier TEXT NOT NULL DEFAULT 'standard',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS company_memberships (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'owner',
      created_at TEXT NOT NULL,
      UNIQUE(company_id, user_id),
      FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_projects_owner ON projects(owner_user_id);
    CREATE INDEX IF NOT EXISTS idx_datasets_project ON datasets(project_id);
    CREATE INDEX IF NOT EXISTS idx_datasets_owner ON datasets(owner_user_id);
    CREATE INDEX IF NOT EXISTS idx_analysis_owner ON analysis_results(owner_user_id);
    CREATE INDEX IF NOT EXISTS idx_reports_owner ON reports(owner_user_id);
    CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_logs(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id);
  `);
  const addColIfMissing = (table, col, ddl) => {
    const info = db.prepare(`PRAGMA table_info(${table})`).all();
    if (!info.some((r) => r.name === col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`);
    }
  };
  addColIfMissing("workspaces", "company_id", "TEXT");
  addColIfMissing("projects", "company_id", "TEXT");
  addColIfMissing("datasets", "company_id", "TEXT");
  addColIfMissing("datasets", "column_mapping_json", "TEXT");
  seedReferenceDataSources();
}
function seedReferenceDataSources() {
  const existing = db.prepare("SELECT COUNT(*) as c FROM data_sources").get();
  if (existing.c > 0) return;
  const insert = db.prepare(`
    INSERT INTO data_sources (id, source_type, name, url, license, description, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const sources = [
    [
      "src-synthetic-enterprise",
      "synthetic_demo",
      "InsightForge Synthetic Operations Suite",
      null,
      "CC0 / Portfolio Demo Only",
      "Deterministic synthetic operational data generated for demonstration across Sales, Inventory, Supply Chain, Customer, HR, and Operations. Clearly labeled as non-real demo data.",
      now
    ],
    [
      "src-uci-retail",
      "public_dataset",
      "UCI Online Retail II Dataset",
      "https://archive.ics.uci.edu/dataset/502/online+retail+ii",
      "CC BY 4.0",
      "Real transactional retail sales data covering UK-based online retail transactions for RFM, basket, and seasonality analysis.",
      now
    ],
    [
      "src-kaggle-supply",
      "public_dataset",
      "Kaggle Public Supply Chain & Logistics Datasets",
      "https://www.kaggle.com/datasets?search=supply+chain+logistics",
      "Varies by dataset",
      "Community-hosted shipment, lead time, warehouse, and procurement datasets.",
      now
    ],
    [
      "src-world-bank",
      "public_dataset",
      "World Bank Open Data",
      "https://data.worldbank.org/",
      "CC BY 4.0",
      "Global macroeconomic, trade, logistics performance index (LPI), and labor indicators.",
      now
    ],
    [
      "src-data-gov-in",
      "public_dataset",
      "Open Government Data (OGD) Platform India",
      "https://data.gov.in/",
      "GODL-India",
      "Official Indian government datasets covering retail indices, logistics, industry, and workforce statistics.",
      now
    ]
  ];
  for (const row of sources) {
    insert.run(...row);
  }
}
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifyPassword(password, storedHash) {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(keyHex, "hex");
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}
function logAudit(userId, action, entityType, entityId, details) {
  db.prepare(`
    INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(crypto.randomUUID(), userId, action, entityType, entityId ?? null, details ?? null, (/* @__PURE__ */ new Date()).toISOString());
}
function ensureUserCompany(userId, orgName) {
  const existing = db.prepare(
    `SELECT c.id as companyId, c.name as companyName, m.role
       FROM company_memberships m
       JOIN companies c ON c.id = m.company_id
       WHERE m.user_id = ?
       LIMIT 1`
  ).get(userId);
  if (existing) return existing;
  const companyId = userId === "user-demo-insightforge" ? "comp-demo-insightforge" : crypto.randomUUID();
  const safeName = (orgName || "Personal Company").trim();
  const slug = `${safeName.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32)}-${companyId.slice(0, 8)}`;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  db.prepare("INSERT OR IGNORE INTO companies (id, name, slug, plan_tier, created_at) VALUES (?, ?, ?, ?, ?)").run(
    companyId,
    safeName,
    slug,
    userId === "user-demo-insightforge" ? "sandbox" : "standard",
    now
  );
  db.prepare("INSERT OR IGNORE INTO company_memberships (id, company_id, user_id, role, created_at) VALUES (?, ?, ?, ?, ?)").run(
    crypto.randomUUID(),
    companyId,
    userId,
    "owner",
    now
  );
  db.prepare("UPDATE workspaces SET company_id = ? WHERE owner_user_id = ? AND company_id IS NULL").run(companyId, userId);
  db.prepare("UPDATE projects SET company_id = ? WHERE owner_user_id = ? AND company_id IS NULL").run(companyId, userId);
  db.prepare("UPDATE datasets SET company_id = ? WHERE owner_user_id = ? AND company_id IS NULL").run(companyId, userId);
  return { companyId, companyName: safeName, role: "owner" };
}
function getOrCreateDemoUser() {
  const demoEmail = "demo@insightforge.local";
  const existing = db.prepare("SELECT id, email, is_demo, created_at FROM users WHERE email = ?").get(demoEmail);
  if (existing) {
    const ws = db.prepare("SELECT id, name FROM workspaces WHERE owner_user_id = ? LIMIT 1").get(existing.id);
    const profile = db.prepare("SELECT full_name, organization, role_title, pii_masking_default FROM user_profiles WHERE user_id = ?").get(existing.id);
    const comp2 = ensureUserCompany(existing.id, profile.organization);
    return {
      id: existing.id,
      email: existing.email,
      fullName: profile.full_name,
      organization: profile.organization,
      roleTitle: profile.role_title,
      workspaceId: ws.id,
      workspaceName: ws.name,
      companyId: comp2.companyId,
      companyName: comp2.companyName,
      companyRole: comp2.role,
      isDemo: true,
      piiMaskingDefault: Boolean(profile.pii_masking_default),
      createdAt: existing.created_at
    };
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const userId = "user-demo-insightforge";
  const workspaceId = "ws-demo-insightforge";
  const projectId = "proj-demo-operations";
  const lockedHash = hashPassword(crypto.randomBytes(32).toString("hex"));
  db.prepare("INSERT INTO users (id, email, password_hash, is_demo, created_at) VALUES (?, ?, ?, 1, ?)").run(
    userId,
    demoEmail,
    lockedHash,
    now
  );
  db.prepare(
    "INSERT INTO user_profiles (user_id, full_name, organization, role_title, pii_masking_default, updated_at) VALUES (?, ?, ?, ?, 1, ?)"
  ).run(userId, "Demo Analyst", "InsightForge Sandbox (Synthetic Data)", "Operations Analytics Lead", now);
  db.prepare("INSERT INTO workspaces (id, owner_user_id, name, created_at) VALUES (?, ?, ?, ?)").run(
    workspaceId,
    userId,
    "Demo Operations Workspace",
    now
  );
  db.prepare(
    "INSERT INTO projects (id, workspace_id, owner_user_id, name, description, industry, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(
    projectId,
    workspaceId,
    userId,
    "Apex Retail & Supply Operations (Demo)",
    "Synthetic multi-domain demonstration project spanning sales, inventory, supply chain, customer retention, HR, and fulfillment operations.",
    "Omnichannel Retail & Distribution",
    now,
    now
  );
  const comp = ensureUserCompany(userId, "InsightForge Sandbox (Synthetic Data)");
  logAudit(userId, "DEMO_WORKSPACE_INIT", "workspace", workspaceId, "Initialized synthetic demo sandbox");
  return {
    id: userId,
    email: demoEmail,
    fullName: "Demo Analyst",
    organization: "InsightForge Sandbox (Synthetic Data)",
    roleTitle: "Operations Analytics Lead",
    workspaceId,
    workspaceName: "Demo Operations Workspace",
    companyId: comp.companyId,
    companyName: comp.companyName,
    companyRole: comp.role,
    isDemo: true,
    piiMaskingDefault: true,
    createdAt: now
  };
}

// server/nifty100.ts
var NIFTY_100_CONSTITUENTS = [
  // NIFTY 50 (50 constituents)
  { symbol: "RELIANCE", yahooSymbol: "RELIANCE.NS", name: "Reliance Industries Ltd", sector: "Oil, Gas & Consumable Fuels", indexTier: "NIFTY 50" },
  { symbol: "TCS", yahooSymbol: "TCS.NS", name: "Tata Consultancy Services Ltd", sector: "Information Technology", indexTier: "NIFTY 50" },
  { symbol: "HDFCBANK", yahooSymbol: "HDFCBANK.NS", name: "HDFC Bank Ltd", sector: "Financial Services", indexTier: "NIFTY 50" },
  { symbol: "BHARTIARTL", yahooSymbol: "BHARTIARTL.NS", name: "Bharti Airtel Ltd", sector: "Telecommunication", indexTier: "NIFTY 50" },
  { symbol: "ICICIBANK", yahooSymbol: "ICICIBANK.NS", name: "ICICI Bank Ltd", sector: "Financial Services", indexTier: "NIFTY 50" },
  { symbol: "INFY", yahooSymbol: "INFY.NS", name: "Infosys Ltd", sector: "Information Technology", indexTier: "NIFTY 50" },
  { symbol: "SBIN", yahooSymbol: "SBIN.NS", name: "State Bank of India", sector: "Financial Services", indexTier: "NIFTY 50" },
  { symbol: "HINDUNILVR", yahooSymbol: "HINDUNILVR.NS", name: "Hindustan Unilever Ltd", sector: "FMCG", indexTier: "NIFTY 50" },
  { symbol: "ITC", yahooSymbol: "ITC.NS", name: "ITC Ltd", sector: "FMCG", indexTier: "NIFTY 50" },
  { symbol: "LT", yahooSymbol: "LT.NS", name: "Larsen & Toubro Ltd", sector: "Construction", indexTier: "NIFTY 50" },
  { symbol: "HCLTECH", yahooSymbol: "HCLTECH.NS", name: "HCL Technologies Ltd", sector: "Information Technology", indexTier: "NIFTY 50" },
  { symbol: "BAJFINANCE", yahooSymbol: "BAJFINANCE.NS", name: "Bajaj Finance Ltd", sector: "Financial Services", indexTier: "NIFTY 50" },
  { symbol: "SUNPHARMA", yahooSymbol: "SUNPHARMA.NS", name: "Sun Pharmaceutical Industries Ltd", sector: "Healthcare", indexTier: "NIFTY 50" },
  { symbol: "M&M", yahooSymbol: "M&M.NS", name: "Mahindra & Mahindra Ltd", sector: "Automobile & Auto Components", indexTier: "NIFTY 50" },
  { symbol: "MARUTI", yahooSymbol: "MARUTI.NS", name: "Maruti Suzuki India Ltd", sector: "Automobile & Auto Components", indexTier: "NIFTY 50" },
  { symbol: "KOTAKBANK", yahooSymbol: "KOTAKBANK.NS", name: "Kotak Mahindra Bank Ltd", sector: "Financial Services", indexTier: "NIFTY 50" },
  { symbol: "AXISBANK", yahooSymbol: "AXISBANK.NS", name: "Axis Bank Ltd", sector: "Financial Services", indexTier: "NIFTY 50" },
  { symbol: "ULTRACEMCO", yahooSymbol: "ULTRACEMCO.NS", name: "UltraTech Cement Ltd", sector: "Construction Materials", indexTier: "NIFTY 50" },
  { symbol: "NTPC", yahooSymbol: "NTPC.NS", name: "NTPC Ltd", sector: "Power", indexTier: "NIFTY 50" },
  { symbol: "TITAN", yahooSymbol: "TITAN.NS", name: "Titan Company Ltd", sector: "Consumer Durables", indexTier: "NIFTY 50" },
  { symbol: "ONGC", yahooSymbol: "ONGC.NS", name: "Oil & Natural Gas Corporation Ltd", sector: "Oil, Gas & Consumable Fuels", indexTier: "NIFTY 50" },
  { symbol: "ADANIPORTS", yahooSymbol: "ADANIPORTS.NS", name: "Adani Ports and SEZ Ltd", sector: "Services", indexTier: "NIFTY 50" },
  { symbol: "ADANIENT", yahooSymbol: "ADANIENT.NS", name: "Adani Enterprises Ltd", sector: "Metals & Mining", indexTier: "NIFTY 50" },
  { symbol: "BEL", yahooSymbol: "BEL.NS", name: "Bharat Electronics Ltd", sector: "Capital Goods", indexTier: "NIFTY 50" },
  { symbol: "POWERGRID", yahooSymbol: "POWERGRID.NS", name: "Power Grid Corporation of India Ltd", sector: "Power", indexTier: "NIFTY 50" },
  { symbol: "BAJAJFINSV", yahooSymbol: "BAJAJFINSV.NS", name: "Bajaj Finserv Ltd", sector: "Financial Services", indexTier: "NIFTY 50" },
  { symbol: "BAJAJ-AUTO", yahooSymbol: "BAJAJ-AUTO.NS", name: "Bajaj Auto Ltd", sector: "Automobile & Auto Components", indexTier: "NIFTY 50" },
  { symbol: "WIPRO", yahooSymbol: "WIPRO.NS", name: "Wipro Ltd", sector: "Information Technology", indexTier: "NIFTY 50" },
  { symbol: "ASIANPAINT", yahooSymbol: "ASIANPAINT.NS", name: "Asian Paints Ltd", sector: "Consumer Durables", indexTier: "NIFTY 50" },
  { symbol: "NESTLEIND", yahooSymbol: "NESTLEIND.NS", name: "Nestle India Ltd", sector: "FMCG", indexTier: "NIFTY 50" },
  { symbol: "COALINDIA", yahooSymbol: "COALINDIA.NS", name: "Coal India Ltd", sector: "Oil, Gas & Consumable Fuels", indexTier: "NIFTY 50" },
  { symbol: "JSWSTEEL", yahooSymbol: "JSWSTEEL.NS", name: "JSW Steel Ltd", sector: "Metals & Mining", indexTier: "NIFTY 50" },
  { symbol: "TATASTEEL", yahooSymbol: "TATASTEEL.NS", name: "Tata Steel Ltd", sector: "Metals & Mining", indexTier: "NIFTY 50" },
  { symbol: "HINDALCO", yahooSymbol: "HINDALCO.NS", name: "Hindalco Industries Ltd", sector: "Metals & Mining", indexTier: "NIFTY 50" },
  { symbol: "GRASIM", yahooSymbol: "GRASIM.NS", name: "Grasim Industries Ltd", sector: "Construction Materials", indexTier: "NIFTY 50" },
  { symbol: "TECHM", yahooSymbol: "TECHM.NS", name: "Tech Mahindra Ltd", sector: "Information Technology", indexTier: "NIFTY 50" },
  { symbol: "EICHERMOT", yahooSymbol: "EICHERMOT.NS", name: "Eicher Motors Ltd", sector: "Automobile & Auto Components", indexTier: "NIFTY 50" },
  { symbol: "TRENT", yahooSymbol: "TRENT.NS", name: "Trent Ltd", sector: "Consumer Services", indexTier: "NIFTY 50" },
  { symbol: "SBILIFE", yahooSymbol: "SBILIFE.NS", name: "SBI Life Insurance Company Ltd", sector: "Financial Services", indexTier: "NIFTY 50" },
  { symbol: "HDFCLIFE", yahooSymbol: "HDFCLIFE.NS", name: "HDFC Life Insurance Company Ltd", sector: "Financial Services", indexTier: "NIFTY 50" },
  { symbol: "DRREDDY", yahooSymbol: "DRREDDY.NS", name: "Dr. Reddy's Laboratories Ltd", sector: "Healthcare", indexTier: "NIFTY 50" },
  { symbol: "CIPLA", yahooSymbol: "CIPLA.NS", name: "Cipla Ltd", sector: "Healthcare", indexTier: "NIFTY 50" },
  { symbol: "APOLLOHOSP", yahooSymbol: "APOLLOHOSP.NS", name: "Apollo Hospitals Enterprise Ltd", sector: "Healthcare", indexTier: "NIFTY 50" },
  { symbol: "TATACONSUM", yahooSymbol: "TATACONSUM.NS", name: "Tata Consumer Products Ltd", sector: "FMCG", indexTier: "NIFTY 50" },
  { symbol: "INDUSINDBK", yahooSymbol: "INDUSINDBK.NS", name: "IndusInd Bank Ltd", sector: "Financial Services", indexTier: "NIFTY 50" },
  { symbol: "SHRIRAMFIN", yahooSymbol: "SHRIRAMFIN.NS", name: "Shriram Finance Ltd", sector: "Financial Services", indexTier: "NIFTY 50" },
  { symbol: "JIOFIN", yahooSymbol: "JIOFIN.NS", name: "Jio Financial Services Ltd", sector: "Financial Services", indexTier: "NIFTY 50" },
  { symbol: "ETERNAL", yahooSymbol: "ETERNAL.NS", name: "Eternal Ltd (formerly Zomato)", sector: "Consumer Services", indexTier: "NIFTY 50" },
  { symbol: "HEROMOTOCO", yahooSymbol: "HEROMOTOCO.NS", name: "Hero MotoCorp Ltd", sector: "Automobile & Auto Components", indexTier: "NIFTY 50" },
  { symbol: "BPCL", yahooSymbol: "BPCL.NS", name: "Bharat Petroleum Corporation Ltd", sector: "Oil, Gas & Consumable Fuels", indexTier: "NIFTY 50" },
  // NIFTY Next 50 (50 constituents)
  { symbol: "HAL", yahooSymbol: "HAL.NS", name: "Hindustan Aeronautics Ltd", sector: "Capital Goods", indexTier: "NIFTY NEXT 50" },
  { symbol: "DMART", yahooSymbol: "DMART.NS", name: "Avenue Supermarts Ltd", sector: "Consumer Services", indexTier: "NIFTY NEXT 50" },
  { symbol: "SIEMENS", yahooSymbol: "SIEMENS.NS", name: "Siemens Ltd", sector: "Capital Goods", indexTier: "NIFTY NEXT 50" },
  { symbol: "ABB", yahooSymbol: "ABB.NS", name: "ABB India Ltd", sector: "Capital Goods", indexTier: "NIFTY NEXT 50" },
  { symbol: "ADANIGREEN", yahooSymbol: "ADANIGREEN.NS", name: "Adani Green Energy Ltd", sector: "Power", indexTier: "NIFTY NEXT 50" },
  { symbol: "ADANIPOWER", yahooSymbol: "ADANIPOWER.NS", name: "Adani Power Ltd", sector: "Power", indexTier: "NIFTY NEXT 50" },
  { symbol: "ADANIENSOL", yahooSymbol: "ADANIENSOL.NS", name: "Adani Energy Solutions Ltd", sector: "Power", indexTier: "NIFTY NEXT 50" },
  { symbol: "AMBUJACEM", yahooSymbol: "AMBUJACEM.NS", name: "Ambuja Cements Ltd", sector: "Construction Materials", indexTier: "NIFTY NEXT 50" },
  { symbol: "BAJAJHLDNG", yahooSymbol: "BAJAJHLDNG.NS", name: "Bajaj Holdings & Investment Ltd", sector: "Financial Services", indexTier: "NIFTY NEXT 50" },
  { symbol: "BANKBARODA", yahooSymbol: "BANKBARODA.NS", name: "Bank of Baroda", sector: "Financial Services", indexTier: "NIFTY NEXT 50" },
  { symbol: "BOSCHLTD", yahooSymbol: "BOSCHLTD.NS", name: "Bosch Ltd", sector: "Automobile & Auto Components", indexTier: "NIFTY NEXT 50" },
  { symbol: "BRITANNIA", yahooSymbol: "BRITANNIA.NS", name: "Britannia Industries Ltd", sector: "FMCG", indexTier: "NIFTY NEXT 50" },
  { symbol: "CANBK", yahooSymbol: "CANBK.NS", name: "Canara Bank", sector: "Financial Services", indexTier: "NIFTY NEXT 50" },
  { symbol: "CGPOWER", yahooSymbol: "CGPOWER.NS", name: "CG Power and Industrial Solutions Ltd", sector: "Capital Goods", indexTier: "NIFTY NEXT 50" },
  { symbol: "CHOLAFIN", yahooSymbol: "CHOLAFIN.NS", name: "Cholamandalam Investment & Finance Ltd", sector: "Financial Services", indexTier: "NIFTY NEXT 50" },
  { symbol: "DIVISLAB", yahooSymbol: "DIVISLAB.NS", name: "Divi's Laboratories Ltd", sector: "Healthcare", indexTier: "NIFTY NEXT 50" },
  { symbol: "DLF", yahooSymbol: "DLF.NS", name: "DLF Ltd", sector: "Realty", indexTier: "NIFTY NEXT 50" },
  { symbol: "GAIL", yahooSymbol: "GAIL.NS", name: "GAIL (India) Ltd", sector: "Oil, Gas & Consumable Fuels", indexTier: "NIFTY NEXT 50" },
  { symbol: "GODREJCP", yahooSymbol: "GODREJCP.NS", name: "Godrej Consumer Products Ltd", sector: "FMCG", indexTier: "NIFTY NEXT 50" },
  { symbol: "HAVELLS", yahooSymbol: "HAVELLS.NS", name: "Havells India Ltd", sector: "Consumer Durables", indexTier: "NIFTY NEXT 50" },
  { symbol: "HDFCAMC", yahooSymbol: "HDFCAMC.NS", name: "HDFC Asset Management Company Ltd", sector: "Financial Services", indexTier: "NIFTY NEXT 50" },
  { symbol: "HINDZINC", yahooSymbol: "HINDZINC.NS", name: "Hindustan Zinc Ltd", sector: "Metals & Mining", indexTier: "NIFTY NEXT 50" },
  { symbol: "HYUNDAI", yahooSymbol: "HYUNDAI.NS", name: "Hyundai Motor India Ltd", sector: "Automobile & Auto Components", indexTier: "NIFTY NEXT 50" },
  { symbol: "ICICIGI", yahooSymbol: "ICICIGI.NS", name: "ICICI Lombard General Insurance Ltd", sector: "Financial Services", indexTier: "NIFTY NEXT 50" },
  { symbol: "LODHA", yahooSymbol: "LODHA.NS", name: "Macrotech Developers Ltd (Lodha)", sector: "Realty", indexTier: "NIFTY NEXT 50" },
  { symbol: "INDHOTEL", yahooSymbol: "INDHOTEL.NS", name: "The Indian Hotels Company Ltd", sector: "Consumer Services", indexTier: "NIFTY NEXT 50" },
  { symbol: "INDIGO", yahooSymbol: "INDIGO.NS", name: "InterGlobe Aviation Ltd", sector: "Services", indexTier: "NIFTY NEXT 50" },
  { symbol: "IOC", yahooSymbol: "IOC.NS", name: "Indian Oil Corporation Ltd", sector: "Oil, Gas & Consumable Fuels", indexTier: "NIFTY NEXT 50" },
  { symbol: "IRCTC", yahooSymbol: "IRCTC.NS", name: "IRCTC Ltd", sector: "Consumer Services", indexTier: "NIFTY NEXT 50" },
  { symbol: "IRFC", yahooSymbol: "IRFC.NS", name: "Indian Railway Finance Corporation Ltd", sector: "Financial Services", indexTier: "NIFTY NEXT 50" },
  { symbol: "JINDALSTEL", yahooSymbol: "JINDALSTEL.NS", name: "Jindal Steel & Power Ltd", sector: "Metals & Mining", indexTier: "NIFTY NEXT 50" },
  { symbol: "JSWENERGY", yahooSymbol: "JSWENERGY.NS", name: "JSW Energy Ltd", sector: "Power", indexTier: "NIFTY NEXT 50" },
  { symbol: "LUPIN", yahooSymbol: "LUPIN.NS", name: "Lupin Ltd", sector: "Healthcare", indexTier: "NIFTY NEXT 50" },
  { symbol: "MARICO", yahooSymbol: "MARICO.NS", name: "Marico Ltd", sector: "FMCG", indexTier: "NIFTY NEXT 50" },
  { symbol: "MOTHERSON", yahooSymbol: "MOTHERSON.NS", name: "Samvardhana Motherson International Ltd", sector: "Automobile & Auto Components", indexTier: "NIFTY NEXT 50" },
  { symbol: "NAUKRI", yahooSymbol: "NAUKRI.NS", name: "Info Edge (India) Ltd", sector: "Consumer Services", indexTier: "NIFTY NEXT 50" },
  { symbol: "NHPC", yahooSymbol: "NHPC.NS", name: "NHPC Ltd", sector: "Power", indexTier: "NIFTY NEXT 50" },
  { symbol: "NMDC", yahooSymbol: "NMDC.NS", name: "NMDC Ltd", sector: "Metals & Mining", indexTier: "NIFTY NEXT 50" },
  { symbol: "PFC", yahooSymbol: "PFC.NS", name: "Power Finance Corporation Ltd", sector: "Financial Services", indexTier: "NIFTY NEXT 50" },
  { symbol: "PIDILITIND", yahooSymbol: "PIDILITIND.NS", name: "Pidilite Industries Ltd", sector: "Chemicals", indexTier: "NIFTY NEXT 50" },
  { symbol: "PNB", yahooSymbol: "PNB.NS", name: "Punjab National Bank", sector: "Financial Services", indexTier: "NIFTY NEXT 50" },
  { symbol: "RECLTD", yahooSymbol: "RECLTD.NS", name: "REC Ltd", sector: "Financial Services", indexTier: "NIFTY NEXT 50" },
  { symbol: "SBICARD", yahooSymbol: "SBICARD.NS", name: "SBI Cards and Payment Services Ltd", sector: "Financial Services", indexTier: "NIFTY NEXT 50" },
  { symbol: "SHREECEM", yahooSymbol: "SHREECEM.NS", name: "Shree Cement Ltd", sector: "Construction Materials", indexTier: "NIFTY NEXT 50" },
  { symbol: "SRF", yahooSymbol: "SRF.NS", name: "SRF Ltd", sector: "Chemicals", indexTier: "NIFTY NEXT 50" },
  { symbol: "TORNTPHARM", yahooSymbol: "TORNTPHARM.NS", name: "Torrent Pharmaceuticals Ltd", sector: "Healthcare", indexTier: "NIFTY NEXT 50" },
  { symbol: "TVSMOTOR", yahooSymbol: "TVSMOTOR.NS", name: "TVS Motor Company Ltd", sector: "Automobile & Auto Components", indexTier: "NIFTY NEXT 50" },
  { symbol: "UNITDSPR", yahooSymbol: "UNITDSPR.NS", name: "United Spirits Ltd", sector: "FMCG", indexTier: "NIFTY NEXT 50" },
  { symbol: "VBL", yahooSymbol: "VBL.NS", name: "Varun Beverages Ltd", sector: "FMCG", indexTier: "NIFTY NEXT 50" },
  { symbol: "ZYDUSLIFE", yahooSymbol: "ZYDUSLIFE.NS", name: "Zydus Lifesciences Ltd", sector: "Healthcare", indexTier: "NIFTY NEXT 50" }
];
var CONSTITUENT_MAP = new Map(NIFTY_100_CONSTITUENTS.map((c) => [c.symbol, c]));
var YF_BASE = "https://query1.finance.yahoo.com/v8/finance/chart/";
var CACHE_TTL_MS = 6e4;
var quoteCache = null;
function round2(n) {
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}
async function fetchYahooChart(yahooSymbol, range = "5d", interval = "1d") {
  const url = `${YF_BASE}${encodeURIComponent(yahooSymbol)}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7e3);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; InsightForge/1.0)" }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}
async function fetchSingleQuote(item) {
  try {
    const json = await fetchYahooChart(item.yahooSymbol, "5d", "1d");
    const result = json?.chart?.result?.[0];
    const meta = result?.meta;
    if (!meta || typeof meta.regularMarketPrice !== "number") {
      throw new Error("Missing quote meta");
    }
    const price = round2(meta.regularMarketPrice);
    const closes = result?.indicators?.quote?.[0]?.close || [];
    const validCloses = closes.filter((c) => typeof c === "number" && Number.isFinite(c));
    const prevClose = round2(
      typeof meta.previousClose === "number" ? meta.previousClose : validCloses.length >= 2 ? validCloses[validCloses.length - 2] : meta.chartPreviousClose
    );
    const change = price !== null && prevClose !== null ? round2(price - prevClose) : null;
    const changePct = typeof meta.regularMarketChangePercent === "number" ? round2(meta.regularMarketChangePercent) : change !== null && prevClose ? round2(change / prevClose * 100) : null;
    const marketTime = typeof meta.regularMarketTime === "number" ? new Date(meta.regularMarketTime * 1e3).toISOString() : null;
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
      volume: typeof meta.regularMarketVolume === "number" ? meta.regularMarketVolume : null,
      currency: String(meta.currency || "INR"),
      marketTime,
      exchange: String(meta.fullExchangeName || meta.exchangeName || "NSE"),
      status: "ok"
    };
  } catch (err) {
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
      currency: "INR",
      marketTime: null,
      exchange: "NSE",
      status: "unavailable",
      error: err?.message || "Quote unavailable"
    };
  }
}
async function runWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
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
async function getNifty100LiveSnapshot(forceRefresh = false) {
  if (!forceRefresh && quoteCache && Date.now() - quoteCache.fetchedAt < CACHE_TTL_MS) {
    return {
      cached: true,
      fetchedAt: new Date(quoteCache.fetchedAt).toISOString(),
      indexQuote: quoteCache.indexQuote,
      quotes: quoteCache.quotes
    };
  }
  const [quotes, idxResult] = await Promise.all([
    runWithConcurrency(NIFTY_100_CONSTITUENTS, 14, fetchSingleQuote),
    fetchYahooChart("^CNX100", "5d", "1d").catch(() => null)
  ]);
  const idxRes = idxResult?.chart?.result?.[0];
  const idxMeta = idxRes?.meta;
  const idxCloses = idxRes?.indicators?.quote?.[0]?.close || [];
  const validIdxCloses = idxCloses.filter((c) => typeof c === "number" && Number.isFinite(c));
  const idxPrice = round2(idxMeta?.regularMarketPrice);
  const idxPrev = round2(
    typeof idxMeta?.previousClose === "number" ? idxMeta.previousClose : validIdxCloses.length >= 2 ? validIdxCloses[validIdxCloses.length - 2] : idxMeta?.chartPreviousClose
  );
  const idxChange = idxPrice !== null && idxPrev !== null ? round2(idxPrice - idxPrev) : null;
  const idxChangePct = typeof idxMeta?.regularMarketChangePercent === "number" ? round2(idxMeta.regularMarketChangePercent) : idxChange !== null && idxPrev ? round2(idxChange / idxPrev * 100) : null;
  const indexQuote = {
    price: idxPrice,
    previousClose: idxPrev,
    change: idxChange,
    changePct: idxChangePct,
    marketTime: typeof idxMeta?.regularMarketTime === "number" ? new Date(idxMeta.regularMarketTime * 1e3).toISOString() : null
  };
  quoteCache = { fetchedAt: Date.now(), quotes, indexQuote };
  return {
    cached: false,
    fetchedAt: new Date(quoteCache.fetchedAt).toISOString(),
    indexQuote,
    quotes
  };
}
async function getNiftyCompanyHistory(symbol, range = "6mo") {
  const upper = symbol.toUpperCase();
  const constituent = CONSTITUENT_MAP.get(upper);
  if (!constituent) return null;
  const allowedRanges = /* @__PURE__ */ new Set(["1mo", "3mo", "6mo", "1y"]);
  const safeRange = allowedRanges.has(range) ? range : "6mo";
  const json = await fetchYahooChart(constituent.yahooSymbol, safeRange, "1d");
  const result = json?.chart?.result?.[0];
  const timestamps = result?.timestamp || [];
  const q = result?.indicators?.quote?.[0] || {};
  const history = [];
  for (let i = 0; i < timestamps.length; i++) {
    const close = q.close?.[i];
    if (typeof close !== "number" || !Number.isFinite(close)) continue;
    history.push({
      date: new Date(timestamps[i] * 1e3).toISOString().slice(0, 10),
      open: round2(q.open?.[i]) ?? round2(close),
      high: round2(q.high?.[i]) ?? round2(close),
      low: round2(q.low?.[i]) ?? round2(close),
      close: round2(close),
      volume: typeof q.volume?.[i] === "number" ? q.volume[i] : 0,
      sma20: null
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
  const periodReturnPct = first > 0 ? round2((last - first) / first * 100) : 0;
  const dailyReturns = [];
  for (let i = 1; i < history.length; i++) {
    const prev = history[i - 1].close;
    if (prev > 0) dailyReturns.push((history[i].close - prev) / prev);
  }
  const meanRet = dailyReturns.length > 0 ? dailyReturns.reduce((a, b) => a + b, 0) / dailyReturns.length : 0;
  const variance = dailyReturns.length > 1 ? dailyReturns.reduce((s, r) => s + (r - meanRet) ** 2, 0) / (dailyReturns.length - 1) : 0;
  const annualizedVolatilityPct = round2(Math.sqrt(variance * 252) * 100);
  let peak = -Infinity;
  let maxDrawdownPct = 0;
  for (const h of history) {
    if (h.close > peak) peak = h.close;
    if (peak > 0) {
      const dd = (h.close - peak) / peak * 100;
      if (dd < maxDrawdownPct) maxDrawdownPct = dd;
    }
  }
  return {
    constituent,
    range: safeRange,
    periodReturnPct,
    annualizedVolatilityPct,
    maxDrawdownPct: round2(maxDrawdownPct),
    history
  };
}

// server.ts
dotenv.config();
initDatabase();
var SESSION_SECRET = process.env.SESSION_SECRET || crypto2.randomBytes(32).toString("hex");
var TOKEN_TTL_MS = 1e3 * 60 * 60 * 24;
function signToken(payload) {
  const full = { ...payload, exp: Date.now() + TOKEN_TTL_MS };
  const encoded = Buffer.from(JSON.stringify(full)).toString("base64url");
  const sig = crypto2.createHmac("sha256", SESSION_SECRET).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}
function verifyToken(token) {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto2.createHmac("sha256", SESSION_SECRET).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto2.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!parsed.exp || Date.now() > parsed.exp || !parsed.userId) return null;
    return parsed;
  } catch {
    return null;
  }
}
function hashToken(token) {
  return crypto2.createHash("sha256").update(token).digest("hex");
}
function issueSessionToken(payload) {
  const token = signToken(payload);
  const exp = Date.now() + TOKEN_TTL_MS;
  db.prepare(
    "INSERT OR REPLACE INTO user_sessions (token_hash, user_id, expires_at, revoked, created_at) VALUES (?, ?, ?, 0, ?)"
  ).run(hashToken(token), payload.userId, exp, (/* @__PURE__ */ new Date()).toISOString());
  return token;
}
function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: "Invalid or expired session token" });
    return;
  }
  const sess = db.prepare("SELECT revoked, expires_at FROM user_sessions WHERE token_hash = ?").get(hashToken(token));
  if (sess && (sess.revoked === 1 || Date.now() > sess.expires_at)) {
    res.status(401).json({ error: "Session has been revoked or expired" });
    return;
  }
  req.auth = payload;
  req.rawToken = token;
  next();
}
function loadUserProfile(userId) {
  const user = db.prepare("SELECT id, email, is_demo, created_at FROM users WHERE id = ?").get(userId);
  if (!user) return null;
  const profile = db.prepare("SELECT full_name, organization, role_title, pii_masking_default FROM user_profiles WHERE user_id = ?").get(userId);
  const ws = db.prepare("SELECT id, name FROM workspaces WHERE owner_user_id = ? LIMIT 1").get(userId);
  if (!ws || !profile) return null;
  const comp = ensureUserCompany(user.id, profile.organization);
  return {
    id: user.id,
    email: user.email,
    fullName: profile.full_name,
    organization: profile.organization,
    roleTitle: profile.role_title,
    workspaceId: ws.id,
    workspaceName: ws.name,
    companyId: comp.companyId,
    companyName: comp.companyName,
    companyRole: comp.role,
    isDemo: Boolean(user.is_demo),
    piiMaskingDefault: Boolean(profile.pii_masking_default),
    createdAt: user.created_at
  };
}
var registerSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(8).max(128),
  fullName: z.string().min(2).max(100),
  organization: z.string().max(120).optional().default(""),
  roleTitle: z.string().max(80).optional().default("Business Analyst")
});
var loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1)
});
var projectCreateSchema = z.object({
  name: z.string().min(2).max(120),
  description: z.string().max(600).optional().default(""),
  industry: z.string().max(100).optional().default("Operations")
});
var datasetUploadSchema = z.object({
  projectId: z.string().min(1),
  name: z.string().min(2).max(140),
  domain: z.enum(["sales", "inventory", "supply_chain", "customer", "hr", "operations", "general", "unified"]),
  sourceType: z.enum(["synthetic_demo", "user_uploaded", "public_dataset"]),
  sourceName: z.string().min(1).max(160),
  sourceUrl: z.string().url().optional().or(z.literal("")),
  license: z.string().max(120).optional(),
  description: z.string().max(600).optional().default(""),
  dateRangeStart: z.string().optional(),
  dateRangeEnd: z.string().optional(),
  columns: z.array(z.string().min(1).max(120)).min(1).max(150),
  rows: z.array(z.record(z.string(), z.any())).min(1).max(15e3),
  isOriginal: z.boolean().optional().default(true),
  parentDatasetId: z.string().optional(),
  qualityScore: z.number().min(0).max(100).optional().default(100),
  columnMapping: z.record(z.string(), z.string()).optional(),
  originalFilename: z.string().max(200).optional(),
  mimeType: z.string().max(100).optional(),
  sizeBytes: z.number().int().min(0).optional()
});
var analysisSaveSchema = z.object({
  projectId: z.string().min(1),
  datasetId: z.string().min(1),
  datasetName: z.string().min(1),
  domain: z.string().min(1),
  question: z.string().min(3).max(500),
  summary: z.string().max(1200),
  sufficientData: z.boolean(),
  result: z.record(z.string(), z.any()),
  recommendations: z.array(
    z.object({
      id: z.string(),
      problem: z.string(),
      evidence: z.string(),
      kpi: z.string(),
      action: z.string(),
      priority: z.string(),
      expectedDirection: z.string(),
      dependencies: z.string(),
      risks: z.string(),
      limitations: z.string()
    })
  ).optional().default([])
});
var reportSaveSchema = z.object({
  projectId: z.string().min(1),
  datasetId: z.string().min(1),
  datasetName: z.string().min(1),
  title: z.string().min(2).max(200),
  format: z.enum(["pdf", "xlsx", "csv"]),
  sectionsIncluded: z.number().int().min(1).max(30)
});
var app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "25mb" }));
app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "insightforge-api" });
});
app.get("/api/data-sources", (_req, res) => {
  const rows = db.prepare("SELECT id, source_type as sourceType, name, url, license, description, created_at as createdAt FROM data_sources ORDER BY name").all();
  res.json({ sources: rows });
});
app.get("/api/market/nifty100", async (req, res) => {
  try {
    const force = req.query.refresh === "1";
    const snapshot = await getNifty100LiveSnapshot(force);
    res.json({
      ...snapshot,
      sources: [
        {
          name: "Yahoo Finance Chart API (v8)",
          url: "https://query1.finance.yahoo.com/v8/finance/chart/RELIANCE.NS",
          role: "Live/last-traded NSE equity & ^CNX100 index quotes, 52W range, volume, OHLCV history"
        },
        {
          name: "NSE Indices Ltd. (Official Reference)",
          url: "https://www.niftyindices.com/indices/equity/broad-based-indices/nifty-100",
          role: "NIFTY 100 constituent universe methodology (NIFTY 50 + NIFTY Next 50)"
        },
        {
          name: "National Stock Exchange of India (NSE)",
          url: "https://www.nseindia.com/",
          role: "Primary exchange reference (direct API blocks automated clients via HTTP 403)"
        }
      ]
    });
  } catch (err) {
    console.error("NIFTY 100 snapshot failed:", err);
    res.status(502).json({ error: "Unable to fetch live NIFTY 100 market data right now." });
  }
});
app.get("/api/market/nifty100/:symbol", async (req, res) => {
  try {
    const symbol = String(req.params.symbol || "").trim().toUpperCase();
    const range = typeof req.query.range === "string" ? req.query.range : "6mo";
    if (!/^[A-Z0-9&-]{1,20}$/.test(symbol)) {
      res.status(400).json({ error: "Invalid NSE ticker symbol format." });
      return;
    }
    const detail = await getNiftyCompanyHistory(symbol, range);
    if (!detail) {
      res.status(404).json({ error: "Symbol is not in the allowlisted NIFTY 100 constituent universe." });
      return;
    }
    res.json(detail);
  } catch (err) {
    console.error("NIFTY 100 history failed:", err);
    res.status(502).json({ error: "Unable to fetch company historical price series." });
  }
});
app.post("/api/auth/demo", (_req, res) => {
  const demo = getOrCreateDemoUser();
  const token = issueSessionToken({ userId: demo.id, email: demo.email, isDemo: true });
  res.json({ token, user: demo });
});
app.post("/api/auth/register", (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid registration details" });
    return;
  }
  const email = parsed.data.email.trim().toLowerCase();
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) {
    res.status(409).json({ error: "An account with this email already exists" });
    return;
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const userId = crypto2.randomUUID();
  const workspaceId = crypto2.randomUUID();
  const projectId = crypto2.randomUUID();
  const passwordHash = hashPassword(parsed.data.password);
  db.prepare("INSERT INTO users (id, email, password_hash, is_demo, created_at) VALUES (?, ?, ?, 0, ?)").run(
    userId,
    email,
    passwordHash,
    now
  );
  db.prepare(
    "INSERT INTO user_profiles (user_id, full_name, organization, role_title, pii_masking_default, updated_at) VALUES (?, ?, ?, ?, 1, ?)"
  ).run(userId, parsed.data.fullName.trim(), parsed.data.organization.trim(), parsed.data.roleTitle.trim(), now);
  db.prepare("INSERT INTO workspaces (id, owner_user_id, name, created_at) VALUES (?, ?, ?, ?)").run(
    workspaceId,
    userId,
    `${parsed.data.fullName.trim()}'s Workspace`,
    now
  );
  db.prepare(
    "INSERT INTO projects (id, workspace_id, owner_user_id, name, description, industry, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(
    projectId,
    workspaceId,
    userId,
    "My Operations Analytics Project",
    "Private workspace project for uploaded CSV/XLSX datasets, diagnostics, and reports.",
    "General Business Operations",
    now,
    now
  );
  ensureUserCompany(userId, parsed.data.organization.trim() || `${parsed.data.fullName.trim()} Org`);
  logAudit(userId, "USER_REGISTER", "user", userId, "Created new user account, company tenant, and workspace");
  const user = loadUserProfile(userId);
  const token = issueSessionToken({ userId, email, isDemo: false });
  res.status(201).json({ token, user });
});
app.post("/api/auth/login", (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid email and password are required" });
    return;
  }
  const email = parsed.data.email.trim().toLowerCase();
  const row = db.prepare("SELECT id, email, password_hash, is_demo FROM users WHERE email = ?").get(email);
  if (!row || row.is_demo === 1 || !verifyPassword(parsed.data.password, row.password_hash)) {
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }
  logAudit(row.id, "USER_LOGIN", "user", row.id);
  const user = loadUserProfile(row.id);
  const token = issueSessionToken({ userId: row.id, email: row.email, isDemo: false });
  res.json({ token, user });
});
app.post("/api/auth/logout", requireAuth, (req, res) => {
  if (req.rawToken) {
    db.prepare("UPDATE user_sessions SET revoked = 1 WHERE token_hash = ?").run(hashToken(req.rawToken));
  }
  logAudit(req.auth.userId, "USER_LOGOUT", "session", req.auth.userId);
  res.json({ ok: true });
});
app.get("/api/auth/me", requireAuth, (req, res) => {
  const user = loadUserProfile(req.auth.userId);
  if (!user) {
    res.status(404).json({ error: "User profile not found" });
    return;
  }
  res.json({ user });
});
app.get("/api/company", requireAuth, (req, res) => {
  const user = loadUserProfile(req.auth.userId);
  if (!user) {
    res.status(404).json({ error: "User profile not found" });
    return;
  }
  const members = db.prepare("SELECT COUNT(*) as count FROM company_memberships WHERE company_id = ?").get(user.companyId);
  const datasets = db.prepare("SELECT COUNT(*) as count FROM datasets WHERE owner_user_id = ?").get(user.id);
  res.json({
    company: {
      id: user.companyId,
      name: user.companyName,
      role: user.companyRole,
      memberCount: members.count,
      datasetCount: datasets.count,
      isolationModel: "Strict tenant/company_id + owner_user_id scoped queries with revocable session tokens"
    }
  });
});
app.patch("/api/profile", requireAuth, (req, res) => {
  const schema = z.object({
    fullName: z.string().min(2).max(100).optional(),
    organization: z.string().max(120).optional(),
    roleTitle: z.string().max(80).optional(),
    workspaceName: z.string().min(2).max(120).optional(),
    piiMaskingDefault: z.boolean().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid profile fields" });
    return;
  }
  const userId = req.auth.userId;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const current = loadUserProfile(userId);
  if (!current) {
    res.status(404).json({ error: "Profile not found" });
    return;
  }
  db.prepare(
    "UPDATE user_profiles SET full_name = ?, organization = ?, role_title = ?, pii_masking_default = ?, updated_at = ? WHERE user_id = ?"
  ).run(
    parsed.data.fullName ?? current.fullName,
    parsed.data.organization ?? current.organization,
    parsed.data.roleTitle ?? current.roleTitle,
    parsed.data.piiMaskingDefault ?? current.piiMaskingDefault ? 1 : 0,
    now,
    userId
  );
  if (parsed.data.workspaceName) {
    db.prepare("UPDATE workspaces SET name = ? WHERE owner_user_id = ?").run(parsed.data.workspaceName, userId);
  }
  logAudit(userId, "PROFILE_UPDATE", "user_profile", userId);
  res.json({ user: loadUserProfile(userId) });
});
app.delete("/api/account/data", requireAuth, (req, res) => {
  const userId = req.auth.userId;
  if (req.auth.isDemo) {
    res.status(400).json({ error: "Demo sandbox cannot be permanently deleted. Create a personal account to manage private data." });
    return;
  }
  db.prepare("DELETE FROM datasets WHERE owner_user_id = ?").run(userId);
  db.prepare("DELETE FROM analysis_results WHERE owner_user_id = ?").run(userId);
  db.prepare("DELETE FROM reports WHERE owner_user_id = ?").run(userId);
  logAudit(userId, "DATA_PURGE", "user", userId, "User cleared all uploaded datasets, analyses, and reports");
  res.json({ ok: true });
});
app.get("/api/projects", requireAuth, (req, res) => {
  const userId = req.auth.userId;
  const rows = db.prepare(`
      SELECT
        p.id,
        p.workspace_id as workspaceId,
        p.name,
        p.description,
        p.industry,
        p.created_at as createdAt,
        p.updated_at as updatedAt,
        (SELECT COUNT(*) FROM datasets d WHERE d.project_id = p.id AND d.owner_user_id = p.owner_user_id) as datasetCount,
        (SELECT COUNT(*) FROM analysis_results a WHERE a.project_id = p.id AND a.owner_user_id = p.owner_user_id) as analysisCount
      FROM projects p
      WHERE p.owner_user_id = ?
      ORDER BY p.updated_at DESC
    `).all(userId);
  res.json({ projects: rows });
});
app.post("/api/projects", requireAuth, (req, res) => {
  const parsed = projectCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid project data" });
    return;
  }
  const userId = req.auth.userId;
  const ws = db.prepare("SELECT id FROM workspaces WHERE owner_user_id = ? LIMIT 1").get(userId);
  if (!ws) {
    res.status(400).json({ error: "Workspace missing" });
    return;
  }
  const id = crypto2.randomUUID();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  db.prepare(
    "INSERT INTO projects (id, workspace_id, owner_user_id, name, description, industry, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(id, ws.id, userId, parsed.data.name.trim(), parsed.data.description.trim(), parsed.data.industry.trim(), now, now);
  logAudit(userId, "PROJECT_CREATE", "project", id, parsed.data.name);
  res.status(201).json({
    project: {
      id,
      workspaceId: ws.id,
      name: parsed.data.name.trim(),
      description: parsed.data.description.trim(),
      industry: parsed.data.industry.trim(),
      datasetCount: 0,
      analysisCount: 0,
      createdAt: now,
      updatedAt: now
    }
  });
});
app.delete("/api/projects/:id", requireAuth, (req, res) => {
  const userId = req.auth.userId;
  const projId = req.params.id;
  const existing = db.prepare("SELECT id FROM projects WHERE id = ? AND owner_user_id = ?").get(projId, userId);
  if (!existing) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  db.prepare("DELETE FROM projects WHERE id = ? AND owner_user_id = ?").run(projId, userId);
  logAudit(userId, "PROJECT_DELETE", "project", projId);
  res.json({ ok: true });
});
app.get("/api/datasets", requireAuth, (req, res) => {
  const userId = req.auth.userId;
  const projectId = typeof req.query.projectId === "string" ? req.query.projectId : null;
  const stmt = projectId ? db.prepare(`
        SELECT id, project_id as projectId, name, domain, source_type as sourceType, source_name as sourceName,
               source_url as sourceUrl, license, description, date_range_start as dateRangeStart,
               date_range_end as dateRangeEnd, row_count as rowCount, column_count as columnCount,
               columns_json as columnsJson, column_mapping_json as columnMappingJson, is_original as isOriginal,
               parent_dataset_id as parentDatasetId, quality_score as qualityScore, created_at as createdAt
        FROM datasets WHERE owner_user_id = ? AND project_id = ? ORDER BY created_at DESC
      `) : db.prepare(`
        SELECT id, project_id as projectId, name, domain, source_type as sourceType, source_name as sourceName,
               source_url as sourceUrl, license, description, date_range_start as dateRangeStart,
               date_range_end as dateRangeEnd, row_count as rowCount, column_count as columnCount,
               columns_json as columnsJson, column_mapping_json as columnMappingJson, is_original as isOriginal,
               parent_dataset_id as parentDatasetId, quality_score as qualityScore, created_at as createdAt
        FROM datasets WHERE owner_user_id = ? ORDER BY created_at DESC
      `);
  const rows = projectId ? stmt.all(userId, projectId) : stmt.all(userId);
  const datasets = rows.map((r) => ({
    ...r,
    columns: JSON.parse(r.columnsJson),
    columnMapping: r.columnMappingJson ? JSON.parse(r.columnMappingJson) : void 0,
    isOriginal: Boolean(r.isOriginal)
  }));
  res.json({ datasets });
});
app.get("/api/datasets/:id", requireAuth, (req, res) => {
  const userId = req.auth.userId;
  const row = db.prepare(`
      SELECT id, project_id as projectId, name, domain, source_type as sourceType, source_name as sourceName,
             source_url as sourceUrl, license, description, date_range_start as dateRangeStart,
             date_range_end as dateRangeEnd, row_count as rowCount, column_count as columnCount,
             columns_json as columnsJson, column_mapping_json as columnMappingJson, rows_json as rowsJson,
             is_original as isOriginal, parent_dataset_id as parentDatasetId, quality_score as qualityScore, created_at as createdAt
      FROM datasets WHERE id = ? AND owner_user_id = ?
    `).get(req.params.id, userId);
  if (!row) {
    res.status(404).json({ error: "Dataset not found" });
    return;
  }
  res.json({
    dataset: {
      ...row,
      columns: JSON.parse(row.columnsJson),
      columnMapping: row.columnMappingJson ? JSON.parse(row.columnMappingJson) : void 0,
      rows: JSON.parse(row.rowsJson),
      isOriginal: Boolean(row.isOriginal)
    }
  });
});
app.patch("/api/datasets/:id/mapping", requireAuth, (req, res) => {
  const schema = z.object({
    columnMapping: z.record(z.string(), z.string()),
    domain: z.enum(["sales", "inventory", "supply_chain", "customer", "hr", "operations", "general", "unified"]).optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid column mapping payload" });
    return;
  }
  const userId = req.auth.userId;
  const existing = db.prepare("SELECT id FROM datasets WHERE id = ? AND owner_user_id = ?").get(req.params.id, userId);
  if (!existing) {
    res.status(404).json({ error: "Dataset not found" });
    return;
  }
  if (parsed.data.domain) {
    db.prepare("UPDATE datasets SET column_mapping_json = ?, domain = ? WHERE id = ? AND owner_user_id = ?").run(
      JSON.stringify(parsed.data.columnMapping),
      parsed.data.domain,
      req.params.id,
      userId
    );
  } else {
    db.prepare("UPDATE datasets SET column_mapping_json = ? WHERE id = ? AND owner_user_id = ?").run(
      JSON.stringify(parsed.data.columnMapping),
      req.params.id,
      userId
    );
  }
  logAudit(userId, "DATASET_MAPPING_UPDATE", "dataset", req.params.id);
  res.json({ ok: true, columnMapping: parsed.data.columnMapping });
});
app.post("/api/datasets", requireAuth, (req, res) => {
  const parsed = datasetUploadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid dataset payload" });
    return;
  }
  const userId = req.auth.userId;
  const proj = db.prepare("SELECT id, company_id as companyId FROM projects WHERE id = ? AND owner_user_id = ?").get(parsed.data.projectId, userId);
  if (!proj) {
    res.status(404).json({ error: "Project not found or access denied" });
    return;
  }
  const id = crypto2.randomUUID();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const d = parsed.data;
  db.prepare(`
    INSERT INTO datasets (
      id, project_id, owner_user_id, company_id, name, domain, source_type, source_name, source_url,
      license, description, date_range_start, date_range_end, row_count, column_count,
      columns_json, column_mapping_json, is_original, parent_dataset_id, quality_score, rows_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    d.projectId,
    userId,
    proj.companyId || null,
    d.name,
    d.domain,
    d.sourceType,
    d.sourceName,
    d.sourceUrl || null,
    d.license || null,
    d.description || "",
    d.dateRangeStart || null,
    d.dateRangeEnd || null,
    d.rows.length,
    d.columns.length,
    JSON.stringify(d.columns),
    d.columnMapping ? JSON.stringify(d.columnMapping) : null,
    d.isOriginal ? 1 : 0,
    d.parentDatasetId || null,
    d.qualityScore,
    JSON.stringify(d.rows),
    now
  );
  const colInsert = db.prepare(
    "INSERT INTO dataset_columns (id, dataset_id, column_name, detected_type, missing_count, unique_count) VALUES (?, ?, ?, ?, ?, ?)"
  );
  for (const col of d.columns) {
    let missing = 0;
    const uniq = /* @__PURE__ */ new Set();
    let numCount = 0;
    for (const r of d.rows) {
      const v = r[col];
      if (v === null || v === void 0 || String(v).trim() === "") missing++;
      else {
        const s = String(v).trim();
        uniq.add(s);
        const normNum = s.replace(/INR|USD|EUR|GBP|Rs\.?/gi, "").replace(/[₹$€£,\s%]/g, "").replace(/^\((.+)\)$/, "-$1");
        if (normNum !== "" && Number.isFinite(Number(normNum))) numCount++;
      }
    }
    const detectedType = d.rows.length - missing > 0 && numCount / (d.rows.length - missing) > 0.75 ? "number" : "string";
    colInsert.run(crypto2.randomUUID(), id, col, detectedType, missing, uniq.size);
  }
  if (d.originalFilename) {
    db.prepare(
      "INSERT INTO uploaded_files (id, dataset_id, owner_user_id, original_filename, mime_type, size_bytes, uploaded_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).run(crypto2.randomUUID(), id, userId, d.originalFilename, d.mimeType || "text/csv", d.sizeBytes || 0, now);
  }
  db.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").run(now, d.projectId);
  logAudit(userId, "DATASET_CREATE", "dataset", id, `${d.name} (${d.rows.length} rows)`);
  res.status(201).json({
    dataset: {
      id,
      projectId: d.projectId,
      name: d.name,
      domain: d.domain,
      sourceType: d.sourceType,
      sourceName: d.sourceName,
      sourceUrl: d.sourceUrl || void 0,
      license: d.license,
      description: d.description,
      dateRangeStart: d.dateRangeStart,
      dateRangeEnd: d.dateRangeEnd,
      rowCount: d.rows.length,
      columnCount: d.columns.length,
      columns: d.columns,
      isOriginal: d.isOriginal,
      parentDatasetId: d.parentDatasetId,
      qualityScore: d.qualityScore,
      createdAt: now
    }
  });
});
app.delete("/api/datasets/:id", requireAuth, (req, res) => {
  const userId = req.auth.userId;
  const existing = db.prepare("SELECT id FROM datasets WHERE id = ? AND owner_user_id = ?").get(req.params.id, userId);
  if (!existing) {
    res.status(404).json({ error: "Dataset not found" });
    return;
  }
  db.prepare("DELETE FROM datasets WHERE id = ? AND owner_user_id = ?").run(req.params.id, userId);
  logAudit(userId, "DATASET_DELETE", "dataset", req.params.id);
  res.json({ ok: true });
});
app.get("/api/analyses", requireAuth, (req, res) => {
  const userId = req.auth.userId;
  const rows = db.prepare(`
      SELECT id, project_id as projectId, dataset_id as datasetId, dataset_name as datasetName,
             domain, question, summary, sufficient_data as sufficientData, created_at as createdAt
      FROM analysis_results WHERE owner_user_id = ? ORDER BY created_at DESC LIMIT 50
    `).all(userId);
  res.json({ analyses: rows.map((r) => ({ ...r, sufficientData: Boolean(r.sufficientData) })) });
});
app.post("/api/analyses", requireAuth, (req, res) => {
  const parsed = analysisSaveSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid analysis payload" });
    return;
  }
  const userId = req.auth.userId;
  const d = parsed.data;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const sessionId = crypto2.randomUUID();
  const resultId = crypto2.randomUUID();
  db.prepare(
    "INSERT INTO analysis_sessions (id, project_id, owner_user_id, dataset_id, domain, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(sessionId, d.projectId, userId, d.datasetId, d.domain, now);
  db.prepare(
    "INSERT INTO business_problems (id, session_id, question, detected_domain, sufficient_data, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(crypto2.randomUUID(), sessionId, d.question, d.domain, d.sufficientData ? 1 : 0, now);
  db.prepare(
    "INSERT INTO analysis_results (id, session_id, owner_user_id, project_id, dataset_id, dataset_name, domain, question, summary, sufficient_data, result_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(
    resultId,
    sessionId,
    userId,
    d.projectId,
    d.datasetId,
    d.datasetName,
    d.domain,
    d.question,
    d.summary,
    d.sufficientData ? 1 : 0,
    JSON.stringify(d.result),
    now
  );
  const recInsert = db.prepare(`
    INSERT INTO recommendations (id, analysis_result_id, problem, evidence, kpi, action, priority, expected_direction, dependencies, risks, limitations)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const r of d.recommendations) {
    recInsert.run(
      crypto2.randomUUID(),
      resultId,
      r.problem,
      r.evidence,
      r.kpi,
      r.action,
      r.priority,
      r.expectedDirection,
      r.dependencies,
      r.risks,
      r.limitations
    );
  }
  logAudit(userId, "ANALYSIS_SAVED", "analysis_result", resultId, d.question);
  res.status(201).json({ id: resultId, createdAt: now });
});
app.get("/api/reports", requireAuth, (req, res) => {
  const userId = req.auth.userId;
  const rows = db.prepare(`
      SELECT id, project_id as projectId, dataset_id as datasetId, dataset_name as datasetName,
             title, format, sections_included as sectionsIncluded, created_at as createdAt
      FROM reports WHERE owner_user_id = ? ORDER BY created_at DESC LIMIT 50
    `).all(userId);
  res.json({ reports: rows });
});
app.post("/api/reports", requireAuth, (req, res) => {
  const parsed = reportSaveSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid report record" });
    return;
  }
  const userId = req.auth.userId;
  const d = parsed.data;
  const id = crypto2.randomUUID();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  db.prepare(
    "INSERT INTO reports (id, project_id, owner_user_id, dataset_id, dataset_name, title, format, sections_included, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(id, d.projectId, userId, d.datasetId, d.datasetName, d.title, d.format, d.sectionsIncluded, now);
  logAudit(userId, "REPORT_GENERATED", "report", id, `${d.title} (${d.format})`);
  res.status(201).json({ report: { id, ...d, createdAt: now } });
});
app.post("/api/export/excel", requireAuth, async (req, res) => {
  try {
    const body = req.body;
    const wb = new ExcelJS.Workbook();
    wb.creator = "InsightForge Business Intelligence";
    wb.created = /* @__PURE__ */ new Date();
    const headerFill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
    const subHeaderFill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D4ED8" } };
    const headerFont = { bold: true, color: { argb: "FFFFFFFF" }, size: 10, name: "Calibri" };
    const zebraFill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
    const styleTableSheet = (ws, rows, maxRows = 500) => {
      if (!rows || rows.length === 0) {
        ws.addRow(["No data records available for this domain in the selected dataset."]);
        return;
      }
      const cols = Object.keys(rows[0]);
      ws.columns = cols.map((c) => ({ header: c, key: c, width: Math.min(28, Math.max(14, c.length + 4)) }));
      const hdr = ws.getRow(1);
      hdr.eachCell((cell) => {
        cell.fill = headerFill;
        cell.font = headerFont;
        cell.alignment = { vertical: "middle", horizontal: "left" };
      });
      hdr.height = 24;
      rows.slice(0, maxRows).forEach((r, idx) => {
        const added = ws.addRow(r);
        if (idx % 2 === 1) {
          added.eachCell((cell) => {
            cell.fill = zebraFill;
          });
        }
      });
      ws.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: 1, column: cols.length }
      };
      ws.views = [{ state: "frozen", ySplit: 1 }];
    };
    const exec = wb.addWorksheet("Executive Summary");
    exec.columns = [{ width: 32 }, { width: 38 }, { width: 42 }];
    const titleRow = exec.addRow(["InsightForge \u2014 Executive Business Intelligence Report"]);
    titleRow.font = { bold: true, size: 16, color: { argb: "FF0F172A" } };
    exec.addRow(["Report Title", body.title || "Business Performance Report"]);
    exec.addRow(["Dataset", body.datasetName || "Active Dataset"]);
    exec.addRow(["Data Classification", body.sourceType || "Synthetic Demonstration"]);
    exec.addRow(["Reporting Period", body.reportingPeriod || "All Available Records"]);
    exec.addRow(["Generated At", (/* @__PURE__ */ new Date()).toISOString()]);
    exec.addRow([]);
    const kpiTitle = exec.addRow(["Key Performance Indicator", "Calculated Value", "Formula / Basis"]);
    kpiTitle.eachCell((c) => {
      c.fill = subHeaderFill;
      c.font = headerFont;
    });
    for (const k of body.kpis || []) {
      exec.addRow([k.label, k.value, k.formulaNote]);
    }
    exec.addRow([]);
    exec.addRow(["Workbook Integrity Note", 'Original data is preserved on the "Original Data" worksheet. Calculated values originate strictly from the selected dataset rows.']);
    styleTableSheet(wb.addWorksheet("Original Data"), body.originalRows || []);
    styleTableSheet(wb.addWorksheet("Cleaned Data"), body.cleanedRows || body.originalRows || []);
    const kpiWs = wb.addWorksheet("KPI Calculations");
    kpiWs.columns = [
      { header: "Metric", key: "metric", width: 30 },
      { header: "Excel Formula Output", key: "value", width: 22 },
      { header: "Formula Reference", key: "ref", width: 42 }
    ];
    kpiWs.getRow(1).eachCell((c) => {
      c.fill = headerFill;
      c.font = headerFont;
    });
    const origRows = body.originalRows || [];
    const origCols = origRows[0] ? Object.keys(origRows[0]) : [];
    const colLetter = (idx) => {
      let n = idx + 1;
      let s = "";
      while (n > 0) {
        const mod = (n - 1) % 26;
        s = String.fromCharCode(65 + mod) + s;
        n = Math.floor((n - mod) / 26);
      }
      return s;
    };
    const lastRow = Math.min(origRows.length, 500) + 1;
    kpiWs.addRow(["Total Record Count (Rows)", { formula: `COUNTA('Original Data'!A2:A${Math.max(2, lastRow)})` }, "COUNTA on primary column"]);
    origCols.forEach((colName, idx) => {
      const sampleVal = origRows[0]?.[colName];
      if (typeof sampleVal === "number") {
        const L = colLetter(idx);
        kpiWs.addRow([
          `SUM of ${colName}`,
          { formula: `SUM('Original Data'!${L}2:${L}${Math.max(2, lastRow)})` },
          `Dynamic SUM formula referencing Original Data!${L}`
        ]);
        kpiWs.addRow([
          `AVERAGE of ${colName}`,
          { formula: `IFERROR(AVERAGE('Original Data'!${L}2:${L}${Math.max(2, lastRow)}),0)` },
          `Dynamic AVERAGE formula referencing Original Data!${L}`
        ]);
      }
    });
    styleTableSheet(wb.addWorksheet("Sales Analysis"), body.salesSummary || []);
    styleTableSheet(wb.addWorksheet("Inventory Analysis"), body.inventorySummary || []);
    styleTableSheet(wb.addWorksheet("Customer Analysis"), body.customerSummary || []);
    styleTableSheet(wb.addWorksheet("Operations Analysis"), body.operationsSummary || []);
    const recWs = wb.addWorksheet("Recommendations");
    styleTableSheet(
      recWs,
      (body.recommendations || []).map((r) => ({
        Priority: r.priority,
        "Identified Problem": r.problem,
        Evidence: r.evidence,
        "Target KPI": r.kpi,
        "Recommended Action": r.action,
        "Expected Direction": r.expectedDirection,
        Risks: r.risks
      }))
    );
    if ((body.recommendations || []).length > 0) {
      recWs.addConditionalFormatting({
        ref: `A2:A${body.recommendations.length + 1}`,
        rules: [
          {
            type: "containsText",
            operator: "containsText",
            text: "High",
            priority: 1,
            style: { font: { bold: true, color: { argb: "FFDC2626" } }, fill: { type: "pattern", pattern: "solid", bgColor: { argb: "FFFEE2E2" } } }
          }
        ]
      });
    }
    styleTableSheet(
      wb.addWorksheet("Data Sources"),
      (body.sources || []).map((s) => ({
        "Source Name": s.name,
        Classification: s.type,
        "URL / Reference": s.url,
        License: s.license,
        Notes: s.notes
      }))
    );
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", 'attachment; filename="InsightForge_Business_Report.xlsx"');
    const buffer = await wb.xlsx.writeBuffer();
    res.send(Buffer.from(buffer));
  } catch (err) {
    console.error("Excel export failed:", err);
    res.status(500).json({ error: "Unable to generate Excel workbook." });
  }
});
app.post("/api/solve-narrative", requireAuth, async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(503).json({
      error: "External AI narrative enhancement is not configured on this server (GEMINI_API_KEY not set). Core deterministic analytics remain fully available."
    });
    return;
  }
  const schema = z.object({
    question: z.string().min(3).max(500),
    domainLabel: z.string(),
    kpis: z.array(z.object({ label: z.string(), value: z.string() })),
    findings: z.array(z.string()),
    consentGranted: z.literal(true)
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Explicit user consent and valid summary metrics are required." });
    return;
  }
  try {
    const ai = new GoogleGenAI({ apiKey });
    const prompt = [
      "You are a senior business operations analyst summarizing ONLY the verified aggregate findings below.",
      "Do NOT invent numbers, savings, or causation beyond what is stated. Keep the brief concise (2 short paragraphs, plain management prose).",
      `Business Question: ${parsed.data.question}`,
      `Domain: ${parsed.data.domainLabel}`,
      `Verified KPIs: ${parsed.data.kpis.map((k) => `${k.label}: ${k.value}`).join(" | ")}`,
      `Calculated Findings: ${parsed.data.findings.join(" ")}`
    ].join("\n");
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt
    });
    res.json({ narrative: response.text || "Summary unavailable." });
  } catch (err) {
    console.error("Gemini narrative error:", err);
    res.status(502).json({ error: "AI narrative service temporarily unavailable." });
  }
});
app.get("/api/python/status", async (_req, res) => {
  const pythonUrl = (process.env.PYTHON_API_URL || "").trim().replace(/\/+$/, "");
  if (!pythonUrl) {
    res.json({
      available: false,
      configured: false,
      runtime: "typescript-analytics-engine",
      message: "External Python FastAPI service is not configured (PYTHON_API_URL unset). InsightForge is running its verified TypeScript analytics engine. Deploy /backend_python/ to enable live Pandas/NumPy/Scikit-learn execution."
    });
    return;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch(`${pythonUrl}/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!resp.ok) {
      res.json({
        available: false,
        configured: true,
        runtime: "typescript-analytics-engine",
        message: `Python service returned HTTP ${resp.status}. Falling back cleanly to verified TypeScript engine.`
      });
      return;
    }
    const data = await resp.json();
    res.json({
      available: true,
      configured: true,
      runtime: "python-fastapi",
      libraries: data.libraries || ["fastapi", "pandas", "numpy", "scikit-learn"],
      message: "Connected to live Python FastAPI analytics backend."
    });
  } catch {
    res.json({
      available: false,
      configured: true,
      runtime: "typescript-analytics-engine",
      message: "Configured Python FastAPI endpoint is currently unreachable. Running verified TypeScript analytics engine."
    });
  }
});
app.post("/api/python/analyze", requireAuth, async (req, res) => {
  const pythonUrl = (process.env.PYTHON_API_URL || "").trim().replace(/\/+$/, "");
  if (!pythonUrl) {
    res.status(503).json({
      error: "Python FastAPI backend is not configured (PYTHON_API_URL unset). Use client TypeScript analytics or deploy /backend_python/.",
      available: false
    });
    return;
  }
  try {
    const resp = await fetch(`${pythonUrl}/analyze-rows`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rows: req.body?.rows || [] })
    });
    const data = await resp.json();
    res.status(resp.status).json(data);
  } catch {
    res.status(502).json({ error: "Unable to reach external Python FastAPI service." });
  }
});
app.get("/api/audit-logs", requireAuth, (req, res) => {
  const rows = db.prepare(
    "SELECT id, action, entity_type as entityType, entity_id as entityId, details, created_at as createdAt FROM audit_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 30"
  ).all(req.auth.userId);
  res.json({ logs: rows });
});
app.use((err, _req, res, _next) => {
  console.error("Unhandled server error:", err.message);
  res.status(500).json({ error: "Internal server error" });
});
async function startServer() {
  const PORT = Number(process.env.PORT) || 3e3;
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path2.resolve(process.cwd(), "dist");
    if (fs2.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (req, res) => {
        if (req.path.startsWith("/api/")) {
          res.status(404).json({ error: "API endpoint not found" });
          return;
        }
        res.sendFile(path2.join(distDir, "index.html"));
      });
    }
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`InsightForge server listening on http://localhost:${PORT}`);
  });
}
startServer();
