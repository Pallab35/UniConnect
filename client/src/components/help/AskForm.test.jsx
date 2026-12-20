import { describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AskForm } from './AskForm';
import { mockApi } from '../../test/fetch';

describe('Ask a question form', () => {
  test('posts the question and closes the form', async () => {
    const fetch = mockApi(() => ({ body: { id: 'q1' } }));
    const onDone = vi.fn();
    render(<AskForm onDone={onDone} />);
    await userEvent.type(screen.getByLabelText('Question'), 'What is 3NF?');
    await userEvent.type(screen.getByLabelText('Course code'), 'CSE 311');
    await userEvent.selectOptions(screen.getByLabelText('Urgency'), 'Urgent');
    await userEvent.click(screen.getByRole('button', { name: 'Post question' }));
    expect(fetch.mock.calls[0][0]).toBe('/api/help');
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ title: 'What is 3NF?', course: 'CSE 311', urgency: 'Urgent', details: '' });
    expect(onDone).toHaveBeenCalled();
  });

  test('shows the error and lets you try again when posting fails', async () => {
    mockApi(() => ({ status: 400, body: { error: 'A question, course code and urgency are required' } }));
    const onDone = vi.fn();
    render(<AskForm onDone={onDone} />);
    await userEvent.click(screen.getByRole('button', { name: 'Post question' }));
    expect(await screen.findByText('A question, course code and urgency are required')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Post question' })).toBeEnabled();
    expect(onDone).not.toHaveBeenCalled();
  });

  test('urgency starts at Normal', () => {
    render(<AskForm onDone={() => {}} />);
    expect(screen.getByLabelText('Urgency')).toHaveValue('Normal');
  });
});
