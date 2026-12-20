import { describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PeopleList } from './PeopleList';
import { mockApi } from '../../test/fetch';

const me = { _id: 'me', following: [] };
const people = [{ _id: 'u1', name: 'Follower One', username: 'one', department: 'EEE' }];
const show = (props = {}) => render(
  <PeopleList title="Followers" url="/users/me/followers" empty="No followers yet." me={me} setMe={vi.fn()} open={() => {}} onClose={() => {}} onFollow={() => {}} {...props} />
);

describe('Followers / Following list', () => {
  test('loads and shows the people', async () => {
    mockApi(() => ({ body: people }));
    show();
    expect(await screen.findByText('Follower One')).toBeInTheDocument();
    expect(screen.getByText(/@one · EEE/)).toBeInTheDocument();
  });

  test('shows the empty message', async () => {
    mockApi(() => ({ body: [] }));
    show();
    expect(await screen.findByText('No followers yet.')).toBeInTheDocument();
  });

  test('shows an error when the list cannot load', async () => {
    mockApi(() => ({ status: 500 }));
    show();
    expect(await screen.findByText('Could not load this list.')).toBeInTheDocument();
  });

  test('"Follow" follows the person and updates your list', async () => {
    const fetch = mockApi((path) => (path.endsWith('/follow') ? { body: { following: true } } : { body: people }));
    const setMe = vi.fn();
    show({ setMe });
    await userEvent.click(await screen.findByRole('button', { name: 'Follow' }));
    expect(fetch.mock.calls.some(([url]) => url === '/api/users/u1/follow')).toBe(true);
    expect(setMe).toHaveBeenCalledWith({ _id: 'me', following: ['u1'] });
  });
});
