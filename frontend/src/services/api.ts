// frontend/src/services/api.ts
import type {
  UserProfile,
  PurchasedPolicy,
  ClaimRecord,
  CatalogProduct,
  ConversationThread,
  RegisterPayload,
  AuthTokens,
  ChatMessage,
  PolicyQuoteResponse,
  AdminClaimRecord,
} from '../types';

// ─── Config ──────────────────────────────────────────────────────────────────

const API_BASE_URL: string =
  (import.meta as any).env?.VITE_API_URL ?? 'http://localhost:8000';

export const TOKEN_STORAGE_KEY = 'assure_auth_token';

const MOCK_TOKENS = ['demo_mode', 'mock_jwt_token'];

// ─── Token helpers ───────────────────────────────────────────────────────────

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY) || localStorage.getItem('halden_auth_token');
}

export function storeToken(token: string): void {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
}

/** True only when a token issued by the real backend is stored. */
export function hasRealToken(): boolean {
  const t = getStoredToken();
  return !!t && !MOCK_TOKENS.includes(t);
}

/** Obtain a short-lived ticket for the voice WebSocket. */
export async function getVoiceTicketApi(): Promise<string | null> {
  try {
    const token = getStoredToken();
    const res = await fetch(`${API_BASE_URL}/voice/ticket`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (res.ok) {
      const data = await res.json();
      return data.ticket || null;
    }
  } catch (err) {
    console.warn('[getVoiceTicketApi] failed, fallback to direct query token', err);
  }
  return null;
}

/** HTTP Text-to-Speech: Fetch WAV audio Blob from backend via HTTPS/HTTP POST */
export async function fetchHttpTTSBlob(text: string): Promise<Blob> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE_URL}/voice/tts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ text, format: 'audio' }),
  });
  if (!res.ok) {
    throw new Error(`TTS audio stream failed: ${res.statusText}`);
  }
  return res.blob();
}

/** HTTP Text-to-Speech: Fetch Base64 WAV from backend via HTTPS/HTTP POST */
export async function fetchHttpTTSJson(text: string): Promise<string> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE_URL}/voice/tts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ text, format: 'json' }),
  });
  if (!res.ok) {
    throw new Error(`TTS JSON failed: ${res.statusText}`);
  }
  const data = await res.json();
  return data.audio_base64;
}

/** HTTP Voice Chat Query: Request answer and audio stream over HTTPS/HTTP */
export async function askVoiceHttpApi(
  query: string,
  conversationId?: number
): Promise<{
  reply: string;
  spoken_reply: string;
  audio_base64: string;
  conversation_id: number;
  citations: string[];
  tools_executed?: string[];
  recommendation_card?: {
    slug: string;
    name: string;
    cover: string;
    premium: string;
    tag: string;
  } | null;
}> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE_URL}/voice/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      query,
      conversation_id: conversationId,
      fast_mode: false,
    }),
  });
  if (!res.ok) {
    throw new Error(`Voice HTTP query failed: ${res.statusText}`);
  }
  return res.json();
}

function toNumericId(id?: string | number): number | undefined {
  if (id === undefined || id === null) return undefined;
  if (typeof id === 'number') return id || undefined;
  return parseInt(String(id).replace(/\D/g, ''), 10) || undefined;
}

// ─── Static demo data ────────────────────────────────────────────────────────

export const INITIAL_USER: UserProfile = {
  id: 1,
  name: 'Alexander Stone',
  email: 'alexander.stone@example.com',
  phone: '+91 98765 43210',
  age: 34,
  city: 'Pune',
  state: 'Maharashtra',
  occupation: 'Senior Product Architect',
  annual_income: 2400000,
  smoker: false,
  existing_conditions: ['Mild Asthma'],
};

export const INITIAL_POLICIES: PurchasedPolicy[] = [
  {
    id: 101,
    policy_number: 'HAL-POL-2026-90412',
    product_slug: 'anchor-term-life',
    product_name: 'Anchor Term Life Plan',
    category: 'term_life',
    sum_insured: 10000000,
    premium_annual: 11250,
    frequency: 'Annual',
    status: 'active',
    start_date: '2024-03-15',
    renewal_date: '2027-03-15',
    nominee_name: 'Elena Stone',
    nominee_relation: 'Spouse',
  },
  {
    id: 102,
    policy_number: 'HAL-POL-2026-38194',
    product_slug: 'clearview-health-individual',
    product_name: 'Clearview Health Individual',
    category: 'health',
    sum_insured: 1500000,
    premium_annual: 21500,
    frequency: 'Annual',
    status: 'active',
    start_date: '2025-10-24',
    renewal_date: '2026-10-24',
    nominee_name: 'Elena Stone',
    nominee_relation: 'Spouse',
  },
  {
    id: 103,
    policy_number: 'HAL-POL-2026-12059',
    product_slug: 'roadwise-private-car',
    product_name: 'Roadwise Private Car Insurance',
    category: 'motor',
    sum_insured: 950000,
    premium_annual: 15500,
    frequency: 'Annual',
    status: 'expiring_soon',
    start_date: '2025-12-01',
    renewal_date: '2026-12-01',
    nominee_name: 'Alexander Stone',
    nominee_relation: 'Self',
  },
];

