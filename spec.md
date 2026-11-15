# Insurance Assistant: Full Spec (Backend + Frontend)

Version: 1.0
Status: target design (see STATUS.md for what is built)

---

## 0. Decisions locked

| Area | Decision | Why |
|---|---|---|
| Backend | FastAPI (Python, managed with uv) | async, typed, auto docs at /docs |
| Database | SQLite + SQLAlchemy 2.0 + Alembic | zero setup, one file, enough for demo scale |
| Auth | JWT: short access token + long refresh token | stateless API, works for web now, phone/WhatsApp later |
| Users | Created only by self-registration; one seeded admin | simple; admin is needed only to change claim status |
| Products | Fixed catalog, seeded from rule files (one per product) | each product has its own rules, so rules live in version-controlled files, not in code branches |
| Claim docs | Record of document name only (no file upload) | removes storage and virus-scan complexity |
| Calculations | Done by code (rules engine), never by the LLM | small models are unreliable at arithmetic and exact rules |
| LLM | Ollama, local 3B to 7B model | private, free, offline |
| LLM jobs | Tool calling, answer writing, fact extraction, recommendation ranking | the LLM decides and explains; code enforces facts |
| Embeddings | HuggingFace `BAAI/bge-small-en-v1.5`, downloaded once to `./models/` | 33M params, runs on CPU, good English retrieval |
| Chat memory | Yes, permanent per user, across sessions | stored in SQLite |
| Reminders | Yes: due premiums and claim updates, in-app (email optional) | scheduler job writes notifications |
| Buying | No payment gateway: create policy + one Paid transaction | demo scope |
| Premium | Calculated from age + sum insured (+ product loadings) | formula defined in each product rule file |
| Language | English only, India (INR) | |
| Frontend | Next.js (App Router, TypeScript) | routing, layouts, and auth guards built in; you already planned Next.js |

---

## 1. Big picture

```
Browser (Next.js)
   |  HTTPS + JWT
   v
FastAPI  ──────────────────────────────────────────────┐
   |                                                    |
   |-- REST routers (auth, products, policies,          |
   |   claims, payments, notifications, admin)          |
   |                                                    |
   |-- /chat (SSE stream) --> Agent loop ---> Ollama    |
   |                           |  (LLM, localhost:11434)|
   |                           |-- tools:               |
   |                               RAG search           |
   |                               DB lookups           |
   |                               rules engine         |
   |                                                    |
   |-- Rules engine (pure Python, YAML rule files)      |
   |-- RAG (bge-small embeddings + SQLite FTS5/vec)     |
   |-- Scheduler (APScheduler: reminders)               |
   v                                                    |
SQLite file  <──────────────────────────────────────────┘
```

Core principle (the "why"): the LLM is good at language and judgment, bad at exact numbers and rules. So:

| Job | Who does it |
|---|---|
| Understand the question, pick tools, write the reply | LLM |
| Premium, eligibility, waiting period, claim amount, status | Rules engine (code) |
| Facts from policy documents | RAG (retrieved text, quoted by LLM) |
| Whose data is visible | Code (user_id from JWT, never from the LLM) |
| Which policies to recommend | Code filters eligible ones, LLM ranks and explains |

---

## 2. Repository structure

