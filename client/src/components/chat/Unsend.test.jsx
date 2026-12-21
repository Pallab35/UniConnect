import { describe, test, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// fake socket: tests fire server events by name
const handlers = {};
vi.mock('./socket', () => ({
  getSocket: () => ({ emit: () => {} }),
  useSocket: (event, fn) => { handlers[event] = fn; },
}));
const api = vi.fn();
vi.mock('../../utils/api', () => ({ api: (...a) => api(...a) }));

import { Thread } from './Thread';

const me = { _id: 'u1', name: 'Yeasin Md' };
const c = { _id: 'c1', user: { _id: 'u2', name: 'Nusrat Jahan', username: 'nusrat' } };
const at = new Date().toISOString();
const msgs = [
  { _id: 'm1', conn: 'c1', from: 'u2', text: 'Hi there', createdAt: at, reactions: [] },
  { _id: 'm2', conn: 'c1', from: 'u1', text: 'See you at 5', createdAt: at, reactions: [] },
];

beforeEach(() => {
  api.mockReset();
  api.mockImplementation((url, method) => Promise.resolve(url.endsWith('/messages') && !method ? msgs : { ok: true }));
});

describe('Unsending a chat message', () => {
  test('your own message has Unsend; it becomes a placeholder and the server is told', async () => {
    render(<Thread c={c} me={me} open={() => {}} back={() => {}} close={() => {}} />);
    const mine = await screen.findByText('See you at 5');
    fireEvent.contextMenu(mine.closest('.ch-msg')); // right-click or long-press
    await userEvent.click(screen.getByRole('menuitem', { name: 'Unsend' }));
    expect(screen.queryByText('See you at 5')).not.toBeInTheDocument();
    expect(screen.getByText('You unsent a message')).toBeInTheDocument();
    expect(api).toHaveBeenCalledWith('/chat/c1/messages/m2', 'DELETE');
  });

  test("the other person's message has no Unsend", async () => {
    render(<Thread c={c} me={me} open={() => {}} back={() => {}} close={() => {}} />);
    const theirs = await screen.findByText('Hi there');
    fireEvent.contextMenu(theirs.closest('.ch-msg'));
    expect(screen.getByRole('menuitem', { name: 'Copy' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Unsend' })).not.toBeInTheDocument();
  });

  test('the menu lifts a copy of the message and reacting closes it', async () => {
    render(<Thread c={c} me={me} open={() => {}} back={() => {}} close={() => {}} />);
    fireEvent.contextMenu((await screen.findByText('Hi there')).closest('.ch-msg'));
    expect(screen.getAllByText('Hi there')).toHaveLength(2); // the real bubble (hidden) and the lifted copy
    await userEvent.click(screen.getByRole('button', { name: 'React \u2764\uFE0F' }));
    expect(api).toHaveBeenCalledWith('/chat/c1/messages/m1/react', 'POST', { emoji: '\u2764\uFE0F' });
    await waitFor(() => expect(screen.queryByRole('group', { name: 'React' })).not.toBeInTheDocument());
  });

  test('when they unsend, the message turns into a placeholder straight away', async () => {
    render(<Thread c={c} me={me} open={() => {}} back={() => {}} close={() => {}} />);
    await screen.findByText('Hi there');
    act(() => handlers.unsend({ conn: 'c1', id: 'm1' }));
    expect(screen.queryByText('Hi there')).not.toBeInTheDocument();
    expect(screen.getByText('Nusrat unsent a message')).toBeInTheDocument();
  });

  test('if the server refuses, the message comes back with the error', async () => {
    api.mockImplementation((url, method) => (method === 'DELETE' ? Promise.reject(new Error('You can only unsend your own messages'))
      : Promise.resolve(url.endsWith('/messages') ? msgs : { ok: true })));
    render(<Thread c={c} me={me} open={() => {}} back={() => {}} close={() => {}} />);
    fireEvent.contextMenu((await screen.findByText('See you at 5')).closest('.ch-msg'));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Unsend' }));
    expect(await screen.findByText('You can only unsend your own messages')).toBeInTheDocument();
    expect(screen.getByText('See you at 5')).toBeInTheDocument();
  });
});
