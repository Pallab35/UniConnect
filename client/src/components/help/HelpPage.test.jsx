import { describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockApi } from '../../test/fetch';

vi.mock('socket.io-client', () => ({ io: () => ({ on() {}, off() {} }) }));
const { HelpPage } = await import('./HelpPage');

const me = { _id: 'me', role: 'student' };
const question = (id, title, course, extra = {}) => ({
  _id: id, title, course, urgency: 'Normal', answerCount: 0, accepted: null, best: null,
  author: { _id: 'a1', name: 'Asker', username: 'asker' }, createdAt: new Date().toISOString(), ...extra
});
const data = {
  items: [question('q1', 'What is 3NF?', 'CSE 311'), question('q2', 'Big O of quicksort?', 'CSE 225'), question('q3', 'Solved one', 'CSE 311', { accepted: 'x' })],
  top: [{ user: { _id: 'h1', name: 'Best Helper', username: 'best' }, count: 2 }],
  stats: { given: 4, accepted: 1, open: 0 }
};

describe('Academic Help page', () => {
  test('shows open questions, top helpers and your stats', async () => {
    mockApi(() => ({ body: data }));
    render(<HelpPage me={me} open={() => {}} />);
    expect(await screen.findByText('What is 3NF?')).toBeInTheDocument();
    expect(screen.getByText('Big O of quicksort?')).toBeInTheDocument();
    expect(screen.queryByText('Solved one')).not.toBeInTheDocument();
    expect(screen.getByText('Best Helper')).toBeInTheDocument();
    expect(screen.getByText('2 accepted answers')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
  });

  test('the Resolved tab shows answered questions', async () => {
    mockApi(() => ({ body: data }));
    render(<HelpPage me={me} open={() => {}} />);
    await screen.findByText('What is 3NF?');
    await userEvent.click(screen.getByRole('button', { name: 'Resolved' }));
    expect(screen.getByText('Solved one')).toBeInTheDocument();
    expect(screen.queryByText('What is 3NF?')).not.toBeInTheDocument();
  });

  test('picking a course filters the questions', async () => {
    mockApi(() => ({ body: data }));
    render(<HelpPage me={me} open={() => {}} />);
    await screen.findByText('What is 3NF?');
    await userEvent.click(screen.getByRole('button', { name: /CSE 225/ }));
    expect(screen.getByText('Big O of quicksort?')).toBeInTheDocument();
    expect(screen.queryByText('What is 3NF?')).not.toBeInTheDocument();
  });

  test('"+ Ask a question" opens the form', async () => {
    mockApi(() => ({ body: data }));
    render(<HelpPage me={me} open={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: '+ Ask a question' }));
    expect(screen.getByRole('button', { name: 'Post question' })).toBeInTheDocument();
  });
});
