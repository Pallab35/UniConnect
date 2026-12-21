import { describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MediaWork, MediaPreview } from './MediaBox';

const MB = 1024 * 1024;

describe('Progress card while a file is prepared', () => {
  test('shows the step, the percent, the size it starts from and where it is heading', () => {
    render(<MediaWork work={{ kind: 'video', text: 'Making the video smaller…', pct: 0.42, name: 'trip.mov', before: 74 * MB }} onCancel={() => {}} />);
    expect(screen.getByText('Making the video smaller…')).toBeInTheDocument();
    expect(screen.getByText('42%')).toBeInTheDocument();
    expect(screen.getByText('trip.mov · 74.0 MB → under 7.0 MB')).toBeInTheDocument();
  });

  test('a photo heads for under 500 KB; with no percent the bar just moves', () => {
    const { container } = render(<MediaWork work={{ kind: 'image', text: 'Converting the photo…', pct: null, name: 'IMG_1.HEIC', before: 3 * MB }} onCancel={() => {}} />);
    expect(screen.getByText('IMG_1.HEIC · 3.0 MB → under 500 KB')).toBeInTheDocument();
    expect(container.querySelector('.mw-bar.busy')).not.toBeNull();
  });

  test('while uploading it shows the size being sent', () => {
    render(<MediaWork work={{ kind: 'video', upload: true, size: 6.6 * MB, text: 'Uploading the video…', pct: 0.5 }} onCancel={() => {}} />);
    expect(screen.getByText('6.6 MB · sending to UniConnect')).toBeInTheDocument();
  });

  test('Cancel', async () => {
    const onCancel = vi.fn();
    render(<MediaWork work={{ kind: 'video', text: 'x', pct: 0 }} onCancel={onCancel} />);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
  });
});

describe('Preview of the photo or video ready to post', () => {
  const video = { kind: 'video', url: 'blob:x', width: 1920, height: 1080, duration: 65, before: 74 * MB, blob: { size: 6.6 * MB } };

  test('shows the size, length and before → after with "same resolution"', () => {
    render(<MediaPreview media={video} onRemove={() => {}} />);
    expect(screen.getByLabelText('Selected video')).toBeInTheDocument();
    expect(screen.getByText('1920×1080 · 1:05')).toBeInTheDocument();
    expect(screen.getByText('74.0 MB → 6.6 MB')).toBeInTheDocument();
    expect(screen.getByText('Compressed, same resolution')).toBeInTheDocument();
  });

  test('a small photo kept as it is', () => {
    render(<MediaPreview media={{ kind: 'image', url: 'blob:y', kept: true, before: 33 * 1024, blob: { size: 33 * 1024 } }} onRemove={() => {}} />);
    expect(screen.getByText('33 KB')).toBeInTheDocument();
    expect(screen.getByText('Original file')).toBeInTheDocument();
  });

  test('the × removes it and a note is shown when there is one', async () => {
    const onRemove = vi.fn();
    render(<MediaPreview media={{ ...video, note: 'This video is long for 7 MB.' }} onRemove={onRemove} />);
    expect(screen.getByText('This video is long for 7 MB.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove video' }));
    expect(onRemove).toHaveBeenCalled();
  });
});
