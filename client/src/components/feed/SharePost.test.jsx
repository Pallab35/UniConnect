import { describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockApi } from '../../test/fetch';
import { SharePost } from './SharePost';

const chats = [
  { _id: 'c1', status: 'accepted', user: { _id: 'u1', name: 'Rafi Ahmed', username: 'rafi' } },
  { _id: 'c2', status: 'accepted', user: { _id: 'u2', name: 'Tania Akter', username: 'tania' } },
  { _id: 'c3', status: 'pending', user: { _id: 'u3', name: 'Not Yet', username: 'notyet' } }
];
const post = { _id: 'p1' };

describe('Send a post in a message', () => {
  test('lists the people you chat with (not pending requests)', async () => {
    mockApi(() => ({ body: chats }));
    render(<SharePost post={post} onClose={() => {}} />);
    expect(await screen.findByText('Rafi Ahmed')).toBeInTheDocument();
    expect(screen.getByText('Tania Akter')).toBeInTheDocument();
    expect(screen.queryByText('Not Yet')).not.toBeInTheDocument();
  });

  test('Send sends the post with the optional message, then shows Sent', async () => {
    const fetch = mockApi((path) => (path === '/chat' ? { body: chats } : { body: { _id: 'm1' } }));
    render(<SharePost post={post} onClose={() => {}} />);
    await userEvent.type(screen.getByLabelText('Add a message'), 'Look at this!');
    await userEvent.click(await screen.findByRole('button', { name: 'Send to Rafi Ahmed' }));
    const call = fetch.mock.calls.find((c) => c[0] === '/api/chat/c1/messages');
    expect(JSON.parse(call[1].body)).toEqual({ post: 'p1', text: 'Look at this!' });
    expect(await screen.findByRole('button', { name: 'Send to Rafi Ahmed' })).toHaveTextContent('Sent');
    expect(screen.getByRole('button', { name: 'Send to Rafi Ahmed' })).toBeDisabled();
  });

  test('search narrows the list', async () => {
    mockApi(() => ({ body: chats }));
    render(<SharePost post={post} onClose={() => {}} />);
    await screen.findByText('Rafi Ahmed');
    await userEvent.type(screen.getByLabelText('Search people'), 'tan');
    expect(screen.queryByText('Rafi Ahmed')).not.toBeInTheDocument();
    expect(screen.getByText('Tania Akter')).toBeInTheDocument();
  });

  test('shows the error next to the person if sending fails', async () => {
    mockApi((path) => (path === '/chat' ? { body: chats } : { status: 400, body: { error: 'That post is no longer available' } }));
    render(<SharePost post={post} onClose={() => {}} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Send to Tania Akter' }));
    expect(await screen.findByText('That post is no longer available')).toBeInTheDocument();
  });

  test('with no chats yet, says how to start one', async () => {
    mockApi(() => ({ body: [] }));
    render(<SharePost post={post} onClose={() => {}} />);
    expect(await screen.findByText(/Connect with someone in Messages first/)).toBeInTheDocument();
  });

  test('after sending, the × becomes Done', async () => {
    mockApi((path) => (path === '/chat' ? { body: chats } : { body: { _id: 'm1' } }));
    render(<SharePost post={post} onClose={() => {}} />);
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Send to Rafi Ahmed' }));
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
  });

  test('Close closes it', async () => {
    mockApi(() => ({ body: [] }));
    const onClose = vi.fn();
    render(<SharePost post={post} onClose={onClose} />);
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });
});
