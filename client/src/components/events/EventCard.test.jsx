import { describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EventCard } from './EventCard';
import { mockApi } from '../../test/fetch';

const event = { _id: 'e1', title: 'Hackathon 2027', date: '2027-01-15T10:00:00', location: 'Auditorium', description: '24 hours of code', goingCount: 3, interestedCount: 1, me: null, teamCount: 2, hasImage: false };

describe('Event card', () => {
  test('shows the title, date, place, description and team count', () => {
    render(<EventCard e={event} onOpen={() => {}} onChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Hackathon 2027' })).toBeInTheDocument();
    expect(screen.getByText('15')).toBeInTheDocument();
    expect(screen.getByText(/Auditorium/)).toBeInTheDocument();
    expect(screen.getByText('24 hours of code')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '2 teams · View' })).toBeInTheDocument();
  });

  test('says "1 team" for a single team', () => {
    render(<EventCard e={{ ...event, teamCount: 1 }} onOpen={() => {}} onChange={() => {}} />);
    expect(screen.getByRole('button', { name: '1 team · View' })).toBeInTheDocument();
  });

  test('clicking the title opens the event', async () => {
    const onOpen = vi.fn();
    render(<EventCard e={event} onOpen={onOpen} onChange={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Hackathon 2027' }));
    expect(onOpen).toHaveBeenCalledWith('e1');
  });

  test('"Going" sends the RSVP and updates the count', async () => {
    const fetch = mockApi(() => ({ body: { goingCount: 4, interestedCount: 1, me: 'going' } }));
    const onChange = vi.fn();
    render(<EventCard e={event} onOpen={() => {}} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Going · 3' }));
    expect(fetch.mock.calls[0][0]).toBe('/api/events/e1/rsvp');
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ status: 'going' });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ goingCount: 4, me: 'going' }));
  });

  test('clicking "Going" again when already going cancels it', async () => {
    const fetch = mockApi(() => ({ body: {} }));
    render(<EventCard e={{ ...event, me: 'going' }} onOpen={() => {}} onChange={() => {}} />);
    const going = screen.getByRole('button', { name: 'Going · 3' });
    expect(going).toHaveClass('on');
    await userEvent.click(going);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ status: 'none' });
  });
});
