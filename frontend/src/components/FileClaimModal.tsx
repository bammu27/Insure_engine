// frontend/src/components/FileClaimModal.tsx
import React, { useState } from 'react';
import { X, Upload, ShieldAlert, CheckCircle2, ArrowRight } from 'lucide-react';
import type { PurchasedPolicy, ClaimRecord } from '../types';

interface FileClaimModalProps {
  isOpen: boolean;
  onClose: () => void;
  policies: PurchasedPolicy[];
  onSubmitClaim: (claim: Omit<ClaimRecord, 'id' | 'claim_number' | 'filed_date' | 'status'>) => void;
}

export const FileClaimModal: React.FC<FileClaimModalProps> = ({
  isOpen,
  onClose,
  policies,
  onSubmitClaim,
}) => {
  const [selectedPolicyId, setSelectedPolicyId] = useState<number>(policies[0]?.id || 101);
  const [amount, setAmount] = useState('');
  const [incidentDate, setIncidentDate] = useState('2026-11-12');
  const [docName, setDocName] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitted, setIsSubmitted] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const policy = policies.find(p => p.id === Number(selectedPolicyId)) || policies[0];
    
    onSubmitClaim({
      policy_id: policy.id,
      policy_name: policy.product_name,
      category: policy.category,
      incident_date: incidentDate,
      claimed_amount: parseFloat(amount) || 25000,
      document_name: docName || "Medical_Bills_and_Summary.pdf",
      adjuster_notes: notes || "Claim uploaded through policyholder self-service portal.",
    });

    setIsSubmitted(true);
    setTimeout(() => {
      setIsSubmitted(false);
      onClose();
    }, 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#1F2937] rounded-2xl max-w-lg w-full p-6 shadow-2xl relative">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 p-1.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {isSubmitted ? (
          <div className="py-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto animate-bounce">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-[#111827] dark:text-white">
                Claim Filed Successfully!
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Claim assigned to AssureAI Automated Adjudication Engine. You can track status in real-time.
              </p>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-[#111827] dark:text-white">
                File an Insurance Claim
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Submit an expense claim or cashless pre-authorization request.
              </p>
            </div>

            {/* Select Policy */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                Select Active Policy
              </label>
              <select
                value={selectedPolicyId}
                onChange={(e) => setSelectedPolicyId(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200 dark:border-gray-800 text-xs sm:text-sm text-[#111827] dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
              >
                {policies.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.product_name} ({p.policy_number}) - Cover: ₹{(p.sum_insured / 100000).toFixed(1)}L
                  </option>
                ))}
              </select>
            </div>

            {/* Incident Date & Claim Amount Grid */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Incident Date
                </label>
                <input
                  type="date"
                  required
                  value={incidentDate}
                  onChange={(e) => setIncidentDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200 dark:border-gray-800 text-xs sm:text-sm text-[#111827] dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Claimed Amount (₹)
                </label>
                <input
                  type="number"
                  required
                  placeholder="e.g. 45000"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200 dark:border-gray-800 text-xs sm:text-sm text-[#111827] dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 tabular-nums"
                />
              </div>
            </div>

            {/* Supporting Document Name */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                Supporting Bill / Report Document Reference
              </label>
              <input
                type="text"
                placeholder="e.g. Hospital_Final_Invoice_RubyHall.pdf"
                value={docName}
                onChange={(e) => setDocName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200 dark:border-gray-800 text-xs sm:text-sm text-[#111827] dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
              />
            </div>

            {/* Brief Incident Description */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                Brief Diagnosis / Repair Description
              </label>
              <textarea
                rows={2}
                placeholder="Describe reason for hospitalisation or vehicular accidental damage..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200 dark:border-gray-800 text-xs sm:text-sm text-[#111827] dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 resize-none"
              />
            </div>

            <div className="pt-2 flex items-center justify-end space-x-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-sm shadow-brand-500/20 transition-all flex items-center space-x-1.5"
              >
                <span>Submit Claim</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
