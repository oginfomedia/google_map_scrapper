import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { MapPin, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { extractApiError } from '../api/client';
import PasswordInput from '../components/PasswordInput';

export default function LoginPage() {
  const { login, sessionMessage, clearSessionMessage } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const resetSuccessMessage = location.state?.resetSuccessMessage || '';

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    clearSessionMessage?.();
    setSubmitting(true);
    try {
      await login({ email, password });
      navigate('/dashboard');
    } catch (err) {
      setError(extractApiError(err, 'Unable to sign in'));
    } finally {
      setSubmitting(false);
    }
  }

  const displayError = error || sessionMessage;

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
      <div className="max-w-md w-full saas-card p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="h-11 w-11 rounded-xl bg-[#2563EB] text-white flex items-center justify-center shadow-sm">
            <MapPin className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#0F172A]">Sign in to MapLead AI</h1>
            <p className="text-xs text-[#64748B]">Access automated business discovery &amp; CRM</p>
          </div>
        </div>

        {displayError && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3.5 flex items-start gap-2.5 text-sm text-[#DC2626]">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#DC2626]" />
            <span>{displayError}</span>
          </div>
        )}

        {!displayError && resetSuccessMessage && (
          <div className="mb-4 rounded-xl border border-green-200 bg-green-50 p-3.5 flex items-start gap-2.5 text-sm text-[#16A34A]">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[#16A34A]" />
            <span>{resetSuccessMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#64748B] mb-1.5">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@agency.com"
              className="saas-input"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="login-password" className="block text-xs font-semibold text-[#64748B]">
                Password
              </label>
              <Link
                to="/forgot-password"
                className="text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] hover:underline"
              >
                Forgot Password?
              </Link>
            </div>
            <PasswordInput
              id="login-password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              ariaLabel="Password"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="saas-btn-primary w-full py-2.5"
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[#64748B]">
          Don&apos;t have an account?{' '}
          <Link to="/register" className="text-[#2563EB] font-semibold hover:text-[#1D4ED8] hover:underline">
            Create one
          </Link>
        </p>
      </div>
    </div>
  );
}
