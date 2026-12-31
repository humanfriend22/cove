import { API_ADDRESS } from './address.ts';

// No SVG, since one that is opened by its address can run code
export const PICTURE_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif',
};
export const MAX_PICTURE_MB = 25;

export const FILES_ADDRESS = `${API_ADDRESS}/files`;
