import { describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReportForm, CATEGORIES } from './ReportForm';
import { mockApi } from '../../test/fetch';

describe('Lost & Found report form', () => {
  test('offers the same categories as the server', () => {
    render(<ReportForm onDone={() => {}} />);
    const options = [...screen.getByLabelText('Category').querySelectorAll('option')].map((o) => o.textContent);
    expect(options).toEqual(CATEGORIES);
    expect(CATEGORIES).toEqual(['ID card', 'Wallet', 'Phone', 'Keys', 'Bag', 'Other']);
  });

  test('sends a "found" report with the date as ISO time', async () => {
    const fetch = mockApi(() => ({ body: { id: 'i1' } }));
    const onDone = vi.fn();
    render(<ReportForm onDone={onDone} />);
    await userEvent.selectOptions(screen.getByLabelText('I have'), 'found');
    await userEvent.type(screen.getByLabelText('Item name'), 'Blue water bottle');
    await userEvent.selectOptions(screen.getByLabelText('Category'), 'Other');
    await userEvent.type(screen.getByLabelText('Location'), 'Cafeteria');
    await userEvent.type(screen.getByLabelText('Date and time'), '2026-12-19T14:30');
    await userEvent.click(screen.getByRole('button', { name: 'Post report' }));
    const sent = JSON.parse(fetch.mock.calls[0][1].body);
    expect(sent).toMatchObject({ type: 'found', title: 'Blue water bottle', category: 'Other', location: 'Cafeteria', image: null });
    expect(sent.date).toBe(new Date('2026-12-19T14:30').toISOString());
    expect(onDone).toHaveBeenCalled();
  });

  test('shows the server\'s error, for example a future date', async () => {
    mockApi(() => ({ status: 400, body: { error: 'The date cannot be in the future' } }));
    render(<ReportForm onDone={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Post report' }));
    expect(await screen.findByText('The date cannot be in the future')).toBeInTheDocument();
  });
});