export const INITIAL_CLAIMS: ClaimRecord[] = [
  {
    id: 201,
    claim_number: 'CLM-2026-8821',
    policy_id: 102,
    policy_name: 'Clearview Health Individual',
    category: 'health',
    incident_date: '2026-09-12',
    filed_date: '2026-09-14',
    claimed_amount: 68500,
    approved_amount: 64200,
    document_name: 'Hospital_Discharge_Summary_RubyHall.pdf',
    status: 'paid',
    adjuster_notes:
      'Settled via direct NEFT bank transfer. Standard cashless deduction applied for non-medical consumables.',
  },
  {
    id: 202,
    claim_number: 'CLM-2026-9430',
    policy_id: 103,
    policy_name: 'Roadwise Private Car Insurance',
    category: 'motor',
    incident_date: '2026-11-02',
    filed_date: '2026-11-04',
    claimed_amount: 32000,
    approved_amount: 28500,
    document_name: 'Bumper_Dent_Repair_Estimate.pdf',
    status: 'under_review',
    adjuster_notes:
      'Surveyor inspected authorized workshop estimate. Final approval pending invoice clearance.',
  },
  {
    id: 203,
    claim_number: 'CLM-2026-9905',
    policy_id: 102,
    policy_name: 'Clearview Health Individual',
    category: 'health',
    incident_date: '2026-11-10',
    filed_date: '2026-11-11',
    claimed_amount: 14500,
    document_name: 'Diagnostic_MRI_Lab_Receipts.pdf',
    status: 'submitted',
    adjuster_notes: 'Initial document check verified. Assigned to medical adjudication officer.',
  },
];

