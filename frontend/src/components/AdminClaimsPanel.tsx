// frontend/src/components/AdminClaimsPanel.tsx
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowLeft,
  ShieldCheck,
  Search,
  RefreshCw,
  FileText,
  User,
  CheckCircle2,
  Clock,
  AlertCircle,
  XCircle,
  Loader2,
  Check,
  IndianRupee,
} from 'lucide-react';
import type { AdminClaimRecord } from '../types';
import { fetchAdminClaimsApi, updateAdminClaimStatusApi } from '../services/api';

interface AdminClaimsPanelProps {
  onBackToChat: () => void;
  onClaimUpdated?: () => void;
}

type StatusFilter = 'all' | 'submitted' | 'under_review' | 'approved' | 'paid' | 'rejected';

const STATUS_OPTIONS: { value: AdminClaimRecord['status']; label: string }[] = [
  { value: 'submitted', label: 'Submitted' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'approved', label: 'Approved' },
  { value: 'paid', label: 'Paid' },
  { value: 'rejected', label: 'Rejected' },
];

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'paid':
      return 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60';
    case 'approved':
      return 'bg-teal-50 dark:bg-teal-950/50 text-brand-700 dark:text-teal-300 border-teal-200 dark:border-teal-800/60';
    case 'under_review':
      return 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60';
    case 'rejected':
      return 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60';
    default:
      return 'bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/[0.1]';
  }
}

