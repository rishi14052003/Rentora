import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { login, register, resetPassword } from '../api/auth.api';
import { message } from '../api/axios';
type Mode = 'login' | 'register' | 'reset';
const titles = {
  login: 'Sign in',
  register: 'Create an account',
  reset: 'Reset password',
};
export default function AccountForm({ mode }: { mode: Mode }) {
  const cache = useQueryClient(),
    navigate = useNavigate();
  const [error, setError] = useState(''),
    [code, setCode] = useState(''),
    [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget),
      email = String(form.get('email')),
      password = String(form.get('password'));
    setBusy(true);
    setError('');
    try {
      if (mode === 'reset') {
        const result = await resetPassword(
          email,
          String(form.get('recovery')),
          password,
        );
        await cache.invalidateQueries({ queryKey: ['session'] });
        setCode(result.recovery);
      } else if (mode === 'register') {
        const result = await register(email, password);
        cache.setQueryData(['session'], result.user);
        setCode(result.recovery);
      } else {
        cache.setQueryData(['session'], await login(email, password));
        navigate('/');
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel account">
      {code ? (
        <>
          <h1>Save your recovery code</h1>
          <p>
            Keep this code somewhere private. You’ll need it if you forget your
            password.
          </p>
          <code>{code}</code>
          <Link className="button dark" to={mode === 'reset' ? '/login' : '/'}>
            Continue
          </Link>
        </>
      ) : (
        <>
          <h1>{titles[mode]}</h1>
          <form onSubmit={submit}>
            <label>
              Email
              <input
                type="email"
                name="email"
                autoComplete="email"
                required
                maxLength={254}
              />
            </label>
            {mode === 'reset' && (
              <label>
                Recovery code
                <input name="recovery" required autoComplete="off" />
              </label>
            )}
            <label>
              {mode === 'reset' ? 'New password' : 'Password'}
              <input
                type="password"
                name="password"
                required
                minLength={10}
                autoComplete={
                  mode === 'login' ? 'current-password' : 'new-password'
                }
              />
            </label>
            {mode !== 'login' && <small>Use at least 10 characters.</small>}
            {error && <p role="alert">{error}</p>}
            <button className="dark" disabled={busy}>
              {busy ? 'Please wait…' : titles[mode]}
            </button>
          </form>
          <div className="account-links">
            {mode === 'login' ? (
              <>
                <Link to="/forgot-password">Forgot password?</Link>
                <Link to="/register">Create an account</Link>
              </>
            ) : (
              <Link to="/login">Back to sign in</Link>
            )}
          </div>
        </>
      )}
    </section>
  );
}
