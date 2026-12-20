import { describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockApi } from '../../test/fetch';

// no real Socket.IO connection in tests
vi.mock('socket.io-client', () => ({ io: () => ({ on() {}, off() {} }) }));
const { ConnectButton } = await import('./ConnectButton');

const withChats = (chats) => mockApi((path, method) => (path === '/chat' && method === 'GET' ? { body: chats } : { body: { ok: true } }));

describe('Connect / Message button on a profile', () => {
  test('a stranger gets "Connect to chat", which sends a request', async () => {
    const fetch = withChats([]);
    render(<ConnectButton userId="u2" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Connect to chat' }));
    expect(fetch.mock.calls.some(([url, o]) => url === '/api/chat/request/u2' && o.method === 'POST')).toBe(true);
  });

  test('a connected person gets "Message"', async () => {
    withChats([{ _id: 'c1', status: 'accepted', user: { _id: 'u2' } }]);
    render(<ConnectButton userId="u2" />);
    expect(await screen.findByRole('button', { name: 'Message' })).toBeInTheDocument();
  });

  test('a request you sent can be cancelled', async () => {
    withChats([{ _id: 'c1', status: 'pending', incoming: false, user: { _id: 'u2' } }]);
    render(<ConnectButton userId="u2" />);
    expect(await screen.findByRole('button', { name: 'Cancel request' })).toBeInTheDocument();
  });

  test('a request you received can be accepted or declined', async () => {
    const fetch = withChats([{ _id: 'c1', status: 'pending', incoming: true, user: { _id: 'u2' } }]);
    render(<ConnectButton userId="u2" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Accept request' }));
    expect(screen.getByRole('button', { name: 'Decline' })).toBeInTheDocument();
    expect(fetch.mock.calls.some(([url]) => url === '/api/chat/c1/accept')).toBe(true);
  });
});
