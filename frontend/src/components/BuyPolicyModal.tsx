// frontend/src/components/BuyPolicyModal.tsx
import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  CreditCard,
  Smartphone,
  Building2,
  UserCheck,
  Sparkles,
  Loader2,
} from 'lucide-react';
import type {
  CatalogProduct,
  UserProfile,
  PolicyQuoteResponse,
  PurchasedPolicy,
} from '../types';
import { previewPolicyQuoteApi, purchasePolicyApi } from '../services/api';

interface BuyPolicyModalProps {
  isOpen: boolean;
  onClose: () => void;
  catalog: CatalogProduct[];
  initialProduct?: CatalogProduct | null;
  user: UserProfile;
  onPurchaseSuccess: (policy: PurchasedPolicy) => void;
}

type PaymentFrequency = 'annual' | 'half-yearly' | 'quarterly' | 'monthly';
type PaymentMethod = 'upi' | 'card' | 'netbanking';

function formatInrCompact(amount: number): string {
  if (amount >= 10000000) {
    const cr = amount / 10000000;
    return `₹${Number.isInteger(cr) ? cr : cr.toFixed(2)} Cr`;
  }
  if (amount >= 100000) {
    const l = amount / 100000;
    return `₹${Number.isInteger(l) ? l : l.toFixed(1)} Lakh`;
  }
  return `₹${amount.toLocaleString('en-IN')}`;
}

function getPresets(minSi: number, maxSi: number): number[] {
  const candidates = [
    100000, 300000, 500000, 1000000, 1500000, 2500000, 5000000, 10000000, 20000000, 50000000,
  ].filter((v) => v >= minSi && v <= maxSi);

  if (candidates.length <= 4) {
    const fallback = [minSi, Math.round((minSi + maxSi) / 2 / 50000) * 50000, maxSi];
    return Array.from(new Set([...candidates, ...fallback].filter((v) => v >= minSi && v <= maxSi))).slice(0, 4);
  }
  // Pick 4 evenly spaced candidates
  const step = (candidates.length - 1) / 3;
  return Array.from(new Set([0, 1, 2, 3].map((i) => candidates[Math.round(i * step)])));
}