export const CATALOG_PRODUCTS: CatalogProduct[] = [
  {
    id: 1,
    slug: 'anchor-term-life',
    name: 'Anchor Term Life Plan',
    category: 'term_life',
    category_label: 'Term Life',
    min_age: 18,
    max_age: 65,
    sum_insured_range: '₹25 Lakh to ₹10 Crore',
    starting_monthly_inr: 499,
    headline_benefit: 'Pure financial security with 100% tax-free death benefit for family.',
    features: [
      'Zero maturity deductions',
      'Accelerated terminal illness cover',
      'Spouse waiver of premium add-on',
    ],
    popular: true,
  },
  {
    id: 2,
    slug: 'clearview-health-individual',
    name: 'Clearview Health Individual',
    category: 'health',
    category_label: 'Health',
    min_age: 18,
    max_age: 65,
    sum_insured_range: '₹3 Lakh to ₹50 Lakh',
    starting_monthly_inr: 899,
    headline_benefit: 'Zero room rent caps, unlimited restoration, and 10,000+ cashless hospitals.',
    features: [
      '100% reload of sum insured',
      '60 days pre / 180 days post hospital',
      'Annual free health checkup',
    ],
    popular: true,
  },
  {
    id: 3,
    slug: 'clearview-family-floater',
    name: 'Clearview Family Floater',
    category: 'health',
    category_label: 'Health',
    min_age: 18,
    max_age: 65,
    sum_insured_range: '₹5 Lakh to ₹1 Crore',
    starting_monthly_inr: 1450,
    headline_benefit:
      'One single comprehensive health umbrella covering self, spouse, and up to 4 children.',
    features: [
      'Maternity & newborn cover after 2 yrs',
      'Air ambulance included',
      'No-claim bonus up to 100%',
    ],
  },
  {
    id: 4,
    slug: 'roadwise-private-car',
    name: 'Roadwise Private Car Insurance',
    category: 'motor',
    category_label: 'Motor',
    min_age: 18,
    max_age: 80,
    sum_insured_range: 'Market IDV (Up to ₹50 Lakh)',
    starting_monthly_inr: 650,
    headline_benefit: 'Zero-depreciation bumper-to-bumper protection with 24x7 roadside assist.',
    features: [
      'Engine & gearbox protection',
      'Consumables expense cover',
      'Return-to-invoice rider',
    ],
    popular: true,
  },
  {
    id: 5,
    slug: 'lifeguard-critical-illness',
    name: 'Lifeguard Critical Illness',
    category: 'health',
    category_label: 'Critical Illness',
    min_age: 18,
    max_age: 60,
    sum_insured_range: '₹5 Lakh to ₹50 Lakh',
    starting_monthly_inr: 580,
    headline_benefit:
      'Instant lump-sum payout on diagnosis of 36 critical illnesses like cancer or stroke.',
    features: [
      'Lump-sum direct payout',
      'No hospitalisation bill proofs needed',
      'Second medical opinion',
    ],
  },
  {
    id: 6,
    slug: 'silverline-senior-health',
    name: 'Silverline Senior Health',
    category: 'health',
    category_label: 'Senior Health',
    min_age: 60,
    max_age: 80,
    sum_insured_range: '₹3 Lakh to ₹25 Lakh',
    starting_monthly_inr: 2100,
    headline_benefit:
      'Specially crafted for parents with reduced 1-year pre-existing waiting periods.',
    features: [
      'AYUSH & homecare treatment',
      'Cataract and joint replacement limits',
      'Dedicated elderly care manager',
    ],
  },
  {
    id: 7,
    slug: 'sentinel-personal-accident',
    name: 'Sentinel Personal Accident',
    category: 'property',
    category_label: 'Accident',
    min_age: 18,
    max_age: 70,
    sum_insured_range: '₹5 Lakh to ₹2 Crore',
    starting_monthly_inr: 180,
    headline_benefit:
      'Worldwide 24-hour protection against accidental death and permanent disability.',
    features: [
      '100% SI on permanent disability',
      'Weekly income benefit during recovery',
      'Children education grant',
    ],
  },
  {
    id: 8,
    slug: 'netguard-personal-cyber',
    name: 'Netguard Personal Cyber',
    category: 'cyber',
    category_label: 'Cyber Shield',
    min_age: 18,
    max_age: 75,
    sum_insured_range: '₹50,000 to ₹10 Lakh',
    starting_monthly_inr: 120,
    headline_benefit:
      'Safeguard your family against UPI frauds, identity theft, malware, and social extortion.',
    features: [
      'UPI & bank phishing compensation',
      'Legal defense & cyber lawyer fees',
      'Data restoration costs',
    ],
  },
];

export const INITIAL_THREADS: ConversationThread[] = [
  {
    id: 'thread-1',
    title: 'Clearview Health waiting periods',
    timestamp: '10:45 AM',
    category: 'today',
    messages: [
      {
        id: 'm-1',
        role: 'user',
        content: 'What is the waiting period for pre-existing disease in Clearview Health?',
        timestamp: '10:45 AM',
      },
      {
        id: 'm-2',
        role: 'assistant',
        content:
          'According to the **Clearview Health Individual** policy document (*Section 6. Waiting Periods and Policy Term*):\n\nPre-existing diseases have a standard **36-month waiting period** from the inception of the policy. Specific listed ailments (such as cataract, hernia, joint replacement) have a **24-month waiting period**.\n\nEmergency accidental injuries are covered with **zero waiting period** from day 1.',
        timestamp: '10:45 AM',
        citations: [
          'Clearview Health Individual > 6. Waiting Periods and Policy Term',
          'Clearview Health Individual > 10. Frequently Asked Questions',
        ],
        tool_invocations: [
          {
            tool: 'search_policy_docs',
            summary: 'Searched Clearview Health clauses for pre-existing waiting periods.',
          },
        ],
      },
    ],
  },
  {
    id: 'thread-2',
    title: 'Vehicle bumper claim status',
    timestamp: 'Yesterday',
    category: 'previous_7_days',
    messages: [
      {
        id: 'm-3',
        role: 'user',
        content: 'Check my car repair claim status for CLM-2026-9430.',
        timestamp: 'Yesterday, 3:20 PM',
      },
      {
        id: 'm-4',
        role: 'assistant',
        content:
          'Here is the current status of your claim:\n\n- **Claim ID:** #CLM-2026-9430\n- **Policy:** Roadwise Private Car (HAL-POL-2026-12059)\n- **Status:** `Under Review`\n- **Claimed Amount:** ₹32,000\n- **Adjuster Note:** *Surveyor inspected authorized workshop estimate. Final approval pending invoice clearance.*',
        timestamp: 'Yesterday, 3:20 PM',
        tool_invocations: [
          {
            tool: 'get_claim_status',
            summary: 'Retrieved adjuster report for Claim #CLM-2026-9430.',
          },
        ],
      },
    ],
  },
];

