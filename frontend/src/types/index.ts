// frontend/src/types/index.ts

export type PolicyCategory = 'health' | 'term_life' | 'motor' | 'travel' | 'property' | 'cyber';

export interface UserProfile {
  id: number;
  name: string;
  email: string;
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
  sum_insured_range: string;
  starting_monthly_inr: number;
  headline_benefit: string;
  features: string[];
  popular?: boolean;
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

