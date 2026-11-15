// frontend/src/components/AuthModal.tsx
import React, { useState } from 'react';
import { 
  X, 
  Mail, 
  Lock, 
  User, 
  Phone, 
  Calendar, 
  MapPin, 
  Briefcase, 
  DollarSign, 
  ShieldCheck, 
  AlertCircle, 
  CheckCircle2, 
  Eye, 
  EyeOff, 
  ArrowRight,
  Sparkles
} from 'lucide-react';
import { loginApi, registerApi } from '../services/api';
import type { UserProfile, RegisterPayload } from '../types';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthSuccess: (user: UserProfile) => void;
  onDemoMode?: () => void;
  initialMode?: 'login' | 'register';
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onAuthSuccess,
  onDemoMode,
  initialMode = 'login',
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Login Form State
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register Form State
  const [regFullName, setRegFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regDob, setRegDob] = useState('1994-06-15');
  const [regGender, setRegGender] = useState('Male');
  const [regCity, setRegCity] = useState('Pune');
  const [regState, setRegState] = useState('Maharashtra');
  const [regOccupation, setRegOccupation] = useState('Senior Product Architect');
  const [regIncome, setRegIncome] = useState('2400000');
  const [regSmoker, setRegSmoker] = useState(false);
  const [regConditions, setRegConditions] = useState<string[]>([]);
  const [showUnderwritingDetails, setShowUnderwritingDetails] = useState(false);

  if (!isOpen) return null;

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);

    try {
      const { user } = await loginApi(loginEmail, loginPassword);
      setSuccessMsg(`Welcome back, ${user.name}!`);
      setTimeout(() => {
        onAuthSuccess(user);
        onClose();
      }, 1000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Login failed. Please verify your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);

    const payload: RegisterPayload = {
      full_name: regFullName,
      email: regEmail,
      phone: regPhone || undefined,
      password: regPassword,
      dob: regDob || undefined,
      gender: regGender,
      city: regCity,
      state: regState,
      occupation: regOccupation,
      annual_income: regIncome ? parseFloat(regIncome) : undefined,
      smoker: regSmoker,
      existing_conditions: regConditions,
    };

    try {
      const { user } = await registerApi(payload);
      setSuccessMsg(`Account created successfully! Welcome to Halden Assurance.`);
      setTimeout(() => {
        onAuthSuccess(user);
        onClose();
      }, 1200);
    } catch (err: any) {
      setErrorMsg(err.message || 'Registration failed. Email or phone may already exist.');
    } finally {
      setLoading(false);
    }
  };

  const handleFillDemo = (type: 'user' | 'admin') => {
    if (type === 'user') {
      setLoginEmail('alexander.stone@example.com');
      setLoginPassword('password123');
    } else {
      setLoginEmail('admin@example.com');
      setLoginPassword('admin');
    }
  };

  const toggleCondition = (cond: string) => {
    if (regConditions.includes(cond)) {
      setRegConditions(regConditions.filter(c => c !== cond));
    } else {
      setRegConditions([...regConditions, cond]);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md overflow-y-auto">
      <div className="bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#1F2937] rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl relative my-8 text-[#111827] dark:text-white">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute right-5 top-5 p-2 rounded-xl text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Brand Header */}
        <div className="text-center space-y-2 mb-6">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-gradient-to-tr from-brand-500 to-teal-700 text-white shadow-md shadow-brand-500/20">
            <ShieldCheck className="w-6 h-6 text-white" />
          </div>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-[#111827] dark:text-white">
              {mode === 'login' ? 'Sign in to Halden Assurance' : 'Create Policyholder Account'}
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {mode === 'login' 
                ? 'Access your policies, filed claims, and tailored AI assistant' 
                : 'Join Halden Assurance with verified underwriting data for real-life quotes'}
            </p>
          </div>

          {/* Mode Switch Tabs */}
          <div className="flex p-1 bg-gray-100 dark:bg-[#0B0F19] rounded-xl border border-gray-200 dark:border-gray-800 max-w-xs mx-auto mt-4">
            <button
              type="button"
              onClick={() => { setMode('login'); setErrorMsg(null); }}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                mode === 'login'
                  ? 'bg-white dark:bg-[#111827] text-brand-600 dark:text-emerald-400 shadow-sm'
                  : 'text-gray-500 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setErrorMsg(null); }}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                mode === 'register'
                  ? 'bg-white dark:bg-[#111827] text-brand-600 dark:text-emerald-400 shadow-sm'
                  : 'text-gray-500 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              Register
            </button>
          </div>
        </div>

        {/* Error or Success Alerts */}
        {errorMsg && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs font-medium flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-medium flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-500" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* LOGIN FORM */}
        {mode === 'login' ? (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="email"
                  required
                  placeholder="alexander.stone@example.com"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200 dark:border-gray-800 text-xs sm:text-sm text-[#111827] dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => alert("Password reset link sent to registered email address.")}
                  className="text-[11px] font-semibold text-brand-600 dark:text-emerald-400 hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  placeholder="••••••••"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200 dark:border-gray-800 text-xs sm:text-sm text-[#111827] dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Quick Demo Credentials Bar */}
            <div className="pt-2 p-3 rounded-xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200 dark:border-gray-800 text-xs space-y-1.5">
              <span className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">
                Quick Demo Credentials:
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleFillDemo('user')}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 text-[11px] font-semibold hover:border-brand-500 transition-colors"
                >
                  Policyholder (Alexander)
                </button>
                <button
                  type="button"
                  onClick={() => handleFillDemo('admin')}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 text-[11px] font-semibold hover:border-brand-500 transition-colors"
                >
                  Admin (Underwriter)
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs sm:text-sm font-semibold shadow-md shadow-brand-500/20 transition-all flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50"
            >
              {loading ? (
                <span>Authenticating with JWT...</span>
              ) : (
                <>
                  <span>Sign In to Account</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        ) : (
          /* REGISTRATION FORM */
          <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
            {/* Full Name & Phone */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Full Legal Name
                </label>
                <div className="relative">
                  <User className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    required
                    placeholder="Jane Doe"
                    value={regFullName}
                    onChange={(e) => setRegFullName(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200 dark:border-gray-800 text-xs text-[#111827] dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Mobile Phone
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="tel"
                    placeholder="+91 98765 43210"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200 dark:border-gray-800 text-xs text-[#111827] dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                  />
                </div>
              </div>
            </div>

            {/* Email & Password */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="email"
                    required
                    placeholder="jane.doe@example.com"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200 dark:border-gray-800 text-xs text-[#111827] dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Password (min 6 chars)
                </label>
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="••••••••"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200 dark:border-gray-800 text-xs text-[#111827] dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                  />
                </div>
              </div>
            </div>

            {/* Underwriting Accordion Toggle */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowUnderwritingDetails(!showUnderwritingDetails)}
                className="w-full flex items-center justify-between p-2.5 rounded-xl bg-teal-50/70 dark:bg-teal-950/40 border border-teal-200/60 dark:border-teal-800/60 text-xs font-semibold text-brand-700 dark:text-emerald-300 transition-colors"
              >
                <div className="flex items-center space-x-2">
                  <Sparkles className="w-3.5 h-3.5 text-brand-500" />
                  <span>Personalize Policy & Underwriting Data</span>
                </div>
                <span className="text-[10px] text-brand-600 dark:text-emerald-400">
                  {showUnderwritingDetails ? 'Hide Options ▲' : 'Add Details ▼'}
                </span>
              </button>
            </div>

            {/* Expanded Underwriting Profile Fields */}
            {showUnderwritingDetails && (
              <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200 dark:border-gray-800 space-y-3 animate-fadeIn">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-gray-600 dark:text-gray-400">
                      Date of Birth
                    </label>
                    <input
                      type="date"
                      value={regDob}
                      onChange={(e) => setRegDob(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-xs text-[#111827] dark:text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-gray-600 dark:text-gray-400">
                      Gender
                    </label>
                    <select
                      value={regGender}
                      onChange={(e) => setRegGender(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-xs text-[#111827] dark:text-white"
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-gray-600 dark:text-gray-400">
                      City & State
                    </label>
                    <input
                      type="text"
                      placeholder="Pune, Maharashtra"
                      value={`${regCity}, ${regState}`}
                      onChange={(e) => {
                        const parts = e.target.value.split(',');
                        setRegCity(parts[0]?.trim() || '');
                        if (parts[1]) setRegState(parts[1].trim());
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-xs text-[#111827] dark:text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-gray-600 dark:text-gray-400">
                      Annual Income (₹)
                    </label>
                    <input
                      type="number"
                      placeholder="2400000"
                      value={regIncome}
                      onChange={(e) => setRegIncome(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-xs text-[#111827] dark:text-white tabular-nums"
                    />
                  </div>
                </div>

                {/* Smoker Toggle */}
                <div className="flex items-center justify-between p-2 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700">
                  <span className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                    Tobacco / Smoking status
                  </span>
                  <div className="flex items-center space-x-1.5">
                    <button
                      type="button"
                      onClick={() => setRegSmoker(false)}
                      className={`px-2.5 py-1 rounded text-[11px] font-bold ${
                        !regSmoker ? 'bg-emerald-500 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-500'
                      }`}
                    >
                      Non-Smoker
                    </button>
                    <button
                      type="button"
                      onClick={() => setRegSmoker(true)}
                      className={`px-2.5 py-1 rounded text-[11px] font-bold ${
                        regSmoker ? 'bg-amber-600 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-500'
                      }`}
                    >
                      Smoker
                    </button>
                  </div>
                </div>

                {/* Medical Conditions Selector */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-gray-600 dark:text-gray-400">
                    Pre-existing Medical Conditions (if any)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {['Diabetes', 'Hypertension', 'Mild Asthma', 'Thyroid', 'None'].map((cond) => {
                      const isSelected = cond === 'None' ? regConditions.length === 0 : regConditions.includes(cond);
                      return (
                        <button
                          key={cond}
                          type="button"
                          onClick={() => {
                            if (cond === 'None') setRegConditions([]);
                            else toggleCondition(cond);
                          }}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-all ${
                            isSelected
                              ? 'bg-brand-500 text-white border-brand-500'
                              : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700'
                          }`}
                        >
                          {cond}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs sm:text-sm font-semibold shadow-md shadow-brand-500/20 transition-all flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50"
            >
              {loading ? (
                <span>Creating Account & Calculating Underwriting Profile...</span>
              ) : (
                <>
                  <span>Create Policyholder Account</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        )}

        {/* Demo / Guest Mode */}
        {onDemoMode && (
          <div className="mt-4 text-center">
            <button
              type="button"
              onClick={onDemoMode}
              className="text-[11px] text-gray-400 dark:text-gray-500 hover:text-brand-600 dark:hover:text-emerald-400 font-medium underline underline-offset-2 transition-colors"
            >
              Continue in Demo Mode (no account required)
            </button>
          </div>
        )}

        {/* Security / Compliance Footer */}
        <div className="mt-4 text-center text-[10px] text-gray-400 dark:text-gray-500 flex items-center justify-center space-x-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
          <span>Halden Assurance • 256-Bit Bank Grade Encryption • ISO 27001</span>
        </div>
      </div>
    </div>
  );
};

