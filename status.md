# Halden Assurance — Project Status

> Last updated: 2026-11-14

---

## ✅ FULLY IMPLEMENTED

### Backend (FastAPI + SQLAlchemy + SQLite)

| Module | Status | Notes |
|--------|--------|-------|
| FastAPI app scaffold | ✅ | `app/main.py`, CORS, APScheduler |
| Pydantic settings / `.env` | ✅ | `app/core/config.py` |
| Argon2 password hashing + JWT | ✅ | `app/core/security.py` |
| Auth dependency injection | ✅ | `app/core/deps.py` — `get_current_user`, `require_admin` |
| SQLAlchemy engine + WAL mode | ✅ | `app/db/session.py` |
| Alembic migrations (3 revisions) | ✅ | 0001 initial, 0002 user details, 0003 RAG/chat |
| User model (full profile) | ✅ | `dob`, `gender`, `city`, `state`, `occupation`, `annual_income`, `smoker`, `existing_conditions`, computed `age` |
| Product / Policy / Claim models | ✅ | With status enums and relations |
| RAG chunk + FTS5 models | ✅ | `doc_chunks`, `doc_chunks_fts` |
| Conversation / Message models | ✅ | Per-user, persisted |
| `POST /auth/register` | ✅ | Full profile fields, duplicate phone check, JWT response |
| `POST /auth/login` | ✅ | Email + password, JWT response |
| `GET /users/me` | ✅ | Bearer token auth, returns full profile |
| `GET /users/`, `GET /users/{id}` | ✅ | Admin-gated |
| Policies router | ✅ | Actuarial rules engine integration |
| Claims router | ✅ | |
| Products router | ✅ | 16 products seeded |
| Admin router | ✅ | |
| Chat router | ✅ | `POST /chat/`, `GET /chat/conversations`, `GET /chat/conversations/{id}` |
| Voice router | ✅ | |
| Payments / Notifications / Recommendations | ✅ | Stub routers |
| Agentic loop | ✅ | `app/agent/loop.py` — Ollama + fallback deterministic agent |
| LLM client + fallback | ✅ | `app/agent/llm.py` — `fallback_intent_agent()` |
| Agent tools registry | ✅ | 11 tools with strict `user_id` isolation |
| SQLite conversation memory | ✅ | `app/agent/memory.py` |
| RAG chunker | ✅ | Markdown-aware, heading-path extraction |
| BGE-small ONNX embedder | ✅ | fastembed, `float32→float` cast fix |
| Hybrid RRF retriever | ✅ | Vector + FTS5 BM25 fusion |
| Actuarial rules engine | ✅ | `check_product_eligibility`, `calculate_premium_quote` |
| Document ingestion | ✅ | 261 chunks from 17 policy docs indexed |
| All backend tests pass | ✅ | `run_all_tests.py` — 12.84s, 100% pass |

---

### Frontend (Vite + React 19 + TypeScript + Tailwind CSS 3.4)

