import React, { useState } from 'react';
import { getOAuthUrl, loginWithPassword, registerWithPassword } from '../api';
import type { UserProfile } from '../types';

interface Props {
  onSuccess: (token: string, user: UserProfile) => void;
}

export const AuthScreen: React.FC<Props> = ({ onSuccess }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await loginWithPassword(email.trim(), password)
          : await registerWithPassword(email.trim(), username.trim(), password);
      onSuccess(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="gate-logo-badge small">
            <img src="./icons/loom-white.svg" alt="Loom" />
          </div>
          <h1>{mode === 'login' ? 'Welcome back' : 'Create your Loom account'}</h1>
          <p>Sign in to sync your library, playlists, and Loom Connect across devices.</p>
        </div>

        <div className="auth-oauth-row">
          <a className="oauth-btn" href={getOAuthUrl('google')}>
            Continue with Google
          </a>
          <a className="oauth-btn" href={getOAuthUrl('discord')}>
            Continue with Discord
          </a>
        </div>

        <div className="auth-divider">
          <span>or</span>
        </div>

        <form onSubmit={submit} className="auth-form">
          {mode === 'register' && (
            <input
              type="text"
              placeholder="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoComplete="username"
            />
          )}
          <input
            type="email"
            placeholder="Email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />
          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          />
          {error && <div className="auth-error">{error}</div>}
          <button type="submit" className="primary-btn full" disabled={loading}>
            {loading ? 'Signing in...' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <button
          type="button"
          className="auth-switch"
          onClick={() => {
            setMode(mode === 'login' ? 'register' : 'login');
            setError(null);
          }}
        >
          {mode === 'login'
            ? "Don't have an account? Sign up"
            : 'Already have an account? Sign in'}
        </button>
      </div>
    </div>
  );
};
