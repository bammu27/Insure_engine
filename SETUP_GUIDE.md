# AssureAI Insurance Engine — Complete Setup Guide

> **One-command summary:** Clone → install Python + Node.js + Ollama → seed database → start 3 terminals → open browser.

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Prerequisites](#2-prerequisites)
3. [Step 1 — Clone the Repository](#step-1--clone-the-repository)
4. [Step 2 — Backend Setup (Python / FastAPI)](#step-2--backend-setup-python--fastapi)
5. [Step 3 — Database Setup (SQLite + Alembic Migrations)](#step-3--database-setup-sqlite--alembic-migrations)
6. [Step 4 — Ingest Policy Documents into RAG](#step-4--ingest-policy-documents-into-rag)
7. [Step 5 — Seed Demo User Data](#step-5--seed-demo-user-data)
8. [Step 6 — Install & Run Ollama (Local LLM)](#step-6--install--run-ollama-local-llm)
9. [Step 7 — Start the Backend Server](#step-7--start-the-backend-server)
10. [Step 8 — Frontend Setup (React + Vite)](#step-8--frontend-setup-react--vite)
11. [Step 9 — Open & Verify](#step-9--open--verify)
12. [Environment Variables Reference](#environment-variables-reference)
13. [Project Structure](#project-structure)
14. [Common Issues & Troubleshooting](#common-issues--troubleshooting)
15. [Voice Conversation Mode (Optional Extras)](#voice-conversation-mode-optional-extras)
16. [Running RAG Evaluation](#running-rag-evaluation)
17. [Production Build](#production-build)

---

## 1. Architecture Overview

```
┌────────────────────┐       HTTP/WS        ┌──────────────────────────┐
│   React Frontend   │◄────────────────────►│   FastAPI Backend        │
│   (Vite dev :5173) │                       │   (uvicorn :8000)        │
│                    │                       │                          │
│  - Chat UI         │   /chat/stream (SSE)  │  - Agent Loop (LLM)     │
│  - Policy Hub      │   /auth/*             │  - RAG Retriever (FTS5) │
│  - Voice Overlay   │   /voice/ws (WS)      │  - Tools (policies,     │
│  - Claims          │   /policies/*          │    claims, calculator)  │
└────────────────────┘   /claims/*           │  - Voice STT/TTS        │
                                             └───────────┬──────────────┘
                                                         │ HTTP
                                                         ▼
                                             ┌──────────────────────────┐
                                             │   Ollama (LLM server)    │
                                             │   localhost:11434        │
                                             │   Model: qwen2.5:7b     │
                                             └──────────────────────────┘
                                                         │
                                             ┌──────────────────────────┐
                                             │   SQLite Database        │
                                             │   backend/data/          │
                                             │   insurance.db           │
                                             └──────────────────────────┘
```

**Tech Stack:**
- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS v3 + Framer Motion
- **Backend:** Python 3.10+ + FastAPI + SQLAlchemy 2.0 + Alembic
- **LLM:** Ollama (local) with `qwen2.5:7b-instruct`
- **Embeddings:** fastembed (`BAAI/bge-small-en-v1.5`, downloads automatically)
- **Database:** SQLite with FTS5 full-text search + WAL mode
- **Voice:** SpeechRecognition (Google Web API) + Windows SAPI TTS

---

## 2. Prerequisites

Install these **before** you begin:

| Tool | Version | Download Link | Verify Command |
|------|---------|---------------|----------------|
| **Git** | Any recent | https://git-scm.com/downloads | `git --version` |
| **Python** | 3.10 or higher | https://python.org/downloads | `python --version` |
| **Node.js** | 18 or higher | https://nodejs.org (LTS) | `node --version` |
| **npm** | Comes with Node.js | (bundled) | `npm --version` |
| **Ollama** | Latest | https://ollama.ai/download | `ollama --version` |

### Platform-specific notes

- **Windows:** Check "Add Python to PATH" during Python install. Use PowerShell or Git Bash.
- **macOS:** Use `brew install python node ollama` or the official installers.
- **Linux (Ubuntu/Debian):**
  ```bash
  sudo apt update && sudo apt install python3 python3-venv python3-pip nodejs npm
  curl -fsSL https://ollama.ai/install.sh | sh
  ```

---

## Step 1 — Clone the Repository

```bash
git clone https://github.com/YOUR_USERNAME/Insurace_Engine.git
cd Insurace_Engine
```

Your folder should now look like:
```
Insurace_Engine/
├── backend/
├── frontend/
├── docs/
│   └── policy_docs/     ← 16 policy markdown files
├── spec.md
└── SETUP_GUIDE.md       ← this file
```

---

## Step 2 — Backend Setup (Python / FastAPI)

### 2a. Create a virtual environment

```bash
cd backend
```

**Windows (PowerShell):**
```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
```

**Windows (Command Prompt):**
```cmd
python -m venv .venv
.venv\Scripts\activate.bat
```

**macOS / Linux:**
```bash
python3 -m venv .venv
source .venv/bin/activate
```

> ✅ You should see `(.venv)` in your terminal prompt now.

### 2b. Install Python dependencies

```bash
pip install --upgrade pip
pip install -r requirements.txt
```

This installs: FastAPI, uvicorn, SQLAlchemy, Alembic, httpx, fastembed, SpeechRecognition, etc.

> **If `pip install` is slow on fastembed:** This is normal — it downloads the ONNX runtime (~150MB). Be patient.

### 2c. Install extra voice dependencies (optional, for Voice Mode)

```bash
pip install SpeechRecognition av pyttsx3
```

- `SpeechRecognition` — speech-to-text via Google Web API
- `av` — decode WebM/Opus audio from the browser
- `pyttsx3` — offline TTS fallback (Windows SAPI is used by default on Windows)

### 2d. Create the `.env` file

Create a file named `.env` inside the `backend/` folder:

```bash
# backend/.env
ADMIN_EMAIL=admin@assureai.com
ADMIN_PASSWORD=admin123
```

> **Note:** `JWT_SECRET_KEY`, `OLLAMA_BASE_URL`, `OLLAMA_MODEL` etc. have sensible defaults in `app/core/config.py`. You only need the `.env` for overrides. See the [Environment Variables Reference](#environment-variables-reference) below for the full list.

---

## Step 3 — Database Setup (SQLite + Alembic Migrations)

The database is **SQLite** — no separate database server needed. It's stored at `backend/data/insurance.db`.

```bash
# Make sure you're in the backend/ directory with the venv activated

# Run all migrations to create the database schema
alembic upgrade head
```

Expected output:
```
INFO  [alembic.runtime.migration] Running upgrade  -> 0001, initial
INFO  [alembic.runtime.migration] Running upgrade 0001 -> 0002, add_user_details
INFO  [alembic.runtime.migration] Running upgrade 0002 -> 0003, add_rag_and_chat_tables
```

This creates `backend/data/insurance.db` with all tables (users, policies, claims, products, rag_chunks, etc.).

---

## Step 4 — Ingest Policy Documents into RAG

This step reads all 16 policy markdown files from `docs/policy_docs/`, chunks them, generates BGE embeddings, and stores them in SQLite + FTS5.

```bash
# Still in backend/ with venv activated
python scripts/ingest_docs.py
```

Expected output:
```
Found 16 policy documents in .../docs/policy_docs
Clearing existing chunks and FTS index...
Parsed 245 chunks across 16 documents.
Generating embeddings with BGE small...
  Embedded 32/245 chunks...
  Embedded 64/245 chunks...
  ...
  Embedded 245/245 chunks...
Saving chunks and FTS5 indices into SQLite...
Successfully ingested 245 chunks and synced 16 products.
```

> **First run is slower** because fastembed downloads the `BAAI/bge-small-en-v1.5` ONNX model (~130MB). Subsequent runs are instant.

---

## Step 5 — Seed Demo User Data

This creates a demo user with sample policies and claims so you can test immediately:

```bash
python scripts/seed_demo_data.py
```

Expected output:
```
Created demo user alexander.stone@example.com (id=9)
Added 3 policies for alexander.stone@example.com
Added 3 claims for alexander.stone@example.com
Demo seed complete!
```

**Demo login credentials:**
| Field | Value |
|-------|-------|
| Email | `alexander.stone@example.com` |
| Password | `password123` |

---

## Step 6 — Install & Run Ollama (Local LLM)

### 6a. Install Ollama

- **Windows/Mac:** Download from https://ollama.ai/download and run the installer.
- **Linux:** `curl -fsSL https://ollama.ai/install.sh | sh`

### 6b. Pull the model

```bash
ollama pull qwen2.5:7b-instruct
```

This downloads ~4.7GB. Wait for it to finish.

### 6c. Verify Ollama is running

Ollama auto-starts as a background service after installation. Verify:

```bash
# Check if Ollama is reachable
curl http://localhost:11434/api/tags
```

**Windows PowerShell alternative:**
```powershell
Invoke-RestMethod http://localhost:11434/api/tags | ConvertTo-Json
```

You should see JSON listing `qwen2.5:7b-instruct` in the models array.

**If Ollama is not running:**
```bash
ollama serve
```
Leave this terminal open.

> **GPU Note:** Ollama automatically uses your GPU (NVIDIA/AMD/Apple Silicon) if available. With a 7B model, 8GB+ VRAM is recommended. CPU-only works but is slower (~30s per response vs ~3s with GPU).

---

## Step 7 — Start the Backend Server

Open a **new terminal** (keep Ollama running):

```bash
cd backend

# Activate venv
# Windows:
.venv\Scripts\Activate.ps1
# Mac/Linux:
source .venv/bin/activate

# Start FastAPI
uvicorn app.main:app --reload --port 8000
```

Expected output:
```
INFO:     Uvicorn running on http://0.0.0.0:8000 (Press CTRL+C to quit)
INFO:     Started reloader process
```

### Quick health check

Open a browser or run:
```bash
curl http://localhost:8000/docs
```
You should see the FastAPI Swagger UI with all API routes.

---

## Step 8 — Frontend Setup (React + Vite)

Open a **third terminal**:

```bash
cd frontend
npm install
```

This installs React 19, Vite, Tailwind CSS, Framer Motion, Lucide Icons, etc.

Then start the dev server:

```bash
npm run dev
```

Expected output:
```
  VITE v8.3.6  ready in 1200 ms

  ➜  Local:   http://localhost:5173/
  ➜  Network: http://192.168.x.x:5173/
```

> **API Proxy:** Vite is configured to proxy `/chat`, `/auth`, `/users`, `/policies`, `/claims`, `/products` to `http://localhost:8000` automatically. No manual CORS config needed during development.

---

## Step 9 — Open & Verify

1. Open **http://localhost:5173** in your browser (Chrome recommended)
2. Click **"Sign In"** on the auth modal
3. Enter:
   - Email: `alexander.stone@example.com`
   - Password: `password123`
4. You should see the AssureAI chat interface
5. Try asking: **"What policies do I have?"**
6. The AI should respond with Alexander Stone's 3 policies (Term Life, Health, Car)

### Verification checklist

| Feature | How to test | Expected |
|---------|------------|----------|
| Chat | Ask "What are my policies?" | Lists 3 policies with details |
| RAG | Ask "What does my health policy cover?" | Detailed coverage from policy docs |
| Claims | Ask "Show my claims" | Shows 3 claims with status |
| Voice | Click the microphone icon in the header | Opens voice overlay, listens for speech |
| Policy Hub | Click "Portfolio & Claims" tab in header | Shows policy cards and claim timeline |

---

## Environment Variables Reference

All environment variables are **optional** — sensible defaults exist in `backend/app/core/config.py`.

Create/edit `backend/.env` to override:

```ini
# Admin seed credentials
ADMIN_EMAIL=admin@assureai.com
ADMIN_PASSWORD=admin123

# JWT Authentication
JWT_SECRET_KEY=change-me-secret-very-secure-key-1234567890
JWT_ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=30
REFRESH_TOKEN_EXPIRE_DAYS=7

# Ollama LLM
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=qwen2.5:7b-instruct
OLLAMA_TIMEOUT=120

# Server
HOST=0.0.0.0
PORT=8000
```

Frontend environment variables (optional, in `frontend/.env`):
```ini
VITE_API_URL=http://localhost:8000
```

---

## Project Structure

```
Insurace_Engine/
│
├── backend/                        # Python FastAPI backend
│   ├── app/
│   │   ├── agent/                  # AI agent logic
│   │   │   ├── llm.py              # Ollama LLM client + intent routing
│   │   │   ├── loop.py             # Agent conversation loop
│   │   │   ├── memory.py           # Chat memory management
│   │   │   └── tools/              # Agent tools (policies, claims, search)
│   │   ├── api/routers/            # FastAPI route handlers
│   │   │   ├── auth.py             # Login, register, JWT
│   │   │   ├── chat.py             # Chat endpoint (SSE streaming)
│   │   │   ├── voice.py            # WebSocket voice endpoint
│   │   │   ├── policies.py         # Policy CRUD
│   │   │   ├── claims.py           # Claims CRUD
│   │   │   └── ...                 # users, products, payments, etc.
│   │   ├── core/
│   │   │   ├── config.py           # Pydantic Settings (reads .env)
│   │   │   ├── deps.py             # FastAPI dependencies
│   │   │   └── security.py         # Password hashing, JWT tokens
│   │   ├── db/
│   │   │   ├── session.py          # SQLAlchemy engine + session
│   │   │   └── models/             # ORM models (User, Policy, Claim, etc.)
│   │   ├── rag/
│   │   │   ├── chunker.py          # Document chunking logic
│   │   │   ├── embedder.py         # BGE embedding (fastembed)
│   │   │   ├── retriever.py        # Hybrid search (semantic + FTS5)
│   │   │   └── store.py            # Chunk storage in SQLite
│   │   ├── rules/
│   │   │   └── calculator.py       # Premium calculator
│   │   ├── scheduler/
│   │   │   └── jobs.py             # APScheduler background jobs
│   │   └── voice/
│   │       ├── recognizer.py       # STT (SpeechRecognition + VAD)
│   │       ├── tts.py              # TTS (Windows SAPI / pyttsx3)
│   │       └── ticket.py           # Voice session management
│   │
│   ├── alembic/                    # Database migrations
│   │   └── versions/               # Migration scripts
│   ├── data/                       # SQLite database (auto-created)
│   ├── scripts/
│   │   ├── ingest_docs.py          # Ingest policy docs → RAG
│   │   ├── seed_demo_data.py       # Create demo user + policies
│   │   ├── evaluate_rag.py         # RAG quality evaluation
│   │   └── create_admin.py         # Create admin user
│   ├── tests/                      # pytest test suite
│   ├── .env                        # Environment variables (create this)
│   ├── alembic.ini                 # Alembic configuration
│   ├── pyproject.toml              # Python project metadata
│   └── requirements.txt            # pip dependencies
│
├── frontend/                       # React + Vite frontend
│   ├── src/
│   │   ├── components/
│   │   │   ├── ChatView.tsx        # Main chat interface
│   │   │   ├── FormattedMessage.tsx # Markdown message renderer
│   │   │   ├── Header.tsx          # Top navigation bar
│   │   │   ├── Sidebar.tsx         # Left sidebar (history)
│   │   │   ├── AuthModal.tsx       # Login/register modal
│   │   │   ├── PolicyHub.tsx       # Policy portfolio view
│   │   │   ├── FileClaimModal.tsx  # File a claim form
│   │   │   ├── VoiceOverlay.tsx    # Voice conversation UI
│   │   │   └── ClaimTimeline.tsx   # Claim status timeline
│   │   ├── services/
│   │   │   └── api.ts              # API client (fetch wrappers)
│   │   ├── types/                  # TypeScript type definitions
│   │   ├── App.tsx                 # Root component
│   │   ├── index.css               # Global styles + Tailwind
│   │   └── main.tsx                # React entry point
│   │
│   ├── public/                     # Static assets
│   ├── index.html                  # HTML entry point
│   ├── tailwind.config.js          # Tailwind configuration
│   ├── vite.config.ts              # Vite config (dev proxy)
│   ├── package.json                # npm dependencies
│   └── tsconfig.json               # TypeScript config
│
├── docs/
│   └── policy_docs/                # 16 insurance policy documents (markdown)
│       ├── anchor-term-life.md
│       ├── clearview-health-individual.md
│       ├── roadwise-private-car.md
│       └── ...
│
└── SETUP_GUIDE.md                  # This file
```

---

## Common Issues & Troubleshooting

### ❌ `alembic upgrade head` fails with "No module named 'app'"

**Cause:** You're not in the `backend/` directory, or the venv is not activated.

**Fix:**
```bash
cd backend
# Activate venv (see Step 2a)
alembic upgrade head
```

---

### ❌ Ollama: "connection refused" or "model not found"

**Cause:** Ollama service isn't running, or the model isn't pulled.

**Fix:**
```bash
# Start Ollama
ollama serve

# In another terminal, pull the model
ollama pull qwen2.5:7b-instruct
```

---

### ❌ Chat returns empty or error responses

**Cause:** Backend can't reach Ollama.

**Fix:** Verify Ollama is on `http://localhost:11434`:
```bash
curl http://localhost:11434/api/tags
```

If Ollama binds to `127.0.0.1` but your backend expects `localhost`, add to `backend/.env`:
```
OLLAMA_BASE_URL=http://127.0.0.1:11434
```

---

### ❌ `npm install` fails on Windows

**Cause:** Missing build tools for native modules.

**Fix:**
```bash
npm install --global windows-build-tools   # (admin PowerShell)
# OR
npm install
# (usually works fine — this project has no native Node dependencies)
```

---

### ❌ Frontend blank page / module export error

**Cause:** Stale Vite cache.

**Fix:**
```bash
cd frontend
rm -rf node_modules/.vite
npm run dev
```

**Windows PowerShell:**
```powershell
Remove-Item -Recurse -Force node_modules\.vite
npm run dev
```

---

### ❌ `fastembed` download is slow or fails

**Cause:** First run downloads the BGE ONNX model (~130MB).

**Fix:** Ensure stable internet. The model caches in `~/.cache/fastembed/`. On subsequent runs it loads instantly.

If network-restricted, the embedder gracefully falls back to a hash-based pseudo-semantic vector (lower quality but functional).

---

### ❌ Voice mode: "No audio" or microphone not working

**Cause:** Browser didn't grant microphone permission, or dependencies missing.

**Fix:**
1. Ensure HTTPS or `localhost` (browsers require secure context for `getUserMedia`)
2. Click "Allow" on the browser microphone permission prompt
3. Install voice dependencies: `pip install SpeechRecognition av`

---

### ❌ Port already in use

**Fix:**
```bash
# Kill process on port 8000 (backend)
# Windows:
netstat -ano | findstr :8000
taskkill /PID <PID> /F

# Mac/Linux:
lsof -i :8000
kill -9 <PID>

# Or just use a different port:
uvicorn app.main:app --reload --port 8001
```

---

## Voice Conversation Mode (Optional Extras)

Voice mode works out of the box on **Windows** (uses SAPI voices). For other platforms:

### macOS/Linux TTS

Install `pyttsx3` (uses espeak on Linux, NSSpeechSynthesizer on macOS):
```bash
pip install pyttsx3

# Linux only — install espeak:
sudo apt install espeak
```

### Browser requirements

- Chrome or Edge (best WebRTC support)
- Must be on `localhost` or HTTPS (microphone access requires secure context)
- Grant microphone permission when prompted

---

## Running RAG Evaluation

To evaluate the quality of the RAG retrieval system:

```bash
cd backend
python scripts/evaluate_rag.py
```

Results are saved to `backend/reports/rag_evaluation_results.json`.

**Metrics:**
- **MRR** (Mean Reciprocal Rank): ~0.83
- **Hit@1**: ~0.75  (correct doc in position 1)
- **Hit@3**: ~0.95  (correct doc in top 3)
- **Avg Semantic Similarity**: ~0.76

---

## Production Build

To create an optimized production build of the frontend:

```bash
cd frontend
npm run build
```

This outputs to `frontend/dist/`. You can serve it with any static file server:

```bash
npm run preview          # Vite preview server on :4173
# OR
npx serve dist           # Simple static server
```

For production, serve `dist/` behind Nginx/Caddy and run the backend with:
```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 4
```

---

## Quick Start Cheatsheet

Open **3 terminals** and run these in order:

```
Terminal 1 (Ollama):     ollama serve
Terminal 2 (Backend):    cd backend && .venv\Scripts\activate && uvicorn app.main:app --reload --port 8000
Terminal 3 (Frontend):   cd frontend && npm run dev
```

Then open **http://localhost:5173** and log in with `alexander.stone@example.com` / `password123`.

---

*Built with ❤️ by AssureAI*
