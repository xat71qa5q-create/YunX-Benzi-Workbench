import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, LoaderCircle, LockKeyhole, ShieldCheck } from 'lucide-react';
import { api } from './api';
import App from './App';
import { BrandMark } from './components/BrandMark';
import { errorMessageFrom } from './format';

type GateState = 'checking' | 'guest' | 'admin';

export function AdminGate() {
  const [state, setState] = useState<GateState>('checking');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    api
      .authStatus()
      .then((result) => {
        if (!cancelled) setState(result.authenticated ? 'admin' : 'guest');
      })
      .catch((statusError) => {
        if (cancelled) return;
        setState('guest');
        setError(errorMessageFrom(statusError));
      });

    const handleRequired = () => {
      setState('guest');
      setPassword('');
      setError('登录状态已失效，请重新输入管理员密码。');
    };
    window.addEventListener('benzi-admin-required', handleRequired);
    return () => {
      cancelled = true;
      window.removeEventListener('benzi-admin-required', handleRequired);
    };
  }, []);

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    if (!password) {
      setError('请输入管理员密码');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const result = await api.login(password);
      if (result.authenticated) {
        setPassword('');
        setShowPassword(false);
        setState('admin');
      } else {
        setError('登录失败，请再试一次');
      }
    } catch (loginError) {
      setError(errorMessageFrom(loginError));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      /* The local session is cleared; a page refresh will sync the cookie state. */
    }
    setPassword('');
    setShowPassword(false);
    setError('');
    setState('guest');
  };

  if (state === 'checking') {
    return (
      <div className="admin-gate admin-gate-checking" role="status">
        <LoaderCircle size={24} className="spin" aria-hidden="true" />
        <span>正在检查管理员身份…</span>
      </div>
    );
  }

  if (state === 'admin') {
    return <App admin onLogout={() => void handleLogout()} />;
  }

  return (
    <div className="admin-login-page">
      <div className="admin-login-glow admin-login-glow-one" aria-hidden="true" />
      <div className="admin-login-glow admin-login-glow-two" aria-hidden="true" />

      <a className="admin-back-link" href="/">
        <ArrowLeft size={15} strokeWidth={2} aria-hidden="true" />
        返回本子柜
      </a>

      <main className="admin-login-card">
        <div className="admin-login-brand">
          <BrandMark size={46} />
          <div>
            <div className="admin-login-brand-name">本子柜</div>
            <div className="admin-login-brand-en">BENZI SHELF</div>
          </div>
        </div>

        <div className="admin-login-kicker">
          <ShieldCheck size={15} strokeWidth={1.9} aria-hidden="true" />
          ADMIN CONSOLE · 管理员后台
        </div>
        <h1 className="admin-login-title">管理员登录</h1>
        <p className="admin-login-sub">
          登录后可以上传本子、管理封面和文件、打 Tag，以及整理「未做本子」和「已做本子」两个分区。
        </p>

        <form className="admin-login-form" onSubmit={handleLogin}>
          <label className="field" htmlFor="admin-password">
            <span className="field-label">管理员密码</span>
            <span className="admin-password-field">
              <LockKeyhole size={17} strokeWidth={1.8} aria-hidden="true" />
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="请输入管理员密码"
                autoComplete="current-password"
                autoFocus
                disabled={submitting}
              />
              <button
                type="button"
                className="admin-password-toggle"
                onClick={() => setShowPassword((current) => !current)}
                aria-label={showPassword ? '隐藏密码' : '显示密码'}
                title={showPassword ? '隐藏密码' : '显示密码'}
                disabled={submitting}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </span>
          </label>

          {error && (
            <div className="admin-login-error" role="alert">
              {error}
            </div>
          )}

          <button type="submit" className="admin-login-submit" disabled={submitting || !password}>
            {submitting ? (
              <>
                <LoaderCircle size={16} className="spin" aria-hidden="true" />
                登录中…
              </>
            ) : (
              '登录管理员后台'
            )}
          </button>
        </form>

        <p className="admin-login-note">
          <LockKeyhole size={13} strokeWidth={1.9} aria-hidden="true" />
          前台访客只能浏览与下载；上传、编辑、移动和删除仅限管理员。
        </p>
      </main>

      <div className="admin-login-foot">本子柜 · 管理员后台</div>
    </div>
  );
}
