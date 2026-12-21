import { useEffect, useRef, useState } from 'react';
import { api } from '../api/endpoints';
import { useAuth } from '../store/AuthContext';
import { Icon } from '../components/Icons';
import type { AccountMode, LoginMode } from '../types';

export function AuthPage() {
  const { login } = useAuth();
  const [accountMode, setAccountMode] = useState<AccountMode>('login');
  const [loginMode, setLoginMode] = useState<LoginMode>('password');
  const [account, setAccount] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const timer = useRef<number | null>(null);

  useEffect(() => () => {
    if (timer.current !== null) window.clearInterval(timer.current);
  }, []);

  const startCountdown = () => {
    setCountdown(60);
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = window.setInterval(() => {
      setCountdown((value) => {
        if (value <= 1) {
          if (timer.current !== null) window.clearInterval(timer.current);
          timer.current = null;
          return 0;
        }
        return value - 1;
      });
    }, 1000);
  };

  const sendCode = async () => {
    setError('');
    // 注册验证码只发注册邮箱；登录验证码发登录账号（仅邮箱可用）。
    const target = accountMode === 'register' ? regEmail.trim() : account.trim();
    if (!target) {
      setError(accountMode === 'register' ? '请先填写邮箱' : '请先填写邮箱');
      return;
    }
    try {
      const purpose = accountMode === 'register' ? 'register' : 'login';
      await api.sendCode(target, purpose);
      startCountdown();
    } catch (err) {
      setError(err instanceof Error ? err.message : '验证码发送失败');
    }
  };

  // 免密登录手机号由 VITE_PASSWORDLESS_PHONE 注入（来自 secrets.env，不入库）。
  const passwordlessPhone = import.meta.env.VITE_PASSWORDLESS_PHONE || '';
  const passwordless = passwordlessPhone !== '' && account.trim() === passwordlessPhone;

  const submit = async () => {
    setError('');
    if (accountMode === 'register') {
      if (!regEmail.trim()) {
        setError('请输入邮箱');
        return;
      }
      if (!password) {
        setError('请输入密码');
        return;
      }
    } else {
      if (!account.trim()) {
        setError('请输入邮箱或手机号');
        return;
      }
      if (!passwordless && loginMode === 'password' && !password) {
        setError('请输入密码');
        return;
      }
    }
    setSubmitting(true);
    try {
      const data =
        accountMode === 'register'
          ? await api.register(regEmail.trim(), regPhone.trim(), password, code.trim())
          : loginMode === 'password'
            ? await api.loginPassword(account.trim(), password)
            : await api.loginCode(account.trim(), code.trim());
      login(data.token, data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth">
      <div className="auth-brand">
        <div className="auth-brand-inner">
          <div className="brand-logo">
            <span className="brand-mark"><Icon name="grid" /></span> NavHub
          </div>
          <h1>你的常用网站<br />一页就够了</h1>
          <p>把散落在各处的链接收进一个干净页面。<br />随时增删，随处打开，不用再改一行代码。</p>
          <div className="feature"><span>✓</span> 面板 · 分栏 · 链接，三级自由组织</div>
          <div className="feature"><span>✓</span> 在线管理，换台设备也在</div>
          <div className="feature"><span>✓</span> 一秒搜索，几百条链接瞬间找到</div>
        </div>
      </div>
      <div className="auth-panel">
        <div className="auth-card">
          <h2>{accountMode === 'login' ? '欢迎回来' : '创建账号'}</h2>
          <p className="sub">
            {accountMode === 'login' ? '登录你的导航空间，继续未完的事。' : '30 秒建好你的专属导航页。'}
          </p>

          <div className="seg">
            <button className={accountMode === 'login' ? 'active' : ''} onClick={() => { setAccountMode('login'); setError(''); }}>登录</button>
            <button className={accountMode === 'register' ? 'active' : ''} onClick={() => { setAccountMode('register'); setError(''); }}>注册</button>
          </div>

          {accountMode === 'login' ? (
            <>
              <div className="seg-small">
                <button className={loginMode === 'password' ? 'active' : ''} onClick={() => { setLoginMode('password'); setError(''); }}>密码登录</button>
                <button className={loginMode === 'code' ? 'active' : ''} onClick={() => { setLoginMode('code'); setError(''); }}>验证码登录</button>
              </div>
              <div className="field">
                <label>邮箱 / 手机号</label>
                <input className="input" value={account} onChange={(e) => setAccount(e.target.value)} placeholder="请输入邮箱或手机号" />
              </div>
              {loginMode === 'password' ? (
                <div className="field">
                  <label>密码{passwordless && <span className="label-hint">（此账号免密）</span>}</label>
                  <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={passwordless ? '无需输入，直接登录' : '请输入密码'} onKeyDown={(e) => e.key === 'Enter' && void submit()} />
                </div>
              ) : (
                <div className="field">
                  <label>验证码</label>
                  <div className="input-row">
                    <input className="input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="请输入验证码" onKeyDown={(e) => e.key === 'Enter' && void submit()} />
                    <button className="code-btn" disabled={countdown > 0} onClick={() => void sendCode()}>
                      {countdown > 0 ? `${countdown}s 后重发` : '获取验证码'}
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="field">
                <label>邮箱 <span className="label-hint">（必填，用于接收验证码）</span></label>
                <input className="input" type="email" value={regEmail} onChange={(e) => setRegEmail(e.target.value)} placeholder="请输入邮箱" />
              </div>
              <div className="field">
                <label>手机号 <span className="label-hint">（选填）</span></label>
                <input className="input" value={regPhone} onChange={(e) => setRegPhone(e.target.value)} placeholder="选填，填写需为合法手机号" />
              </div>
              <div className="field">
                <label>密码</label>
                <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="至少 8 位" />
              </div>
              <div className="field">
                <label>邮箱验证码</label>
                <div className="input-row">
                  <input className="input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="请输入邮箱收到的验证码" />
                  <button className="code-btn" disabled={countdown > 0} onClick={() => void sendCode()}>
                    {countdown > 0 ? `${countdown}s 后重发` : '获取验证码'}
                  </button>
                </div>
              </div>
            </>
          )}

          {error && <div className="auth-error">{error}</div>}
          <button className="btn-primary" disabled={submitting} onClick={() => void submit()}>
            {submitting ? '请稍候…' : accountMode === 'login' ? '登录' : '注册并进入'}
          </button>
          <div className="auth-foot">
            <a onClick={() => setAccountMode(accountMode === 'login' ? 'register' : 'login')}>
              {accountMode === 'login' ? '还没有账号？去注册 →' : '已有账号？去登录 →'}
            </a>
          </div>
          <div className="test-hint">
            测试账号请查看项目根目录 secrets.env（格式见 secrets.env.example）<br />手机号可免密码登录；手机号注册需配套邮箱，均免验证码
          </div>
          <div className="agree">登录即代表同意 <a>《用户协议》</a> 与 <a>《隐私政策》</a></div>
        </div>
      </div>
    </div>
  );
}
