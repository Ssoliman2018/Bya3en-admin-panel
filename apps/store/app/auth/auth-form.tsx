'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { errorText } from '~/lib/errors';
import { getSupabaseBrowser } from '~/lib/supabase-browser';

export function AuthForm({
  next,
  confirmed,
  linkError,
}: {
  next: string;
  confirmed: boolean;
  linkError: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    linkError ? 'لينك التأكيد انتهى أو اتستخدم قبل كده. سجّل دخول.' : null,
  );
  const [sent, setSent] = useState(false);

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const ok = emailOk && password.length >= 8;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ok || busy) return;
    setBusy(true);
    setError(null);
    const supabase = getSupabaseBrowser();
    try {
      if (mode === 'signin') {
        const { error: err } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (err) throw err;
        router.replace(next);
        router.refresh();
      } else {
        const back = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
        const { data, error: err } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: back },
        });
        if (err) throw err;
        if (data.session) {
          router.replace(next);
          router.refresh();
        } else {
          setSent(true);
        }
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="card stack">
        <h1>افتح بريدك</h1>
        <p style={{ margin: 0 }}>
          بعتنالك لينك تأكيد على <b dir="ltr">{email.trim()}</b>. افتحه من نفس
          الجهاز، وهترجع تكمّل طلبك على طول.
        </p>
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            setSent(false);
            setMode('signin');
          }}
        >
          أكّدت؟ سجّل دخول
        </button>
      </div>
    );
  }

  return (
    <form className="card stack" onSubmit={submit}>
      <div>
        <h1>{mode === 'signin' ? 'سجّل دخولك' : 'اعمل حساب'}</h1>
        <p className="muted small" style={{ margin: 0 }}>
          نفس حساب تطبيق بيّاعين. محتاجينه عشان تتابع طلبك وفلوسك.
        </p>
      </div>
      {confirmed ? (
        <div className="note">بريدك اتأكد. سجّل دخول وكمّل.</div>
      ) : null}
      <div className="tabs" role="tablist">
        <button
          type="button"
          className={mode === 'signin' ? 'on' : ''}
          onClick={() => setMode('signin')}
        >
          عندي حساب
        </button>
        <button
          type="button"
          className={mode === 'signup' ? 'on' : ''}
          onClick={() => setMode('signup')}
        >
          حساب جديد
        </button>
      </div>
      <div className="field">
        <label htmlFor="email">البريد الإلكتروني</label>
        <input
          id="email"
          className="input"
          type="email"
          dir="ltr"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="password">كلمة السر</label>
        <input
          id="password"
          className="input"
          type="password"
          dir="ltr"
          autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {mode === 'signup' ? (
          <span className="muted small">8 حروف على الأقل</span>
        ) : null}
      </div>
      {error ? <div className="error">{error}</div> : null}
      <button type="submit" className="btn" disabled={!ok || busy}>
        {busy ? 'لحظة…' : mode === 'signin' ? 'دخول' : 'اعمل الحساب'}
      </button>
    </form>
  );
}