// ─── Auth ────────────────────────────────────────────────────────────────────

const MOCK_TOKEN_SET: AuthTokens = {
  access_token: 'mock_jwt_token',
  refresh_token: 'mock_refresh',
  token_type: 'bearer',
};


export async function loginApi(
  email: string,
  password: string
): Promise<{ user: UserProfile; tokens: AuthTokens }> {

  // Always remove any previous authentication token.
  clearToken();

  const normalizedEmail = email.trim().toLowerCase();

  let res: Response;

  try {
    res = await fetch(`${API_BASE_URL}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: normalizedEmail,
        password,
      }),
    });
  } catch {
    throw new Error(
      'Cannot connect to the server. Please check your connection and try again.'
    );
  }

  const data = await res.json().catch(() => ({}));

  // Never create a mock user when login fails.
  if (!res.ok) {
    const error = new Error(
      typeof data.detail === 'string'
        ? data.detail
        : data.detail?.message || 'Login failed.'
    ) as Error & { status?: number; code?: string };

    error.status = res.status;
    error.code = data.detail?.code;

    if (
      res.status === 404 ||
      error.code === 'USER_NOT_FOUND'
    ) {
      error.message =
        'No account found with this email. Please register first.';
    } else if (res.status === 401) {
      error.message = 'Incorrect email or password. Please try again.';
    }

    throw error;
  }

  const tokens: AuthTokens = data;

  if (!tokens.access_token) {
    throw new Error('Invalid authentication response from server.');
  }

  // Verify the JWT by requesting the authenticated user profile.
  let meRes: Response;

  try {
    meRes = await fetch(`${API_BASE_URL}/users/me`, {
      headers: {
        Authorization: `Bearer ${tokens.access_token}`,
      },
    });
  } catch {
    throw new Error(
      'Unable to verify your account. Please try again.'
    );
  }

  if (!meRes.ok) {
    clearToken();
    throw new Error(
      'Authentication verification failed. Please sign in again.'
    );
  }

  const u = await meRes.json();

  const profile: UserProfile = {
    id: u.id,
    name: u.full_name || u.email.split('@')[0],
    email: u.email,
    role: u.role || 'user',
    phone: u.phone || '',
    age: u.age || 34,
    city: u.city || '',
    state: u.state || '',
    occupation: u.occupation || '',
    annual_income: u.annual_income || 0,
    smoker: u.smoker ?? false,
    existing_conditions: u.existing_conditions || [],
  };

  // Store token only after successful profile verification.
  storeToken(tokens.access_token);

  return {
    user: profile,
    tokens,
  };
}


export async function registerApi(
  payload: RegisterPayload
): Promise<{ user: UserProfile; tokens: AuthTokens }> {
  try {
    const res = await fetch(`${API_BASE_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      const tokens: AuthTokens = await res.json();
      storeToken(tokens.access_token);

      const meRes = await fetch(`${API_BASE_URL}/users/me`, {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      });

      if (meRes.ok) {
        const u = await meRes.json();
        const profile: UserProfile = {
          id: u.id,
          name: u.full_name || payload.full_name,
          email: u.email,
          role: u.role || 'user',
          phone: u.phone || payload.phone || '+91 98765 43210',
          age: u.age || 30,
          city: u.city || payload.city || 'Bengaluru',
          state: u.state || payload.state || 'Karnataka',
          occupation: u.occupation || payload.occupation || 'Engineer',
          annual_income: u.annual_income || payload.annual_income || 1800000,
          smoker: u.smoker ?? (payload.smoker || false),
          existing_conditions: u.existing_conditions || payload.existing_conditions || [],
        };
        return { user: profile, tokens };
      }
    } else {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Registration failed');
    }
  } catch (err: any) {
    if (err?.message && err.message !== 'Failed to fetch') {
      throw err;
    }
    console.warn('[registerApi] backend unreachable, using offline mock registration');
  }

  clearToken();
  const created: UserProfile = {
    id: Date.now(),
    name: payload.full_name,
    email: payload.email,
    phone: payload.phone || '+91 98765 00000',
    age: payload.dob ? new Date().getFullYear() - new Date(payload.dob).getFullYear() : 30,
    city: payload.city || 'Bengaluru',
    state: payload.state || 'Karnataka',
    occupation: payload.occupation || 'Software Consultant',
    annual_income: payload.annual_income || 1800000,
    smoker: payload.smoker || false,
    existing_conditions: payload.existing_conditions || [],
  };
  return { user: created, tokens: MOCK_TOKEN_SET };
}

// ─── Policies / Claims / Catalog ─────────────────────────────────────────────

export async function fetchUserPoliciesApi(): Promise<PurchasedPolicy[]> {
  if (!hasRealToken()) return [];
  const res = await fetch(`${API_BASE_URL}/policies/`, {
    headers: { Authorization: `Bearer ${getStoredToken()}` },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch policies (HTTP ${res.status})`);
  }
  const data = await res.json();
  return Array.isArray(data) ? (data as PurchasedPolicy[]) : [];
}

export async function fetchUserClaimsApi(): Promise<ClaimRecord[]> {
  if (!hasRealToken()) return [];
  const res = await fetch(`${API_BASE_URL}/claims/`, {
    headers: { Authorization: `Bearer ${getStoredToken()}` },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch claims (HTTP ${res.status})`);
  }
  const data = await res.json();
  return Array.isArray(data) ? (data as ClaimRecord[]) : [];
}

export async function submitClaimApi(payload: {
  policy_id: number;
  document_name: string;
  amount_requested: number;
}): Promise<ClaimRecord> {
  if (!hasRealToken()) {
    throw new Error('Authentication required to submit a claim.');
  }
  const res = await fetch(`${API_BASE_URL}/claims/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${getStoredToken()}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.detail || `Failed to submit claim (HTTP ${res.status})`);
  }
  return data as ClaimRecord;
}

function buildLocalQuoteFallback(
  productSlug: string,
  sumInsured: number,
  frequency: string,
  user: UserProfile,
  product?: CatalogProduct
): PolicyQuoteResponse {
  const age = user.age || 30;
  const minAge = product?.min_age ?? 18;
  const maxAge = product?.max_age ?? 65;
  const minSi = product?.min_sum_insured ?? 100000;
  const maxSi = product?.max_sum_insured ?? 50000000;

  const reasons: string[] = [];
  let eligible = true;
  if (age < minAge) {
    eligible = false;
    reasons.push(`Applicant age (${age}) is below minimum entry age (${minAge}).`);
  } else if (age > maxAge) {
    eligible = false;
    reasons.push(`Applicant age (${age}) exceeds maximum entry age (${maxAge}).`);
  }
  if (sumInsured < minSi) {
    eligible = false;
    reasons.push(`Requested cover (INR ${sumInsured.toLocaleString('en-IN')}) is below minimum allowed.`);
  } else if (sumInsured > maxSi) {
    eligible = false;
    reasons.push(`Requested cover (INR ${sumInsured.toLocaleString('en-IN')}) exceeds maximum allowed.`);
  }
  if (eligible) {
    reasons.push('Applicant meets all eligibility criteria for this policy.');
  }

  const rates: Record<string, number> = {
    'anchor-term-life': 1.25,
    'clearview-health-individual': 14.5,
    'clearview-family-floater': 22.0,
    'lifeguard-critical-illness': 8.0,
    'silverline-senior-health': 38.0,
    'sentinel-personal-accident': 1.8,
    'roadwise-private-car': 28.0,
    'netguard-personal-cyber': 6.5,
    'roadwise-two-wheeler': 22.0,
    'keystone-home-shield': 1.6,
    'wayfarer-international-travel': 3.2,
  };
  const baseRate = rates[productSlug] ?? 10.0;
  const ageFactor =
    age < 25 ? 0.85 : age <= 35 ? 1.0 : age <= 45 ? 1.35 : age <= 55 ? 1.85 : age <= 65 ? 2.5 : 3.5;
  const smokerLoading = user.smoker ? 20 : 0;
  const condLoading = user.existing_conditions?.length > 0 ? 25 : 0;

  const loaded =
    (sumInsured / 1000) *
    baseRate *
    ageFactor *
    (1 + smokerLoading / 100) *
    (1 + condLoading / 100);
  const annualNet = Math.round(loaded * 100) / 100;
  const gst = Math.round(annualNet * 0.18 * 100) / 100;
  const totalAnnual = Math.round((annualNet + gst) * 100) / 100;
  const freqMap: Record<string, number> = {
    annual: 1.0,
    'half-yearly': 0.51,
    quarterly: 0.26,
    monthly: 0.088,
  };
  const instalment = Math.round(totalAnnual * (freqMap[frequency] ?? 1.0) * 100) / 100;

  return {
    eligibility: {
      eligible,
      product_slug: productSlug,
      product_name: product?.name ?? productSlug,
      age,
      reasons,
    },
    quote: {
      product_slug: productSlug,
      product_name: product?.name ?? productSlug,
      sum_insured: sumInsured,
      age,
      smoker_loading_pct: smokerLoading,
      condition_loading_pct: condLoading,
      annual_net_premium: annualNet,
      gst_18_pct: gst,
      total_annual_premium: totalAnnual,
      frequency,
      instalment_premium: instalment,
    },
  };
}

export async function previewPolicyQuoteApi(
  productSlug: string,
  sumInsured: number,
  frequency: string,
  user: UserProfile,
  product?: CatalogProduct
): Promise<PolicyQuoteResponse> {
  try {
    if (hasRealToken()) {
      const res = await fetch(`${API_BASE_URL}/policies/quote`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getStoredToken()}`,
        },
        body: JSON.stringify({
          product_slug: productSlug,
          sum_insured: sumInsured,
          frequency,
        }),
      });
      if (res.ok) {
        return (await res.json()) as PolicyQuoteResponse;
      }
    }
  } catch (e) {
    console.warn('previewPolicyQuoteApi offline fallback', e);
  }
  return buildLocalQuoteFallback(productSlug, sumInsured, frequency, user, product);
}

