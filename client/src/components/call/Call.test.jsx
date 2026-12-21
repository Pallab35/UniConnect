import { describe, test, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

// a fake socket: remembers what the call screen listens for and what it sends
const handlers = {};
const sent = [];
const sock = {
  id: 'me-1',
  emit: vi.fn((ev, d, cb) => { sent.push([ev, d]); if (typeof cb === 'function') cb(null); }),
  timeout: () => ({ emit: (ev, d, cb) => { sent.push([ev, d]); cb(null, null); } }),
};
vi.mock('../chat/socket', () => ({
  getSocket: () => sock,
  useSocket: (ev, fn) => { handlers[ev] = fn; },
}));
vi.mock('./ring', () => ({ startRing: vi.fn(), stopRing: vi.fn(), endTone: vi.fn() }));

const { Call, clock, rate, REPLIES } = await import('./Call');

const incoming = (video = false) => act(() => handlers['call:incoming']({ id: 'c1', conn: 'k1', video, state: 'ringing', from: { _id: 'u2', name: 'Nadia Islam', username: 'nadia' } }));

beforeEach(() => { sent.length = 0; });

describe('call helpers', () => {
  test('clock shows minutes and seconds, and hours for long calls', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(65)).toBe('1:05');
    expect(clock(3725)).toBe('1:02:05');
  });
  test('connection quality from round-trip time and packet loss', () => {
    expect(rate({ rtt: 0.05, loss: 0 })).toBe(3);
    expect(rate({ rtt: 0.4, loss: 0 })).toBe(2);
    expect(rate({ rtt: 0.1, loss: 0.05 })).toBe(2);
    expect(rate({ rtt: 0.9, loss: 0 })).toBe(1);
    expect(rate({ rtt: 0.1, loss: 0.2 })).toBe(1);
  });
});

describe('incoming call screen', () => {
  test('shows who is calling, tells the caller it is ringing, and offers Accept and Decline', () => {
    render(<Call />);
    incoming();
    expect(screen.getByText('Nadia Islam')).toBeInTheDocument();
    expect(screen.getByText('UniConnect voice call')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept' })).toBeInTheDocument();
    expect(sent).toContainEqual(['call:ringing', { id: 'c1' }]);
  });

  test('a video call can also be answered with voice only', () => {
    render(<Call />);
    incoming(true);
    expect(screen.getByText('UniConnect video call')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Voice only' })).toBeInTheDocument();
  });

  test('Decline ends the ringing and closes the screen', () => {
    render(<Call />);
    incoming();
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    expect(sent).toContainEqual(['call:decline', { id: 'c1' }]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('Message: pick a quick reply, which declines and sends it in the chat', async () => {
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
    vi.stubGlobal('fetch', fetch);
    render(<Call />);
    incoming();
    fireEvent.click(screen.getByRole('button', { name: 'Message' }));
    REPLIES.forEach((r) => expect(screen.getByRole('menuitem', { name: r })).toBeInTheDocument());
    await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: REPLIES[1] })));
    expect(sent).toContainEqual(['call:decline', { id: 'c1' }]);
    expect(fetch).toHaveBeenCalledWith('/api/chat/k1/messages', expect.objectContaining({ method: 'POST', body: JSON.stringify({ text: REPLIES[1] }) }));
  });

  test('the caller hanging up shows "Missed call" with Call again and Message', () => {
    render(<Call />);
    incoming();
    act(() => handlers['call:ended']({ id: 'c1', reason: 'cancelled' }));
    expect(screen.getByText('Missed call')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Call again' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Message' })).toBeInTheDocument();
  });

  test('answered on another device: this screen closes quietly', () => {
    render(<Call />);
    incoming();
    act(() => handlers['call:taken']({ id: 'c1', by: 'other-device' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
