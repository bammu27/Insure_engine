// frontend/src/components/FormattedMessage.tsx
import React from 'react';
import {
  CheckCircle2,
  Clock,
  Activity,
  FileText,
  AlertCircle,
  Calendar,
  Layers,
  ArrowRight,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

interface FormattedMessageProps {
  content: string;
  role: 'user' | 'assistant';
  onOpenPolicyHub?: (tab?: 'policies' | 'claims' | 'catalog') => void;
}

interface ParsedClaim {
  claimId?: string;
  policyId?: string;
  policyName?: string;
  amountRequested?: string;
  status?: string;
  createdAt?: string;
}

export const FormattedMessage: React.FC<FormattedMessageProps> = ({
  content,
  role,
  onOpenPolicyHub,
}) => {
  if (role === 'user') {
    return <div className="text-[12px] sm:text-[13px] leading-relaxed">{content}</div>;
  }

  // 1. Clean any legacy UTF-8 mojibake
  const cleanContent = content
    .replace(/â‚¹/g, '₹')
    .replace(/â€¢/g, '•')
    .replace(/â€“/g, '–')
    .replace(/â€”/g, '—')
    .replace(/â€¦/g, '…');

  // 2. Detect if this message describes structured claim details
  const isClaimDetailMessage =
    (cleanContent.includes('Claim ID') || cleanContent.includes('claim_id') || cleanContent.includes('Claim #')) &&
    (cleanContent.includes('Status') || cleanContent.includes('status')) &&
    (cleanContent.includes('Amount') || cleanContent.includes('₹') || cleanContent.includes('INR'));

  const parsedClaim: ParsedClaim = {};
  if (isClaimDetailMessage) {
    const claimIdMatch = cleanContent.match(/Claim(?:\s+ID)?[:\s#]+(\d+)/i);
    if (claimIdMatch) parsedClaim.claimId = claimIdMatch[1];

    const policyMatch = cleanContent.match(/Policy(?:\s+ID)?[:\s#]+([^\n\r]+)/i);
    if (policyMatch) {
      const pText = policyMatch[1].replace(/[*_`]/g, '').trim();
      parsedClaim.policyName = pText;
    }

    const amountMatch = cleanContent.match(/(?:Amount(?:\s+Requested)?|Claimed(?:\s+Amount)?)[*_\s:]+([₹RsINR.\d,\s]+)/i);
    if (amountMatch) {
      parsedClaim.amountRequested = amountMatch[1].replace(/[*_]/g, '').trim();
    }

    const statusMatch = cleanContent.match(/Status[:\s*`]+(Submitted|Under Review|Approved|Paid|Rejected|Pending[^\n\r*`]*)/i);
    if (statusMatch) {
      parsedClaim.status = statusMatch[1].replace(/[*_`]/g, '').trim();
    }

    const dateMatch = cleanContent.match(/(?:Created(?:\s+At)?|Filed(?:\s+Date)?|Incident(?:\s+Date)?)[:\s*`]+([^\n\r*`]+)/i);
    if (dateMatch) {
      parsedClaim.createdAt = dateMatch[1].replace(/[*_`]/g, '').trim();
    }
  }

  // Helper to render inline markdown with bold, code pills, and tags
  const renderInlineMarkdown = (text: string): React.ReactNode => {
    const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        const inner = part.slice(2, -2);
        return (
          <strong key={idx} className="font-semibold text-slate-900 dark:text-white">
            {inner}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        const inner = part.slice(1, -1);
        const lower = inner.toLowerCase();
        let badgeColor = 'bg-slate-100 dark:bg-white/[0.08] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/[0.08]';
        if (lower.includes('submit') || lower.includes('pending')) {
          badgeColor = 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60';
        } else if (lower.includes('review')) {
          badgeColor = 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/60';
        } else if (lower.includes('paid') || lower.includes('active') || lower.includes('approved')) {
          badgeColor = 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60';
        }
        return (
          <span
            key={idx}
            className={`inline-flex items-center px-1.5 py-0.5 rounded text-xs font-mono font-medium border ${badgeColor}`}
          >
            {inner}
          </span>
        );
      }
      if (part.startsWith('*') && part.endsWith('*')) {
        return (
          <em key={idx} className="italic text-slate-700 dark:text-slate-300">
            {part.slice(1, -1)}
          </em>
        );
      }
      return part;
    });
  };

  // Helper to render markdown table
  const renderTable = (tableLines: string[], key: number) => {
    if (tableLines.length < 2) return null;
    const headerCols = tableLines[0].split('|').map((c) => c.trim()).filter(Boolean);
    const bodyRows = tableLines.slice(2).map((line) => line.split('|').map((c) => c.trim()).filter(Boolean));

    return (
      <div key={key} className="my-4 overflow-x-auto rounded-xl border border-slate-200/80 dark:border-white/[0.08] shadow-sm">
        <table className="min-w-full divide-y divide-slate-200/80 dark:divide-white/[0.08] text-sm">
          <thead className="bg-slate-50 dark:bg-white/[0.03]">
            <tr>
              {headerCols.map((col, idx) => (
                <th
                  key={idx}
                  className="px-4 py-2.5 text-left font-display font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-[11px]"
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/[0.04] bg-white dark:bg-transparent">
            {bodyRows.map((row, rIdx) => (
              <tr key={rIdx} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors">
                {row.map((cell, cIdx) => (
                  <td key={cIdx} className="px-4 py-2.5 text-slate-700 dark:text-slate-300 tabular-nums">
                    {renderInlineMarkdown(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const lines = cleanContent.split('\n');
  const blocks: React.ReactNode[] = [];
  let tableBuffer: string[] = [];
  let bulletBuffer: string[] = [];
  let blockKey = 0;

  const flushTable = () => {
    if (tableBuffer.length > 0) {
      blocks.push(renderTable(tableBuffer, blockKey++));
      tableBuffer = [];
    }
  };

  const flushBullets = () => {
    if (bulletBuffer.length > 0) {
      blocks.push(
        <ul key={blockKey++} className="space-y-2 my-3 ml-0.5">
          {bulletBuffer.map((b, idx) => (
            <li key={idx} className="flex items-start space-x-2.5 text-[12px] sm:text-[13px] text-slate-800 dark:text-slate-200 leading-relaxed">
              <span className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-slate-500 mt-2.5 flex-shrink-0" />
              <div className="flex-1">{renderInlineMarkdown(b)}</div>
            </li>
          ))}
        </ul>
      );
      bulletBuffer = [];
    }
  };

  // Structured visual claim card
  const renderClaimCard = () => {
    const statusText = parsedClaim.status || 'Under Review';
    const lowerStatus = statusText.toLowerCase();

    let statusBadgeColor = 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800';
    let isSettled = false;
    let isUnderReview = true;

    if (lowerStatus.includes('paid') || lowerStatus.includes('settled') || lowerStatus.includes('approved')) {
      statusBadgeColor = 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
      isSettled = true;
      isUnderReview = false;
    } else if (lowerStatus.includes('reject')) {
      statusBadgeColor = 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800';
      isUnderReview = false;
    }

    return (
      <div className="my-4 p-4 rounded-2xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.08] shadow-sm space-y-3.5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200/60 dark:border-white/[0.06]">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-brand-600 dark:text-teal-400 flex items-center justify-center font-bold text-xs ring-1 ring-teal-500/20">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <span className="text-xs font-display font-bold text-slate-900 dark:text-white">
                {parsedClaim.claimId ? `Claim #${parsedClaim.claimId}` : 'Insurance Claim Record'}
              </span>
              <span className="block text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                {parsedClaim.policyName || 'Registered Active Policy'}
              </span>
            </div>
          </div>
          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border tracking-wide uppercase ${statusBadgeColor}`}>
            {statusText}
          </span>
        </div>

        {/* Timeline Progression */}
        <div className="py-1">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400 relative">
            <div className="absolute top-2.5 left-4 right-4 h-0.5 bg-slate-200 dark:bg-white/[0.08] -z-0" />
            <div
              className={`absolute top-2.5 left-4 h-0.5 bg-brand-500 transition-all duration-500 -z-0 ${
                isSettled ? 'right-4' : isUnderReview ? 'right-1/2' : 'w-0'
              }`}
            />

            <div className="flex flex-col items-center relative z-10 space-y-1">
              <div className="w-5 h-5 rounded-full bg-brand-500 text-white flex items-center justify-center text-[10px] font-bold ring-4 ring-brand-100 dark:ring-brand-950">
                1
              </div>
              <span className="text-[10px] font-semibold text-brand-700 dark:text-teal-300">Intimated</span>
            </div>

            <div className="flex flex-col items-center relative z-10 space-y-1">
              <div
                className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                  isUnderReview || isSettled
                    ? 'bg-brand-500 text-white ring-4 ring-brand-100 dark:ring-brand-950'
                    : 'bg-slate-200 dark:bg-white/[0.1] text-slate-400'
                }`}
              >
                2
              </div>
              <span className={`text-[10px] ${isUnderReview ? 'text-brand-700 dark:text-teal-300 font-bold' : ''}`}>
                Adjudication
              </span>
            </div>

            <div className="flex flex-col items-center relative z-10 space-y-1">
              <div
                className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                  isSettled
                    ? 'bg-emerald-500 text-white ring-4 ring-emerald-100 dark:ring-emerald-950'
                    : 'bg-slate-200 dark:bg-white/[0.1] text-slate-400'
                }`}
              >
                3
              </div>
              <span className={`text-[10px] ${isSettled ? 'text-emerald-600 dark:text-emerald-400 font-bold' : ''}`}>
                Settlement
              </span>
            </div>
          </div>
        </div>

        {/* Data Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200/60 dark:border-white/[0.06] text-xs">
          {parsedClaim.amountRequested && (
            <div className="p-2.5 rounded-xl bg-white/70 dark:bg-white/[0.03] border border-slate-200/60 dark:border-white/[0.06]">
              <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block">
                Claimed Amount
              </span>
              <span className="text-sm font-bold font-mono text-slate-900 dark:text-white mt-0.5 block">
                {parsedClaim.amountRequested.startsWith('₹') || parsedClaim.amountRequested.startsWith('INR')
                  ? parsedClaim.amountRequested
                  : `₹${parsedClaim.amountRequested}`}
              </span>
            </div>
          )}

          {parsedClaim.createdAt && (
            <div className="p-2.5 rounded-xl bg-white/70 dark:bg-white/[0.03] border border-slate-200/60 dark:border-white/[0.06]">
              <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block">
                Date Recorded
              </span>
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 mt-0.5 block">
                {parsedClaim.createdAt}
              </span>
            </div>
          )}

          {onOpenPolicyHub && (
            <div className="col-span-2 sm:col-span-1 flex items-center justify-end">
              <button
                type="button"
                onClick={() => onOpenPolicyHub('claims')}
                className="w-full sm:w-auto px-3 py-2 rounded-xl bg-brand-50 hover:bg-brand-100 dark:bg-brand-950/60 dark:hover:bg-brand-900/60 text-brand-700 dark:text-teal-300 border border-brand-200/70 dark:border-brand-800 text-[11px] font-semibold transition-all flex items-center justify-center space-x-1"
              >
                <span>Track in Hub</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  // Process text lines
  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    // Table rows
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      flushBullets();
      tableBuffer.push(trimmed);
      continue;
    } else {
      flushTable();
    }

    // Bullet lines: starts with - or *
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      if (
        isClaimDetailMessage &&
        (trimmed.includes('Claim ID') ||
          trimmed.includes('Policy ID') ||
          trimmed.includes('Amount Requested') ||
          trimmed.includes('Status') ||
          trimmed.includes('Created At'))
      ) {
        continue;
      }
      bulletBuffer.push(trimmed.slice(2));
      continue;
    } else {
      flushBullets();
    }

    // Skip empty lines
    if (!trimmed) {
      continue;
    }

    // Policy clause extract: clean left accent line instead of heavy enclosed card
    if (trimmed.startsWith('According to the **') || trimmed.startsWith('Under your **')) {
      flushBullets();
      blocks.push(
        <div
          key={blockKey++}
          className="my-3 pl-3.5 border-l-2 border-brand-500/80 text-[12px] sm:text-[13px] text-slate-800 dark:text-slate-100 leading-relaxed"
        >
          {renderInlineMarkdown(rawLine)}
        </div>
      );
      continue;
    }

    // Skip redundant heading if claim card is shown
    if (
      isClaimDetailMessage &&
      (trimmed.toLowerCase().includes('here are the details of your claim') ||
        trimmed.toLowerCase().includes('status of your recent claim'))
    ) {
      continue;
    }

    // Normal paragraph (clean editorial prose)
    blocks.push(
      <p
        key={blockKey++}
        className="text-[13px] sm:text-sm text-slate-800 dark:text-slate-200 leading-relaxed font-sans my-2"
      >
        {renderInlineMarkdown(rawLine)}
      </p>
    );
  }

  flushTable();
  flushBullets();

  return (
    <div className="space-y-1">
      {isClaimDetailMessage && renderClaimCard()}
      <div className="space-y-1 font-sans">{blocks}</div>
    </div>
  );
};
