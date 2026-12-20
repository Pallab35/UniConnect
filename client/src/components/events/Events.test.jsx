import { describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockApi } from '../../test/fetch';

vi.mock('socket.io-client', () => ({ io: () => ({ on() {}, off() {} }) }));
const { Events } = await import('./Events');

const ev = (id, title) => ({ _id: id, title, date: '2027-02-01T10:00:00', goingCount: 0, interestedCount: 0, me: null, teamCount: 0 });

describe('Events page', () => {
  test('loads and lists upcoming events', async () => {
    const fetch = mockApi(() => ({ body: [ev('e1', 'Hackathon'), ev('e2', 'Career fair')] }));
    render(<Events openEvent={() => {}} />);
    expect(await screen.findByRole('button', { name: 'Hackathon' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Career fair' })).toBeInTheDocument();
    expect(fetch.mock.calls[0][0]).toBe('/api/events?when=upcoming&q=');
  });

  test('the Past tab loads past events', async () => {
    const fetch = mockApi(() => ({ body: [] }));
    render(<Events openEvent={() => {}} />);
    await screen.findByText('No upcoming events yet. Create the first one.');
    await userEvent.click(screen.getByRole('button', { name: 'Past' }));
    expect(await screen.findByText('No past events.')).toBeInTheDocument();
    expect(fetch.mock.calls.at(-1)[0]).toBe('/api/events?when=past&q=');
  });

  test('"Create event" opens the form and publishes the event', async () => {
    const fetch = mockApi((path, method) => (method === 'POST' ? { body: {} } : { body: [] }));
    render(<Events openEvent={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Create event' }));
    await userEvent.type(screen.getByLabelText('Title'), 'Robotics fair');
    await userEvent.type(screen.getByLabelText('Date and time'), '2027-03-10T09:00');
    await userEvent.click(screen.getByRole('button', { name: 'Publish event' }));
    const post = fetch.mock.calls.find(([, o]) => o.method === 'POST');
    expect(post[0]).toBe('/api/events');
    expect(JSON.parse(post[1].body)).toMatchObject({ title: 'Robotics fair', date: new Date('2027-03-10T09:00').toISOString() });
    expect(screen.queryByRole('button', { name: 'Publish event' })).not.toBeInTheDocument();
  });

  test('shows an error when events cannot load', async () => {
    mockApi(() => ({ status: 500 }));
    render(<Events openEvent={() => {}} />);
    expect(await screen.findByText('Could not load events.')).toBeInTheDocument();
  });
});
