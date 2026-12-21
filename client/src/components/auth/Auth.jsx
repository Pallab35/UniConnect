import { useState } from 'react';
import { Logo } from '../ui/Logo';
import { Ic } from '../ui/Icon';
import { GoogleButton } from './GoogleButton';
import { api } from '../../utils/api';
import { Copyright } from '../ui/Copyright';

const FEATS = [
  ['Skill-based matching', 'Find teammates with the skills your project needs.', <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M21.5 20a6.5 6.5 0 0 0-4-6" /></>],
  ['Campus events & teams', 'Discover events and form teams in one tap.', <path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />],
  ['Academic help', 'Ask course questions and get verified answers.', <><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01" /></>],
  ['Smart lost & found', 'AI-assisted matching to get your things back.', <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>],
];

export function Auth({ onAuth }) {
  const [reg, setReg] = useState(false), [f, setF] = useState({}), [show, setShow] = useState(false);
  // why you were signed out (account suspended), shown once
  const [err, setErr] = useState(() => {
    try { const m = sessionStorage.signedOut || ''; delete sessionStorage.signedOut; return m; } catch { return ''; }
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const switchTo = (r) => { setReg(r); setErr(''); };
  const go = async (e) => {
    e.preventDefault(); setErr('');
    try {
      const d = await api(reg ? '/auth/register' : '/auth/login', 'POST', f);
      localStorage.token = d.token;
      onAuth(d.user);
    } catch (x) { setErr(x.message); }
  };
  return (
    <div className="authpage">
      <section className="hero">
        <span className="pill"><Logo /></span>
        <h1>Your campus, connected.</h1>
        <p className="lead">A social network built only for university students – share, collaborate and stay in the loop.</p>
        <ul className="feats">{FEATS.map(([t, d, icon]) => <li key={t}><span className="ficon"><Ic size={22}>{icon}</Ic></span><div><b>{t}</b><span>{d}</span></div></li>)}</ul>
      </section>
      <section className="formside">
        <form className="authcard" onSubmit={go}>
          <div className="seg">
            <button type="button" className={!reg ? 'on' : ''} onClick={() => switchTo(false)}>Log in</button>
            <button type="button" className={reg ? 'on' : ''} onClick={() => switchTo(true)}>Sign up</button>
          </div>
          <h2>{reg ? 'Create your account' : 'Welcome back'}</h2>
          <p className="mute">{reg ? 'Join your university community.' : 'Log in with your university account.'}</p>
          {reg && <>
            <label>Full name<input placeholder="Your full name" maxLength={80} autoComplete="name" onChange={set('name')} /></label>
            <label>Username<input placeholder="Pick a username" maxLength={30} autoComplete="username" onChange={set('username')} /></label>
            <label>University email<input type="email" placeholder="you@university.edu" onChange={set('email')} /></label>
          </>}
          {!reg && <label>Email or username<input placeholder="you@university.edu" onChange={set('login')} /></label>}
          <label>Password
            <div className="pw">
              <input type={show ? 'text' : 'password'} placeholder={reg ? 'At least 8 characters' : 'Enter your password'} autoComplete={reg ? 'new-password' : 'current-password'} minLength={reg ? 8 : undefined} maxLength={72} onChange={set('password')} />
              <button type="button" className="eye" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>
                <Ic size={20}><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></Ic>
              </button>
            </div>
          </label>
          {err && <p className="err">{err}</p>}
          <button className="primary">{reg ? 'Create account' : 'Log in'}</button>
          <GoogleButton onAuth={onAuth} onError={setErr} />
          <p className="mute swap">{reg ? 'Already have an account? ' : 'New to UniConnect? '}<button type="button" className="link" onClick={() => switchTo(!reg)}>{reg ? 'Log in' : 'Create an account'}</button></p>
        </form>
        <Copyright />
      </section>
    </div>
  );
}