// frontend/src/App.tsx
import { useState, useEffect, useCallback } from 'react';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { ChatView } from './components/ChatView';
import { VoiceOverlay } from './components/VoiceOverlay';
import { PolicyHub } from './components/PolicyHub';
import { FileClaimModal } from './components/FileClaimModal';
import { BuyPolicyModal } from './components/BuyPolicyModal';
import { AdminClaimsPanel } from './components/AdminClaimsPanel';
import { AuthModal } from './components/AuthModal';
import {
  INITIAL_USER,
  CATALOG_PRODUCTS,
  INITIAL_THREADS,
  askAssistantApi,
  getStoredToken,
  clearToken,
  storeToken,
  loginApi,
  fetchUserPoliciesApi,
  fetchUserClaimsApi,
  submitClaimApi,
  fetchCatalogProductsApi,
  fetchUserConversationsApi,
  fetchConversationHistoryApi,
  deleteConversationApi,
} from './services/api';
import type {
  ChatMessage,
  ConversationThread,
  ClaimRecord,
  UserProfile,
  CatalogProduct,
  PurchasedPolicy,
} from './types';

export function App() {
  // ── Auth State ──────────────────────────────────────────────────────────────
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [authUser, setAuthUser] = useState<UserProfile | null>(null);
  const [showAuthModal, setShowAuthModal] = useState<boolean>(false);
  const [authInitialized, setAuthInitialized] = useState<boolean>(false);

  // ── UI State ─────────────────────────────────────────────────────────────────
  const [activeView, setActiveView] = useState<'chat' | 'policy_hub' | 'admin'>('chat');
  const [activeHubTab, setActiveHubTab] = useState<'policies' | 'claims' | 'catalog'>('policies');
  const [isVoiceOpen, setIsVoiceOpen] = useState(false);
  const [isClaimModalOpen, setIsClaimModalOpen] = useState(false);
  const [isBuyPolicyModalOpen, setIsBuyPolicyModalOpen] = useState(false);
  const [selectedBuyProduct, setSelectedBuyProduct] = useState<CatalogProduct | null>(null);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);

  // ── Data State ────────────────────────────────────────────────────────────────
  const [policies, setPolicies] = useState<PurchasedPolicy[]>([]);
  const [claims, setClaims] = useState<ClaimRecord[]>([]);
  const [catalog, setCatalog] = useState(CATALOG_PRODUCTS);
  const [threads, setThreads] = useState<ConversationThread[]>(INITIAL_THREADS);
  const [activeThreadId, setActiveThreadId] = useState<string | null>('thread-1');
  const [isLoading, setIsLoading] = useState(false);

  // ── Data Loader ─────────────────────────────────────────────────────────────
  const loadUserData = useCallback(async () => {
    try {
      const [pols, clms, prods, convs] = await Promise.all([
        fetchUserPoliciesApi(),
        fetchUserClaimsApi(),
        fetchCatalogProductsApi(),
        fetchUserConversationsApi(),
      ]);
      setPolicies(pols);
      setClaims(clms);
      setCatalog(prods);
      if (convs && convs.length > 0) {
        setThreads(convs);
        setActiveThreadId(convs[0].id);
        const firstMsgs = await fetchConversationHistoryApi(convs[0].id);
        if (firstMsgs && firstMsgs.length > 0) {
          setThreads((prev) =>
            prev.map((t, idx) => (idx === 0 ? { ...t, messages: firstMsgs } : t))
          );
        }
      }
    } catch (e) {
      console.warn("loadUserData error:", e);
    }
  }, []);

  // ── Bootstrap: check localStorage token on mount ─────────────────────────────
  useEffect(() => {
    const token = getStoredToken();
    if (token) {
      // Try to fetch user profile with stored token
      fetch('http://localhost:8000/users/me', {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((res) => {
          if (res.ok) return res.json();
          throw new Error('Token expired');
        })
        .then((u) => {
          const profile: UserProfile = {
            id: u.id,
            name: u.full_name || u.email.split('@')[0],
            email: u.email,
            role: u.role || 'user',
            phone: u.phone || '+91 98765 43210',
            age: u.age || 30,
            city: u.city || 'Mumbai',
            state: u.state || 'Maharashtra',
            occupation: u.occupation || 'Professional',
            annual_income: u.annual_income || 1500000,
            smoker: u.smoker || false,
            existing_conditions: u.existing_conditions || [],
          };
          setAuthUser(profile);
          setIsAuthenticated(true);
          if (profile.role === 'admin') {
            setActiveView('admin');
          }
          loadUserData();
        })
        .catch(() => {
          // Token invalid — clear it and show login
          clearToken();
          setIsAuthenticated(false);
          setShowAuthModal(true);
        })
        .finally(() => setAuthInitialized(true));
    } else {
      setAuthInitialized(true);
      setShowAuthModal(true);
    }
  }, [loadUserData]);

  // ── Dark Mode sync ───────────────────────────────────────────────────────────
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  // ── Keyboard shortcut: Ctrl/Cmd+K → New Chat ─────────────────────────────────
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        handleNewChat();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // ── Computed ─────────────────────────────────────────────────────────────────
  const user = authUser ?? INITIAL_USER;
  const activeThread = threads.find((t) => t.id === activeThreadId);
  const currentMessages = activeThread?.messages || [];

  // ── Handlers ─────────────────────────────────────────────────────────────────
  const handleAuthSuccess = useCallback((profile: UserProfile) => {
    setAuthUser(profile);
    setIsAuthenticated(true);
    setShowAuthModal(false);
    setActiveView(profile.role === 'admin' ? 'admin' : 'chat');
    loadUserData();
  }, [loadUserData]);

  const handleLogout = useCallback(() => {
    clearToken();
    setAuthUser(null);
    setIsAuthenticated(false);
    setShowAuthModal(true);
    // Reset user/session state
    setPolicies([]);
    setClaims([]);
    setThreads(INITIAL_THREADS);
    setActiveThreadId('thread-1');
    setActiveView('chat');
  }, []);

  const handleDemoMode = useCallback(async () => {
    try {
      // Try to log in with backend seeded demo credentials
      const { user } = await loginApi('alexander.stone@example.com', 'password123');
      setAuthUser(user);
      setIsAuthenticated(true);
      setShowAuthModal(false);
      loadUserData();
    } catch {
      // Fallback to offline demo mode
      storeToken('demo_mode');
      setAuthUser(INITIAL_USER);
      setIsAuthenticated(true);
      setShowAuthModal(false);
    }
  }, [loadUserData]);

  const handleSelectThread = async (id: string) => {
    setActiveThreadId(id);
    setActiveView('chat');
    
    // Check if thread messages need loading from backend
    const thread = threads.find((t) => t.id === id);
    if (thread && thread.messages.length === 0) {
      const messages = await fetchConversationHistoryApi(id);
      if (messages.length > 0) {
        setThreads((prev) =>
          prev.map((t) => (t.id === id ? { ...t, messages } : t))
        );
      }
    }
  };

  const handleSendMessage = async (text: string) => {
    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp,
    };

    let targetThreadId = activeThreadId;

    if (!targetThreadId || !threads.some((t) => t.id === targetThreadId)) {
      const tempId = `thread-${Date.now()}`;
      const newThread: ConversationThread = {
        id: tempId,
        title: text.slice(0, 36) + (text.length > 36 ? '...' : ''),
        timestamp: 'Just now',
        category: 'today',
        messages: [userMsg],
      };
      setThreads([newThread, ...threads]);
      setActiveThreadId(tempId);
      targetThreadId = tempId;
    } else {
      setThreads((prev) =>
        prev.map((t) =>
          t.id === targetThreadId ? { ...t, messages: [...t.messages, userMsg] } : t
        )
      );
    }

    setIsLoading(true);
    try {
      const resp = await askAssistantApi(text, targetThreadId);
      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: resp.reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        citations: resp.citations,
        tool_invocations: resp.tool_invocations,
        recommendation_card: resp.recommendation_card,
      };

      const finalId = resp.conversation_id ? String(resp.conversation_id) : targetThreadId;

      setThreads((prev) =>
        prev.map((t) =>
          t.id === targetThreadId
            ? { ...t, id: finalId, messages: [...t.messages, assistantMsg] }
            : t
        )
      );
      if (resp.conversation_id && targetThreadId !== finalId) {
        setActiveThreadId(finalId);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleNewChat = () => {
    setActiveThreadId(null);
    setActiveView('chat');
  };

  const handleDeleteThread = async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();

    // Call backend API to delete conversation from database
    await deleteConversationApi(id);

    // Update state to remove deleted thread
    setThreads((prev) => {
      const remaining = prev.filter((t) => t.id !== id);
      if (activeThreadId === id) {
        if (remaining.length > 0) {
          setActiveThreadId(remaining[0].id);
        } else {
          setActiveThreadId(null);
        }
      }
      return remaining;
    });
  };

  const handleOpenPolicyHub = (tab: 'policies' | 'claims' | 'catalog' = 'policies') => {
    setActiveHubTab(tab);
    setActiveView('policy_hub');
    // Always sync fresh policies & claims from database
    Promise.all([fetchUserPoliciesApi(), fetchUserClaimsApi()])
      .then(([pols, clms]) => {
        setPolicies(pols);
        setClaims(clms);
      })
      .catch((e) => console.warn('PolicyHub DB sync error:', e));
  };

  const handleOpenBuyPolicyModal = (product?: CatalogProduct) => {
    setSelectedBuyProduct(product || null);
    setIsBuyPolicyModalOpen(true);
  };

  const handlePurchaseSuccess = async (newPolicy: PurchasedPolicy) => {
    setPolicies((prev) => [newPolicy, ...prev]);
    try {
      const updatedPolicies = await fetchUserPoliciesApi();
      if (updatedPolicies && updatedPolicies.length > 0) {
        setPolicies(updatedPolicies);
      }
    } catch {
      // Keep optimistic policy in offline demo mode
    }
    setActiveHubTab('policies');
    setActiveView('policy_hub');
  };

  const handleAskAiAboutPolicy = (prompt: string) => {
    setActiveView('chat');
    handleSendMessage(prompt);
  };

  const handleFileNewClaim = async (
    newClaim: Omit<ClaimRecord, 'id' | 'claim_number' | 'filed_date' | 'status'>
  ) => {
    await submitClaimApi({
      policy_id: newClaim.policy_id,
      document_name: newClaim.document_name,
      amount_requested: newClaim.claimed_amount,
    });
    // Reload real claims directly from database
    const updatedClaims = await fetchUserClaimsApi();
    setClaims(updatedClaims);
  };

  // ── Splash / init guard ───────────────────────────────────────────────────────
  if (!authInitialized) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#F9FAFB] dark:bg-[#0B0F19]">
        <div className="flex flex-col items-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-brand-500 to-teal-700 flex items-center justify-center shadow-lg">
            <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
          </div>
          <div className="flex items-center space-x-2">
            <div className="w-1.5 h-1.5 rounded-full bg-brand-500 animate-bounce" style={{ animationDelay: '0ms' }} />
            <div className="w-1.5 h-1.5 rounded-full bg-brand-500 animate-bounce" style={{ animationDelay: '150ms' }} />
            <div className="w-1.5 h-1.5 rounded-full bg-brand-500 animate-bounce" style={{ animationDelay: '300ms' }} />
          </div>
          <p className="text-xs text-gray-400 font-medium">Loading AssureAI…</p>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* ── Auth Gate Modal ─────────────────────────────────────────────── */}
      <AuthModal
        isOpen={showAuthModal && !isAuthenticated}
        onClose={() => {
          /* Intentionally force login — allow only demo bypass */
        }}
        onAuthSuccess={handleAuthSuccess}
        onDemoMode={handleDemoMode}
      />

      {/* ── Main App Shell (shown after auth) ───────────────────────────── */}
      {isAuthenticated && (
        <div className="flex h-screen w-screen overflow-hidden bg-[#F9FAFB] dark:bg-[#0B0F19]">
          {/* Collapsible Left Sidebar */}
          <Sidebar
            threads={threads}
            activeThreadId={activeThreadId}
            onSelectThread={handleSelectThread}
            onDeleteThread={handleDeleteThread}
            onNewChat={handleNewChat}
            onOpenPolicyHub={handleOpenPolicyHub}
            onOpenAdminClaims={() => setActiveView('admin')}
            user={user}
            activePolicyCount={policies.length}
            darkMode={darkMode}
            onToggleDarkMode={() => setDarkMode(!darkMode)}
            isOpen={isMobileSidebarOpen}
            onCloseMobile={() => setIsMobileSidebarOpen(false)}
            onLogout={handleLogout}
          />

          {/* Main Content Pane */}
          <div className="flex-1 flex flex-col h-full overflow-hidden min-w-0">
            <Header
              onToggleMobileSidebar={() => setIsMobileSidebarOpen(!isMobileSidebarOpen)}
              onOpenVoiceMode={() => setIsVoiceOpen(true)}
              onOpenPolicyHub={handleOpenPolicyHub}
              onOpenAdminClaims={() => setActiveView('admin')}
              onBackToChat={() => setActiveView('chat')}
              activeView={activeView}
              activePolicyCount={policies.length}
              darkMode={darkMode}
              onToggleDarkMode={() => setDarkMode(!darkMode)}
              onLogout={handleLogout}
              user={user}
            />

            <main className="flex-1 overflow-hidden relative">
              {activeView === 'chat' ? (
                <ChatView
                  messages={currentMessages}
                  onSendMessage={handleSendMessage}
                  onOpenVoiceMode={() => setIsVoiceOpen(true)}
                  onOpenPolicyHub={handleOpenPolicyHub}
                  user={user}
                  isLoading={isLoading}
                />
              ) : activeView === 'admin' && user.role === 'admin' ? (
                <AdminClaimsPanel
                  onBackToChat={() => setActiveView('chat')}
                  onClaimUpdated={async () => {
                    try {
                      const updated = await fetchUserClaimsApi();
                      setClaims(updated);
                    } catch {
                      // ignore
                    }
                  }}
                />
              ) : (
                <PolicyHub
                  initialTab={activeHubTab}
                  policies={policies}
                  claims={claims}
                  catalog={catalog}
                  user={user}
                  onBackToChat={() => setActiveView('chat')}
                  onAskAi={handleAskAiAboutPolicy}
                  onOpenFileClaimModal={() => setIsClaimModalOpen(true)}
                  onOpenBuyPolicyModal={handleOpenBuyPolicyModal}
                />
              )}
            </main>
          </div>

          {/* Full-Screen Voice Consultation Overlay */}
          <VoiceOverlay
            isOpen={isVoiceOpen}
            onClose={() => setIsVoiceOpen(false)}
            onSwitchToChat={(transcriptPrompt) => {
              setIsVoiceOpen(false);
              setActiveView('chat');
              if (transcriptPrompt) handleSendMessage(transcriptPrompt);
            }}
          />

          {/* File Claim Modal */}
          <FileClaimModal
            isOpen={isClaimModalOpen}
            onClose={() => setIsClaimModalOpen(false)}
            policies={policies}
            onSubmitClaim={handleFileNewClaim}
          />

          {/* Buy Policy Modal */}
          <BuyPolicyModal
            isOpen={isBuyPolicyModalOpen}
            onClose={() => setIsBuyPolicyModalOpen(false)}
            catalog={catalog}
            initialProduct={selectedBuyProduct}
            user={user}
            onPurchaseSuccess={handlePurchaseSuccess}
          />
        </div>
      )}
    </>
  );
}

export default App;
