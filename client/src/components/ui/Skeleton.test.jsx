import { describe, test, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SkPosts, SkList, SkProfile, SkEvents, SkApp } from './Skeleton';

describe('Loading placeholders', () => {
  test.each([
    ['SkPosts', SkPosts],
    ['SkList', SkList],
    ['SkProfile', SkProfile],
    ['SkEvents', SkEvents],
    ['SkApp', SkApp]
  ])('%s tells screen readers the page is loading', (_, Sk) => {
    render(<Sk />);
    expect(screen.getAllByRole('status', { name: 'Loading' })[0]).toHaveAttribute('aria-busy', 'true');
  });

  test('SkPosts draws the number of cards asked for', () => {
    const { container } = render(<SkPosts n={5} />);
    expect(container.querySelectorAll('.card')).toHaveLength(5);
  });
});