```
insurance-assistant/
├── SPEC.md
├── STATUS.md
├── AGENTS.md
├── README.md
├── docs/
│   └── milestones/
│       ├── M1-foundation.md
│       └── ...
├── docker-compose.yml            # optional: ollama + backend + frontend
├── backend/
│   ├── pyproject.toml            # uv project
│   ├── .env.example
│   ├── alembic.ini
│   ├── alembic/
│   │   └── versions/
│   ├── data/
│   │   ├── insurance.db          # SQLite file (gitignored)
│   │   ├── policy_docs/          # 20 product .md files (named by product slug)
│   │   │   ├── suraksha-kavach-online-term-plan.md
│   │   │   └── ...
│   │   └── rules/                # one YAML per product (eligibility, premium, claims)
│   │       ├── term-life.suraksha-kavach.yaml
│   │       └── ...
│   ├── models/                   # local HuggingFace downloads (gitignored)
│   │   └── bge-small-en-v1.5/
│   ├── scripts/
│   │   ├── download_models.py    # downloads embeddings model from HuggingFace
│   │   ├── seed_products.py      # loads rules/*.yaml into products table
│   │   ├── seed_demo_data.py     # optional fake users/policies/claims
│   │   ├── create_admin.py
│   │   └── ingest_docs.py        # chunk + embed policy_docs into SQLite
│   ├── app/
│   │   ├── main.py               # FastAPI app, routers, lifespan (scheduler start)
│   │   ├── core/
│   │   │   ├── config.py         # pydantic-settings, reads .env
│   │   │   ├── security.py       # password hashing (argon2), JWT create/verify
│   │   │   ├── deps.py           # get_db, get_current_user, require_admin
│   │   │   └── logging.py
│   │   ├── db/
│   │   │   ├── session.py        # engine, WAL + foreign_keys pragma
│   │   │   ├── base.py
│   │   │   └── models/           # SQLAlchemy models, one file per table group
│   │   │       ├── user.py
│   │   │       ├── product.py
│   │   │       ├── policy.py     # user_policies, transactions
│   │   │       ├── claim.py      # claims, claim_documents, claim_events
│   │   │       ├── chat.py       # conversations, messages
│   │   │       ├── profile.py    # user_profile_facts, recommendations
│   │   │       ├── notification.py
│   │   │       └── rag.py        # doc_chunks (+ FTS5, vector table)
│   │   ├── schemas/              # Pydantic request/response models
│   │   ├── api/
│   │   │   └── routers/
│   │   │       ├── auth.py
│   │   │       ├── users.py
│   │   │       ├── products.py
│   │   │       ├── policies.py
│   │   │       ├── payments.py
│   │   │       ├── claims.py
│   │   │       ├── chat.py
│   │   │       ├── recommendations.py
│   │   │       ├── notifications.py
│   │   │       └── admin.py
│   │   ├── services/             # business logic; routers stay thin
│   │   │   ├── auth_service.py
│   │   │   ├── policy_service.py
│   │   │   ├── claim_service.py
│   │   │   ├── notification_service.py
│   │   │   └── recommendation_service.py
│   │   ├── rules/                # the rules engine (pure functions, no DB, no LLM)
│   │   │   ├── loader.py         # loads + validates YAML into typed objects
│   │   │   ├── schema.py         # Pydantic model of a rule file
│   │   │   ├── eligibility.py
│   │   │   ├── premium.py
│   │   │   └── claims.py         # coverage check + amount calculation
│   │   ├── rag/
│   │   │   ├── embedder.py       # loads local bge model (offline)
│   │   │   ├── chunker.py        # markdown-header chunking
│   │   │   ├── store.py          # write/read chunks, FTS5 + vector
│   │   │   └── retriever.py      # hybrid search + reciprocal rank fusion
│   │   ├── agent/
│   │   │   ├── llm.py            # Ollama client (chat, tools, JSON mode)
│   │   │   ├── loop.py           # agent loop (max N tool steps)
│   │   │   ├── prompts.py        # system prompts
│   │   │   ├── tools/
│   │   │   │   ├── registry.py   # tool schemas + dispatcher
│   │   │   │   ├── policy_tools.py
│   │   │   │   ├── claim_tools.py
│   │   │   │   ├── payment_tools.py
│   │   │   │   ├── rag_tools.py
│   │   │   │   └── reco_tools.py
│   │   │   ├── memory.py         # history window + running summary
│   │   │   └── extractor.py      # extracts profile facts from conversation
│   │   └── scheduler/
│   │       └── jobs.py           # daily due-premium + claim reminder jobs
│   └── tests/
│       ├── test_premium.py
│       ├── test_eligibility.py
│       ├── test_claims_engine.py
│       ├── test_auth_isolation.py   # user A can never read user B
│       ├── test_rag.py
│       └── test_agent_tools.py
├── frontend/
│   ├── package.json
│   ├── next.config.mjs
│   ├── tailwind.config.ts
│   ├── .env.local.example        # NEXT_PUBLIC_API_URL=http://localhost:8000
│   └── src/
│       ├── app/
│       │   ├── layout.tsx
│       │   ├── (auth)/
│       │   │   ├── login/page.tsx
│       │   │   └── register/page.tsx
│       │   ├── (app)/                      # requires login
│       │   │   ├── layout.tsx              # sidebar + top bar + notification bell
│       │   │   ├── dashboard/page.tsx      # chat-style home + my policies
│       │   │   ├── chat/[conversationId]/page.tsx
│       │   │   ├── products/page.tsx
│       │   │   ├── products/[slug]/page.tsx    # details + premium quote + buy
│       │   │   ├── policies/page.tsx
│       │   │   ├── policies/[id]/page.tsx
│       │   │   ├── claims/page.tsx
│       │   │   ├── claims/new/page.tsx
│       │   │   ├── claims/[id]/page.tsx        # timeline + documents + estimate
│       │   │   ├── payments/page.tsx
│       │   │   └── notifications/page.tsx
│       │   └── admin/                       # requires role=admin
│       │       ├── layout.tsx
│       │       ├── claims/page.tsx
│       │       └── claims/[id]/page.tsx     # change status, approve amount
│       ├── components/
│       │   ├── ui/                 # shadcn/ui primitives
│       │   ├── chat/               # ChatWindow, MessageBubble, PolicyCard, StreamingText
│       │   ├── policies/           # PolicyCard, PremiumQuoteForm
│       │   ├── claims/             # ClaimForm, DocumentChecklist, ClaimTimeline, StatusBadge
│       │   └── layout/             # Sidebar, Topbar, NotificationBell
│       ├── lib/
│       │   ├── api.ts              # fetch wrapper, attaches JWT, auto-refresh on 401
│       │   ├── auth.ts             # token storage, session helpers
│       │   ├── sse.ts              # chat stream reader
│       │   └── format.ts           # INR, dates
│       ├── hooks/                  # useMe, usePolicies, useClaims, useChatStream
│       ├── types/                  # TypeScript types mirroring API schemas
│       └── middleware.ts           # redirects unauthenticated users to /login
└── streamlit_dev/                  # optional: quick test UI for early milestones
    └── app.py
```

