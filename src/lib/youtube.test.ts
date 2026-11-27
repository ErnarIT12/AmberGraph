import { describe, expect, it } from 'vitest';
import { splitTimestamps, timestampSeconds, videoIdOf, youtubeTimeUrl } from './youtube';

describe('youtube notes', () => {
  it('turns a timestamp label into seconds', () => {
    expect(timestampSeconds('00:00')).toBe(0);
    expect(timestampSeconds('12:34')).toBe(754);
    expect(timestampSeconds('1:02:03')).toBe(3723);
  });

  it('builds the time link', () => {
    expect(youtubeTimeUrl('dQw4w9WgXcQ', 754)).toBe(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=754s',
    );
  });

  it('reads the video id from the frontmatter only', () => {
    const note =
      '---\nid: a\nsource_url: https://www.youtube.com/watch?v=dQw4w9WgXcQ\nkind: youtube\n---\n';
    expect(videoIdOf(note)).toBe('dQw4w9WgXcQ');
    expect(videoIdOf('text source_url: https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(videoIdOf('source_url: https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull();
  });

  it('splits text at whole-line timestamp headings', () => {
    expect(splitTimestamps('# T\n\n## [00:05]\n\nHi\n\n## [1:02:03]\nEnd ## [00:09]')).toEqual([
      { text: '# T\n\n' },
      { label: '00:05', seconds: 5 },
      { text: '\n\nHi\n\n' },
      { label: '1:02:03', seconds: 3723 },
      { text: '\nEnd ## [00:09]' },
    ]);
    expect(splitTimestamps('plain')).toEqual([{ text: 'plain' }]);
    expect(splitTimestamps('')).toEqual([]);
  });
});
