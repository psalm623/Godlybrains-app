import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useQuery } from '@tanstack/react-query';

import { uuid } from '@/lib/reading-sync';
import { supabase } from '@/lib/supabase';

export type AdminBook = {
  id: string;
  title: string;
  author: string;
  description: string | null;
  file_path: string;
  cover_path: string | null;
  visibility: 'all' | 'chapters';
  is_published: boolean;
  updated_at: string;
  chapter_ids: string[];
};

export type PickedFile = { uri: string; name: string; size: number | null; mimeType: string | null };

const MAX_PDF_MB = 50;
const MAX_COVER_MB = 5;

/** Admins see every book, including drafts (RLS lets admins read all rows). */
export function useAdminBooks() {
  return useQuery({
    queryKey: ['admin-books'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('books')
        .select('id, title, author, description, file_path, cover_path, visibility, is_published, updated_at, book_chapter_access(chapter_id)')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []).map((b) => ({
        ...b,
        chapter_ids: ((b as { book_chapter_access?: { chapter_id: string }[] }).book_chapter_access ?? []).map((a) => a.chapter_id),
      })) as AdminBook[];
    },
  });
}

export async function pickFile(kind: 'pdf' | 'image'): Promise<PickedFile | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: kind === 'pdf' ? 'application/pdf' : ['image/jpeg', 'image/png', 'image/webp'],
    copyToCacheDirectory: true,
  });
  if (res.canceled || !res.assets?.[0]) return null;
  const a = res.assets[0];
  const limit = kind === 'pdf' ? MAX_PDF_MB : MAX_COVER_MB;
  if (a.size && a.size > limit * 1024 * 1024) {
    throw new Error(`That file is too large (max ${limit} MB).`);
  }
  return { uri: a.uri, name: a.name, size: a.size ?? null, mimeType: a.mimeType ?? null };
}

/** Upload to storage under a fresh name, so replacing a file never serves a stale copy. */
async function upload(bucket: 'books' | 'covers', file: PickedFile, ext: string, contentType: string) {
  const path = `${uuid()}.${ext}`;
  const bytes = await new File(file.uri).arrayBuffer();
  const { error } = await supabase.storage.from(bucket).upload(path, bytes, { contentType, upsert: false });
  if (error) throw error;
  return path;
}

const imageExt = (f: PickedFile) =>
  f.mimeType === 'image/png' ? 'png' : f.mimeType === 'image/webp' ? 'webp' : 'jpg';

export type BookInput = {
  title: string;
  author: string;
  description: string;
  pdf: PickedFile | null; // required when creating
  cover: PickedFile | null;
  visibility: 'all' | 'chapters';
  chapterIds: string[];
  published: boolean;
};

/** Create or update a book: upload new files first, then write the row, then tidy old files. */
export async function saveBook(input: BookInput, existing?: AdminBook) {
  if (!existing && !input.pdf) throw new Error('Choose the PDF for this book.');

  const newPdf = input.pdf ? await upload('books', input.pdf, 'pdf', 'application/pdf') : null;
  const newCover = input.cover ? await upload('covers', input.cover, imageExt(input.cover), input.cover.mimeType ?? 'image/jpeg') : null;

  const row = {
    title: input.title.trim(),
    author: input.author.trim(),
    description: input.description.trim() || null,
    format: 'pdf' as const,
    visibility: input.visibility,
    is_published: input.published,
    ...(newPdf ? { file_path: newPdf, page_count: null } : {}),
    ...(newCover ? { cover_path: newCover } : {}),
  };

  let bookId = existing?.id;
  try {
    if (existing) {
      const { error } = await supabase.from('books').update(row).eq('id', existing.id);
      if (error) throw error;
    } else {
      const { data, error } = await supabase.from('books').insert(row).select('id').single();
      if (error) throw error;
      bookId = data.id;
    }
  } catch (e) {
    // Don't leave orphaned uploads behind if the row write failed.
    if (newPdf) await supabase.storage.from('books').remove([newPdf]);
    if (newCover) await supabase.storage.from('covers').remove([newCover]);
    throw e;
  }

  // Chapter access list (only used when visibility = 'chapters').
  await supabase.from('book_chapter_access').delete().eq('book_id', bookId!);
  if (input.visibility === 'chapters' && input.chapterIds.length) {
    const { error } = await supabase
      .from('book_chapter_access')
      .insert(input.chapterIds.map((chapter_id) => ({ book_id: bookId!, chapter_id })));
    if (error) throw error;
  }

  // Remove replaced files.
  if (existing && newPdf) await supabase.storage.from('books').remove([existing.file_path]);
  if (existing && newCover && existing.cover_path) await supabase.storage.from('covers').remove([existing.cover_path]);
  return bookId!;
}

export async function deleteBook(book: AdminBook) {
  const { error } = await supabase.from('books').delete().eq('id', book.id);
  if (error) throw error;
  await supabase.storage.from('books').remove([book.file_path]);
  if (book.cover_path) await supabase.storage.from('covers').remove([book.cover_path]);
}

export const formatSize = (bytes: number | null) =>
  bytes == null ? '' : bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