export const AdminClaimsPanel: React.FC<AdminClaimsPanelProps> = ({
  onBackToChat,
  onClaimUpdated,
}) => {
  const [claims, setClaims] = useState<AdminClaimRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Per-claim draft edits: status & approved amount string
  const [drafts, setDrafts] = useState<
    Record<number, { status: AdminClaimRecord['status']; amount: string }>
  >({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [savedId, setSavedId] = useState<number | null>(null);

  const loadClaims = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminClaimsApi();
      setClaims(data);
      const initialDrafts: Record<number, { status: AdminClaimRecord['status']; amount: string }> = {};
      for (const c of data) {
        initialDrafts[c.id] = {
          status: c.status,
          amount:
            c.amount_approved !== null && c.amount_approved !== undefined
              ? String(c.amount_approved)
              : '',
        };
      }
      setDrafts(initialDrafts);
    } catch (err: any) {
      setError(err?.message || 'Unable to load claims queue.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadClaims();
  }, [loadClaims]);

  const handleDraftStatusChange = (claim: AdminClaimRecord, nextStatus: AdminClaimRecord['status']) => {
    setDrafts((prev) => {
      const curr = prev[claim.id] || { status: claim.status, amount: '' };
      let nextAmt = curr.amount;
      if ((nextStatus === 'approved' || nextStatus === 'paid') && !nextAmt) {
        nextAmt = String(claim.amount_requested);
      } else if (nextStatus === 'rejected') {
        nextAmt = '0';
      }
      return {
        ...prev,
        [claim.id]: { status: nextStatus, amount: nextAmt },
      };
    });
  };

  const handleSaveClaim = async (
    claimId: number,
    overrideStatus?: AdminClaimRecord['status'],
    overrideAmount?: number
  ) => {
    const claim = claims.find((c) => c.id === claimId);
    if (!claim) return;

    const draft = drafts[claimId] || { status: claim.status, amount: '' };
    const finalStatus = overrideStatus ?? draft.status;
    let finalAmount: number | null = null;

    if (overrideAmount !== undefined) {
      finalAmount = overrideAmount;
    } else if (draft.amount.trim() !== '') {
      const parsed = parseFloat(draft.amount);
      if (!Number.isNaN(parsed) && parsed >= 0) {
        finalAmount = parsed;
      }
    } else if (finalStatus === 'approved' || finalStatus === 'paid') {
      finalAmount = claim.amount_approved ?? claim.amount_requested;
    } else if (finalStatus === 'rejected') {
      finalAmount = 0;
    }

    setSavingId(claimId);
    setError(null);
    try {
      const updated = await updateAdminClaimStatusApi(claimId, finalStatus, finalAmount);
      setClaims((prev) => prev.map((c) => (c.id === claimId ? updated : c)));
      setDrafts((prev) => ({
        ...prev,
        [claimId]: {
          status: updated.status,
          amount:
            updated.amount_approved !== null && updated.amount_approved !== undefined
              ? String(updated.amount_approved)
              : '',
        },
      }));
      setSavedId(claimId);
      setTimeout(() => setSavedId((curr) => (curr === claimId ? null : curr)), 2200);
      onClaimUpdated?.();
    } catch (err: any) {
      setError(err?.message || `Failed to update claim #${claimId}`);
    } finally {
      setSavingId(null);
    }
  };

  const filteredClaims = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return claims.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.claim_number.toLowerCase().includes(q) ||
        c.user_name.toLowerCase().includes(q) ||
        c.user_email.toLowerCase().includes(q) ||
        c.product_name.toLowerCase().includes(q) ||
        c.policy_number.toLowerCase().includes(q) ||
        c.document_name.toLowerCase().includes(q)
      );
    });
  }, [claims, statusFilter, searchQuery]);

  const pendingCount = claims.filter((c) => c.status === 'submitted' || c.status === 'under_review').length;
  const approvedOrPaid = claims.filter((c) => c.status === 'approved' || c.status === 'paid');
  const totalApprovedPayout = approvedOrPaid.reduce((acc, c) => acc + (c.amount_approved || 0), 0);

  return (
    <div className="flex-1 flex flex-col h-[calc(100vh-3.5rem)] overflow-y-auto bg-[#F9FAFB] dark:bg-[#0B0F19] text-[#111827] dark:text-white">
      {/* Top Bar */}
      <div className="border-b border-[#E5E7EB] dark:border-[#1F2937] bg-white dark:bg-[#111827] sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <button
              onClick={onBackToChat}
              className="p-2 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 transition-colors flex items-center space-x-1.5 text-xs font-semibold"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to AI</span>
            </button>
            <div>
              <div className="flex items-center space-x-2">
                <h1 className="text-lg font-bold text-[#111827] dark:text-white">
                  Admin Claims Adjudication
                </h1>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-teal-300 border border-brand-200/70 dark:border-brand-800/50">
                  Admin Portal
                </span>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Review all policyholder claims, set approved payout amounts, and update settlement status
              </p>
            </div>
          </div>

          <button
            onClick={loadClaims}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#0B0F19] hover:bg-gray-50 dark:hover:bg-gray-800 border border-gray-200 dark:border-gray-800 text-xs font-semibold text-gray-700 dark:text-gray-200 flex items-center space-x-1.5 self-start sm:self-auto transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Queue</span>
          </button>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6 w-full">
        {/* KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="p-4 rounded-2xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#1F2937] shadow-sm">
            <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
              Total Filed Claims
            </div>
            <div className="text-xl sm:text-2xl font-bold mt-1 tabular-nums">{claims.length}</div>
            <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-1 flex items-center">
              <FileText className="w-3.5 h-3.5 mr-1 text-brand-500" />
              <span>Across all policyholders</span>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#1F2937] shadow-sm">
            <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
              Pending Action
            </div>
            <div className="text-xl sm:text-2xl font-bold mt-1 tabular-nums">{pendingCount}</div>
            <div className="text-[11px] text-amber-600 dark:text-amber-400 mt-1 flex items-center">
              <Clock className="w-3.5 h-3.5 mr-1" />
              <span>Submitted &amp; under review</span>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#1F2937] shadow-sm">
            <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
              Approved / Paid
            </div>
            <div className="text-xl sm:text-2xl font-bold mt-1 tabular-nums">{approvedOrPaid.length}</div>
            <div className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 flex items-center">
              <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
              <span>Cleared for settlement</span>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#1F2937] shadow-sm">
            <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
              Total Approved Value
            </div>
            <div className="text-xl sm:text-2xl font-bold mt-1 tabular-nums">
              ₹{totalApprovedPayout.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-brand-600 dark:text-teal-400 mt-1 flex items-center">
              <ShieldCheck className="w-3.5 h-3.5 mr-1" />
              <span>Authorized disbursement</span>
            </div>
          </div>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/50 text-xs text-rose-700 dark:text-rose-300 flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Filter & Search Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: `All (${claims.length})` },
                { id: 'submitted', label: 'Submitted' },
                { id: 'under_review', label: 'Under Review' },
                { id: 'approved', label: 'Approved' },
                { id: 'paid', label: 'Paid' },
                { id: 'rejected', label: 'Rejected' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                onClick={() => setStatusFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  statusFilter === f.id
                    ? 'bg-brand-500 text-white shadow-sm'
                    : 'bg-white dark:bg-[#111827] text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-800 hover:bg-gray-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search claim #, user, policy, file..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-white dark:bg-[#111827] border border-gray-200 dark:border-gray-800 text-xs text-[#111827] dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
            />
          </div>
        </div>

        {/* Claims Queue */}
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center text-gray-400 space-y-2">
            <Loader2 className="w-6 h-6 animate-spin text-brand-500" />
            <span className="text-xs font-medium">Loading all claims from database...</span>
          </div>
        ) : filteredClaims.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#111827] border border-dashed border-gray-300 dark:border-gray-700 p-10 text-center space-y-2">
            <FileText className="w-8 h-8 text-gray-400 mx-auto" />
            <h3 className="text-sm font-bold text-[#111827] dark:text-white">No claims match filter</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Try clearing your search or selecting &ldquo;All&rdquo; statuses.
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {filteredClaims.map((claim) => {
              const draft = drafts[claim.id] || {
                status: claim.status,
                amount: claim.amount_approved != null ? String(claim.amount_approved) : '',
              };
              const isSaving = savingId === claim.id;
              const isSaved = savedId === claim.id;
              const filedDate = claim.created_at ? claim.created_at.split('T')[0] : '—';

              return (
                <div
                  key={claim.id}
                  className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#1F2937] p-5 shadow-sm space-y-4"
                >
                  {/* Top Row: Claim ID, Policyholder, Requested Amount */}
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-gray-100 dark:border-gray-800">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#111827] dark:text-white">
                          #{claim.claim_number}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider border ${getStatusBadgeClass(
                            claim.status
                          )}`}
                        >
                          {claim.status.replace('_', ' ')}
                        </span>
                        <span className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                          • {claim.product_name}
                        </span>
                        <span className="text-[11px] font-mono text-gray-400">
                          ({claim.policy_number})
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-500 dark:text-gray-400">
                        <span className="inline-flex items-center">
                          <User className="w-3 h-3 mr-1 text-brand-500" />
                          <strong className="text-gray-700 dark:text-gray-200 mr-1">
                            {claim.user_name}
                          </strong>
                          ({claim.user_email})
                        </span>
                        <span className="inline-flex items-center">
                          <FileText className="w-3 h-3 mr-1" />
                          <code className="font-mono">{claim.document_name}</code>
                        </span>
                        <span>Filed: {filedDate}</span>
                      </div>
                    </div>

                    <div className="flex items-center space-x-5 text-right self-start md:self-auto">
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-gray-400 font-semibold">
                          Requested
                        </div>
                        <div className="text-sm font-bold text-[#111827] dark:text-white tabular-nums">
                          ₹{claim.amount_requested.toLocaleString('en-IN')}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-gray-400 font-semibold">
                          Approved
                        </div>
                        <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                          {claim.amount_approved !== null && claim.amount_approved !== undefined
                            ? `₹${claim.amount_approved.toLocaleString('en-IN')}`
                            : '—'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Bottom Row: Adjudication Controls */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    {/* Quick Action Shortcuts */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-gray-400 font-medium mr-1">Quick actions:</span>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleSaveClaim(claim.id, 'under_review')}
                        className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/50 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/50 text-[11px] font-semibold transition-colors"
                      >
                        Mark Under Review
                      </button>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() =>
                          handleSaveClaim(
                            claim.id,
                            'approved',
                            draft.amount ? parseFloat(draft.amount) : claim.amount_requested
                          )
                        }
                        className="px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/40 dark:hover:bg-teal-900/50 text-brand-700 dark:text-teal-300 border border-teal-200/70 dark:border-teal-800/50 text-[11px] font-semibold transition-colors"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() =>
                          handleSaveClaim(
                            claim.id,
                            'paid',
                            draft.amount
                              ? parseFloat(draft.amount)
                              : claim.amount_approved ?? claim.amount_requested
                          )
                        }
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/50 text-[11px] font-semibold transition-colors"
                      >
                        Mark Paid
                      </button>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleSaveClaim(claim.id, 'rejected', 0)}
                        className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800/50 text-[11px] font-semibold transition-colors flex items-center space-x-1"
                      >
                        <XCircle className="w-3 h-3" />
                        <span>Reject</span>
                      </button>
                    </div>

                    {/* Explicit Status & Amount Editor */}
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={draft.status}
                        onChange={(e) =>
                          handleDraftStatusChange(
                            claim,
                            e.target.value as AdminClaimRecord['status']
                          )
                        }
                        aria-label={`Status for ${claim.claim_number}`}
                        className="px-2.5 py-1.5 rounded-xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200 dark:border-gray-800 text-xs font-semibold text-[#111827] dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                      >
                        {STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>

                      <div className="relative w-32">
                        <IndianRupee className="w-3 h-3 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input
                          type="number"
                          min="0"
                          step="100"
                          placeholder="Approved ₹"
                          value={draft.amount}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [claim.id]: { ...draft, amount: e.target.value },
                            }))
                          }
                          aria-label={`Approved amount for ${claim.claim_number}`}
                          className="w-full pl-7 pr-2.5 py-1.5 rounded-xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200 dark:border-gray-800 text-xs font-medium text-[#111827] dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 tabular-nums"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleSaveClaim(claim.id)}
                        className="px-3.5 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-60 text-white text-xs font-semibold shadow-sm transition-all flex items-center space-x-1.5"
                      >
                        {isSaving ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Saving...</span>
                          </>
                        ) : isSaved ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Updated</span>
                          </>
                        ) : (
                          <span>Update Claim</span>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminClaimsPanel;
