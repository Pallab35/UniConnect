import { describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Auth } from './Auth';
import { mockApi } from '../../test/fetch';

// Google sign-in is off in these tests (no client id)
const server = (login) => mockApi((path, method, body) => {
  if (path === '/auth/config') return { body: { googleClientId: '' } };
  return login(path, body);
});

// the big "Log in" submit button (the tab at the top has the same name)
const logInButton = () => screen.getAllByRole('button', { name: 'Log in' }).find((b) => b.classList.contains('primary'));

describe('Login and sign-up page', () => {
  test('shows the login form first', () => {
    server(() => ({}));
    render(<Auth onAuth={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email or username')).toBeInTheDocument();
    expect(screen.queryByLabelText('Full name')).not.toBeInTheDocument();
  });

  test('logging in saves the token and opens the app', async () => {
    const fetch = server(() => ({ body: { token: 'tok123', user: { username: 'rahim' } } }));
    const onAuth = vi.fn();
    render(<Auth onAuth={onAuth} />);
    await userEvent.type(screen.getByLabelText('Email or username'), 'rahim');
    await userEvent.type(screen.getByPlaceholderText('Enter your password'), 'secret123');
    await userEvent.click(logInButton());
    expect(onAuth).toHaveBeenCalledWith({ username: 'rahim' });
    expect(localStorage.token).toBe('tok123');
    const call = fetch.mock.calls.find(([url]) => url === '/api/auth/login');
    expect(JSON.parse(call[1].body)).toEqual({ login: 'rahim', password: 'secret123' });
  });

  test('a wrong password shows the server\'s error', async () => {
    server(() => ({ status: 401, body: { error: 'Wrong email/username or password' } }));
    const onAuth = vi.fn();
    render(<Auth onAuth={onAuth} />);
    await userEvent.type(screen.getByLabelText('Email or username'), 'rahim');
    await userEvent.type(screen.getByPlaceholderText('Enter your password'), 'nope');
    await userEvent.click(logInButton());
    expect(await screen.findByText('Wrong email/username or password')).toBeInTheDocument();
    expect(onAuth).not.toHaveBeenCalled();
  });

  test('"Sign up" shows the extra fields and creates an account', async () => {
    const fetch = server(() => ({ body: { token: 't', user: {} } }));
    render(<Auth onAuth={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Sign up' }));
    expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Full name'), 'Rahim Uddin');
    await userEvent.type(screen.getByLabelText('Username'), 'rahim');
    await userEvent.type(screen.getByLabelText('University email'), 'rahim@uni.edu');
    await userEvent.type(screen.getByPlaceholderText('At least 8 characters'), 'secret123');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    const call = fetch.mock.calls.find(([url]) => url === '/api/auth/register');
    expect(JSON.parse(call[1].body)).toEqual({ name: 'Rahim Uddin', username: 'rahim', email: 'rahim@uni.edu', password: 'secret123' });
  });

  test('shows why you were signed out (suspended account) once', () => {
    server(() => ({}));
    sessionStorage.signedOut = 'Your account has been suspended.';
    render(<Auth onAuth={() => {}} />);
    expect(screen.getByText('Your account has been suspended.')).toBeInTheDocument();
    expect(sessionStorage.signedOut).toBeUndefined();
  });

  test('the eye button shows and hides the password', async () => {
    server(() => ({}));
    render(<Auth onAuth={() => {}} />);
    const input = screen.getByPlaceholderText('Enter your password');
    expect(input).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(input).toHaveAttribute('type', 'text');
    await userEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(input).toHaveAttribute('type', 'password');
  });
});
