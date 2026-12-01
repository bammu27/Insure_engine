// frontend/src/types/index.ts

export type PolicyCategory = 'health' | 'term_life' | 'motor' | 'travel' | 'property' | 'cyber';

export interface UserProfile {
  id: number;
  name: string;
  email: string;
  role?: 'user' | 'admin' | string;
  phone: string;
  age: number;
  city: string;
  state: string;
  occupation: string;
  annual_income: number;
  smoker: boolean;
  existing_conditions: string[];
}

export interface RegisterPayload {
  email: string;
  password: string;
  full_name: string;
  phone?: string;
  dob?: string;
  gender?: string;
  city?: string;
  state?: string;
  occupation?: string;
  annual_income?: number;
  smoker?: boolean;
  existing_conditions?: string[];
}

export interface AuthTokens {
  access_token: string;
  refresh_token: string;
  token_type: string;
}

export interface PurchasedPolicy {
  id: number;
  policy_number: string;
  product_slug: string;
  product_name: string;
  category: PolicyCategory;
  sum_insured: number;
  premium_annual: number;
  frequency: string;
  status: 'active' | 'expiring_soon' | 'lapsed';
  start_date: string;
  renewal_date: string;
  nominee_name: string;
  nominee_relation: string;
}

export interface ClaimRecord {
  id: number;
  claim_number: string;
  policy_id: number;
  policy_name: string;
  category: PolicyCategory;
  incident_date: string;
  filed_date: string;
  claimed_amount: number;
  approved_amount?: number;
  document_name: string;
  status: 'submitted' | 'under_review' | 'approved' | 'paid' | 'rejected';
  adjuster_notes?: string;
}

export interface CatalogProduct {
  id: number;
  slug: string;
  name: string;
  category: PolicyCategory;
  category_label: string;
  min_age: number;
  max_age: number;
  min_sum_insured?: number;
  max_sum_insured?: number;
  default_sum_insured?: number;
  sum_insured_range: string;
  starting_monthly_inr: number;
  headline_benefit: string;
  features: string[];
  popular?: boolean;
}

export interface PolicyEligibilityResult {
  eligible: boolean;
  product_slug: string;
  product_name: string;
  age: number;
  reasons: string[];
}

export interface PolicyQuoteBreakdown {
  product_slug: string;
  product_name: string;
  sum_insured: number;
  age: number;
  smoker_loading_pct: number;
  condition_loading_pct: number;
  annual_net_premium: number;
  gst_18_pct: number;
  total_annual_premium: number;
  frequency: string;
  instalment_premium: number;
}

export interface PolicyQuoteResponse {
  eligibility: PolicyEligibilityResult;
  quote: PolicyQuoteBreakdown;
}

export interface AdminClaimRecord {
  id: number;
  claim_number: string;
  policy_id: number;
  policy_number: string;
  product_name: string;
  product_slug: string;
  sum_insured: number;
  user_id: number | null;
  user_name: string;
  user_email: string;
  user_phone: string;
  document_name: string;
  amount_requested: number;
  amount_approved: number | null;
  status: 'submitted' | 'under_review' | 'approved' | 'paid' | 'rejected';
  created_at: string | null;
  updated_at?: string | null;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  tool_invocations?: {
    tool: string;
    summary: string;
  }[];
  citations?: string[];
  recommendation_card?: {
    slug: string;
    name: string;
    cover: string;
    premium: string;
    tag: string;
  };
}

export interface ConversationThread {
  id: string;
  title: string;
  timestamp: string;
  category: 'today' | 'previous_7_days' | 'older';
  messages: ChatMessage[];
}

