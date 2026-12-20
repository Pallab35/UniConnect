import { describe, test, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { About } from './About';

describe('Profile "About" card', () => {
  test('shows education, location, join date, skills and interests', () => {
    render(<About u={{ education: 'BSc in CSE', location: 'Dhaka', createdAt: '2026-09-01', skills: ['React'], interests: ['Football'] }} />);
    expect(screen.getByText('BSc in CSE')).toBeInTheDocument();
    expect(screen.getByText('Dhaka')).toBeInTheDocument();
    expect(screen.getByText(/Joined September 2026/)).toBeInTheDocument();
    expect(screen.getByText('React')).toBeInTheDocument();
    expect(screen.getByText('Football')).toBeInTheDocument();
  });

  test('says when no details were added', () => {
    render(<About u={{}} />);
    expect(screen.getByText('No details added yet.')).toBeInTheDocument();
    expect(screen.queryByText('Skills')).not.toBeInTheDocument();
  });
});
