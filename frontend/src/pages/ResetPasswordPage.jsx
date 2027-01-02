import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { MapPin, AlertCircle, CheckCircle2, ArrowLeft } from 'lucide-react';
import PasswordInput from '../components/PasswordInput';
import { resetPassword } from '../api/authApi';
import { extractApiError } from '../api/client';

function validatePasswordStrength(password) {
  if (!password || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include uppercase, lowercase, and numeric characters.';
  }
  return '';
}

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = (searchParams.get('token') || '').trim();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!successMessage) return undefined;
    const timer = setTimeout(() => {
      navigate('/login', {
        replace: true,
        state: {
          resetSuccessMessage: 'Password updated successfully. Please sign in with your new password.',
        },
      });
    }, 1800);
    return () => clearTimeout(timer);
  }, [successMessage, navigate]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccessMessage('');

    if (!token) {
      setError('Invalid or missing reset token. Please request a new password reset link.');
      return;
    }

    const strengthError = validatePasswordStrength(newPassword);
    if (strengthError) {
      setError(strengthError);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await resetPassword({
        token,
        newPassword,
        confirmPassword,
      });
      setSuccessMessage(
        data?.message || 'Password reset successful. Redirecting to sign in...'
      );
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(extractApiError(err, 'Unable to reset password'));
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
            <h1 className="text-xl font-bold text-[#0F172A]">Reset Password</h1>
            <p className="text-xs text-[#64748B]">Create a strong new password for your account</p>
          </div>
        </div>

        {!token && !successMessage && (
          <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5 flex items-start gap-2.5 text-sm text-[#B45309]">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#F59E0B]" />
            <span>
              Reset token is missing or invalid. Please request a fresh reset link from Forgot
              Password.
            </span>
          </div>
        )}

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
              htmlFor="reset-new-password"
              className="block text-xs font-semibold text-[#64748B] mb-1.5"
            >
              New Password
            </label>
            <PasswordInput
              id="reset-new-password"
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              disabled={submitting || !token || Boolean(successMessage)}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              ariaLabel="New Password"
            />
            <p className="mt-1.5 text-[11px] text-[#64748B]">
              Minimum 8 characters with uppercase, lowercase, and at least one number.
            </p>
          </div>

          <div>
            <label
              htmlFor="reset-confirm-password"
              className="block text-xs font-semibold text-[#64748B] mb-1.5"
            >
              Confirm Password
            </label>
            <PasswordInput
              id="reset-confirm-password"
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              disabled={submitting || !token || Boolean(successMessage)}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              ariaLabel="Confirm Password"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !token || Boolean(successMessage)}
            className="saas-btn-primary w-full py-2.5"
          >
            {submitting ? 'Updating password...' : 'Update Password'}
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
