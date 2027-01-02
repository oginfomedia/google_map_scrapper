import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, AlertCircle, CheckCircle2, ArrowLeft } from 'lucide-react';
import { requestPasswordReset } from '../api/authApi';
import { extractApiError } from '../api/client';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccessMessage('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await requestPasswordReset({ email: trimmedEmail });
      setSuccessMessage(
        data?.message ||
          'If an account with that email exists, a password reset link has been sent.'
      );
    } catch (err) {
      setError(extractApiError(err, 'Unable to send password reset email'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
      <div className="max-w-md w-full saas-card p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="h-11 w-11 rounded-xl bg-[#2563EB] text-white flex items-center justify-center shadow-sm">
            <MapPin className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#0F172A]">Forgot Password</h1>
            <p className="text-xs text-[#64748B]">
              Enter your registered email to receive a reset link
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3.5 flex items-start gap-2.5 text-sm text-[#DC2626]">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#DC2626]" />
            <span>{error}</span>
          </div>
        )}

        {successMessage && (
          <div className="mb-4 rounded-xl border border-green-200 bg-green-50 p-3.5 flex items-start gap-2.5 text-sm text-[#16A34A]">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[#16A34A]" />
            <span>{successMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="forgot-password-email"
              className="block text-xs font-semibold text-[#64748B] mb-1.5"
            >
              Registered Email
            </label>
            <input
              id="forgot-password-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@agency.com"
              className="saas-input"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="saas-btn-primary w-full py-2.5"
          >
            {submitting ? 'Sending reset link...' : 'Send Reset Link'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[#64748B]">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-[#2563EB] font-semibold hover:text-[#1D4ED8] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}
