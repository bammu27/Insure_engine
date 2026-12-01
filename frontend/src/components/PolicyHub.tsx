// frontend/src/components/PolicyHub.tsx
import React, { useState } from 'react';
import { 
  ArrowLeft, 
  ShieldCheck, 
  Activity, 
  Car, 
  HeartHandshake, 
  Plus, 
  Download, 
  MessageSquare, 
  ChevronRight, 
  FileText, 
  Calendar, 
  CreditCard, 
  Sparkles,
  ArrowUpRight,
  Filter,
  CheckCircle2,
  Clock,
  Layers,
  Search
} from 'lucide-react';
import type { PurchasedPolicy, ClaimRecord, CatalogProduct, UserProfile } from '../types';
import { ClaimTimeline } from './ClaimTimeline';

interface PolicyHubProps {
  initialTab?: 'policies' | 'claims' | 'catalog';
  policies: PurchasedPolicy[];
  claims: ClaimRecord[];
  catalog: CatalogProduct[];
  user: UserProfile;
  onBackToChat: () => void;
  onAskAi: (prompt: string) => void;
  onOpenFileClaimModal: () => void;
  onOpenBuyPolicyModal: (product?: CatalogProduct) => void;
}

export const PolicyHub: React.FC<PolicyHubProps> = ({
  initialTab = 'policies',
  policies,
  claims,
  catalog,
  user,
  onBackToChat,
  onAskAi,
  onOpenFileClaimModal,
  onOpenBuyPolicyModal,
}) => {
  const [activeTab, setActiveTab] = useState<'policies' | 'claims' | 'catalog'>(initialTab);
  const [catalogFilter, setCatalogFilter] = useState<string>('all');
  const [searchCatalog, setSearchCatalog] = useState('');

  React.useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Calculations for summary KPI strip
  const totalCoverage = policies.reduce((acc, p) => acc + p.sum_insured, 0);
  const totalPremium = policies.reduce((acc, p) => acc + p.premium_annual, 0);
  const paidClaims = claims.filter(c => c.status === 'paid');
  const totalClaimsSettled = paidClaims.reduce((acc, c) => acc + (c.approved_amount || 0), 0);
  const pendingClaimsCount = claims.filter(c => c.status === 'submitted' || c.status === 'under_review').length;

  const formatInr = (val: number) =>
    Number.isInteger(val)
      ? val.toLocaleString('en-IN')
      : val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const formatProtectionHeadline = (amount: number) => {
    if (amount <= 0) return '₹0';
    if (amount >= 10000000) return `₹${(amount / 10000000).toFixed(2)} Cr`;
    if (amount >= 100000) return `₹${(amount / 100000).toFixed(1)} Lakh`;
    return `₹${formatInr(amount)}`;
  };

  // Compute earliest upcoming renewal from user's actual policies
  const nextRenewalInfo = React.useMemo(() => {
    const dated = policies
      .map((p) => ({
        policy: p,
        dt: p.renewal_date ? new Date(`${p.renewal_date}T00:00:00`) : null,
      }))
      .filter((x): x is { policy: PurchasedPolicy; dt: Date } => x.dt !== null && !Number.isNaN(x.dt.getTime()))
      .sort((a, b) => a.dt.getTime() - b.dt.getTime());

    if (dated.length === 0) return null;
    const { policy, dt } = dated[0];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const daysLeft = Math.ceil((dt.getTime() - today.getTime()) / 86400000);
    const dateLabel = dt.toLocaleDateString('en-US', {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
    });
    return {
      dateLabel,
      productName: policy.product_name,
      daysLeft,
    };
  }, [policies]);

  const getCategoryIcon = (cat: string) => {
    switch (cat) {
      case 'health': return <Activity className="w-5 h-5 text-emerald-500" />;
      case 'term_life': return <ShieldCheck className="w-5 h-5 text-teal-600" />;
      case 'motor': return <Car className="w-5 h-5 text-blue-500" />;
      default: return <HeartHandshake className="w-5 h-5 text-purple-500" />;
    }
  };

  const filteredCatalog = catalog.filter(p => {
    const matchesFilter = catalogFilter === 'all' || p.category === catalogFilter;
    const matchesSearch = p.name.toLowerCase().includes(searchCatalog.toLowerCase()) || 
                          p.headline_benefit.toLowerCase().includes(searchCatalog.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  return (
    <div className="flex-1 flex flex-col h-[calc(100vh-3.5rem)] overflow-y-auto bg-[#F9FAFB] dark:bg-[#0B0F19] text-[#111827] dark:text-white">
      {/* Top Header & Navigation Strip */}
      <div className="border-b border-[#E5E7EB] dark:border-[#1F2937] bg-white dark:bg-[#111827] sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <button
              onClick={onBackToChat}
              className="p-2 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 transition-colors flex items-center space-x-1.5 text-xs font-semibold"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to AI Assistant</span>
            </button>
            <div>
              <h1 className="text-lg font-bold text-[#111827] dark:text-white">
                Policy & Claims Hub
              </h1>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Manage your active protection portfolio & tracked claim settlements
              </p>
            </div>
          </div>

          {/* Top Tabs */}
          <div className="flex items-center space-x-1 p-1 bg-gray-100 dark:bg-[#0B0F19] rounded-xl border border-gray-200 dark:border-gray-800 self-start sm:self-auto">
            <button
              onClick={() => setActiveTab('policies')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeTab === 'policies'
                  ? 'bg-white dark:bg-[#111827] text-brand-600 dark:text-emerald-400 shadow-sm'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              Purchased Policies ({policies.length})
            </button>
            <button
              onClick={() => setActiveTab('claims')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all relative ${
                activeTab === 'claims'
                  ? 'bg-white dark:bg-[#111827] text-brand-600 dark:text-emerald-400 shadow-sm'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              <span>Claims Center</span>
              {pendingClaimsCount > 0 && (
                <span className="ml-1.5 px-1.5 py-0.2 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 text-[10px] font-bold">
                  {pendingClaimsCount}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab('catalog')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeTab === 'catalog'
                  ? 'bg-white dark:bg-[#111827] text-brand-600 dark:text-emerald-400 shadow-sm'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              Explore All Plans
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6 w-full">
        {/* KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="p-4 rounded-2xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#1F2937] shadow-sm">
            <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
              Total Active Protection
            </div>
            <div className="text-xl sm:text-2xl font-bold text-[#111827] dark:text-white mt-1 tabular-nums">
              {formatProtectionHeadline(totalCoverage)}
            </div>
            <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-1 flex items-center">
              <ShieldCheck className="w-3.5 h-3.5 mr-1 flex-shrink-0" />
              <span>
                Across {policies.length} active {policies.length === 1 ? 'policy' : 'policies'}
              </span>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#1F2937] shadow-sm">
            <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
              Next Due Renewal
            </div>
            <div className="text-xl sm:text-2xl font-bold text-[#111827] dark:text-white mt-1">
              {nextRenewalInfo ? nextRenewalInfo.dateLabel : '—'}
            </div>
            <div className="text-[11px] text-amber-600 dark:text-amber-400 font-medium mt-1 flex items-center">
              <Clock className="w-3.5 h-3.5 mr-1 flex-shrink-0" />
              <span className="truncate">
                {nextRenewalInfo
                  ? `${nextRenewalInfo.productName} (${nextRenewalInfo.daysLeft >= 0 ? `${nextRenewalInfo.daysLeft} days left` : 'Overdue'})`
                  : 'No active policies'}
              </span>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#1F2937] shadow-sm">
            <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
              Annual Premium Outlay
            </div>
            <div className="text-xl sm:text-2xl font-bold text-[#111827] dark:text-white mt-1 tabular-nums">
              ₹{formatInr(totalPremium)}
            </div>
            <div className="text-[11px] text-gray-500 dark:text-gray-400 font-medium mt-1 flex items-center">
              <CreditCard className="w-3.5 h-3.5 mr-1 flex-shrink-0" />
              <span>GST (18%) included</span>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#1F2937] shadow-sm">
            <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
              Settled Claims Payout
            </div>
            <div className="text-xl sm:text-2xl font-bold text-[#111827] dark:text-white mt-1 tabular-nums">
              ₹{formatInr(totalClaimsSettled)}
            </div>
            <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-1 flex items-center">
              <CheckCircle2 className="w-3.5 h-3.5 mr-1 flex-shrink-0" />
              <span>
                {paidClaims.length > 0
                  ? `Across ${paidClaims.length} settled ${paidClaims.length === 1 ? 'claim' : 'claims'}`
                  : 'No claims settled yet'}
              </span>
            </div>
          </div>
        </div>

        {/* TAB 1: Purchased Policies */}
        {activeTab === 'policies' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#111827] dark:text-white">
                  Active Insurance Policies
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Comprehensive policy documents, terms, and digital ID cards
                </p>
              </div>

              <div className="flex items-center space-x-2 self-start sm:self-auto">
                <button
                  onClick={() => setActiveTab('catalog')}
                  className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#111827] hover:bg-gray-50 dark:hover:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 text-xs font-semibold transition-all"
                >
                  Browse Catalog
                </button>
                <button
                  onClick={() => onOpenBuyPolicyModal()}
                  className="px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-sm shadow-brand-500/20 transition-all flex items-center space-x-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Buy New Policy</span>
                </button>
              </div>
            </div>

            {policies.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-[#111827] border border-dashed border-gray-300 dark:border-gray-700 p-10 text-center space-y-3">
                <ShieldCheck className="w-10 h-10 text-brand-500 mx-auto opacity-80" />
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-[#111827] dark:text-white">
                    No active policies yet
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400 max-w-md mx-auto">
                    Get an instant actuarial quote and purchase health, term life, motor, or cyber protection in under 60 seconds.
                  </p>
                </div>
                <button
                  onClick={() => onOpenBuyPolicyModal()}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-sm transition-all"
                >
                  <Plus className="w-4 h-4" />
                  <span>Buy Your First Policy</span>
                </button>
              </div>
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {policies.map((policy) => (
                <div
                  key={policy.id}
                  className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#1F2937] p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-100 dark:border-gray-700">
                        {getCategoryIcon(policy.category)}
                      </div>
                      <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider ${
                        policy.status === 'active' 
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800' 
                          : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                      }`}>
                        {policy.status === 'expiring_soon' ? 'Renewal Due' : 'Active'}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-[#111827] dark:text-white leading-snug">
                        {policy.product_name}
                      </h3>
                      <p className="text-[11px] text-gray-400 font-mono mt-0.5">
                        {policy.policy_number}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-gray-100 dark:border-gray-800/80 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-gray-500 dark:text-gray-400">Sum Assured</span>
                        <span className="font-bold text-[#111827] dark:text-white tabular-nums">
                          ₹{(policy.sum_insured / 100000).toFixed(1)} Lakh
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-gray-500 dark:text-gray-400">Annual Premium</span>
                        <span className="font-semibold text-gray-800 dark:text-gray-200 tabular-nums">
                          ₹{formatInr(policy.premium_annual)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-gray-500 dark:text-gray-400">Renewal Date</span>
                        <span className="font-medium text-gray-700 dark:text-gray-300">
                          {policy.renewal_date}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-gray-500 dark:text-gray-400">Nominee</span>
                        <span className="font-medium text-gray-700 dark:text-gray-300">
                          {policy.nominee_name} ({policy.nominee_relation})
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-gray-100 dark:border-gray-800/80 mt-4 space-y-2">
                    <button
                      onClick={() => onAskAi(`Explain my coverage and exclusions for ${policy.product_name} (${policy.policy_number})`)}
                      className="w-full flex items-center justify-center space-x-1.5 py-2 px-3 rounded-xl bg-teal-50 dark:bg-teal-950/40 hover:bg-teal-100 dark:hover:bg-teal-900/40 border border-teal-200/60 dark:border-teal-800 text-brand-600 dark:text-emerald-400 text-xs font-semibold transition-all group"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-brand-500" />
                      <span>Ask AI about this policy</span>
                      <ArrowUpRight className="w-3 h-3 ml-0.5 group-hover:translate-x-0.5 transition-transform" />
                    </button>

                    <div className="flex items-center space-x-2">
                      <button
                        onClick={() => alert(`Downloading official e-Policy document for ${policy.policy_number}`)}
                        className="flex-1 py-1.5 px-2 rounded-lg bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 text-[11px] font-medium transition-colors flex items-center justify-center space-x-1"
                      >
                        <Download className="w-3 h-3" />
                        <span>Download PDF</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            )}
          </div>
        )}

        {/* TAB 2: Claims Center */}
        {activeTab === 'claims' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#111827] dark:text-white">
                  Claims Tracking & Adjudication Center
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Track real-time progress of submitted claims with assigned surveyor notes
                </p>
              </div>

              <button
                onClick={onOpenFileClaimModal}
                className="px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-sm shadow-brand-500/20 transition-all flex items-center space-x-1.5 self-start sm:self-auto"
              >
                <Plus className="w-4 h-4" />
                <span>+ File a New Claim</span>
              </button>
            </div>

            {claims.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-[#111827] border border-dashed border-gray-300 dark:border-gray-700 p-10 text-center space-y-3">
                <FileText className="w-10 h-10 text-brand-500 mx-auto opacity-80" />
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-[#111827] dark:text-white">
                    No claims filed yet
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400 max-w-md mx-auto">
                    All claims you submit against your active policies will appear here with real-time status tracking.
                  </p>
                </div>
                {policies.length > 0 && (
                  <button
                    onClick={onOpenFileClaimModal}
                    className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-sm transition-all"
                  >
                    <Plus className="w-4 h-4" />
                    <span>File a New Claim</span>
                  </button>
                )}
              </div>
            ) : (
            <div className="space-y-4">
              {claims.map((claim) => (
                <div
                  key={claim.id}
                  className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#1F2937] p-5 shadow-sm space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-gray-100 dark:border-gray-800">
                    <div className="flex items-center space-x-3">
                      <div className="p-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-100 dark:border-gray-700">
                        {getCategoryIcon(claim.category)}
                      </div>
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="font-mono text-xs font-bold text-[#111827] dark:text-white">
                            #{claim.claim_number}
                          </span>
                          <span className="text-gray-300 dark:text-gray-600">•</span>
                          <span className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                            {claim.policy_name}
                          </span>
                        </div>
                        <div className="text-[11px] text-gray-400 mt-0.5">
                          Incident Date: {claim.incident_date} • Filed on: {claim.filed_date}
                        </div>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-xs text-gray-400 font-medium">Claim Amount</div>
                      <div className="text-sm font-bold text-[#111827] dark:text-white tabular-nums">
                        ₹{claim.claimed_amount.toLocaleString('en-IN')}
                        {claim.approved_amount != null && claim.approved_amount > 0 && (
                          <span className="text-emerald-600 dark:text-emerald-400 text-xs font-semibold ml-1.5">
                            (Approved: ₹{claim.approved_amount.toLocaleString('en-IN')})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Step-by-Step Interactive Progress Tracker */}
                  <div className="px-2 py-1">
                    <ClaimTimeline status={claim.status} />
                  </div>

                  {/* Adjuster / Rules Engine Notes */}
                  {claim.adjuster_notes && (
                    <div className="p-3 rounded-xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200 dark:border-gray-800 text-xs text-gray-600 dark:text-gray-300 leading-relaxed flex items-start space-x-2">
                      <Sparkles className="w-4 h-4 text-brand-500 flex-shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold text-gray-900 dark:text-white mr-1">
                          Adjudication Update:
                        </span>
                        {claim.adjuster_notes}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between text-xs pt-2">
                    <div className="flex items-center space-x-1.5 text-gray-500 dark:text-gray-400 text-[11px]">
                      <FileText className="w-3.5 h-3.5" />
                      <span>Attached: <code className="font-mono">{claim.document_name}</code></span>
                    </div>

                    <button
                      onClick={() => onAskAi(`What is the next step or document needed for my claim ${claim.claim_number}?`)}
                      className="text-xs font-semibold text-brand-600 dark:text-emerald-400 hover:underline flex items-center space-x-1"
                    >
                      <span>Ask AI for details</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            )}
          </div>
        )}

        {/* TAB 3: Explore All Policies (Catalog) */}
        {activeTab === 'catalog' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#111827] dark:text-white">
                  AssureAI Product Catalog
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Explore IRDAI compliant health, life, motor, accident, and cyber protection plans
                </p>
              </div>

              {/* Search Bar */}
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="Search plan benefits..."
                  value={searchCatalog}
                  onChange={(e) => setSearchCatalog(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-white dark:bg-[#111827] border border-gray-200 dark:border-gray-800 text-xs text-[#111827] dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                />
              </div>
            </div>

            {/* Filter Chips */}
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'all', label: 'All Plans' },
                { id: 'health', label: 'Health' },
                { id: 'term_life', label: 'Term Life & Savings' },
                { id: 'motor', label: 'Motor' },
                { id: 'travel', label: 'Travel' },
                { id: 'cyber', label: 'Cyber' },
                { id: 'property', label: 'Property & Accident' },
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => setCatalogFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    catalogFilter === f.id
                      ? 'bg-brand-500 text-white shadow-sm'
                      : 'bg-white dark:bg-[#111827] text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-800 hover:bg-gray-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {/* Catalog Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredCatalog.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#1F2937] p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-brand-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 uppercase tracking-wider">
                        {item.category_label}
                      </span>
                      {item.popular && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                          ★ Most Popular
                        </span>
                      )}
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-[#111827] dark:text-white">
                        {item.name}
                      </h3>
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 leading-relaxed">
                        {item.headline_benefit}
                      </p>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-gray-100 dark:border-gray-800/80">
                      {item.features.map((feat, fidx) => (
                        <div key={fidx} className="flex items-center text-xs text-gray-600 dark:text-gray-300">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 mr-1.5 flex-shrink-0" />
                          <span>{feat}</span>
                        </div>
                      ))}
                    </div>

                    <div className="pt-2 text-xs">
                      <span className="text-gray-400">Sum Assured Range: </span>
                      <span className="font-semibold text-gray-800 dark:text-gray-200">{item.sum_insured_range}</span>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-gray-100 dark:border-gray-800/80 mt-4 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] text-gray-400">Starting from</div>
                      <div className="text-sm font-bold text-brand-600 dark:text-emerald-400 tabular-nums">
                        ₹{item.starting_monthly_inr} <span className="text-[10px] font-normal text-gray-400">/ mo</span>
                      </div>
                    </div>

                    <div className="flex items-center space-x-1.5">
                      <button
                        onClick={() => onAskAi(`Can you analyze the policy coverage, waiting period, and premium quote for ${item.name}?`)}
                        title="Analyze with AI"
                        className="px-2.5 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 text-xs font-semibold transition-all flex items-center space-x-1"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-brand-500" />
                        <span>Ask AI</span>
                      </button>

                      <button
                        onClick={() => onOpenBuyPolicyModal(item)}
                        className="px-3.5 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-sm shadow-brand-500/20 transition-all flex items-center space-x-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Buy Now</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