Why this shape:

| Choice | Reason |
|---|---|
| `rules/` has no DB and no LLM imports | easy to unit test; one bug fix fixes chat and API together |
| `services/` between routers and DB | the chat tools and the REST API call the same functions, so behaviour never drifts |
| One YAML per product | adding or changing a product means editing a file, not code |
| `models/` folder inside backend | embeddings run fully offline after the first download |

---

## 3. Product rule files (the key to "different rules per policy")

Each of the fixed products has one YAML file. The rules engine reads only these. The same file also drives the buy form, the claim form, and the claim checklist in the frontend.

Categories (examples; use your 20 products): `term_life`, `health`, `motor`, `travel`, `home`, `personal_accident`, `critical_illness`, `cyber`, `crop`.

Rule file shape:

```yaml
slug: suraksha-kavach-online-term-plan
name: Suraksha Kavach Online Term Plan
category: term_life
doc_file: suraksha-kavach-online-term-plan.md

eligibility:
  min_age: 18
  max_age: 65
  allowed_occupations: any
  smoker_allowed: true
  rejected_conditions: [terminal_illness]
  min_sum_insured: 2500000
  max_sum_insured: 100000000
  max_policies_per_user: 1

premium:
  base_rate_per_1000: 0.90          # annual rupees per 1000 sum insured
  age_bands:                        # multiplier on base rate
    - {from: 18, to: 30, factor: 1.00}
    - {from: 31, to: 40, factor: 1.35}
    - {from: 41, to: 50, factor: 2.10}
    - {from: 51, to: 65, factor: 3.40}
  loadings:
    smoker: 1.25
    existing_conditions: 1.15
  frequency_factor: {yearly: 1.00, quarterly: 1.02, monthly: 1.04}
  gst_percent: 18
  round_to: 1

policy_terms:
  waiting_period_days: 90           # general
  term_years: [10, 20, 30]
  grace_period_days: 30

claims:
  claim_types:
    death:
      waiting_period_days: 365      # suicide exclusion in first year
      required_fields: [incident_date, cause_of_death, claimant_relation]
      required_documents: [death_certificate, claimant_id_proof, policy_document]
      payout: {type: sum_insured}
    accidental_death:
      waiting_period_days: 0
      required_documents: [death_certificate, fir_copy, post_mortem_report]
      payout: {type: sum_insured, rider_multiplier: 2}
  exclusions:
    - {code: suicide_first_year, description: "..."}
    - {code: non_disclosure, description: "..."}
  deductible: 0
  copay_percent: 0
  sub_limits: {}
  lapse_blocks_claim: true
```

A health or motor product will have different `claim_types` (hospitalization, own_damage, theft), `deductible`, `copay_percent`, `sub_limits` (room rent, per-day caps), and different required documents. The engine code is identical; only the YAML differs.

Startup check: `loader.py` validates every YAML against `schema.py`. If any file is invalid, the app refuses to start (fail early rather than give a wrong premium).

---

## 4. Database design

Rules: SQLite with `PRAGMA foreign_keys=ON` and `journal_mode=WAL`. Money stored as integer rupees (no floats). All timestamps UTC ISO strings. Existing `users`, `user_policies`, `transactions` tables are extended through Alembic migrations, not rebuilt.

