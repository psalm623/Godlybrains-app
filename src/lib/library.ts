import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { Directory, File, Paths } from 'expo-file-system';
import { useCallback, useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';

export type Book = {
  id: string;
  title: string;
  author: string;
  description: string | null;
  format: 'pdf' | 'epub';
  file_path: string;
  cover_path: string | null;
  page_count: number | null;
  updated_at: string;
};

const BOOK_COLUMNS = 'id, title, author, description, format, file_path, cover_path, page_count, updated_at';

export function useBooks() {
  return useQuery({
    queryKey: ['books'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('books')
        .select(BOOK_COLUMNS)
        .order('title');
      if (error) throw error;
      return data as Book[];
    },
  });
}

export function useBook(id: string) {
  const books = useBooks();
  return { ...books, data: books.data?.find((b) => b.id === id) };
}

export function coverUrl(book: Book) {
  if (!book.cover_path) return null;
  return supabase.storage.from('covers').getPublicUrl(book.cover_path).data.publicUrl;
}

// ---- Downloads ------------------------------------------------------
// Files live in the app's document directory (not cache) so the OS won't purge them.

// Created on first use, not at import: the web/server build also loads this module.
const booksDir = () => new Directory(Paths.document, 'books');
const DOWNLOADS_KEY = 'downloads:v1';

type DownloadRecord = { bookId: string; updatedAt: string; uri: string };

export function bookFile(book: Pick<Book, 'id' | 'format'>) {
  return new File(booksDir(), `${book.id}.${book.format}`);
}

async function readDownloads(): Promise<Record<string, DownloadRecord>> {
  const raw = await AsyncStorage.getItem(DOWNLOADS_KEY);
  return raw ? JSON.parse(raw) : {};
}

async function writeDownloads(map: Record<string, DownloadRecord>) {
  await AsyncStorage.setItem(DOWNLOADS_KEY, JSON.stringify(map));
}

export async function downloadBook(book: Book) {
  // Short-lived signed URL: the bucket is private and RLS decides who may sign.
  const { data, error } = await supabase.storage.from('books').createSignedUrl(book.file_path, 60 * 10);
  if (error || !data) throw error ?? new Error('Could not get download link');

  const dir = booksDir();
  if (!dir.exists) dir.create({ intermediates: true });
  const target = bookFile(book);
  if (target.exists) target.delete();
  const file = await File.downloadFileAsync(data.signedUrl, target);

  const map = await readDownloads();
  map[book.id] = { bookId: book.id, updatedAt: book.updated_at, uri: file.uri };
  await writeDownloads(map);
  emit();
  return file;
}

/** Delete every downloaded book (used when an account is deleted). */
export function removeAllDownloads() {
  const dir = booksDir();
  if (dir.exists) dir.delete();
  emit();
}

export async function removeDownload(book: Pick<Book, 'id' | 'format'>) {
  const f = bookFile(book);
  if (f.exists) f.delete();
  const map = await readDownloads();
  delete map[book.id];
  await writeDownloads(map);
  emit();
}

// Tiny pub/sub so every screen sees download changes immediately.
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function useDownloads() {
  const [downloads, setDownloads] = useState<Record<string, DownloadRecord>>({});
  const refresh = useCallback(() => {
    readDownloads().then((map) => {
      // Drop records whose file has gone missing.
      for (const id of Object.keys(map)) {
        if (!new File(map[id].uri).exists) delete map[id];
      }
      setDownloads(map);
    });
  }, []);
  useEffect(() => {
    refresh();
    listeners.add(refresh);
    return () => {
      listeners.delete(refresh);
    };
  }, [refresh]);
  return downloads;
}
