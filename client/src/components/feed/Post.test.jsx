import { describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockApi } from '../../test/fetch';

vi.mock('socket.io-client', () => ({ io: () => ({ on() {}, off() {} }) }));
const { Post } = await import('./Post');

const me = { _id: 'me', role: 'student' };
const author = { _id: 'a1', name: 'Nusrat Jahan', username: 'nusrat' };
const post = { _id: 'p1', author, text: 'Who is joining the robotics club?', likes: [], commentCount: 2, repostCount: 0, createdAt: new Date().toISOString() };
const show = (props = {}) => render(<Post p={post} me={me} open={() => {}} onDelete={() => {}} {...props} />);

describe('Feed post', () => {
  test('shows the author, the text and the counts', () => {
    show();
    expect(screen.getByRole('button', { name: 'Nusrat Jahan' })).toBeInTheDocument();
    expect(screen.getByText(/@nusrat/)).toBeInTheDocument();
    expect(screen.getByText('Who is joining the robotics club?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Like (0)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Comments (2)' })).toBeInTheDocument();
  });

  test('the like button likes the post and shows the new count', async () => {
    const fetch = mockApi(() => ({ body: { likes: 1, liked: true } }));
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Like (0)' }));
    expect(fetch.mock.calls[0][0]).toBe('/api/posts/p1/react');
    const like = screen.getByRole('button', { name: 'Like (1)' });
    expect(like).toHaveAttribute('aria-pressed', 'true');
  });

  test('the repost button shares the post', async () => {
    mockApi(() => ({ body: { repostCount: 1, reposted: true } }));
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Repost (0)' }));
    expect(screen.getByRole('button', { name: 'Repost (1)' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('clicking the author opens their profile', async () => {
    const open = vi.fn();
    show({ open });
    await userEvent.click(screen.getByRole('button', { name: 'Nusrat Jahan' }));
    expect(open).toHaveBeenCalledWith('nusrat');
  });

  test('your own post can be deleted after a second click to confirm', async () => {
    const fetch = mockApi(() => ({ body: { ok: true } }));
    const onDelete = vi.fn();
    show({ p: { ...post, author: { ...author, _id: 'me' } }, onDelete });
    await userEvent.click(screen.getByRole('button', { name: 'Post options' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Delete post' }));
    expect(fetch).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Click again to delete' }));
    expect(fetch.mock.calls[0]).toEqual(['/api/posts/p1', expect.objectContaining({ method: 'DELETE' })]);
    expect(onDelete).toHaveBeenCalledWith('p1');
  });

  test('someone else\'s post can be reported, but not deleted', async () => {
    mockApi(() => ({ body: { ok: true } }));
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Post options' }));
    expect(screen.queryByRole('menuitem', { name: 'Delete post' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Report post' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Click again to report' }));
    expect(screen.getByText('Reported')).toBeInTheDocument();
  });

  test('moderators also see "Remove post (moderation)"', async () => {
    show({ me: { _id: 'mod', role: 'moderator' } });
    await userEvent.click(screen.getByRole('button', { name: 'Post options' }));
    expect(screen.getByRole('menuitem', { name: 'Remove post (moderation)' })).toBeInTheDocument();
  });

  test('a repost shows the original author and text', () => {
    const original = { _id: 'p0', author: { _id: 'a2', name: 'Original Poster', username: 'op' }, text: 'Original text', createdAt: new Date().toISOString() };
    show({ p: { ...post, text: '', repostOf: original } });
    expect(screen.getByText('Original text')).toBeInTheDocument();
    expect(screen.getByText(/Reposted from @op/)).toBeInTheDocument();
  });

  test('a post held for review says so', () => {
    show({ p: { ...post, flagged: true } });
    expect(screen.getByText(/Under review by a moderator/)).toBeInTheDocument();
  });

  test('a video post plays in place with its preview picture', () => {
    show({ p: { ...post, hasVideo: true, videoW: 1920, videoH: 1080 } });
    const v = screen.getByLabelText('Post video');
    expect(v.tagName).toBe('VIDEO');
    expect(v.getAttribute('src')).toBe('/api/posts/p1/video');
    expect(v.getAttribute('poster')).toBe('/api/posts/p1/poster');
    expect(v).toHaveAttribute('playsinline');
    expect(v.style.aspectRatio).toBe('1920 / 1080');
  });

  test('a repost of a video shows the original video', () => {
    const original = { ...post, _id: 'p0', hasVideo: true };
    show({ p: { ...post, text: '', repostOf: original } });
    expect(screen.getByLabelText('Post video').getAttribute('src')).toBe('/api/posts/p0/video');
  });

  test('"Send in a message" opens the list of chats', async () => {
    mockApi(() => ({ body: [] }));
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Send in a message' }));
    expect(screen.getByRole('dialog', { name: 'Send post in a message' })).toBeInTheDocument();
  });
});