export const BuyPolicyModal: React.FC<BuyPolicyModalProps> = ({
  isOpen,
  onClose,
  catalog,
  initialProduct,
  user,
  onPurchaseSuccess,
}) => {
  const [step, setStep] = useState<'configure' | 'checkout' | 'success'>('configure');
  const [selectedSlug, setSelectedSlug] = useState<string>('');
  const [sumInsured, setSumInsured] = useState<number>(1000000);
  const [frequency, setFrequency] = useState<PaymentFrequency>('annual');
  const [quoteData, setQuoteData] = useState<PolicyQuoteResponse | null>(null);
  const [isQuoting, setIsQuoting] = useState<boolean>(false);

  // Checkout step fields
  const [nomineeName, setNomineeName] = useState<string>('');
  const [nomineeRelation, setNomineeRelation] = useState<string>('Spouse');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [acceptedTerms, setAcceptedTerms] = useState<boolean>(true);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [issuedPolicy, setIssuedPolicy] = useState<PurchasedPolicy | null>(null);

  const selectedProduct = useMemo(
    () => catalog.find((p) => p.slug === selectedSlug) || initialProduct || catalog[0],
    [catalog, selectedSlug, initialProduct]
  );

  const minSi = selectedProduct?.min_sum_insured ?? 300000;
  const maxSi = selectedProduct?.max_sum_insured ?? 5000000;
  const sliderStep = maxSi >= 10000000 ? 500000 : maxSi >= 1000000 ? 100000 : 25000;
  const presets = useMemo(() => getPresets(minSi, maxSi), [minSi, maxSi]);

  // Reset modal when opened or initialProduct changes
  useEffect(() => {
    if (!isOpen) return;
    const prod = initialProduct || catalog[0];
    if (prod) {
      setSelectedSlug(prod.slug);
      const pMin = prod.min_sum_insured ?? 300000;
      const pMax = prod.max_sum_insured ?? 5000000;
      const pDef = prod.default_sum_insured ?? Math.min(Math.max(1000000, pMin), pMax);
      setSumInsured(pDef);
    }
    setFrequency('annual');
    setStep('configure');
    setSubmitError(null);
    setIssuedPolicy(null);
    setNomineeName(
      user.email === 'alexander.stone@example.com' ? 'Elena Stone' : ''
    );
    setNomineeRelation('Spouse');
    setAcceptedTerms(true);
  }, [isOpen, initialProduct, catalog, user.email]);

  // When user picks another product inside dropdown
  const handleProductChange = (slug: string) => {
    setSelectedSlug(slug);
    const prod = catalog.find((p) => p.slug === slug);
    if (prod) {
      const pMin = prod.min_sum_insured ?? 300000;
      const pMax = prod.max_sum_insured ?? 5000000;
      const pDef = prod.default_sum_insured ?? Math.min(Math.max(1000000, pMin), pMax);
      setSumInsured(pDef);
    }
    setSubmitError(null);
  };

  // Live quote & eligibility fetch (debounced)
  useEffect(() => {
    if (!isOpen || !selectedProduct) return;
    let cancelled = false;
    setIsQuoting(true);

    const timer = setTimeout(async () => {
      const res = await previewPolicyQuoteApi(
        selectedProduct.slug,
        sumInsured,
        frequency,
        user,
        selectedProduct
      );
      if (!cancelled) {
        setQuoteData(res);
        setIsQuoting(false);
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, selectedProduct, sumInsured, frequency, user]);

  if (!isOpen || !selectedProduct) return null;

  const isEligible = quoteData?.eligibility?.eligible ?? true;
  const eligibilityReasons = quoteData?.eligibility?.reasons ?? [];
  const quote = quoteData?.quote;

  const handleConfirmPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptedTerms) {
      setSubmitError('Please accept the IRDAI underwriting declaration to continue.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const result = await purchasePolicyApi(
        selectedProduct.slug,
        sumInsured,
        frequency,
        nomineeName,
        nomineeRelation
      );

      let createdPolicy: PurchasedPolicy;
      if (result && result.id) {
        createdPolicy = {
          id: result.id,
          policy_number: result.policy_number || `HAL-POL-2026-${90000 + result.id}`,
          product_slug: result.product_slug || selectedProduct.slug,
          product_name: result.product_name || selectedProduct.name,
          category: result.category || selectedProduct.category,
          sum_insured: result.sum_insured || sumInsured,
          premium_annual: result.premium_annual || result.premium || quote?.total_annual_premium || 12000,
          frequency: result.frequency || frequency,
          status: 'active',
          start_date: result.start_date || new Date().toISOString().split('T')[0],
          renewal_date:
            result.renewal_date ||
            new Date(Date.now() + 365 * 86400000).toISOString().split('T')[0],
          nominee_name: result.nominee_name || nomineeName.trim() || 'Nominee Beneficiary',
          nominee_relation: result.nominee_relation || nomineeRelation,
        };
      } else {
        // Offline demo fallback
        const mockId = Math.floor(100 + Math.random() * 900);
        createdPolicy = {
          id: mockId,
          policy_number: `HAL-POL-2026-${90000 + mockId}`,
          product_slug: selectedProduct.slug,
          product_name: selectedProduct.name,
          category: selectedProduct.category,
          sum_insured: sumInsured,
          premium_annual: quote?.total_annual_premium ?? 12000,
          frequency: frequency.replace('-', ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
          status: 'active',
          start_date: new Date().toISOString().split('T')[0],
          renewal_date: new Date(Date.now() + 365 * 86400000).toISOString().split('T')[0],
          nominee_name: nomineeName.trim() || 'Nominee Beneficiary',
          nominee_relation: nomineeRelation,
        };
      }

      setIssuedPolicy(createdPolicy);
      onPurchaseSuccess(createdPolicy);
      setStep('success');
    } catch (err: any) {
      setSubmitError(err?.message || 'Could not complete policy purchase. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#1F2937] rounded-2xl max-w-xl w-full max-h-[92vh] overflow-y-auto shadow-2xl relative">
        {/* Top Bar */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-white/95 dark:bg-[#111827]/95 backdrop-blur-md border-b border-gray-100 dark:border-gray-800">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 rounded-xl bg-brand-50 dark:bg-brand-950/50 text-brand-600 dark:text-teal-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#111827] dark:text-white leading-tight">
                {step === 'success' ? 'Policy Issued Instantly' : 'Buy Insurance Policy'}
              </h2>
              <p className="text-[11px] text-gray-500 dark:text-gray-400">
                {step === 'configure' && 'Step 1 of 2 • Configure cover & calculate actuarial quote'}
                {step === 'checkout' && 'Step 2 of 2 • Nominee details & instant payment'}
                {step === 'success' && 'IRDAI compliant digital policy active immediately'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          {/* ── STEP 1: CONFIGURE & QUOTE ────────────────────────────────────── */}
          {step === 'configure' && (
            <div className="space-y-5">
              {/* Product Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Select Insurance Plan
                </label>
                <select
                  value={selectedProduct.slug}
                  onChange={(e) => handleProductChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200 dark:border-gray-800 text-xs sm:text-sm font-medium text-[#111827] dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                >
                  {catalog.map((prod) => (
                    <option key={prod.slug} value={prod.slug}>
                      {prod.name} ({prod.category_label})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-relaxed pt-0.5">
                  {selectedProduct.headline_benefit}
                </p>
              </div>

              {/* Sum Insured Slider + Presets */}
              <div className="space-y-2.5 p-4 rounded-2xl bg-gray-50/80 dark:bg-[#0B0F19]/80 border border-gray-200/80 dark:border-gray-800">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                    Sum Insured (Coverage Amount)
                  </span>
                  <span className="text-sm font-bold text-brand-600 dark:text-emerald-400 tabular-nums">
                    {formatInrCompact(sumInsured)}
                  </span>
                </div>

                <input
                  type="range"
                  min={minSi}
                  max={maxSi}
                  step={sliderStep}
                  value={Math.min(Math.max(sumInsured, minSi), maxSi)}
                  onChange={(e) => setSumInsured(Number(e.target.value))}
                  className="w-full accent-teal-600 cursor-pointer"
                />

                <div className="flex items-center justify-between text-[10px] text-gray-400 tabular-nums">
                  <span>Min: {formatInrCompact(minSi)}</span>
                  <span>Max: {formatInrCompact(maxSi)}</span>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {presets.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setSumInsured(preset)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all tabular-nums ${
                        sumInsured === preset
                          ? 'bg-brand-500 text-white shadow-sm'
                          : 'bg-white dark:bg-[#111827] text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-800 hover:border-brand-500/40'
                      }`}
                    >
                      {formatInrCompact(preset)}
                    </button>
                  ))}
                </div>
              </div>

              {/* Payment Frequency */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Billing Frequency
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'annual', label: 'Annual', sub: 'Best value' },
                      { id: 'half-yearly', label: 'Half-Yearly', sub: '2x / yr' },
                      { id: 'quarterly', label: 'Quarterly', sub: '4x / yr' },
                      { id: 'monthly', label: 'Monthly', sub: '12x / yr' },
                    ] as const
                  ).map((freq) => (
                    <button
                      key={freq.id}
                      type="button"
                      onClick={() => setFrequency(freq.id)}
                      className={`p-2 rounded-xl border text-center transition-all ${
                        frequency === freq.id
                          ? 'bg-teal-50 dark:bg-teal-950/40 border-brand-500 text-brand-700 dark:text-emerald-300 shadow-sm'
                          : 'bg-white dark:bg-[#0B0F19] border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800/60'
                      }`}
                    >
                      <div className="text-xs font-semibold">{freq.label}</div>
                      <div className="text-[10px] text-gray-400">{freq.sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Actuarial Quote & Eligibility Box */}
              <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#0B0F19] overflow-hidden">
                {/* Eligibility Strip */}
                <div
                  className={`px-4 py-2.5 flex items-start space-x-2 text-xs border-b ${
                    isEligible
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200/60 dark:border-emerald-800/40 text-emerald-800 dark:text-emerald-300'
                      : 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-200/60 dark:border-rose-800/40 text-rose-800 dark:text-rose-300'
                  }`}
                >
                  {isEligible ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
                  )}
                  <div className="flex-1">
                    <span className="font-semibold">
                      {isEligible
                        ? `Eligible (Age ${user.age} • Entry ${selectedProduct.min_age}–${selectedProduct.max_age} yrs)`
                        : 'Eligibility Check Failed'}
                    </span>
                    {!isEligible && eligibilityReasons.length > 0 && (
                      <p className="text-[11px] mt-0.5 opacity-90">{eligibilityReasons.join(' ')}</p>
                    )}
                  </div>
                </div>

                {/* Quote Breakdown */}
                <div className="p-4 space-y-2 text-xs">
                  {isQuoting && !quote ? (
                    <div className="flex items-center justify-center py-4 text-gray-400 space-x-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Calculating actuarial premium...</span>
                    </div>
                  ) : quote ? (
                    <>
                      <div className="flex justify-between text-gray-600 dark:text-gray-400">
                        <span>Base Annual Premium (Age {quote.age})</span>
                        <span className="font-medium text-gray-900 dark:text-gray-200 tabular-nums">
                          ₹{quote.annual_net_premium.toLocaleString('en-IN')}
                        </span>
                      </div>
                      {(quote.smoker_loading_pct > 0 || quote.condition_loading_pct > 0) && (
                        <div className="flex justify-between text-[11px] text-amber-600 dark:text-amber-400">
                          <span>Underwriting Loadings Applied</span>
                          <span>
                            {[
                              quote.smoker_loading_pct > 0 ? `Smoker +${quote.smoker_loading_pct}%` : '',
                              quote.condition_loading_pct > 0
                                ? `Health +${quote.condition_loading_pct}%`
                                : '',
                            ]
                              .filter(Boolean)
                              .join(', ')}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between text-gray-600 dark:text-gray-400">
                        <span>GST (18%)</span>
                        <span className="font-medium text-gray-900 dark:text-gray-200 tabular-nums">
                          ₹{quote.gst_18_pct.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="pt-2 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between">
                        <div>
                          <div className="font-bold text-gray-900 dark:text-white">
                            {frequency === 'annual'
                              ? 'Total Annual Premium'
                              : `${frequency.replace('-', ' ').replace(/\b\w/g, (c) => c.toUpperCase())} Instalment`}
                          </div>
                          {frequency !== 'annual' && (
                            <div className="text-[10px] text-gray-400">
                              Annual Total: ₹{quote.total_annual_premium.toLocaleString('en-IN')}
                            </div>
                          )}
                        </div>
                        <div className="text-lg font-bold text-brand-600 dark:text-emerald-400 tabular-nums">
                          ₹{quote.instalment_premium.toLocaleString('en-IN')}
                        </div>
                      </div>
                    </>
                  ) : null}
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end space-x-2.5 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!isEligible || !quote}
                  onClick={() => setStep('checkout')}
                  className="px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold shadow-sm shadow-brand-500/20 transition-all flex items-center space-x-1.5"
                >
                  <span>Proceed to Nominee &amp; Pay</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* ── STEP 2: NOMINEE & PAYMENT ────────────────────────────────────── */}
          {step === 'checkout' && (
            <form onSubmit={handleConfirmPurchase} className="space-y-4">
              {/* Order Summary Pill */}
              <div className="p-3.5 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/70 dark:border-teal-800/40 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-[#111827] dark:text-white">
                    {selectedProduct.name}
                  </div>
                  <div className="text-[11px] text-gray-600 dark:text-gray-400">
                    Cover: {formatInrCompact(sumInsured)} • {frequency.replace('-', ' ')} billing
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-gray-500 dark:text-gray-400">Payable Today</div>
                  <div className="text-sm font-bold text-brand-600 dark:text-emerald-400 tabular-nums">
                    ₹{(quote?.instalment_premium ?? 0).toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              {/* Policyholder Summary */}
              <div className="p-3.5 rounded-xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200/80 dark:border-gray-800 space-y-1 text-xs">
                <div className="flex items-center space-x-1.5 font-semibold text-gray-800 dark:text-gray-200">
                  <UserCheck className="w-3.5 h-3.5 text-brand-500" />
                  <span>Insured Policyholder</span>
                </div>
                <div className="text-gray-600 dark:text-gray-400">
                  {user.name} • Age {user.age} • {user.city}, {user.state}
                </div>
              </div>

              {/* Nominee Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                    Nominee Full Name
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Elena Stone"
                    value={nomineeName}
                    onChange={(e) => setNomineeName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200 dark:border-gray-800 text-xs sm:text-sm text-[#111827] dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                    Relationship
                  </label>
                  <select
                    value={nomineeRelation}
                    onChange={(e) => setNomineeRelation(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200 dark:border-gray-800 text-xs sm:text-sm text-[#111827] dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                  >
                    <option value="Spouse">Spouse</option>
                    <option value="Parent">Parent</option>
                    <option value="Child">Child</option>
                    <option value="Sibling">Sibling</option>
                    <option value="Other Family">Other Family</option>
                  </select>
                </div>
              </div>

              {/* Payment Method */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Payment Method
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'upi', label: 'UPI Instant', icon: Smartphone },
                      { id: 'card', label: 'Credit / Debit', icon: CreditCard },
                      { id: 'netbanking', label: 'NetBanking', icon: Building2 },
                    ] as const
                  ).map((m) => {
                    const Icon = m.icon;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPaymentMethod(m.id)}
                        className={`p-2.5 rounded-xl border flex flex-col items-center justify-center space-y-1 transition-all ${
                          paymentMethod === m.id
                            ? 'bg-teal-50 dark:bg-teal-950/40 border-brand-500 text-brand-700 dark:text-emerald-300'
                            : 'bg-white dark:bg-[#0B0F19] border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span className="text-[11px] font-semibold">{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Declaration */}
              <label className="flex items-start space-x-2.5 text-[11px] text-gray-600 dark:text-gray-400 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                />
                <span>
                  I confirm that my age, health, and underwriting details are accurate, and I accept
                  AssureAI&apos;s IRDAI digital policy terms &amp; waiting periods.
                </span>
              </label>

              {submitError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-start space-x-2">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setSubmitError(null);
                    setStep('configure');
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors flex items-center space-x-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-60 text-white text-xs font-semibold shadow-sm shadow-brand-500/20 transition-all flex items-center space-x-1.5"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Issuing Policy...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        Pay ₹{(quote?.instalment_premium ?? 0).toLocaleString('en-IN')} &amp; Issue Policy
                      </span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* ── STEP 3: SUCCESS ─────────────────────────────────────────────── */}
          {step === 'success' && issuedPolicy && (
            <div className="py-4 text-center space-y-5">
              <div className="w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>

              <div className="space-y-1">
                <h3 className="text-lg font-bold text-[#111827] dark:text-white">
                  {issuedPolicy.product_name} Activated!
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Policy Number: <span className="font-mono font-semibold text-gray-800 dark:text-gray-200">{issuedPolicy.policy_number}</span>
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200 dark:border-gray-800 text-xs space-y-2 text-left">
                <div className="flex justify-between">
                  <span className="text-gray-500">Sum Assured</span>
                  <span className="font-bold text-gray-900 dark:text-white tabular-nums">
                    {formatInrCompact(issuedPolicy.sum_insured)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Annual Premium (incl. GST)</span>
                  <span className="font-semibold text-gray-900 dark:text-white tabular-nums">
                    ₹{issuedPolicy.premium_annual.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Nominee</span>
                  <span className="font-medium text-gray-800 dark:text-gray-200">
                    {issuedPolicy.nominee_name} ({issuedPolicy.nominee_relation})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Valid Until</span>
                  <span className="font-medium text-emerald-600 dark:text-emerald-400">
                    {issuedPolicy.renewal_date}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 px-4 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-sm transition-all"
              >
                View in My Policies
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
