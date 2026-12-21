import { describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockApi } from '../../test/fetch';

vi.mock('socket.io-client', () => ({ io: () => ({ on() {}, off() {} }) }));
const { Post } = await import('./Post');

const me = { _id: 'me', name: 'Md Yeasin', username: 'yeasin', role: 'student' };
const other = { _id: 'a1', name: 'Nusrat Jahan', username: 'nusrat' };
const base = { _id: 'p1', text: 'Hackathon on Fridy', likes: [], commentCount: 0, repostCount: 0, createdAt: new Date().toISOString() };
const show = (p) => render(<Post p={p} me={me} open={() => {}} onDelete={() => {}} />);
const menu = () => userEvent.click(screen.getByRole('button', { name: 'Post options' }));

describe('Edit post', () => {
  test('only the author sees "Edit post"', async () => {
    const { unmount } = show({ ...base, author: other });
    await menu();
    expect(screen.queryByRole('menuitem', { name: 'Edit post' })).not.toBeInTheDocument();
    unmount();
    show({ ...base, author: me });
    await menu();
    expect(screen.getByRole('menuitem', { name: 'Edit post' })).toBeInTheDocument();
  });

  test('saving sends the new text and the post shows it, marked Edited', async () => {
    const fetch = mockApi(() => ({ body: { ...base, author: me, text: 'Hackathon on Friday', editedAt: new Date().toISOString() } }));
    show({ ...base, author: me });
    await menu();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit post' }));
    const box = screen.getByRole('textbox', { name: 'Post text' });
    expect(box).toHaveValue('Hackathon on Fridy');
    await userEvent.clear(box);
    await userEvent.type(box, 'Hackathon on Friday');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    const [url, opts] = fetch.mock.calls.at(-1);
    expect(url).toBe('/api/posts/p1');
    expect(opts.method).toBe('PATCH');
    expect(JSON.parse(opts.body)).toEqual({ text: 'Hackathon on Friday' });
    expect(await screen.findByText('Hackathon on Friday')).toBeInTheDocument();
    expect(screen.getByText(/Edited/)).toBeInTheDocument();
  });

  test('removing the photo asks the server to remove it', async () => {
    const fetch = mockApi(() => ({ body: { ...base, author: me, hasImage: false, mediaV: 1, editedAt: new Date().toISOString() } }));
    show({ ...base, author: me, hasImage: true });
    await menu();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit post' }));
    expect(screen.getByAltText('Current photo')).toHaveAttribute('src', '/api/posts/p1/image');
    await userEvent.click(screen.getByRole('button', { name: 'Remove photo' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({ text: 'Hackathon on Fridy', removeMedia: true });
    expect(screen.queryByAltText('Post photo')).not.toBeInTheDocument();
  });

  test('Save stays off until something changes, and for an empty post', async () => {
    show({ ...base, author: me });
    await menu();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit post' }));
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await userEvent.clear(screen.getByRole('textbox', { name: 'Post text' }));
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  test('a replaced photo gets a fresh link so the old one is not shown from cache', () => {
    show({ ...base, author: me, hasImage: true, mediaV: 2 });
    expect(screen.getByAltText('Post photo')).toHaveAttribute('src', '/api/posts/p1/image?v=2');
  });
});
