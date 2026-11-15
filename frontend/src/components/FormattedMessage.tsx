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
  ShieldCheck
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
  onOpenPolicyHub 
}) => {
  if (role === 'user') {
    return <div className="text-[13px] sm:text-sm leading-relaxed">{content}</div>;
  }

  // 1. Detect if this message describes structured claim details
  const isClaimDetailMessage = 
    (content.includes('Claim ID') || content.includes('claim_id') || content.includes('Claim #')) &&
    (content.includes('Status') || content.includes('status')) &&
    (content.includes('Amount') || content.includes('₹') || content.includes('INR'));

  const parsedClaim: ParsedClaim = {};
  if (isClaimDetailMessage) {
    const claimIdMatch = content.match(/Claim(?:\s+ID)?[:\s#]+(\d+)/i);
    if (claimIdMatch) parsedClaim.claimId = claimIdMatch[1];

    const policyMatch = content.match(/Policy(?:\s+ID)?[:\s#]+([^\n\r]+)/i);
    if (policyMatch) {
      const pText = policyMatch[1].replace(/[*_`]/g, '').trim();
      parsedClaim.policyName = pText;
    }

    const amountMatch = content.match(/(?:Amount(?:\s+Requested)?|Claimed(?:\s+Amount)?)[*_\s:]+([₹RsINR.\d,\s]+)/i);
    if (amountMatch) {
      parsedClaim.amountRequested = amountMatch[1].replace(/[*_]/g, '').trim();
    }

    const statusMatch = content.match(/Status[:\s*`]+(Submitted|Under Review|Approved|Paid|Rejected|Pending[^\n\r*`]*)/i);
    if (statusMatch) {
      parsedClaim.status = statusMatch[1].replace(/[*_`]/g, '').trim();
    }

    const dateMatch = content.match(/(?:Created(?:\s+At)?|Filed(?:\s+Date)?|Incident(?:\s+Date)?)[:\s*`]+([^\n\r*`]+)/i);
    if (dateMatch) {
      parsedClaim.createdAt = dateMatch[1].replace(/[*_`]/g, '').trim();
    }
  }

  // Helper to render markdown line with bold, code pills, and links
  const renderInlineMarkdown = (text: string): React.ReactNode => {
    // Split by markdown bold **text** or `code`
    const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        const inner = part.slice(2, -2);
        return (
          <strong key={idx} className="font-semibold text-gray-900 dark:text-white">
            {inner}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        const inner = part.slice(1, -1);
        const lower = inner.toLowerCase();
        let badgeColor = "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700";
        if (lower.includes('submit') || lower.includes('pending')) {
          badgeColor = "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800";
        } else if (lower.includes('review')) {
          badgeColor = "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800";
        } else if (lower.includes('paid') || lower.includes('active') || lower.includes('approved')) {
          badgeColor = "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800";
        }
        return (
          <span 
            key={idx} 
            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-medium border ${badgeColor}`}
          >
            {inner}
          </span>
        );
      }
      if (part.startsWith('*') && part.endsWith('*')) {
        return <em key={idx} className="italic text-gray-700 dark:text-gray-300">{part.slice(1, -1)}</em>;
      }
      return part;
    });
  };

  // Helper to render markdown table
  const renderTable = (tableLines: string[], key: number) => {
    if (tableLines.length < 2) return null;
    const headerCols = tableLines[0].split('|').map(c => c.trim()).filter(Boolean);
    const bodyRows = tableLines.slice(2).map(line => line.split('|').map(c => c.trim()).filter(Boolean));

    return (
      <div key={key} className="my-3 overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
        <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-800 text-xs">
          <thead className="bg-gray-50 dark:bg-gray-800/60 font-semibold text-gray-900 dark:text-gray-200">
            <tr>
              {headerCols.map((col, idx) => (
                <th key={idx} className="px-3.5 py-2.5 text-left tracking-wider">
                  {renderInlineMarkdown(col)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800 bg-white dark:bg-[#111827]">
            {bodyRows.map((row, rIdx) => (
              <tr key={rIdx} className="hover:bg-gray-50/70 dark:hover:bg-gray-800/40 transition-colors">
                {row.map((cell, cIdx) => (
                  <td key={cIdx} className="px-3.5 py-2 text-gray-700 dark:text-gray-300">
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

  // Status visual badge helper
  const renderStatusBadge = (statusStr: string) => {
    const s = statusStr.toLowerCase();
    if (s.includes('submit') || s.includes('pending')) {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 shadow-sm">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
          <span>Submitted • In Initial Queue</span>
        </span>
      );
    }
    if (s.includes('review')) {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 shadow-sm">
          <Activity className="w-3.5 h-3.5 text-blue-500 animate-spin" />
          <span>Under Adjudication Review</span>
        </span>
      );
    }
    if (s.includes('paid') || s.includes('approved') || s.includes('settled')) {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shadow-sm">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
          <span>Settled & Approved</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700">
        <Clock className="w-3.5 h-3.5" />
        <span>{statusStr}</span>
      </span>
    );
  };

  // Break text into blocks (paragraphs, bullet lists, tables)
  const lines = content.split('\n');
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
        <ul key={blockKey++} className="space-y-2 my-2.5 pl-1">
          {bulletBuffer.map((bText, bIdx) => (
            <li key={bIdx} className="flex items-start space-x-2 text-[13px] sm:text-sm text-gray-800 dark:text-gray-200 leading-relaxed">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-brand-500 dark:bg-emerald-400 mt-2 flex-shrink-0" />
              <div className="flex-1">{renderInlineMarkdown(bText)}</div>
            </li>
          ))}
        </ul>
      );
      bulletBuffer = [];
    }
  };

  // Render structured card if claim data was detected
  const renderClaimCard = () => {
    if (!parsedClaim.claimId && !parsedClaim.status) return null;

    const isSubmitted = (parsedClaim.status || '').toLowerCase().includes('submit');
    const isUnderReview = (parsedClaim.status || '').toLowerCase().includes('review');
    const isSettled = (parsedClaim.status || '').toLowerCase().includes('paid') || (parsedClaim.status || '').toLowerCase().includes('approved');

    return (
      <div className="my-3.5 p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-white to-gray-50/80 dark:from-[#111827] dark:to-[#0D131F] border border-[#E5E7EB] dark:border-[#1F2937] shadow-sm hover:shadow-md transition-shadow">
        {/* Card Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3.5 border-b border-gray-100 dark:border-gray-800">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-brand-500/10 dark:bg-brand-500/20 text-brand-600 dark:text-emerald-400 border border-brand-500/20 flex items-center justify-center font-bold">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-xs font-bold text-gray-900 dark:text-white uppercase tracking-wider">
                  Claim #{parsedClaim.claimId || 'Record'}
                </span>
                <span className="text-[10px] text-gray-400 font-medium font-mono">
                  Halden Assurance Verified
                </span>
              </div>
              <h4 className="text-sm font-semibold text-gray-900 dark:text-white">
                {parsedClaim.policyName || 'Active Insurance Policy'}
              </h4>
            </div>
          </div>

          <div>
            {renderStatusBadge(parsedClaim.status || 'Submitted')}
          </div>
        </div>

        {/* 3-Step Progress Indicator */}
        <div className="py-3.5 px-2">
          <div className="flex items-center justify-between relative text-[11px] font-medium text-gray-500 dark:text-gray-400">
            {/* Background connecting bar */}
            <div className="absolute top-1/2 left-4 right-4 h-0.5 bg-gray-200 dark:bg-gray-800 -translate-y-1/2 z-0" />
            {/* Active connecting bar */}
            <div 
              className="absolute top-1/2 left-4 h-0.5 bg-brand-500 transition-all duration-500 -translate-y-1/2 z-0" 
              style={{ width: isSettled ? '90%' : isUnderReview ? '50%' : '15%' }}
            />

            <div className="flex flex-col items-center relative z-10 space-y-1">
              <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                isSubmitted || isUnderReview || isSettled
                  ? 'bg-brand-500 text-white ring-4 ring-brand-100 dark:ring-brand-950'
                  : 'bg-gray-200 dark:bg-gray-700 text-gray-400'
              }`}>
                1
              </div>
              <span className={`text-[10px] ${isSubmitted ? 'text-brand-600 dark:text-emerald-400 font-bold' : ''}`}>
                Submitted
              </span>
            </div>

            <div className="flex flex-col items-center relative z-10 space-y-1">
              <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                isUnderReview || isSettled
                  ? 'bg-brand-500 text-white ring-4 ring-brand-100 dark:ring-brand-950'
                  : 'bg-gray-200 dark:bg-gray-700 text-gray-400'
              }`}>
                2
              </div>
              <span className={`text-[10px] ${isUnderReview ? 'text-brand-600 dark:text-emerald-400 font-bold' : ''}`}>
                Adjudication
              </span>
            </div>

            <div className="flex flex-col items-center relative z-10 space-y-1">
              <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                isSettled
                  ? 'bg-emerald-500 text-white ring-4 ring-emerald-100 dark:ring-emerald-950'
                  : 'bg-gray-200 dark:bg-gray-700 text-gray-400'
              }`}>
                3
              </div>
              <span className={`text-[10px] ${isSettled ? 'text-emerald-600 dark:text-emerald-400 font-bold' : ''}`}>
                Settlement
              </span>
            </div>
          </div>
        </div>

        {/* Data Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3 border-t border-gray-100 dark:border-gray-800/80 text-xs">
          {parsedClaim.amountRequested && (
            <div className="p-2.5 rounded-xl bg-white/60 dark:bg-gray-800/40 border border-gray-100 dark:border-gray-800">
              <span className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider block">
                Claimed Amount
              </span>
              <span className="text-sm sm:text-base font-bold font-mono text-gray-900 dark:text-white mt-0.5 block">
                {parsedClaim.amountRequested.startsWith('₹') || parsedClaim.amountRequested.startsWith('INR') ? parsedClaim.amountRequested : `₹${parsedClaim.amountRequested}`}
              </span>
            </div>
          )}

          {parsedClaim.createdAt && (
            <div className="p-2.5 rounded-xl bg-white/60 dark:bg-gray-800/40 border border-gray-100 dark:border-gray-800">
              <span className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider block">
                Date Recorded
              </span>
              <span className="text-xs font-semibold text-gray-800 dark:text-gray-200 mt-0.5 block">
                {parsedClaim.createdAt}
              </span>
            </div>
          )}

          {onOpenPolicyHub && (
            <div className="col-span-2 sm:col-span-1 flex items-center justify-end">
              <button
                type="button"
                onClick={() => onOpenPolicyHub('claims')}
                className="w-full sm:w-auto px-3 py-2 rounded-xl bg-brand-50 hover:bg-brand-100 dark:bg-brand-950/60 dark:hover:bg-brand-900/60 text-brand-700 dark:text-emerald-300 border border-brand-200/80 dark:border-brand-800 text-[11px] font-semibold transition-all flex items-center justify-center space-x-1"
              >
                <span>Track in Claims Center</span>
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
      // If we are showing a claim card, avoid re-showing duplicate bullet attributes
      if (isClaimDetailMessage && (
        trimmed.includes('Claim ID') || 
        trimmed.includes('Policy ID') || 
        trimmed.includes('Amount Requested') || 
        trimmed.includes('Status') ||
        trimmed.includes('Created At')
      )) {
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

    // Skip redundant heading if claim card is shown
    if (isClaimDetailMessage && (
      trimmed.toLowerCase().includes('here are the details of your claim') ||
      trimmed.toLowerCase().includes('status of your recent claim')
    )) {
      continue;
    }

    // Normal text paragraph
    blocks.push(
      <p 
        key={blockKey++} 
        className="text-[13px] sm:text-sm text-gray-800 dark:text-gray-200 leading-relaxed font-sans"
      >
        {renderInlineMarkdown(rawLine)}
      </p>
    );
  }

  flushTable();
  flushBullets();

  return (
    <div className="space-y-2.5">
      {/* If structured claim details were present, show visual claim card at top */}
      {isClaimDetailMessage && renderClaimCard()}

      {/* Render text blocks & tables */}
      <div className="space-y-2 font-sans">
        {blocks}
      </div>
    </div>
  );
};
