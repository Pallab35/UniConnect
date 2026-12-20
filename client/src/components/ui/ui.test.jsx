import { describe, test, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Avatar } from './Avatar';
import { Logo } from './Logo';
import { Ic, ICON_PATHS } from './Icon';

describe('Shared UI pieces', () => {
  test('Avatar shows the profile photo when the user has one', () => {
    const { container } = render(<Avatar user={{ _id: 'u1', hasAvatar: true, avatarV: 3 }} size={40} />);
    const img = container.querySelector('img');
    expect(img).toHaveAttribute('src', '/api/users/u1/avatar?v=3');
    expect(img).toHaveStyle({ width: '40px', height: '40px' });
  });

  test('Avatar shows a placeholder icon when there is no photo', () => {
    const { container } = render(<Avatar user={{ _id: 'u1', hasAvatar: false }} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
  });

  test('Logo spells UniConnect', () => {
    render(<Logo />);
    expect(screen.getByText('Uni').parentElement).toHaveTextContent('UniConnect');
  });

  test('Ic draws the given path at the given size and is hidden from screen readers', () => {
    const { container } = render(<Ic d={ICON_PATHS.home} size={30} />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('width', '30');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg.querySelector('path')).toHaveAttribute('d', ICON_PATHS.home);
  });
});
