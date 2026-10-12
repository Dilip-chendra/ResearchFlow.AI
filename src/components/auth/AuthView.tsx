import React, { useState } from 'react';
import { useWorkspace, getClientAccountBackup, saveClientAccountBackup } from '../../context/WorkspaceContext';
import { Sparkles, Shield, ArrowRight, Lock, Mail, User, Building, CheckCircle2 } from 'lucide-react';
import { api } from '../../lib/api';
import { BrandLogo } from '../brand/BrandLogo';

interface AuthViewProps {
  initialMode?: 'login' | 'signup' | 'forgot';
  onBackToLanding?: () => void;
}

export const AuthView: React.FC<AuthViewProps> = ({
  initialMode = 'login',
  onBackToLanding,
}) => {
  const { login, signup, loginWithSession, addToast } = useWorkspace();
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>(initialMode);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  
  // Login / Signup Form
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  
  // Signup Onboarding Fields (Optional quick start)
  const [workspaceName, setWorkspaceName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [industry, setIndustry] = useState('B2B SaaS / Growth');
  
  // Password Reset
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [generatedTokenPreview, setGeneratedTokenPreview] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);

  // Keep mode in sync with initialMode prop updates
  React.useEffect(() => {
    if (initialMode) {
      setMode(initialMode);
      setErrorBanner(null);
    }
  }, [initialMode]);

  // Check URL query parameters for reset token & email on mount
  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlToken = params.get('token');
      const urlEmail = params.get('email');
      const urlMode = params.get('mode');

      if (urlMode === 'forgot' || urlToken) {
        setMode('forgot');
        if (urlToken) {
          setResetToken(urlToken);
          setGeneratedTokenPreview(urlToken);
          setResetSent(true);
        }
        if (urlEmail) {
          setEmail(urlEmail);
        }
      } else if (urlMode === 'signup') {
        setMode('signup');
      } else if (urlMode === 'login') {
        setMode('login');
      }
    }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    if (!email.trim() || !password.trim()) {
      const msg = 'Please enter both your email address and password.';
      setErrorBanner(msg);
      addToast(msg, 'warning');
      return;
    }
    setLoading(true);
    try {
      await login(email.trim(), password.trim());
    } catch (err: any) {
      const msg = err.message || 'Invalid email or password.';
      setErrorBanner(msg);
      addToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    if (!email.trim() || !name.trim() || !password.trim()) {
      const msg = 'Please provide your full name, email, and password.';
      setErrorBanner(msg);
      addToast(msg, 'warning');
      return;
    }
    if (password.trim().length < 8) {
      const msg = 'Password must be at least 8 characters long.';
      setErrorBanner(msg);
      addToast(msg, 'warning');
      return;
    }
    setLoading(true);
    try {
      await signup({
        email: email.trim(),
        password: password.trim(),
        name: name.trim(),
        workspaceName: workspaceName.trim() || undefined,
        businessName: businessName.trim() || undefined,
        industry: industry.trim() || undefined,
      });
    } catch (err: any) {
      const msg = err.message || 'Registration failed';
      // If account already exists, auto-try signing in seamlessly!
      if (err?.code === 'ACCOUNT_EXISTS' || msg.toLowerCase().includes('already exist')) {
        try {
          await login(email.trim(), password.trim());
          return; // Seamless login succeeded!
        } catch (loginErr: any) {
          // If login also failed with these credentials, switch to login tab and guide user
          setMode('login');
          const notice = 'An account with this email already exists. Please enter your password to sign in, or click "Forgot password?" to reset it.';
          setErrorBanner(notice);
          addToast(notice, 'warning');
          return;
        }
      }
      setErrorBanner(msg);
      addToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    if (!email.trim()) {
      const msg = 'Please enter your registered email address.';
      setErrorBanner(msg);
      addToast(msg, 'warning');
      return;
    }
    setLoading(true);
    try {
      const res = await api.forgotPassword(email.trim());
      setResetSent(true);
      if (res.resetToken) {
        setGeneratedTokenPreview(res.resetToken);
        setResetToken(res.resetToken);
      }
      addToast('Password reset token generated.', 'success');
    } catch (err: any) {
      const msg = err.message || 'Failed to request reset token';
      setErrorBanner(msg);
      addToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    if (!resetToken.trim() || !newPassword.trim()) {
      const msg = 'Please enter the reset token and your new password.';
      setErrorBanner(msg);
      addToast(msg, 'warning');
      return;
    }
    if (newPassword.trim().length < 8) {
      const msg = 'New password must be at least 8 characters long.';
      setErrorBanner(msg);
      addToast(msg, 'warning');
      return;
    }
    setLoading(true);
    try {
      const res = await api.resetPassword(resetToken.trim(), newPassword.trim());
      const normalizedEmail = email.trim().toLowerCase();
      const backup = getClientAccountBackup(normalizedEmail);
      if (backup) {
        saveClientAccountBackup({
          ...backup,
          password: newPassword.trim(),
          updatedAt: new Date().toISOString(),
        });
      }

      if (res.user && res.token) {
        loginWithSession(res.user, res.token, res.workspaces || []);
        addToast('Password reset successfully! You are now signed in.', 'success');
      } else {
        setPassword(newPassword.trim());
        addToast('Password reset successful! You can now log in.', 'success');
        setMode('login');
        setResetSent(false);
        setGeneratedTokenPreview(null);
      }
    } catch (err: any) {
      const msg = err.message || 'Password reset failed';
      setErrorBanner(msg);
      addToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-center py-12 sm:px-6 lg:px-8 text-slate-100 relative overflow-hidden">
      {/* Background glow styling */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-indigo-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-10 right-1/4 w-80 h-80 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

      {onBackToLanding && (
        <div className="sm:mx-auto sm:w-full sm:max-w-md mb-4 relative z-10">
          <button
            onClick={onBackToLanding}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-white transition-colors px-2 py-1 rounded-lg hover:bg-zinc-800/60"
          >
            <span>← Back to ResearchFlow AI</span>
          </button>
        </div>
      )}

      <div className="sm:mx-auto sm:w-full sm:max-w-md relative z-10 text-center">
        <div className="flex items-center justify-center mb-4">
          <BrandLogo size="lg" variant="gold" showBadge={true} />
        </div>

        <h2 className="text-center text-xl font-semibold text-slate-200">
          {mode === 'login' && 'Sign in to your Research Workspace'}
          {mode === 'signup' && 'Create your Founder Account'}
          {mode === 'forgot' && 'Reset your Account Password'}
        </h2>
        <p className="mt-1 text-center text-sm text-slate-400">
          Autonomous competitive intelligence, grounded evidence & GTM execution
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md relative z-10">
        <div className="bg-slate-900/90 py-8 px-6 shadow-2xl rounded-2xl sm:px-10 border border-slate-800 backdrop-blur-md">

          {/* Mode Switcher Tabs */}
          <div className="flex border-b border-slate-800 mb-6 pb-2">
            <button
              onClick={() => { setMode('login'); setResetSent(false); setErrorBanner(null); }}
              className={`flex-1 text-center pb-2 text-sm font-medium transition-colors border-b-2 ${
                mode === 'login'
                  ? 'border-indigo-500 text-indigo-400 font-semibold'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Sign In
            </button>
            <button
              onClick={() => { setMode('signup'); setResetSent(false); setErrorBanner(null); }}
              className={`flex-1 text-center pb-2 text-sm font-medium transition-colors border-b-2 ${
                mode === 'signup'
                  ? 'border-indigo-500 text-indigo-400 font-semibold'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Create Account
            </button>
          </div>

          {errorBanner && (
            <div className="mb-4 p-3.5 bg-amber-950/60 border border-amber-500/40 rounded-xl text-xs text-amber-200 space-y-2">
              <div className="flex items-start gap-2">
                <span className="shrink-0 font-bold text-amber-400">⚠️</span>
                <span className="flex-1 leading-snug">{errorBanner}</span>
              </div>
              {errorBanner.toLowerCase().includes('already exist') && mode !== 'login' && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setErrorBanner(null);
                    }}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-bold text-xs shadow-md transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <span>Sign In to Existing Account</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Mode: Login */}
          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Email Address</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="w-full pl-9 pr-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-xs font-medium text-slate-300">Password</label>
                  <button
                    type="button"
                    onClick={() => { setMode('forgot'); setErrorBanner(null); }}
                    className="text-xs text-indigo-400 hover:text-indigo-300"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-9 pr-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold shadow-lg shadow-indigo-600/30 transition-all disabled:opacity-50 mt-2"
              >
                {loading ? 'Authenticating...' : 'Sign In'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {/* Mode: Sign Up */}
          {mode === 'signup' && (
            <form onSubmit={handleSignup} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Full Name</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Chen"
                    className="w-full pl-9 pr-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Work Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="alex@growthlabs.io"
                    className="w-full pl-9 pr-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 8 characters"
                    className="w-full pl-9 pr-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800">
                <span className="text-xs font-semibold uppercase tracking-wider text-indigo-400 block mb-2">Initial Workspace (Optional)</span>
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Company / Workspace Name</label>
                    <div className="relative">
                      <Building className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                      <input
                        type="text"
                        value={workspaceName}
                        onChange={(e) => setWorkspaceName(e.target.value)}
                        placeholder="Acme Growth Labs"
                        className="w-full pl-9 pr-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Product / Brand Name</label>
                    <input
                      type="text"
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="NextGen Resume AI"
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold shadow-lg shadow-indigo-600/30 transition-all disabled:opacity-50 mt-2"
              >
                {loading ? 'Creating Workspace...' : 'Create Account & Workspace'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {/* Mode: Forgot Password */}
          {mode === 'forgot' && (
            <div className="space-y-4">
              {!resetSent ? (
                <form onSubmit={handleForgotPassword} className="space-y-4">
                  <p className="text-xs text-slate-400">
                    Enter your email address to generate a secure reset token.
                  </p>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Email Address</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@company.com"
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold shadow-lg shadow-indigo-600/30 transition-all disabled:opacity-50"
                  >
                    {loading ? 'Generating Token...' : 'Generate Reset Token'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleConfirmReset} className="space-y-4">
                  <div className="p-3 bg-emerald-950/40 border border-emerald-500/30 rounded-lg text-xs text-emerald-300 flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
                    <div>
                      <span>Reset token generated.</span>
                      {generatedTokenPreview && (
                        <div className="mt-1 font-mono text-[11px] bg-slate-900 px-2 py-1 rounded select-all text-slate-200">
                          {generatedTokenPreview}
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Reset Token</label>
                    <input
                      type="text"
                      required
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      placeholder="Paste reset token here"
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">New Password</label>
                    <input
                      type="password"
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold shadow-lg shadow-emerald-600/30 transition-all disabled:opacity-50"
                  >
                    {loading ? 'Updating Password...' : 'Confirm New Password'}
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={() => setMode('login')}
                className="w-full text-center text-xs text-slate-400 hover:text-slate-200 pt-2"
              >
                Back to Sign In
              </button>
            </div>
          )}
        </div>

        <div className="mt-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <Shield className="w-3.5 h-3.5 text-slate-400" />
          <span>PBKDF2 SHA-512 Encrypted Credential Vault & Multi-Tenant Data Isolation</span>
        </div>
      </div>
    </div>
  );
};
