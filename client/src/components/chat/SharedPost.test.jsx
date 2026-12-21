import { describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SharedPost } from './Attach';

const share = { post: 'p1', name: 'Nusrat Jahan', username: 'nusrat', text: 'Robotics club on Friday', hasImage: true, hasVideo: false };

describe('A post shared in chat', () => {
  test('shows who posted it, the text and the photo', () => {
    render(<SharedPost s={share} />);
    expect(screen.getByText('Nusrat Jahan')).toBeInTheDocument();
    expect(screen.getByText('@nusrat')).toBeInTheDocument();
    expect(screen.getByText('Robotics club on Friday')).toBeInTheDocument();
    expect(document.querySelector('img').getAttribute('src')).toBe('/api/posts/p1/image');
  });

  test('a video post shows its preview picture with a play sign', () => {
    render(<SharedPost s={{ ...share, text: '', hasImage: false, hasVideo: true }} />);
    expect(document.querySelector('img').getAttribute('src')).toBe('/api/posts/p1/poster');
    expect(screen.getByText('Video post')).toBeInTheDocument();
  });

  test('tapping it opens the post and closes the chat pop-up', async () => {
    const opened = vi.fn();
    const close = vi.fn();
    window.addEventListener('post:open', (e) => opened(e.detail), { once: true });
    render(<SharedPost s={share} close={close} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open post by Nusrat Jahan' }));
    expect(opened).toHaveBeenCalledWith('p1');
    expect(close).toHaveBeenCalled();
  });
});

describe('A shared post that was deleted', () => {
  test('says so instead of showing the old card', () => {
    render(<SharedPost s={{ ...share, gone: true }} />);
    expect(screen.getByText('This post was deleted')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
  });
});