export async function purchasePolicyApi(
  productSlug: string,
  sumInsured: number,
  frequency: string = 'annual',
  nomineeName?: string,
  nomineeRelation?: string
) {
  if (!hasRealToken()) return null;

  const res = await fetch(`${API_BASE_URL}/policies/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${getStoredToken()}`,
    },
    body: JSON.stringify({
      product_slug: productSlug,
      sum_insured: sumInsured,
      frequency,
      nominee_name: nomineeName,
      nominee_relation: nomineeRelation,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reasons = data?.detail?.reasons;
    const msg =
      Array.isArray(reasons) && reasons.length > 0
        ? reasons.join(' ')
        : typeof data?.detail === 'string'
        ? data.detail
        : data?.detail?.message || 'Unable to issue policy. Please check eligibility.';
    throw new Error(msg);
  }
  return data;
}

export async function fetchCatalogProductsApi(): Promise<CatalogProduct[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/products/`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) return data as CatalogProduct[];
    }
  } catch (e) {
    console.warn('fetchCatalogProductsApi offline fallback', e);
  }
  return CATALOG_PRODUCTS;
}

// ─── Admin Claims Management ─────────────────────────────────────────────────

export async function fetchAdminClaimsApi(): Promise<AdminClaimRecord[]> {
  if (!hasRealToken()) {
    throw new Error('Admin authentication required.');
  }
  const res = await fetch(`${API_BASE_URL}/admin/claims`, {
    headers: { Authorization: `Bearer ${getStoredToken()}` },
  });
  const data = await res.json().catch(() => []);
  if (!res.ok) {
    throw new Error(data?.detail || `Failed to load claims (HTTP ${res.status})`);
  }
  return Array.isArray(data) ? (data as AdminClaimRecord[]) : [];
}

export async function updateAdminClaimStatusApi(
  claimId: number,
  status: string,
  amountApproved?: number | null
): Promise<AdminClaimRecord> {
  if (!hasRealToken()) {
    throw new Error('Admin authentication required.');
  }
  const body: Record<string, any> = { status };
  if (amountApproved !== undefined && amountApproved !== null && !Number.isNaN(amountApproved)) {
    body.amount_approved = amountApproved;
  }

  const res = await fetch(`${API_BASE_URL}/admin/claims/${claimId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${getStoredToken()}`,
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.detail || `Failed to update claim #${claimId}`);
  }
  return data as AdminClaimRecord;
}

// ─── Conversations ───────────────────────────────────────────────────────────

const formatTime = (iso?: string) =>
  iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';

// GET /chat/conversations
export async function fetchUserConversationsApi(): Promise<ConversationThread[]> {
  try {
    if (!hasRealToken()) return INITIAL_THREADS;
    const res = await fetch(`${API_BASE_URL}/chat/conversations`, {
      headers: { Authorization: `Bearer ${getStoredToken()}` },
    });
    if (res.ok) {
      const rawList = await res.json();
      if (Array.isArray(rawList)) {
        return rawList.map((c: any) => ({
          id: String(c.id),
          title: c.title || 'Insurance Consultation',
          timestamp: formatTime(c.created_at) || 'Recently',
          category: 'today' as const,
          messages: [],
        }));
      }
    } else {
      console.warn('[fetchUserConversationsApi] HTTP', res.status);
    }
  } catch (e) {
    console.warn('fetchUserConversationsApi offline fallback', e);
  }
  return hasRealToken() ? [] : INITIAL_THREADS;
}

// GET /chat/conversations/{conversation_id}
export async function fetchConversationHistoryApi(
  convId: number | string
): Promise<ChatMessage[]> {
  try {
    if (!hasRealToken()) return [];
    const numId = toNumericId(convId);
    if (!numId) return [];
    const res = await fetch(`${API_BASE_URL}/chat/conversations/${numId}`, {
      headers: { Authorization: `Bearer ${getStoredToken()}` },
    });
    if (res.ok) {
      const data = await res.json();
      return (data.messages || []).map((m: any) => ({
        id: `m-${m.id}`,
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.content,
        timestamp: formatTime(m.created_at),
        tool_invocations: m.tool_name
          ? [{ tool: m.tool_name, summary: `Ran ${m.tool_name}` }]
          : undefined,
      }));
    } else {
      console.warn('[fetchConversationHistoryApi] HTTP', res.status);
    }
  } catch (e) {
    console.warn('fetchConversationHistoryApi offline fallback', e);
  }
  return [];
}

// DELETE /chat/conversations/{conversation_id}
export async function deleteConversationApi(convId: number | string): Promise<boolean> {
  try {
    if (!hasRealToken()) return true;
    const numId = toNumericId(convId);
    if (!numId) return true;
    const res = await fetch(`${API_BASE_URL}/chat/conversations/${numId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${getStoredToken()}` },
    });
    return res.ok || res.status === 204;
  } catch (e) {
    console.warn('deleteConversationApi error', e);
    return false;
  }
}