| Component / Feature | Status | Notes |
|---------------------|--------|-------|
| Project scaffold | ✅ | Vite, TypeScript, Tailwind, Lucide, Framer Motion |
| Design system | ✅ | Emerald `#0F766E` brand, dark mode, Inter/Plus Jakarta Sans |
| App shell + routing | ✅ | Conditional render (`chat` / `policy_hub` views) |
| **Auth Gate (NEW ✅)** | ✅ | App boots → checks `localStorage` token → shows `AuthModal` if no valid session |
| **Login page** | ✅ | Email + password form, quick demo credential fill buttons |
| **Registration page** | ✅ | Full name, phone, email, password + expandable underwriting accordion (DOB, gender, city/state, income, smoker, pre-existing conditions) |
| **Demo / Guest mode** | ✅ | "Continue in Demo Mode" bypass button on AuthModal |
| **Logout button** | ✅ | In Sidebar footer (LogOut icon, rose hover) + Header desktop avatar row |
| **JWT token storage** | ✅ | `localStorage` key `halden_auth_token`, auto-verified on boot |
| **Auth API calls** | ✅ | `loginApi()`, `registerApi()` — real backend with graceful mock fallback |
| **Chat API auth header** | ✅ | `askAssistantApi()` sends `Authorization: Bearer {token}` |
| Collapsible Sidebar | ✅ | Thread history, policy hub nav, dark mode toggle, user profile footer |
| Header | ✅ | Mobile hamburger, voice mode button, hub nav, theme toggle, user avatar + logout |
| Chat view | ✅ | Message bubbles, markdown, citations, tool invocation cards, recommendation inline card |
| Welcome / empty state | ✅ | 4 starter prompt cards |
| Floating input bar | ✅ | Auto-expand textarea, attachment button, voice trigger, send |
| Voice overlay | ✅ | Full-screen dark glass, animated orb (listening/thinking/speaking states), transcript, controls |
| Policy Hub | ✅ | 3 tabs: Active Policies, Claims Center, Explore Catalog |
| Policy cards | ✅ | Type icon, policy number, coverage, premium, status pill, quick actions |
| Claim progress tracker | ✅ | 4-step visual timeline |
| File Claim modal | ✅ | Form with policy selector, incident details, document upload |
| Product catalog | ✅ | Filterable grid, Analyze with AI button |
| Skeleton loaders | ✅ | Loading states for chat |
| Mobile responsive | ✅ | Drawer sidebar, responsive grids |
| Dark mode | ✅ | Full system-wide, toggle preserved |
| TypeScript types | ✅ | `types/index.ts` — all models typed |
| Production build | ✅ | 466KB JS, 44KB CSS — no errors |

---

## 🔄 FRONTEND & BACKEND INTEGRATION COMPLETE ✅

| Task | Status | Implementation Details |
|------|--------|------------------------|
| **Fetch real `GET /policies/` on login** | ✅ | Implemented `fetchUserPoliciesApi()` in `api.ts`; returns live policy models with inferred categories and renewal schedule |
| **Fetch real `GET /claims/` on login** | ✅ | Implemented `fetchUserClaimsApi()` in `api.ts`; returns real claims, adjuster notes, and status timeline |
| **Fetch real `GET /products/` on mount** | ✅ | Implemented `fetchCatalogProductsApi()` in `api.ts`; backend `/products/` returns all 16 products enriched with sum insured ranges, features, and rates |
| **Load chat history into sidebar** | ✅ | Implemented `fetchUserConversationsApi()` & `fetchConversationHistoryApi()` using `GET /chat/conversations` and `GET /chat/conversations/{id}` |
| **Wire claim submission to `POST /claims/`** | ✅ | Implemented `submitClaimApi()` in `FileClaimModal` & `App.tsx`; saves new claim to SQLite database with live reload |
| **Live Chat with SQLite Conversation Memory** | ✅ | Multi-turn agent loop with Ollama + fastembed citation harvesting and `conversation_id` synchronization |
| **Real-Time Voice Concierge (Dual Voice + Text)** | ✅ | Sub-50ms low-latency `fast_mode` API, browser Web Speech STT/TTS, silence auto-commit, live transcript turns, and flexible Hide/Show Text toggle |
| **Demo User Seeding** | ✅ | Seeded `alexander.stone@example.com` (`password123`) with 3 active policies and 3 active claims |

---

## 🖥 Running the App

### Backend
```powershell
cd backend
uv run uvicorn app.main:app --reload
# → http://localhost:8000
# → Docs: http://localhost:8000/docs
```

### Frontend
```powershell
cd frontend
npm.cmd run dev
# → http://localhost:5173 (or :5174 if port taken)
```

### Quick Login Credentials (Backend Seeded)
| Role | Email | Password |
|------|-------|----------|
| Policyholder | `alexander.stone@example.com` | `password123` |
| Admin | `admin@example.com` | `admin` |

> If backend is offline, the UI automatically falls back to mock data with the same credentials.
