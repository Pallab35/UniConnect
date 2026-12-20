import { describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockApi } from '../../test/fetch';

vi.mock('socket.io-client', () => ({ io: () => ({ on() {}, off() {} }) }));
const { Comments } = await import('./Comments');

const me = { _id: 'me', role: 'student' };
const comment = (id, text, extra = {}) => ({ _id: id, text, author: { _id: 'a1', name: 'Commenter', username: 'commenter' }, reactions: [], createdAt: new Date().toISOString(), parent: null, ...extra });
const show = (props = {}) => render(<Comments url="/posts/p1/comments" commentUrl="/posts/comments" me={me} open={() => {}} onCount={vi.fn()} {...props} />);

describe('Comments section', () => {
  test('loads comments and shows replies under them', async () => {
    mockApi(() => ({ body: [comment('c1', 'Great post!'), comment('c2', 'Thanks!', { parent: 'c1' })] }));
    show();
    expect(await screen.findByText('Great post!')).toBeInTheDocument();
    expect(screen.getByText('Thanks!').closest('.lf-replies')).not.toBeNull();
  });

  test('shows the empty message', async () => {
    mockApi(() => ({ body: [] }));
    show({ empty: 'No answers yet.' });
    expect(await screen.findByText('No answers yet.')).toBeInTheDocument();
  });

  test('writing a comment sends it and updates the count', async () => {
    let saved = [];
    const fetch = mockApi((path, method, body) => {
      if (method === 'POST') { saved = [comment('c9', body.text)]; return { body: { id: 'c9' } }; }
      return { body: saved };
    });
    const onCount = vi.fn();
    show({ onCount });
    await userEvent.type(await screen.findByLabelText('Write a comment'), 'Nice one');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(fetch.mock.calls.some(([url, o]) => url === '/api/posts/p1/comments' && o.method === 'POST')).toBe(true);
    expect(await screen.findByText('Nice one')).toBeInTheDocument();
    expect(onCount).toHaveBeenCalledWith(1);
  });

  test('"Reply" opens a reply box addressed to the commenter', async () => {
    mockApi(() => ({ body: [comment('c1', 'Question?')] }));
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Reply' }));
    expect(screen.getByLabelText('Reply to Commenter')).toBeInTheDocument();
  });

  test('emoji buttons show how many people reacted', async () => {
    mockApi(() => ({ body: [comment('c1', 'x', { reactions: [{ by: 'u1', emoji: '👍' }, { by: 'me', emoji: '👍' }] })] }));
    show();
    const thumbs = await screen.findByRole('button', { name: 'React 👍' });
    expect(thumbs).toHaveTextContent('👍 2');
    expect(thumbs).toHaveAttribute('aria-pressed', 'true');
  });

  test('Delete is only shown on your own comments', async () => {
    mockApi(() => ({ body: [comment('c1', 'theirs'), comment('c2', 'mine', { author: { _id: 'me', name: 'Me', username: 'me' } })] }));
    show();
    await screen.findByText('mine');
    expect(screen.getAllByRole('button', { name: 'Delete' })).toHaveLength(1);
  });
});
