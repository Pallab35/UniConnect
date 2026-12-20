import { describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TeamCard } from './TeamCard';
import { mockApi } from '../../test/fetch';

const leader = { _id: 'l1', name: 'Team Leader', username: 'leader' };
const team = { _id: 't1', name: 'Code Ninjas', members: [leader], skillsNeeded: ['React', 'Python'] };
const me = { _id: 'me', role: 'student' };
const show = (props = {}) => render(<TeamCard t={team} me={me} myTeam={null} open={() => {}} act={(fn) => fn()} {...props} />);

describe('Team card', () => {
  test('shows the name, members and needed skills', () => {
    show();
    expect(screen.getByRole('heading', { name: 'Code Ninjas' })).toBeInTheDocument();
    expect(screen.getByText('1 member')).toBeInTheDocument();
    expect(screen.getByText('React')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Team Leader/ })).toBeInTheDocument();
  });

  test('"Join team" sends a join request', async () => {
    const fetch = mockApi(() => ({ body: {} }));
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Join team' }));
    expect(fetch.mock.calls[0][0]).toBe('/api/teams/t1/join');
  });

  test('no Join button if you already have a team for this event', () => {
    show({ myTeam: { _id: 'other' } });
    expect(screen.queryByRole('button', { name: 'Join team' })).not.toBeInTheDocument();
  });

  test('the leader can leave or delete the team', () => {
    show({ me: { _id: 'l1', role: 'student' } });
    expect(screen.getByRole('button', { name: 'Leave team' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete team' })).toBeInTheDocument();
  });

  test('"Find teammates" lists students with matching skills', async () => {
    mockApi(() => ({ body: [{ _id: 'u9', name: 'Skilled Student', username: 'skilled', matches: ['React'] }] }));
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Find teammates' }));
    expect(await screen.findByText('Skilled Student')).toBeInTheDocument();
  });

  test('says so when nobody has the skills yet', async () => {
    mockApi(() => ({ body: [] }));
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Find teammates' }));
    expect(await screen.findByText('No students with matching skills yet.')).toBeInTheDocument();
  });
});
