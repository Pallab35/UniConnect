import { describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockApi } from '../../test/fetch';

vi.mock('socket.io-client', () => ({ io: () => ({ on() {}, off() {} }) }));
const { SinglePost } = await import('./SinglePost');
const { mediaInfo } = await import('./Feed');

const me = { _id: 'me', role: 'student' };
const post = { _id: 'p1', author: { _id: 'a1', name: 'Nusrat Jahan', username: 'nusrat' }, text: 'Shared with you', likes: [], createdAt: new Date().toISOString() };

describe('One post (opened from a notification or a chat)', () => {
  test('the back link names the page you came from', async () => {
    mockApi((path) => ({ body: path === '/posts/p1' ? post : [] }));
    const back = vi.fn();
    render(<SinglePost id="p1" me={me} open={() => {}} back={back} from="chat" />);
    expect(await screen.findByText('Shared with you')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '← Messages' }));
    expect(back).toHaveBeenCalled();
  });

  test('from a notification it says Notifications', () => {
    mockApi((path) => ({ body: path === '/posts/p1' ? post : [] }));
    render(<SinglePost id="p1" me={me} open={() => {}} back={() => {}} />);
    expect(screen.getByRole('button', { name: '← Notifications' })).toBeInTheDocument();
  });

  test('a deleted post says so', async () => {
    mockApi(() => ({ status: 404 }));
    render(<SinglePost id="p1" me={me} open={() => {}} back={() => {}} from="feed" />);
    expect(await screen.findByText('This post is no longer available.')).toBeInTheDocument();
  });
});

describe('mediaInfo(): the line under a picked photo or video', () => {
  test('size, length and before → after', () => {
    expect(mediaInfo({ kind: 'video', width: 1920, height: 1080, duration: 65, before: 30 * 1048576, blob: { size: 6.6 * 1048576 } }))
      .toBe('1920×1080 · 1:05 · 30.0 MB → 6.6 MB');
  });
  test('a photo kept as it is shows only its size', () => {
    expect(mediaInfo({ kind: 'image', before: 33 * 1024, blob: { size: 33 * 1024 } })).toBe('33 KB');
  });
});
