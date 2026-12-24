import React, { useState } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  ShieldCheck,
  ArrowRight,
  Lock,
  Mail,
  User,
  Building,
  CheckCircle2,
  ArrowLeft,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../../lib/api';
import { BrandLogo } from '../brand/BrandLogo';
import { Button } from '../ui/Button';

export type AuthMode = 'login' | 'signup' | 'forgot' | 'verify-email';

interface AuthViewProps {
  initialMode?: AuthMode;
  onBackToLanding?: () => void;
}

export const AuthView: React.FC<AuthViewProps> = ({
  initialMode = 'login',
  onBackToLanding,
}) => {
  const { login, signup, loginWithSession, enterDemoMode, addToast } = useWorkspace();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');

  // Optional workspace inputs (strictly empty by default — never prefilled)
  const [workspaceName, setWorkspaceName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [industry, setIndustry] = useState('');

  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetSent, setResetSent] = useState(false);

  const [verifyToken, setVerifyToken] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [betaInviteOnly, setBetaInviteOnly] = useState(false);
  const [loading, setLoading] = useState(false);

  React.useEffect(() => {
    api.getBetaStatus()
      .then((res) => {
        if (res?.inviteOnly) setBetaInviteOnly(true);
      })
      .catch(() => {});
  }, []);

  React.useEffect(() => {
    if (initialMode) {
      setMode(initialMode);
      setErrorBanner(null);
      setStatusMessage(null);
    }
  }, [initialMode]);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const hashRaw = window.location.hash || '';
    const hashQuery = hashRaw.includes('?') ? new URLSearchParams(hashRaw.split('?')[1]) : null;
    const urlToken = params.get('token') || hashQuery?.get('token') || '';
    const urlEmail = params.get('email') || hashQuery?.get('email') || '';
    const urlMode = params.get('mode') || '';

    if (hashRaw.startsWith('#verify-email') || urlMode === 'verify-email') {
      setMode('verify-email');
      if (urlToken) setVerifyToken(urlToken);
    } else if (urlMode === 'forgot' || urlToken) {
      setMode('forgot');
      if (urlToken) {
        setResetToken(urlToken);
        setResetSent(true);
      }
      if (urlEmail) setEmail(urlEmail);
    } else if (urlMode === 'signup') {
      setMode('signup');
    } else if (urlMode === 'login') {
      setMode('login');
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
        inviteCode: inviteCode.trim() || undefined,
        workspaceName: workspaceName.trim() || undefined,
        businessName: businessName.trim() || undefined,
        industry: industry.trim() || undefined,
      });
    } catch (err: any) {
      const msg = err.message || 'Registration failed';
      if (err?.code === 'ACCOUNT_EXISTS' || msg.toLowerCase().includes('already exist')) {
        try {
          await login(email.trim(), password.trim());
          return;
        } catch {
          setMode('login');
          const notice = 'An account with this email already exists. Please sign in with your password or reset it.';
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
      return;
    }
    setLoading(true);
    try {
      const res = await api.forgotPassword(email.trim());
      setResetSent(true);
      if (res.resetToken) {
        setResetToken(res.resetToken);
      }
      setStatusMessage(res.message || 'If that email is registered, reset instructions were dispatched.');
      addToast('Password reset request processed.', 'info');
    } catch (err: any) {
      const msg = err.message || 'Failed to request password reset';
      setErrorBanner(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    if (!resetToken.trim() || newPassword.trim().length < 8) {
      setErrorBanner('Enter a valid reset token and a new password (at least 8 characters).');
      return;
    }
    setLoading(true);
    try {
      const res = await api.resetPassword(resetToken.trim(), newPassword.trim());
      if (res.user && res.token) {
        loginWithSession(res.user, res.token, res.workspaces || []);
        addToast('Password reset successfully.', 'success');
      } else {
        setMode('login');
        setResetSent(false);
        setStatusMessage('Password reset successful. Sign in with your new password.');
      }
    } catch (err: any) {
      setErrorBanner(err.message || 'Password reset failed');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    if (!verifyToken.trim()) {
      setErrorBanner('Paste the verification token from your email.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.verifyEmail(verifyToken.trim());
      if (res.user && res.token) {
        loginWithSession(res.user, res.token, res.workspaces || []);
        addToast('Email ownership verified cleanly.', 'success');
      }
    } catch (err: any) {
      setErrorBanner(err.message || 'Email verification failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rf-editorial min-h-screen grid grid-cols-1 lg:grid-cols-12">
      {/* Left Context Panel (Obsidian Carbon) */}
      <aside className="lg:col-span-5 bg-[#111210] text-[#F6F4EF] p-8 sm:p-12 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-white/10">
        <div className="space-y-8">
          <div className="flex items-center justify-between gap-4">
            <BrandLogo size="md" variant="editorial-dark" />
            {onBackToLanding && (
              <button
                type="button"
                onClick={onBackToLanding}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D6D3CD] hover:text-white cursor-pointer min-h-[36px]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Home</span>
              </button>
            )}
          </div>

          <div className="space-y-4 max-w-md pt-4">
            <h1 className="ed-display text-3xl sm:text-4xl font-normal text-white leading-tight">
              Private Market Intelligence Workspace
            </h1>
            <p className="text-sm text-[#B8B5AC] leading-relaxed">
              Every customer workspace runs strictly isolated with verified sessions, source-linked claims, contradiction visibility, and action execution.
            </p>
          </div>

          <ul className="space-y-3 text-sm text-[#D6D3CD] max-w-md">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#199E80] shrink-0 mt-0.5" />
              <span>Private tenant workspaces with zero shared customer research records.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#199E80] shrink-0 mt-0.5" />
              <span>Verbatim source claims kept clearly separate from AI interpretations.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#199E80] shrink-0 mt-0.5" />
              <span>Unentered profiles remain cleanly uninitialized until you add real business details.</span>
            </li>
          </ul>
        </div>

        <div className="pt-8 mt-8 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs text-[#A8A69E]">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#B68B2E]" />
            Protected session boundaries
          </span>
          <button
            type="button"
            onClick={() => enterDemoMode()}
            className="text-white hover:text-[#E8DFC8] font-semibold underline underline-offset-4 cursor-pointer"
          >
            Open isolated Demo Sandbox
          </button>
        </div>
      </aside>

      {/* Right Authentication Form */}
      <main className="lg:col-span-7 flex flex-col justify-center p-6 sm:p-12">
        <div className="w-full max-w-md mx-auto bg-white border border-[#DDD9CE] rounded-lg p-6 sm:p-8 space-y-6">
          <div className="space-y-1">
            <h2 className="ed-display text-2xl font-normal text-[#111210]">
              {mode === 'login' && 'Sign in to your workspace'}
              {mode === 'signup' && 'Create a private workspace'}
              {mode === 'forgot' && 'Reset your password'}
              {mode === 'verify-email' && 'Verify email ownership'}
            </h2>
            <p className="text-xs text-[#57564F]">
              {mode === 'login' && 'Access your saved research runs, evidence library, and tasks.'}
              {mode === 'signup' && 'Starts empty and isolated to your account.'}
              {mode === 'forgot' && 'Recover access using your registered email address.'}
              {mode === 'verify-email' && 'Confirm email ownership to activate full verification status.'}
            </p>
          </div>

          {(mode === 'login' || mode === 'signup') && (
            <div className="grid grid-cols-2 p-1 bg-[#EDEAE1] rounded-md border border-[#DDD9CE]">
              <button
                type="button"
                onClick={() => { setMode('login'); setErrorBanner(null); setStatusMessage(null); }}
                className={`py-2 text-xs font-semibold rounded transition-colors cursor-pointer min-h-[38px] ${
                  mode === 'login' ? 'bg-[#111210] text-white' : 'text-[#57564F] hover:text-[#111210]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => { setMode('signup'); setErrorBanner(null); setStatusMessage(null); }}
                className={`py-2 text-xs font-semibold rounded transition-colors cursor-pointer min-h-[38px] ${
                  mode === 'signup' ? 'bg-[#111210] text-white' : 'text-[#57564F] hover:text-[#111210]'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {errorBanner && (
            <div role="alert" className="p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                <span>{errorBanner}</span>
              </div>
              {errorBanner.toLowerCase().includes('already exist') && mode !== 'login' && (
                <Button variant="primary" size="sm" onClick={() => { setMode('login'); setErrorBanner(null); }}>
                  Switch to Sign In
                </Button>
              )}
            </div>
          )}

          {statusMessage && (
            <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              {statusMessage}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="auth-login-email" className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#64748B] absolute left-3 top-3" />
                  <input
                    id="auth-login-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="w-full h-10 pl-9 pr-3 bg-white border border-[#CBD5E1] rounded-lg text-sm text-[#0F172A] placeholder:text-[#94A3B8]"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="auth-login-password" className="block text-xs font-semibold text-[#0F172A]">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => { setMode('forgot'); setErrorBanner(null); }}
                    className="text-xs font-medium text-[#0B5D4B] hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#64748B] absolute left-3 top-3" />
                  <input
                    id="auth-login-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full h-10 pl-9 pr-3 bg-white border border-[#CBD5E1] rounded-lg text-sm text-[#0F172A] placeholder:text-[#94A3B8]"
                  />
                </div>
              </div>

              <Button type="submit" variant="primary" size="lg" isLoading={loading} className="w-full !bg-[#0B5D4B] hover:!bg-[#084739] !border-[#0B5D4B] !text-white" rightIcon={<ArrowRight className="w-4 h-4" />}>
                Sign In to Workspace
              </Button>
            </form>
          )}

          {mode === 'signup' && (
            <form onSubmit={handleSignup} className="space-y-4">
              <div>
                <label htmlFor="auth-signup-name" className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#64748B] absolute left-3 top-3" />
                  <input
                    id="auth-signup-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full h-10 pl-9 pr-3 bg-white border border-[#CBD5E1] rounded-lg text-sm text-[#0F172A] placeholder:text-[#94A3B8]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="auth-signup-email" className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Work Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#64748B] absolute left-3 top-3" />
                  <input
                    id="auth-signup-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="w-full h-10 pl-9 pr-3 bg-white border border-[#CBD5E1] rounded-lg text-sm text-[#0F172A] placeholder:text-[#94A3B8]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="auth-signup-password" className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Password (minimum 8 characters)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#64748B] absolute left-3 top-3" />
                  <input
                    id="auth-signup-password"
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create strong password"
                    className="w-full h-10 pl-9 pr-3 bg-white border border-[#CBD5E1] rounded-lg text-sm text-[#0F172A] placeholder:text-[#94A3B8]"
                  />
                </div>
              </div>

              {betaInviteOnly && (
                <div className="p-3 bg-[#F6F4EF] border border-[#DDD9CE] rounded-lg space-y-1.5">
                  <label htmlFor="auth-signup-invite" className="block text-xs font-semibold text-[#111210]">
                    Closed Beta Invite Code <span className="text-[#0B5D4B]">*</span>
                  </label>
                  <input
                    id="auth-signup-invite"
                    type="text"
                    required
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    placeholder="Enter founder invite code"
                    className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono text-[#0F172A]"
                  />
                  <p className="text-[11px] text-[#57564F]">
                    Invitation-only beta (5–10 seats). Need access? Email{' '}
                    <a href="mailto:dilip.madagari@gmail.com" className="text-[#0B5D4B] underline font-medium">
                      dilip.madagari@gmail.com
                    </a>.
                  </p>
                </div>
              )}

              <div className="pt-2 border-t border-[#E2E8F0] space-y-3">
                <div className="text-xs font-medium text-[#475569]">
                  Optional initial company context (leave blank to configure later)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="auth-signup-ws" className="block text-[11px] font-medium text-[#475569] mb-1">
                      Workspace Name
                    </label>
                    <div className="relative">
                      <Building className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-3" />
                      <input
                        id="auth-signup-ws"
                        type="text"
                        value={workspaceName}
                        onChange={(e) => setWorkspaceName(e.target.value)}
                        placeholder="e.g. Acme GTM"
                        className="w-full h-9 pl-8 pr-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs text-[#0F172A]"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="auth-signup-industry" className="block text-[11px] font-medium text-[#475569] mb-1">
                      Industry
                    </label>
                    <input
                      id="auth-signup-industry"
                      type="text"
                      value={industry}
                      onChange={(e) => setIndustry(e.target.value)}
                      placeholder="e.g. Developer Tools"
                      className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs text-[#0F172A]"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="auth-signup-business" className="block text-[11px] font-medium text-[#475569] mb-1">
                    Product / Company Name
                  </label>
                  <input
                    id="auth-signup-business"
                    type="text"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="Leave blank if configuring inside workspace"
                    className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs text-[#0F172A]"
                  />
                </div>
              </div>

              <Button type="submit" variant="primary" size="lg" isLoading={loading} className="w-full !bg-[#0B5D4B] hover:!bg-[#084739] !border-[#0B5D4B] !text-white" rightIcon={<ArrowRight className="w-4 h-4" />}>
                Create Private Workspace
              </Button>
            </form>
          )}

          {mode === 'forgot' && (
            <div className="space-y-4">
              {!resetSent ? (
                <form onSubmit={handleForgotPassword} className="space-y-4">
                  <div>
                    <label htmlFor="auth-forgot-email" className="block text-xs font-semibold text-[#0F172A] mb-1">
                      Registered Email
                    </label>
                    <input
                      id="auth-forgot-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@company.com"
                      className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm text-[#0F172A]"
                    />
                  </div>
                  <Button type="submit" variant="primary" size="lg" isLoading={loading} className="w-full !bg-[#0B5D4B] hover:!bg-[#084739] !border-[#0B5D4B] !text-white">
                    Send Reset Instructions
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleConfirmReset} className="space-y-4">
                  <div>
                    <label htmlFor="auth-reset-token" className="block text-xs font-semibold text-[#0F172A] mb-1">
                      Reset Token
                    </label>
                    <input
                      id="auth-reset-token"
                      type="text"
                      required
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      placeholder="Paste token from email"
                      className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm font-mono text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label htmlFor="auth-reset-pass" className="block text-xs font-semibold text-[#0F172A] mb-1">
                      New Password
                    </label>
                    <input
                      id="auth-reset-pass"
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm text-[#0F172A]"
                    />
                  </div>
                  <Button type="submit" variant="primary" size="lg" isLoading={loading} className="w-full !bg-[#0B5D4B] hover:!bg-[#084739] !border-[#0B5D4B] !text-white">
                    Confirm New Password
                  </Button>
                </form>
              )}
              <button
                type="button"
                onClick={() => { setMode('login'); setResetSent(false); setErrorBanner(null); }}
                className="text-xs font-semibold text-[#0B5D4B] hover:underline cursor-pointer"
              >
                Back to Sign In
              </button>
            </div>
          )}

          {mode === 'verify-email' && (
            <form onSubmit={handleVerifyEmail} className="space-y-4">
              <div>
                <label htmlFor="auth-verify-token" className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Verification Token
                </label>
                <input
                  id="auth-verify-token"
                  type="text"
                  required
                  value={verifyToken}
                  onChange={(e) => setVerifyToken(e.target.value)}
                  placeholder="vrf_..."
                  className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm font-mono text-[#0F172A]"
                />
              </div>
              <Button type="submit" variant="primary" size="lg" isLoading={loading} className="w-full !bg-[#0B5D4B] hover:!bg-[#084739] !border-[#0B5D4B] !text-white">
                Verify Email Ownership
              </Button>
              <button
                type="button"
                onClick={() => { setMode('login'); setErrorBanner(null); }}
                className="text-xs font-semibold text-[#0B5D4B] hover:underline cursor-pointer"
              >
                Back to Sign In
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};
