import { describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Question } from './Question';

const me = { _id: 'me', role: 'student' };
const q = {
  _id: 'q1', title: 'How do I normalize to 3NF?', details: 'I am stuck on transitive dependencies.', course: 'CSE 311', urgency: 'Urgent',
  author: { _id: 'a1', name: 'Asker', username: 'asker' }, answerCount: 1, accepted: null, best: null, createdAt: new Date().toISOString()
};
const show = (props = {}) => render(<Question q={q} me={me} open={() => {}} reload={vi.fn()} {...props} />);

describe('Academic Help question card', () => {
  test('shows the question, course, urgency and answer count', () => {
    show();
    expect(screen.getByText('How do I normalize to 3NF?')).toBeInTheDocument();
    expect(screen.getByText('I am stuck on transitive dependencies.')).toBeInTheDocument();
    expect(screen.getByText('CSE 311')).toBeInTheDocument();
    expect(screen.getByText('Urgent')).toBeInTheDocument();
    expect(screen.getByText('1 answer')).toBeInTheDocument();
    expect(screen.getByText('Open')).toBeInTheDocument();
  });

  test('other students see "Answer" and no Delete button', () => {
    show();
    expect(screen.getByRole('button', { name: 'Answer' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });

  test('the asker sees "View answers" and can delete', () => {
    show({ me: { _id: 'a1', role: 'student' } });
    expect(screen.getByRole('button', { name: 'View answers' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });

  test('a resolved question shows the accepted answer', () => {
    show({ q: { ...q, accepted: 'ans1', best: { name: 'Helper', text: 'Split the table.' } } });
    expect(screen.getByText('Resolved')).toBeInTheDocument();
    expect(screen.getByText('✓ Accepted answer by Helper')).toBeInTheDocument();
    expect(screen.getByText('Split the table.')).toBeInTheDocument();
  });
});
