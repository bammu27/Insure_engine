// frontend/src/components/ClaimTimeline.tsx
import React from 'react';
import { Check, Clock, AlertCircle } from 'lucide-react';

interface ClaimTimelineProps {
  status: 'submitted' | 'under_review' | 'approved' | 'paid' | 'rejected';
}

const STEPS = [
  { key: 'submitted', label: 'Submitted' },
  { key: 'under_review', label: 'Under Review' },
  { key: 'approved', label: 'Approved' },
  { key: 'paid', label: 'Disbursed' },
];

export const ClaimTimeline: React.FC<ClaimTimelineProps> = ({ status }) => {
  const getStepIndex = (st: string) => {
    switch (st) {
      case 'submitted': return 0;
      case 'under_review': return 1;
      case 'approved': return 2;
      case 'paid': return 3;
      case 'rejected': return -1;
      default: return 0;
    }
  };

  const currentIndex = getStepIndex(status);

  if (status === 'rejected') {
    return (
      <div className="flex items-center space-x-2 py-2 px-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs font-semibold">
        <AlertCircle className="w-4 h-4 flex-shrink-0" />
        <span>Claim Declined: Does not meet policy admissibility criteria.</span>
      </div>
    );
  }

  return (
    <div className="py-2">
      <div className="relative flex items-center justify-between">
        {/* Connecting track line */}
        <div className="absolute left-0 top-1/2 -translate-y-1/2 h-0.5 w-full bg-gray-200 dark:bg-gray-800 -z-0" />
        <div 
          className="absolute left-0 top-1/2 -translate-y-1/2 h-0.5 bg-emerald-500 transition-all duration-500 -z-0"
          style={{ width: `${(currentIndex / (STEPS.length - 1)) * 100}%` }}
        />

        {STEPS.map((step, idx) => {
          const isDone = idx < currentIndex;
          const isCurrent = idx === currentIndex;

          return (
            <div key={step.key} className="flex flex-col items-center relative z-10">
              <div
                className={`
                  w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold transition-all
                  ${isDone 
                    ? 'bg-emerald-500 text-white shadow-sm' 
                    : isCurrent 
                    ? 'bg-brand-500 text-white ring-4 ring-emerald-500/20 shadow-md animate-pulse' 
                    : 'bg-white dark:bg-gray-900 border-2 border-gray-300 dark:border-gray-700 text-gray-400'}
                `}
              >
                {isDone ? <Check className="w-3.5 h-3.5" /> : idx + 1}
              </div>
              <span 
                className={`
                  text-[10px] font-medium mt-1.5 whitespace-nowrap
                  ${isCurrent 
                    ? 'text-brand-600 dark:text-emerald-400 font-bold' 
                    : isDone 
                    ? 'text-gray-900 dark:text-gray-200' 
                    : 'text-gray-400 dark:text-gray-600'}
                `}
              >
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

