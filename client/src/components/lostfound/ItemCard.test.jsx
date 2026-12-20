import { describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ItemCard, statusOf } from './ItemCard';
import { mockApi } from '../../test/fetch';

const item = {
  _id: 'i1', type: 'found', title: 'Black wallet', location: 'Library', date: '2026-12-18T10:00:00', category: 'Wallet',
  status: 'open', mine: false, claimed: false, claims: [], match: 0, commentCount: 0, hasImage: false,
  reporter: { username: 'finder', name: 'Kind Finder' }
};
const show = (props) => render(<ItemCard item={item} open={() => {}} reload={() => {}} onView={() => {}} {...props} />);

describe('Lost & Found item card', () => {
  test('statusOf(): Pending while open, then Delivered or Returned', () => {
    expect(statusOf({ status: 'open', type: 'lost' })).toBe('Pending');
    expect(statusOf({ status: 'returned', type: 'found' })).toBe('Delivered');
    expect(statusOf({ status: 'returned', type: 'lost' })).toBe('Returned');
  });

  test('shows the item details and a Found badge', () => {
    show();
    expect(screen.getByRole('button', { name: 'Black wallet' })).toBeInTheDocument();
    expect(screen.getByText('Found')).toBeInTheDocument();
    expect(screen.getByText('Pending')).toBeInTheDocument();
    expect(screen.getByText('Library')).toBeInTheDocument();
    expect(screen.getByText('Wallet')).toBeInTheDocument();
  });

  test('shows the match score when it looks like your lost item', () => {
    show({ item: { ...item, match: 82 } });
    expect(screen.getByText('82% match')).toBeInTheDocument();
  });

  test('"This is mine" opens a message box and sends the claim', async () => {
    const fetch = mockApi(() => ({ body: { ok: true } }));
    const reload = vi.fn();
    show({ reload });
    await userEvent.click(screen.getByRole('button', { name: 'This is mine' }));
    await userEvent.type(screen.getByRole('textbox'), 'It has my student ID inside');
    await userEvent.click(screen.getByRole('button', { name: 'Send to reporter' }));
    expect(fetch.mock.calls[0][0]).toBe('/api/lostfound/i1/claim');
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ message: 'It has my student ID inside' });
    expect(reload).toHaveBeenCalled();
  });

  test('a lost item offers "I found this" instead', () => {
    show({ item: { ...item, type: 'lost' } });
    expect(screen.getByRole('button', { name: 'I found this' })).toBeInTheDocument();
  });

  test('no claim button on your own report; it shows how many messages you got', () => {
    show({ item: { ...item, mine: true, claims: [{ _id: 'c1' }, { _id: 'c2' }] } });
    expect(screen.queryByRole('button', { name: 'This is mine' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '2 messages' })).toBeInTheDocument();
  });

  test('after claiming it says "Message sent"', () => {
    show({ item: { ...item, claimed: true } });
    expect(screen.getByText('Message sent')).toBeInTheDocument();
  });
});
