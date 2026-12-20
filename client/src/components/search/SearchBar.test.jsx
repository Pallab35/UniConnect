import { describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SearchBar } from './SearchBar';
import { mockApi } from '../../test/fetch';

const people = [
  { _id: 'u1', name: 'Nusrat Jahan', username: 'nusrat', department: 'CSE', role: 'student' },
  { _id: 'u2', name: 'Nur Islam', username: 'nur', role: 'moderator' }
];

describe('People search bar', () => {
  test('searches as you type and lists the people found', async () => {
    const fetch = mockApi(() => ({ body: people }));
    render(<SearchBar open={() => {}} />);
    await userEvent.type(screen.getByLabelText('Search people'), 'nu');
    expect(await screen.findAllByRole('option')).toHaveLength(2);
    expect(fetch.mock.calls[0][0]).toBe('/api/users/search?q=nu');
    expect(screen.getByText('moderator')).toBeInTheDocument();
  });

  test('highlights the matching letters', async () => {
    mockApi(() => ({ body: [people[0]] }));
    const { container } = render(<SearchBar open={() => {}} />);
    await userEvent.type(screen.getByLabelText('Search people'), 'jah');
    await screen.findByRole('option');
    expect(container.querySelector('mark')).toHaveTextContent('Jah');
  });

  test('says when no one is found', async () => {
    mockApi(() => ({ body: [] }));
    render(<SearchBar open={() => {}} />);
    await userEvent.type(screen.getByLabelText('Search people'), 'zzz');
    expect(await screen.findByText('No one found for “zzz”')).toBeInTheDocument();
  });

  test('clicking a person opens their profile and clears the search', async () => {
    mockApi(() => ({ body: people }));
    const open = vi.fn();
    render(<SearchBar open={open} />);
    const input = screen.getByLabelText('Search people');
    await userEvent.type(input, 'nu');
    await userEvent.click((await screen.findAllByRole('option'))[1]);
    expect(open).toHaveBeenCalledWith('nur');
    expect(input).toHaveValue('');
  });

  test('arrow keys and Enter pick a person with the keyboard', async () => {
    mockApi(() => ({ body: people }));
    const open = vi.fn();
    render(<SearchBar open={open} />);
    await userEvent.type(screen.getByLabelText('Search people'), 'nu');
    await screen.findAllByRole('option');
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(open).toHaveBeenCalledWith('nur');
  });
});
