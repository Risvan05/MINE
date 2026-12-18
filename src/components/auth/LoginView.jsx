import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Database, Eye, EyeOff, Factory, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export default function LoginView() {
  const { isConfigured, signIn, signUp, authError } = useAuth();
  const [mode, setMode] = useState('signin'); // 'signin' | 'signup'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);

    try {
      if (mode === 'signin') {
        await signIn(email.trim(), password);
      } else {
        const res = await signUp({
          email: email.trim(),
          password,
          fullName: fullName.trim(),
          phone: phone.trim(),
        });
        if (!res.session) {
          setInfo('Account created! Check your email to confirm your address, or disable email confirmation in Supabase Auth for instant sign-in.');
          setMode('signin');
        }
      }
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-5 bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
        {/* Left Industrial Branding Panel */}
        <div className="lg:col-span-2 bg-gradient-to-br from-blue-900 via-blue-800 to-slate-900 text-white p-8 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-xs font-semibold uppercase tracking-wider">
              <Factory className="w-4 h-4 text-blue-300" />
              Mining & Crusher ERP
            </div>
            <h1 className="mt-6 text-2xl font-bold tracking-tight">
              CrusherPro ERP
            </h1>
            <p className="mt-2 text-sm text-blue-100 leading-relaxed">
              Centralized weighbridge dispatch, automatic billing, M-Sand & P-Sand stock ledger, fleet diesel, and payroll management.
            </p>
          </div>

          <div className="mt-8 space-y-3 text-xs text-blue-100">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>Row Level Security & immutable financial audit logs powered by Supabase PostgreSQL</span>
            </div>
            <div className="flex items-start gap-2.5">
              <Database className="w-4 h-4 text-blue-300 shrink-0 mt-0.5" />
              <span>Real-time stock deduction, historical invoice price snapshots & PDF/Excel exports</span>
            </div>
          </div>
        </div>

        {/* Right Form or Setup Panel */}
        <div className="lg:col-span-3 p-8 sm:p-10">
          {!isConfigured ? (
            <div className="space-y-5">
              <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
                <div className="text-sm">
                  <p className="font-semibold">Supabase Credentials Required</p>
                  <p className="mt-1 text-amber-800">
                    Connect your Supabase project to enable authentication and PostgreSQL persistence.
                  </p>
                </div>
              </div>

              <div className="space-y-3 text-sm text-slate-700">
                <h2 className="font-semibold text-slate-900">Quick Setup Steps:</h2>
                <ol className="list-decimal pl-5 space-y-2">
                  <li>Create a free project at <strong>supabase.com</strong>.</li>
                  <li>
                    Open <strong>SQL Editor</strong> in Supabase and run <code className="px-1.5 py-0.5 bg-slate-100 rounded text-xs font-mono">supabase/schema.sql</code>.
                    (Optionally run <code className="px-1.5 py-0.5 bg-slate-100 rounded text-xs font-mono">supabase/seed_dev.sql</code> for sample data.)
                  </li>
                  <li>
                    Copy <code className="px-1.5 py-0.5 bg-slate-100 rounded text-xs font-mono">.env.example</code> to <code className="px-1.5 py-0.5 bg-slate-100 rounded text-xs font-mono">.env</code> and set:
                    <pre className="mt-2 p-3 rounded-lg bg-slate-900 text-slate-100 text-xs overflow-x-auto">
{`VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_KEY`}
                    </pre>
                  </li>
                  <li>Restart the Vite dev server (<code className="px-1.5 py-0.5 bg-slate-100 rounded text-xs font-mono">npm run dev</code>) and sign up — the first user automatically becomes <strong>Admin</strong>.</li>
                </ol>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {mode === 'signin' ? 'Sign in to ERP' : 'Create ERP Account'}
                  </h2>
                  <p className="text-sm text-slate-500 mt-1">
                    {mode === 'signin'
                      ? 'Enter your credentials to access factory operations.'
                      : 'The very first registered account automatically receives Admin privileges.'}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-blue-50 text-blue-700">
                  <Lock className="w-5 h-5" />
                </div>
              </div>

              {(error || authError) && (
                <div role="alert" className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
                  {error || authError}
                </div>
              )}

              {info && (
                <div role="status" className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{info}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'signup' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="auth-fullname" className="block text-sm font-medium text-slate-700 mb-1">
                        Full Name <span className="text-red-600">*</span>
                      </label>
                      <input
                        id="auth-fullname"
                        type="text"
                        required
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Anand Kumar"
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="auth-phone" className="block text-sm font-medium text-slate-700 mb-1">
                        Phone Number
                      </label>
                      <input
                        id="auth-phone"
                        type="tel"
                        autoComplete="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="9845012345"
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="auth-email" className="block text-sm font-medium text-slate-700 mb-1">
                    Email Address <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="username"
                    autocorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="operator@factory.com"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="auth-password" className="block text-sm font-medium text-slate-700 mb-1">
                    Password <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full px-3.5 py-2.5 pr-11 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      aria-pressed={showPassword}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white font-semibold text-sm transition-colors cursor-pointer"
                >
                  {submitting
                    ? 'Please wait...'
                    : mode === 'signin'
                    ? 'Sign In'
                    : 'Create Account'}
                </button>
              </form>

              <div className="mt-6 pt-5 border-t border-slate-200 text-center text-sm text-slate-600">
                {mode === 'signin' ? (
                  <>
                    Need an account?{' '}
                    <button
                      type="button"
                      onClick={() => { setMode('signup'); setError(null); }}
                      className="text-blue-700 font-semibold hover:underline cursor-pointer"
                    >
                      Register User
                    </button>
                  </>
                ) : (
                  <>
                    Already registered?{' '}
                    <button
                      type="button"
                      onClick={() => { setMode('signin'); setError(null); }}
                      className="text-blue-700 font-semibold hover:underline cursor-pointer"
                    >
                      Sign In
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