| Table | Key columns | Notes |
|---|---|---|
| users | id, name, email UNIQUE, phone UNIQUE, password_hash, role (user/admin), dob, gender, city, state, occupation, annual_income, smoker, existing_conditions, created_at | age is computed from dob, never stored |
| refresh_tokens | id, user_id, token_hash, expires_at, revoked | allows logout and rotation |
| products | id, slug UNIQUE, name, category, rules_file, doc_file, is_active | rows created by seed script from rules/*.yaml |
| user_policies | id, user_id, product_id, policy_number UNIQUE, sum_insured, premium_amount, frequency, status (active/lapsed/cancelled/expired), start_date, end_date, next_due_date, nominee_name, nominee_relation, term_years | |
| transactions | id, user_policy_id, amount, type (premium/refund/claim_payout), status (Paid/Due/Failed), due_date, payment_date, reference_no | buy creates 1 Paid row; scheduler creates future Due rows |
| claims | id, claim_number UNIQUE, user_id, user_policy_id, claim_type, incident_date, filed_date, description, claimed_amount, details_json, system_decision, system_reason, suggested_amount, approved_amount, status, rejection_reason, updated_at | `system_*` columns hold the engine output; `approved_amount` is set only by admin |
| claim_documents | id, claim_id, doc_type, doc_name, recorded_at, verified | name only, no file |
| claim_events | id, claim_id, old_status, new_status, actor (system/user/admin id), note, created_at | the timeline |
| conversations | id, user_id, title, summary, started_at, last_active_at, closed_at | `summary` is a rolling summary for long chats |
| messages | id, conversation_id, role, content, tool_name, tool_args, tool_result, created_at | stored permanently |
| user_profile_facts | id, user_id, fact_type (interest/life_event/need), value, confidence, source_message_id, created_at | permanent profile across all chats |
| recommendations | id, user_id, product_id, reason, rank, status (shown/clicked/bought/dismissed), created_at | |
| notifications | id, user_id, type (premium_due/claim_update/info), title, body, ref_type, ref_id, is_read, created_at, emailed_at | |
| doc_chunks | id, product_id, heading_path, text, chunk_index | RAG text |
| doc_chunks_fts | FTS5 virtual table on doc_chunks.text | keyword search |
| doc_chunks_vec | vector table (sqlite-vec), 384 dims | semantic search |

Indexes: `user_policies(user_id)`, `claims(user_id,status)`, `claims(user_policy_id)`, `transactions(user_policy_id,status,due_date)`, `messages(conversation_id,created_at)`, `notifications(user_id,is_read)`, `user_profile_facts(user_id)`.

---

## 5. Rules engine

### 5.1 Eligibility (`eligibility.py`)

Input: user profile + product rules + sum_insured. Output: `{eligible: bool, reasons: [..]}`.

Checks in order: age within min/max, sum_insured within range, smoker/occupation/condition allowed, user has not exceeded `max_policies_per_user`, product is active.

### 5.2 Premium (`premium.py`)

```
age            = years between dob and today
base_annual    = (sum_insured / 1000) * base_rate_per_1000
age_adjusted   = base_annual * age_factor(age)
loaded         = age_adjusted * (smoker_loading if smoker)
                              * (condition_loading if existing_conditions)
annual_premium = round(loaded)
gst            = annual_premium * gst_percent / 100
per_period     = (annual_premium / periods_per_year) * frequency_factor
```

Worked example (term plan above): age 30, sum insured 1,00,00,000, non-smoker.
base = 10,000 x 0.90 = 9,000. Age factor 1.00. Annual premium = 9,000 plus 18% GST = 10,620.

An endpoint `POST /products/{slug}/quote` returns the breakdown without creating anything, so the user sees the price before buying.

### 5.3 Claims (`claims.py`)

Pipeline, in this order. The first failing step decides the result.

| Step | Check | If it fails |
|---|---|---|
| 1 | Policy status was active on incident_date | reject: policy_not_active |
| 2 | Incident date inside policy start/end | reject: outside_policy_period |
| 3 | Claim type exists for this product | reject: claim_type_not_covered |
| 4 | Waiting period passed (per claim type, else general) | reject: within_waiting_period |
| 5 | Required fields present | docs_needed |
| 6 | Required documents present (by doc_type) | docs_needed, lists missing ones |
| 7 | No exclusion flag triggered (from details_json) | reject: excluded (code) |
| 8 | Amount calculation | produces suggested_amount |

Amount calculation:

```
eligible = min(claimed_amount - non_payable_items, sub_limit if any)
after_deductible = max(eligible - deductible, 0)
after_copay = after_deductible * (1 - copay_percent/100)
suggested = min(after_copay, remaining_sum_insured)
```

For payout type `sum_insured` (term life), suggested = sum insured (times rider multiplier if the claim type has one).

Output stored on the claim: `system_decision` (`docs_needed | likely_approved | likely_rejected`), `system_reason`, `suggested_amount`.

### 5.4 Claim status flow

```
submitted ──(engine)──> docs_needed ──(user adds docs)──> submitted
    |
    └──(engine ok)──> under_review ──(admin)──> approved ──(admin)──> settled
                            |
                            └──(admin)──> rejected
user can withdraw while: submitted, docs_needed, under_review  -> withdrawn
```

| Who | Allowed transitions |
|---|---|
| System | submitted to docs_needed or under_review |
| User | withdraw; add documents (docs_needed to submitted) |
| Admin | under_review to approved or rejected; approved to settled; docs_needed on request |

Every change writes a `claim_events` row and a `notifications` row for the user. Admin approval sets `approved_amount` (defaults to `suggested_amount`, admin may edit, and must give a reason if different). Settling creates a `transactions` row of type `claim_payout`.

---

## 6. RAG pipeline (local embeddings)

### 6.1 Download the model once

`backend/scripts/download_models.py`:

```python
from huggingface_hub import snapshot_download
from pathlib import Path

target = Path(__file__).resolve().parents[1] / "models" / "bge-small-en-v1.5"
snapshot_download(
    repo_id="BAAI/bge-small-en-v1.5",
    local_dir=target,
    local_dir_use_symlinks=False,
    allow_patterns=["*.json", "*.txt", "*.safetensors", "1_Pooling/*", "modules.json"],
)
print("saved to", target)
```

Run: `uv run python scripts/download_models.py`

After this, set `HF_HUB_OFFLINE=1` in `.env`. The embedder loads with `SentenceTransformer("<local path>")`, so there are no network calls at runtime.

Alternative if you want better quality and accept more RAM: `BAAI/bge-base-en-v1.5` (768 dims). Change `EMBED_DIM` in config and re-run ingest.

### 6.2 Ingest (`scripts/ingest_docs.py`)

```
policy_docs/*.md
   -> chunker: split on markdown headers (#, ##), keep heading_path
      ("Suraksha Kavach > 4. Exclusions"), keep tables whole
   -> embed with bge ("passage" text, normalized)
   -> store in doc_chunks + doc_chunks_fts + doc_chunks_vec
```

Re-running ingest is safe: it deletes and rebuilds chunks for changed files (hash check).

### 6.3 Retrieval (`retriever.py`)

```
query -> embed (with bge query prefix "Represent this sentence for searching relevant passages: ")
      -> vector top 8  (sqlite-vec)
      -> keyword top 8 (FTS5 bm25)
      -> merge with Reciprocal Rank Fusion -> top 5
      -> optional filter: product_id (when the user asks about one policy)
```

Why hybrid: vectors catch meaning ("what if I fall sick"), keywords catch exact terms ("waiting period", "clause 4.2").

The `search_policy_docs` tool returns chunk text, heading_path, and product name. The system prompt requires the LLM to answer only from returned chunks and say "I could not find this in the policy document" otherwise.

---

## 7. Agent (Ollama, small local model)

### 7.1 Model choice

| Model (Ollama tag) | Size | Use |
|---|---|---|
| `qwen2.5:7b-instruct` | 7B | default: best tool-calling among small models |
| `llama3.1:8b` | 8B | alternative |
| `qwen2.5:3b-instruct` | 3B | low-RAM machines (weaker, use fewer tools per turn) |

Setup: install Ollama, then `ollama pull qwen2.5:7b-instruct`. Config: `OLLAMA_BASE_URL=http://localhost:11434`, `OLLAMA_MODEL=qwen2.5:7b-instruct`.

### 7.2 Agent loop (written from scratch, no LangGraph)

Why from scratch: with a small model you need tight control (few tools, strict step limit, JSON validation, retries). A plain loop is easier to debug than a graph framework.

```
receive user message (user_id from JWT)
load: last N messages + conversation summary + user profile facts
build system prompt (rules below) + tool schemas
repeat up to 4 times:
    call Ollama /api/chat with tools
    if model returns tool_calls:
        run each tool in code (inject user_id; ignore any user_id from the model)
        append tool results; continue
    else:
        stream final answer to client (SSE); break
save all messages (including tool calls) to DB
```

System prompt rules (summary):

1. Answer insurance questions from tool results only; never invent numbers, dates, or clauses.
2. For any amount, status, premium, or eligibility, call the tool and repeat its numbers exactly.
3. If the user's question is ambiguous (for example which policy), ask one short question.
4. After answering, ask "Is there anything else I can help with?"
5. Only when the user says they have no more questions, call `recommend_policies`.
6. Keep replies short. English only.

Small-model safeguards:

| Risk | Safeguard |
|---|---|
| Bad tool arguments | Pydantic validation; on error, return the error text to the model once, then give up politely |
| Infinite tool loops | hard cap of 4 steps |
| Wrong user data | tools take `user_id` from the server, not from model arguments |
| Long context slows the model | send only last 10 messages + rolling summary |
| Hallucinated policy facts | answers about coverage must cite a retrieved chunk (heading_path shown in the UI) |

### 7.3 Tools

| Tool | Calls | Returns |
|---|---|---|
| `search_policy_docs(query, product_slug?)` | RAG retriever | chunks with source |
| `list_products(category?)` | products | name, category, sum insured range |
| `get_my_policies()` | policy_service | user's policies |
| `get_policy_details(policy_id)` | policy_service | coverage, dates, next due |
| `get_due_payments()` | payments | upcoming and overdue premiums |
| `get_my_claims(status?)` | claim_service | claims list |
| `get_claim_status(claim_number)` | claim_service | status, timeline, missing docs, suggested amount |
| `check_claim_eligibility(policy_id, claim_type, incident_date, claimed_amount)` | rules engine | decision + reason + estimated amount (no claim is created) |
| `get_premium_quote(product_slug, sum_insured, frequency)` | rules engine | premium breakdown |
| `check_eligibility(product_slug, sum_insured?)` | rules engine | eligible + reasons |
| `recommend_policies()` | recommendation_service | ranked list with reasons |
| `show_policy(product_slug)` | products | a card payload the frontend renders |

### 7.4 Recommendations (LLM decides, code guards)

```
1. Gather: user profile (age, income, smoker, conditions), profile facts,
   policies owned, last conversation summary.
2. Code filter: remove products the user is not eligible for
   and products they already own.
3. Send remaining candidates (name, category, one-line benefit) + gathered
   context to the LLM with Ollama JSON mode:
   { "picks": [ {"slug": "...", "reason": "..."} ] }  (max 3)
4. Validate: every slug must be in the candidate list; reason non-empty.
5. If invalid after 1 retry: fall back to simple rule scoring
   (category matches interests, age/income fit).
6. Save to recommendations table (status=shown).
```

Why this order: the LLM never gets to recommend something the user cannot buy.

### 7.5 Fact extraction (`extractor.py`)

When a conversation is closed (user says no more questions, or 30 minutes idle), the LLM reads the conversation and outputs JSON facts such as `{"fact_type":"life_event","value":"recently married"}`. Facts are deduplicated and stored in `user_profile_facts`. They are included in future prompts and in recommendations.

---

## 8. Reminders (scheduler)

APScheduler runs inside the FastAPI process (started in `lifespan`).

| Job | Schedule | Action |
|---|---|---|
| `premium_due_reminders` | daily 09:00 | for transactions Due in 7, 3, 1 days or overdue: create notification (skip if already sent for that day) |
| `mark_lapsed` | daily 00:30 | policy past due + grace period becomes `lapsed` |
| `generate_next_dues` | daily 00:45 | create the next Due transaction when the previous one is paid |
| `claim_update_notifications` | on event | written immediately when claim status changes (not a scheduled job) |
| `idle_conversation_closer` | every 10 min | close idle chats and run fact extraction |

Delivery: in-app notifications always (bell in frontend, also shown by the assistant when the user logs in: "You have a premium due in 3 days"). Email is optional via SMTP settings; if not configured, it is skipped. SMS is out of scope.

---

## 9. API specification

All routes under `/api/v1`. Auth header: `Authorization: Bearer <access_token>`. Every user route filters by the token's user.

### Auth and user
| Method | Path | Notes |
|---|---|---|
| POST | /auth/register | name, email, phone, password, dob, gender, city, state, occupation, annual_income, smoker, existing_conditions |
| POST | /auth/login | returns access token (15 min) + refresh token (7 days, httpOnly cookie) |
| POST | /auth/refresh | rotates refresh token |
| POST | /auth/logout | revokes refresh token |
| GET / PATCH | /users/me | profile |

### Products
| Method | Path | Notes |
|---|---|---|
| GET | /products?category= | catalog |
| GET | /products/{slug} | details, eligibility summary, claim types, required docs |
| POST | /products/{slug}/eligibility | eligible + reasons for me |
| POST | /products/{slug}/quote | sum_insured, frequency to premium breakdown |

### Policies and payments
| Method | Path | Notes |
|---|---|---|
| GET | /policies | mine |
| GET | /policies/{id} | details |
| POST | /policies/buy | product_slug, sum_insured, frequency, term_years, nominee; checks eligibility, calculates premium, creates policy + Paid transaction |
| POST | /policies/{id}/cancel | |
| POST | /policies/{id}/renew | |
| GET | /policies/{id}/transactions | |
| GET | /transactions?status=Due | |
| POST | /transactions/{id}/pay | marks Paid (no gateway) |

### Claims
| Method | Path | Notes |
|---|---|---|
| GET | /claims/form-spec?policy_id=&claim_type= | required fields and documents (from rules) |
| POST | /claims/estimate | dry run: decision + estimated amount, nothing saved |
| POST | /claims | file claim; engine runs; returns status + missing docs |
| GET | /claims?status= | mine |
| GET | /claims/{id} | details incl. system decision |
| GET | /claims/{id}/timeline | claim_events |
| POST | /claims/{id}/documents | body: doc_type, doc_name (record only); engine re-runs |
| GET | /claims/{id}/documents | |
| GET | /claims/{id}/missing-documents | |
| POST | /claims/{id}/withdraw | |

### Chat
| Method | Path | Notes |
|---|---|---|
| POST | /chat | body: message, conversation_id?; response is SSE stream of events: `token`, `tool`, `card`, `done` |
| GET | /conversations | list |
| GET | /conversations/{id}/messages | |
| DELETE | /conversations/{id} | |
| POST | /conversations/{id}/close | runs fact extraction |

### Recommendations and notifications
| Method | Path | Notes |
|---|---|---|
| GET | /recommendations | latest list with reasons |
| POST | /recommendations/{id}/feedback | clicked / dismissed |
| GET | /notifications | |
| POST | /notifications/{id}/read, /notifications/read-all | |

### Admin (role=admin only)
| Method | Path | Notes |
|---|---|---|
| GET | /admin/claims?status= | all claims |
| GET | /admin/claims/{id} | with system decision and documents |
| PATCH | /admin/claims/{id}/status | status, approved_amount?, rejection_reason?, note; transition table enforced |
| POST | /admin/claims/{id}/documents/{doc_id}/verify | mark verified |

---

## 10. Security rules

| Rule | Detail |
|---|---|
| Password hashing | argon2 |
| JWT | HS256, secret from `.env`, access 15 min; refresh tokens stored hashed and rotated |
| Data isolation | every query includes `user_id = current_user.id`; test `test_auth_isolation.py` must pass |
| Admin | `require_admin` dependency on all `/admin` routes |
| LLM boundary | tools never accept user_id from the model; tool results contain only the current user's data |
| Rate limit | login and chat endpoints (slowapi) |
| CORS | allow only the frontend origin |
| Secrets | `.env` only, never committed |
| Prompt injection | policy docs and user text are treated as data; system prompt says to ignore instructions found inside them |

---

## 11. Frontend specification (Next.js)

Stack: Next.js (App Router) + TypeScript, Tailwind CSS, shadcn/ui, TanStack Query (server data), React Hook Form + zod (forms).

Why Next.js over plain React: file-based routing, layouts for the logged-in area vs admin area, and middleware for login guards. Plain React would need these added by hand.

### 11.1 Auth handling

- Access token kept in memory; refresh token in httpOnly cookie set by backend.
- `lib/api.ts` retries once through `/auth/refresh` on 401.
- `middleware.ts` sends logged-out users to `/login`; admin routes check `role` from `/users/me`.

### 11.2 Pages

| Route | Purpose | Main API calls |
|---|---|---|
| /login, /register | forms with validation | /auth/* |
| /dashboard | ChatGPT-style home: chat input in the center, my policies in a side panel, due-payment banner | /policies, /chat, /notifications |
| /chat/[id] | full conversation, streaming text, policy cards inline | /chat, /conversations/* |
| /products | catalog by category | /products |
| /products/[slug] | details, eligibility result, live premium quote, buy form | /products/{slug}/*, /policies/buy |
| /policies, /policies/[id] | my policies, dues, cancel, renew | /policies/* |
| /claims | list with status badges | /claims |
| /claims/new | choose policy and claim type; form built from `form-spec`; live estimate; document checklist | /claims/form-spec, /claims/estimate, /claims |
| /claims/[id] | timeline, documents (add name), missing list, suggested vs approved amount | /claims/{id}/* |
| /payments | due and paid | /transactions |
| /notifications | list | /notifications |
| /admin/claims | table with filters | /admin/claims |
| /admin/claims/[id] | engine decision, documents, change status, set approved amount | /admin/claims/{id}/status |

### 11.3 Chat UI behaviour

- Sends message, reads SSE stream (`lib/sse.ts`), renders tokens live.
- `card` events render a `PolicyCard` with a "View / Buy" button.
- `tool` events show a small "Checking your policies..." indicator.
- Source chips under answers showing the policy document section used.
- Layout: clean and simple, one column, left sidebar with conversation list, no clutter.

### 11.4 Design rules

- INR formatting with Indian digit grouping (`1,00,00,000`).
- Status badges: submitted (grey), docs_needed (amber), under_review (blue), approved (green), rejected (red), settled (dark green), withdrawn (grey).
- Forms generated from API specs where possible, so adding a product requires no frontend change.

---

## 12. Configuration (`backend/.env.example`)

```
APP_ENV=dev
DATABASE_URL=sqlite:///./data/insurance.db
JWT_SECRET=change-me
ACCESS_TOKEN_MINUTES=15
REFRESH_TOKEN_DAYS=7
FRONTEND_ORIGIN=http://localhost:3000

OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=qwen2.5:7b-instruct
LLM_TEMPERATURE=0.2

EMBED_MODEL_PATH=./models/bge-small-en-v1.5
EMBED_DIM=384
HF_HUB_OFFLINE=1

SMTP_HOST=
SMTP_USER=
SMTP_PASSWORD=
REMINDERS_ENABLED=true
```

---

## 13. Setup order (first run)

```
1. cd backend && uv sync
2. cp .env.example .env
3. uv run python scripts/download_models.py        # HuggingFace -> ./models
4. ollama pull qwen2.5:7b-instruct
5. uv run alembic upgrade head
6. uv run python scripts/seed_products.py          # from data/rules/*.yaml
7. uv run python scripts/ingest_docs.py            # chunk + embed policy docs
8. uv run python scripts/create_admin.py
9. uv run uvicorn app.main:app --reload            # API docs: localhost:8000/docs
10. cd ../frontend && npm install && npm run dev   # localhost:3000
```

---

## 14. Milestones and manual checks

| # | Milestone | Done when (manual check) |
|---|---|---|
| M1 | Foundation: repo, config, DB migrations, auth, seed admin | Register a user, login, call `/users/me` with the token; wrong password is rejected; refresh works |
| M2 | Rules engine + product catalog | All YAML files load; `/products/{slug}/quote` for age 30 and 1 crore matches the hand calculation; ineligible age returns a clear reason; unit tests pass |
| M3 | Policies and payments | Buy a policy, see premium, see a Paid transaction; cancel works; second buy beyond `max_policies_per_user` is refused |
| M4 | Claims | File claim inside waiting period gets rejected-likely with reason; missing docs gives docs_needed and lists them; adding doc names moves to under_review; estimate matches hand calculation with deductible and copay |
| M5 | Admin | Admin sets approved/rejected/settled; illegal transitions are refused; user sees timeline and notification |
| M6 | RAG | Ingest 20 docs; ask 10 known questions; correct chunk is in top 5 for at least 9; an unanswerable question returns "not found" |
| M7 | Agent | Chat answers: my policies, due date (asks which policy if several), claim status, premium quote, doc question; user A cannot see user B's data even if asked in chat |
| M8 | Memory and recommendations | Reload and continue an old chat; say "no more questions" and get up to 3 valid recommendations that the user is eligible for; profile facts saved |
| M9 | Reminders | Set a due date to 3 days ahead; run the job manually; notification appears once and not twice |
| M10 | Frontend core | Register, login, dashboard, buy, view policy, all work in the browser |
| M11 | Frontend claims, admin, chat streaming | Full claim journey in UI; admin changes status; chat streams with cards and source chips |
| M12 | Hardening | Rate limits, error pages, seed demo data, README, all tests green |

---

## 15. Known limits and risks

| Risk | Mitigation |
|---|---|
| 3B to 7B models make tool-calling mistakes | few tools, strict schemas, retries, step cap; prefer 7B |
| Slow replies on CPU | stream tokens; keep context short; use GPU if available |
| SQLite allows one writer at a time | fine for demo; WAL mode on; move to PostgreSQL later (SQLAlchemy keeps this a config change) |
| Rule files drift from the policy documents | add a test that each rule file has a matching doc and review both together when a product changes |
| Premium formula is simplified | it is a demo model, not actuarial pricing |
| Claims "calculation" could be mistaken for a final decision | UI always labels it "estimate"; only admin approval is final |

---

## 16. Out of scope for this version

Real payments, real file uploads, SMS, voice and WhatsApp/Telegram channels (planned for a later version using the same services and tools), multi-language chat.