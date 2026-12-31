export interface MemoryAsset {
  id: string;
  index: string; // "01" .. "15"
  src: string;
  width: number;
  height: number;
  aspect: number; // width / height
  /**
   * Optional UV crop inset [left, bottom, right, top] in 0..1 range
   * used solely to trim non-image pillarbars present in a source upload.
   */
  uvInset?: [number, number, number, number];
  /** Optional user-supplied caption — kept empty unless you add your own. */
  caption?: string;
  /** Optional user-supplied date — kept empty unless you add your own. */
  date?: string;
  /** Noise seed offset so every organic reveal silhouette is unique. */
  seed: number;
  /** Focal alignment [x, y] in 0..1 range (0.5, 0.5 is center). */
  focal?: [number, number];
}

export const OPENING_YEAR = '2026';

export const OPENING_TEXT =
  "I'm opening this book so I stop letting ordinary weeks blur together";

/**
 * All 15 user-supplied photographs preserved at their original dimensions and ratios.
 * No captions, dates, or memories have been invented.
 * Add your own `caption` or `date` strings below whenever you're ready.
 */
export const MEMORIES: MemoryAsset[] = [
  {
    id: 'memory-01',
    index: '01',
    src: '/assets/memories/memory-01.jpg',
    width: 736,
    height: 1313,
    aspect: 736 / 1313,
    seed: 1.7,
    focal: [0.5, 0.48],
  },
  {
    id: 'memory-02',
    index: '02',
    src: '/assets/memories/memory-02.jpg',
    width: 736,
    height: 1104,
    aspect: 736 / 1104,
    seed: 4.3,
    focal: [0.5, 0.52],
  },
  {
    id: 'memory-03',
    index: '03',
    src: '/assets/memories/memory-03.jpg',
    width: 736,
    height: 1315,
    aspect: 736 / 1315,
    seed: 7.9,
    focal: [0.52, 0.48],
  },
  {
    id: 'memory-04',
    index: '04',
    src: '/assets/memories/memory-04.jpg',
    width: 736,
    height: 1318,
    aspect: 736 / 1318,
    seed: 11.2,
    focal: [0.5, 0.46],
  },
  {
    id: 'memory-05',
    index: '05',
    src: '/assets/memories/memory-05.jpg',
    width: 736,
    height: 1308,
    aspect: 736 / 1308,
    seed: 14.8,
    focal: [0.5, 0.5],
  },
  {
    id: 'memory-06',
    index: '06',
    src: '/assets/memories/memory-06.jpg',
    width: 675,
    height: 1200,
    aspect: 675 / 1200,
    seed: 19.4,
    focal: [0.5, 0.5],
  },
  {
    id: 'memory-07',
    index: '07',
    src: '/assets/memories/memory-07.jpg',
    width: 675,
    height: 1200,
    aspect: 675 / 1200,
    seed: 23.1,
    focal: [0.5, 0.52],
  },
  {
    id: 'memory-08',
    index: '08',
    src: '/assets/memories/memory-08.jpg',
    width: 673,
    height: 1200,
    aspect: 673 / 1200,
    seed: 27.6,
    focal: [0.5, 0.44],
  },
  {
    id: 'memory-09',
    index: '09',
    src: '/assets/memories/memory-09.jpg',
    width: 736,
    height: 1313,
    aspect: 736 / 1313,
    seed: 31.5,
    focal: [0.5, 0.55],
  },
  {
    id: 'memory-10',
    index: '10',
    src: '/assets/memories/memory-10.jpg',
    width: 736,
    height: 1099,
    aspect: 736 / 1099,
    seed: 35.9,
    focal: [0.5, 0.5],
  },
  {
    id: 'memory-11',
    index: '11',
    src: '/assets/memories/memory-11.jpg',
    width: 736,
    height: 1154,
    aspect: 736 / 1154,
    seed: 40.2,
    focal: [0.5, 0.5],
  },
  {
    id: 'memory-12',
    index: '12',
    src: '/assets/memories/memory-12.jpg',
    width: 736,
    height: 1104,
    aspect: 736 / 1104,
    // Trims faint vertical side pillarbars present in the original upload
    uvInset: [0.095, 0.025, 0.095, 0.025],
    seed: 44.7,
    focal: [0.5, 0.5],
  },
  {
    id: 'memory-13',
    index: '13',
    src: '/assets/memories/memory-13.jpg',
    width: 736,
    height: 1030,
    aspect: 736 / 1030,
    seed: 49.1,
    focal: [0.5, 0.48],
  },
  {
    id: 'memory-14',
    index: '14',
    src: '/assets/memories/memory-14.jpg',
    width: 736,
    height: 1308,
    aspect: 736 / 1308,
    seed: 53.6,
    focal: [0.5, 0.5],
  },
  {
    id: 'memory-15',
    index: '15',
    src: '/assets/memories/memory-15.jpg',
    width: 736,
    height: 1308,
    aspect: 736 / 1308,
    seed: 58.3,
    focal: [0.5, 0.52],
  },
];