// ─── Chat: POST /chat/ ───────────────────────────────────────────────────────

export type AssistantResult = {
  reply: string;
  conversation_id?: number;
  citations?: string[];
  tool_invocations?: { tool: string; summary: string }[];
  recommendation_card?: any;
};

export async function askAssistantApi(
  query: string,
  conversationId?: string | number,
  fastMode: boolean = false
): Promise<AssistantResult> {
  // Mock / demo logins can never be accepted by the backend
  if (!hasRealToken()) {
    console.warn('[askAssistantApi] no real token, using mock reply. Log in against the running backend.');
    return mockAssistantReply(query);
  }

  const body = {
    message: query,
    conversation_id: toNumericId(conversationId) ?? 0, // 0 = start a new conversation
    fast_mode: fastMode,
  };
  console.log('[askAssistantApi] POST /chat/', body);

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/chat/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getStoredToken()}`,
      },
      body: JSON.stringify(body),
    });
  } catch (err: any) {
    throw new Error(
      `Cannot reach ${API_BASE_URL} (${err?.message}). Is the server running and CORS enabled?`
    );
  }

  if (res.status === 401) {
    clearToken();
    throw new Error('Session expired. Please log in again.');
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  }

  const data = await res.json();
  console.log('[askAssistantApi] response', data);

  const reply = data.reply ?? data.response ?? data.answer ?? data.content ?? data.message;
  if (!reply) {
    throw new Error(`No reply field in response: ${JSON.stringify(data)}`);
  }

  return {
    reply: String(reply),
    conversation_id: data.conversation_id,
    citations: data.citations || [],
    tool_invocations: (data.tool_executions || []).map((t: any) => ({
      tool: t.tool,
      summary: `Executed ${t.tool} with server-side validation.`,
    })),
    recommendation_card: data.recommendation_card,
  };
}

// ─── Offline mock replies (used only when there is no real token) ────────────

function mockAssistantReply(query: string): AssistantResult {
  const qLower = query.toLowerCase().trim();

  if (['no', 'no.', 'no thanks', 'no thank you', 'nope', 'nothing', 'nothing else', "that's all", 'im good', "i'm good"].includes(qLower)) {
    return {
      reply: `Sounds good! Glad I could help.\n\nBefore you wrap up — based on your profile and our conversation, you might want to check out **Lifeguard Critical Illness Cover**. It pays an instant lump sum upon diagnosis of 36 major illnesses without needing hospital bills.\n\nI've shared a summary card below if you'd like to explore it later. Have a great day!`,
      recommendation_card: {
        slug: 'lifeguard-critical-illness',
        name: 'Lifeguard Critical Illness Cover',
        cover: '₹10 Lakh',
        premium: '₹708 / mo',
        tag: 'Suggested from our chat',
      },
    };
  }

  if (qLower.includes('compare') || qLower.includes('health')) {
    return {
      reply: `Here is a side-by-side comparison of AssureAI's flagship health plans:

| Coverage Feature | Clearview Health Individual | Clearview Family Floater | Silverline Senior Health |
|---|---|---|---|
| **Max Sum Insured** | ₹50 Lakh | ₹1 Crore | ₹25 Lakh |
| **Room Rent Cap** | Zero (Any room) | Zero (Any room) | 1% of Sum Insured |
| **Pre-Existing Waiting** | 36 Months | 36 Months | 12 Months (Special) |
| **Restore Benefit** | Unlimited 100% | Unlimited 100% | Single reload |
| **Annual Free Checkup**| Yes | Yes (all adults) | Yes + Geriatric Screen |

Would you like me to calculate your tailored annual premium or check your family's eligibility?`,
      citations: [
        'Clearview Health Individual > 2. Key Facts at a Glance',
        'Clearview Family Floater > 4. Coverage and Benefits',
        'Silverline Senior Health > 3. Eligibility Criteria',
      ],
      recommendation_card: {
        slug: 'clearview-health-individual',
        name: 'Clearview Health Individual',
        cover: '₹15,00,000',
        premium: '₹1,790 / mo',
        tag: 'Recommended for Age 34',
      },
      tool_invocations: [
        {
          tool: 'search_policy_docs',
          summary: 'Loaded comparative coverage metrics across Health plans.',
        },
      ],
    };
  }

  if (qLower.includes('claim') || qLower.includes('vehicle') || qLower.includes('accident')) {
    return {
      reply: `You can file an insurance claim directly through our portal in 3 easy steps:

1. **Verify Incident:** Ensure you have the incident date and a digital copy of your bill, discharge summary, or garage estimate.
2. **Submit Claim:** Open the **My Policies & Claims** hub and click **+ File a New Claim**.
3. **Cashless Tracking:** Once submitted, AssureAI's automated rules engine reviews the coverage clauses and updates your status in real-time.

You currently have **1 claim under review** (CLM-2026-9430 for Roadwise Car) and **1 active submitted claim**. Would you like me to open the claim filing wizard for you now?`,
      citations: [
        'Roadwise Private Car > 8. Claims: Conditions and Required Documents',
        'Clearview Health Individual > 8. Claims: Conditions and Required Documents',
      ],
      tool_invocations: [
        { tool: 'get_my_claims', summary: "Inspected user's active claims history." },
      ],
    };
  }

  if (qLower.includes('deductible') || qLower.includes('copay')) {
    return {
      reply: `In insurance, a **deductible** is the initial portion of an admissible claim amount that you agree to pay out-of-pocket before AssureAI covers the remainder.

- **Clearview Health Individual:** Features **₹0 compulsory deductible** on standard inpatient hospitalization.
- **Roadwise Private Car:** Has a mandatory regulatory deductible of **₹1,000** for claims under 1500cc engines (₹2,000 for higher displacement).
- **Copay Clause:** Zero copayment across all network cashless hospitals for individuals under age 60.

Would you like to review your deductible schedule for Policy #HAL-POL-2026-38194?`,
      citations: [
        'Insurance Terms Explained Simply > Deductible & Co-payment',
        'Clearview Health Individual > 4. Coverage and Benefits',
      ],
      tool_invocations: [
        { tool: 'search_policy_docs', summary: 'Queried glossary and deductible terms.' },
      ],
    };
  }

  return {
    reply: `Based on your policy documentation with **AssureAI**:

Your account is in good standing with **3 active policies** providing a total aggregate protection of **₹1,24,50,000**. 

- **Anchor Term Life:** Active until 2027 (₹1.0 Cr cover).
- **Clearview Health:** Next renewal on Oct 24, 2026 (₹15 Lakh cover).
- **Roadwise Private Car:** Expiring in 18 days (Renewal due Dec 01, 2026).

Is there any specific clause, benefit, or claim detail you would like me to break down?`,
    citations: [
      'Anchor Term Life Plan > 2. Key Facts at a Glance',
      'Clearview Health Individual > 7. Premium and Payment',
    ],
    tool_invocations: [
      { tool: 'get_my_policies', summary: 'Loaded verified policy status from database.' },
    ],
  };
}