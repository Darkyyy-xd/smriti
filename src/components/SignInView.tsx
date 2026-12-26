import React, { useEffect, useState } from 'react';
import { Brain, KeyRound, Phone, ShieldCheck, UserPlus } from 'lucide-react';
import { api } from '../api';
import { AuthUser, ConsentRecord } from '../types';
import { ThemeToggle } from './ThemeToggle';
import { ThemeMode } from '../hooks/useTheme';

interface SignInViewProps {
  theme: ThemeMode;
  onToggleTheme: (event: React.MouseEvent<HTMLButtonElement>) => void;
  initialMode?: 'signin' | 'signup';
  onSignedIn: (user: AuthUser, consent: ConsentRecord | null) => void;
  onBack?: () => void;
  onModeChange?: (mode: 'signin' | 'signup') => void;
}

export const SignInView: React.FC<SignInViewProps> = ({
  theme,
  onToggleTheme,
  initialMode = 'signin',
  onSignedIn,
  onBack,
  onModeChange,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [step, setStep] = useState<'form' | 'otp'>('form');
  const [phone, setPhone] = useState('+919000000001');
  const [name, setName] = useState('');
  const [role, setRole] = useState<'student' | 'teacher'>('student');
  const [grade, setGrade] = useState('Class 10 · Madhyamik');
  const [batchId, setBatchId] = useState('batch_10a_foundation');
  const [newBatchName, setNewBatchName] = useState('');
  const [batches, setBatches] = useState<Array<{ id: string; name: string; board: string }>>([]);
  const [isMinor, setIsMinor] = useState(true);

  const [otp, setOtp] = useState('');
  const [otpHint, setOtpHint] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getBatches()
      .then((res) => {
        setBatches(res.batches);
        if (res.batches.length > 0 && !res.batches.some((b) => b.id === batchId)) {
          setBatchId(res.batches[0].id);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setMode(initialMode);
    setStep('form');
    setError(null);
    setOtp('');
    setOtpHint(null);
    if (initialMode === 'signup') {
      setPhone('');
    } else if (!phone) {
      setPhone('+919000000001');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMode]);

  function switchMode(next: 'signin' | 'signup') {
    setMode(next);
    setStep('form');
    setError(null);
    setOtp('');
    setOtpHint(null);
    if (next === 'signup') setPhone('');
    else setPhone('+919000000001');
    onModeChange?.(next);
  }

  async function handleRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.requestOtp(phone);
      setStep('otp');
      setOtpHint(res.devOtp || null);
      if (res.devOtp) setOtp(res.devOtp);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send verification code');
    } finally {
      setLoading(false);
    }
  }

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.signup({
        name,
        phone,
        role,
        grade: role === 'teacher' ? 'Maths Teacher' : grade,
        batchId: batchId === '__new__' ? undefined : batchId,
        newBatchName: role === 'teacher' && batchId === '__new__' ? newBatchName : undefined,
        isMinor: role === 'student' ? isMinor : false,
      });
      setPhone(res.phone);
      setStep('otp');
      setOtpHint(res.devOtp || null);
      if (res.devOtp) setOtp(res.devOtp);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create account');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.verifyOtp(phone, otp);
      onSignedIn(res.user, res.consent);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect code. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-6 sm:py-12">
      <div className="mb-3 flex items-center justify-between gap-2">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[36px] items-center text-xs font-semibold text-[#64748b] transition hover:text-[#171717] dark:text-slate-400 dark:hover:text-white"
          >
            ← Back to Smriti
          </button>
        ) : (
          <span />
        )}
        <ThemeToggle theme={theme} onToggle={onToggleTheme} showLabel />
      </div>

      <div className="hero-rise modern-card rounded-3xl p-5 sm:p-8">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#1e293b] text-amber-300 shadow-sm dark:bg-[#253044]">
            <Brain className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-[#171717] dark:text-slate-100">
              Smriti <span className="text-base font-medium text-[#b45309] dark:text-amber-400">স্মৃতি</span>
            </h1>
            <p className="text-xs text-[#64748b] dark:text-slate-400">
              {mode === 'signin' ? 'Sign in with your phone number' : 'Create a student or teacher account'}
            </p>
          </div>
        </div>

        {/* Mode toggle */}
        <div className="mb-5 grid grid-cols-2 rounded-xl border border-[#e6e1d6] bg-[#faf8f4] p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => switchMode('signin')}
            className={`rounded-lg py-2 transition ${
              mode === 'signin' ? 'bg-[#1e293b] text-white shadow-xs' : 'text-[#64748b] hover:text-[#171717]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => switchMode('signup')}
            className={`rounded-lg py-2 transition ${
              mode === 'signup' ? 'bg-[#1e293b] text-white shadow-xs' : 'text-[#64748b] hover:text-[#171717]'
            }`}
          >
            Sign Up
          </button>
        </div>

        <div className="mb-5 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Private &amp; secure sign-in for students and teachers. Your learning history stays private to your account.
          </span>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {error}
          </div>
        )}

        {step === 'form' && mode === 'signin' && (
          <form onSubmit={handleRequestOtp} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                Registered Phone Number
              </label>
              <div className="flex items-center gap-2 rounded-xl border border-[#d8d0c0] bg-[#faf8f4] px-3 py-2.5">
                <Phone className="h-4 w-4 text-[#64748b]" />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+919000000001"
                  required
                  className="w-full bg-transparent text-base text-[#171717] outline-none sm:text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#1e293b] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0f172a] disabled:opacity-50"
            >
              {loading ? 'Sending code...' : 'Send Verification Code'}
            </button>
            <div className="rounded-xl border border-[#ece7dc] bg-[#faf8f4] p-3 text-[11px] text-[#64748b]">
              <p className="font-semibold text-[#334155]">Demo accounts:</p>
              <ul className="mt-1 space-y-0.5">
                <li>Student (Batch 10A): +919000000001</li>
                <li>Student (Batch 10A): +919000000002</li>
                <li>Teacher (Batch 10A): +919000000101</li>
              </ul>
            </div>
          </form>
        )}

        {step === 'form' && mode === 'signup' && (
          <form onSubmit={handleSignup} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRole('student')}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  role === 'student'
                    ? 'border-[#1e293b] bg-[#1e293b] text-white'
                    : 'border-[#d8d0c0] bg-[#faf8f4] text-[#475569]'
                }`}
              >
                I am a Student
              </button>
              <button
                type="button"
                onClick={() => setRole('teacher')}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  role === 'teacher'
                    ? 'border-[#1e293b] bg-[#1e293b] text-white'
                    : 'border-[#d8d0c0] bg-[#faf8f4] text-[#475569]'
                }`}
              >
                I am a Teacher
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#334155]">Full Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Riya Mukherjee"
                className="w-full rounded-xl border border-[#d8d0c0] bg-[#faf8f4] px-3 py-2.5 text-sm text-[#171717] outline-none focus:border-[#1e293b]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#334155]">Phone Number</label>
              <div className="flex items-center gap-2 rounded-xl border border-[#d8d0c0] bg-[#faf8f4] px-3 py-2.5">
                <Phone className="h-4 w-4 text-[#64748b]" />
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+919876543210"
                  className="w-full bg-transparent text-base text-[#171717] outline-none sm:text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                {role === 'teacher' ? 'Which class will you be taking?' : 'Your Class'}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'batch_10a_foundation', label: '10A' },
                  { id: 'batch_10b_evening', label: '10B' },
                  { id: 'batch_10c', label: '10C' },
                ].map((cls) => (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => setBatchId(cls.id)}
                    className={`rounded-xl border py-2 text-xs font-bold transition ${
                      batchId === cls.id
                        ? 'border-[#b45309] bg-amber-50 text-[#b45309] shadow-xs'
                        : 'border-[#d8d0c0] bg-[#faf8f4] text-[#475569] hover:border-[#1e293b]'
                    }`}
                  >
                    Class {cls.label}
                  </button>
                ))}
              </div>
              {batches.length > 3 && (
                <select
                  value={batchId}
                  onChange={(e) => setBatchId(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-[#d8d0c0] bg-[#faf8f4] px-3 py-2 text-xs text-[#171717] outline-none"
                >
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.board})
                    </option>
                  ))}
                  {role === 'teacher' && <option value="__new__">+ Create another class</option>}
                </select>
              )}
              {role === 'teacher' && batches.length <= 3 && (
                <button
                  type="button"
                  onClick={() => setBatchId(batchId === '__new__' ? 'batch_10a_foundation' : '__new__')}
                  className="mt-1.5 text-[11px] font-semibold text-[#b45309] hover:underline"
                >
                  {batchId === '__new__' ? '← Choose 10A / 10B / 10C' : '+ Or create a different class'}
                </button>
              )}
            </div>

            {role === 'teacher' && batchId === '__new__' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334155]">
                  New Class / Batch Name
                </label>
                <input
                  type="text"
                  required
                  value={newBatchName}
                  onChange={(e) => setNewBatchName(e.target.value)}
                  placeholder="e.g. Batch 10C · Morning"
                  className="w-full rounded-xl border border-[#d8d0c0] bg-[#faf8f4] px-3 py-2 text-xs text-[#171717] outline-none"
                />
              </div>
            )}

            {role === 'student' && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#334155]">Class / Grade</label>
                  <input
                    type="text"
                    value={grade}
                    onChange={(e) => setGrade(e.target.value)}
                    className="w-full rounded-xl border border-[#d8d0c0] bg-[#faf8f4] px-3 py-2 text-xs text-[#171717] outline-none"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-[#475569]">
                  <input
                    type="checkbox"
                    checked={isMinor}
                    onChange={(e) => setIsMinor(e.target.checked)}
                  />
                  Under 18 (parent/guardian permission will be requested)
                </label>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#b45309] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#92400e] disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4" />
              {loading ? 'Creating account...' : 'Create Account & Send Code'}
            </button>
          </form>
        )}

        {step === 'otp' && (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                Enter the 6-digit code sent to {phone}
              </label>
              <div className="flex items-center gap-2 rounded-xl border border-[#d8d0c0] bg-[#faf8f4] px-3 py-2.5">
                <KeyRound className="h-4 w-4 text-[#64748b]" />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                  placeholder="123456"
                  required
                  className="w-full bg-transparent text-base tracking-widest text-[#171717] outline-none"
                />
              </div>
              {otpHint && (
                <p className="mt-1 text-[11px] text-amber-800">
                  Verification code: <strong>{otpHint}</strong>
                </p>
              )}
            </div>
            <button
              type="submit"
              disabled={loading || otp.length !== 6}
              className="w-full rounded-xl bg-[#1e293b] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0f172a] disabled:opacity-50"
            >
              {loading ? 'Signing in...' : 'Verify & Continue'}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep('form');
                setOtp('');
                setOtpHint(null);
              }}
              className="w-full text-xs font-medium text-[#64748b] hover:text-[#171717]"
            >
              ← Use a different phone number
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
