import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

export const root = fileURLToPath(new URL('../', import.meta.url));
export function workshopBooks(defaultVolumes = [1, 2, 3, 4]) {
  const supported = [1, 2, 3, 4];
  const option = process.argv.find(arg => arg.startsWith('--books='));
  const volumes = option ? option.slice(8).split(',').map(Number) : defaultVolumes;
  if (volumes.some(volume => !supported.includes(volume))) throw new Error('Use --books=1,2,3,4 to select workshop books.');
  return [...new Set(volumes)].map(volume => ({volume, prefix: volume === 3 ? '' : `book${volume}/`}));
}

export const JP_WORKSHOP_BOOKS = ['beginner-1', 'beginner-2', 'intermediate-1', 'intermediate-2', 'advanced-1', 'advanced-2'];
export function jpWorkshopBooks() {
  const option = process.argv.find(arg => arg.startsWith('--books='));
  const books = option ? option.slice(8).split(',') : JP_WORKSHOP_BOOKS;
  if (books.some(book => !JP_WORKSHOP_BOOKS.includes(book))) throw new Error(`Use --books=${JP_WORKSHOP_BOOKS.join(',')} to select Japanese workshop books.`);
  return [...new Set(books)];
}

export function loadScript(relative, globalName) {
  const filename = path.join(root, relative);
  const context = vm.createContext({window: {}});
  vm.runInContext(readFileSync(filename, 'utf8'), context, {filename, timeout: 1000});
  return context.window[globalName];
}

export function occurrences(text, fragment) {
  const positions = [];
  if (!fragment) return positions;
  for (let start = text.indexOf(fragment); start >= 0; start = text.indexOf(fragment, start + fragment.length)) {
    positions.push(start);
  }
  return positions;
}
