import { useQuery } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { Linking } from 'react-native';

import { uuid } from '@/lib/reading-sync';
import { supabase } from '@/lib/supabase';
import type { PickedFile } from '@/lib/admin-books';
import { File } from 'expo-file-system';

export const PRIVACY_URL = 'https://psalm623.github.io/godly-brains/privacy/';

export function openPrivacyPolicy() {
  WebBrowser.openBrowserAsync(PRIVACY_URL).catch(() => Linking.openURL(PRIVACY_URL));
}

export const BOOKHUB_URL = 'https://godlybrainsministries.org.ng/bookhub';

export function openOrderLink(url?: string | null) {
  const target = url || BOOKHUB_URL;
  WebBrowser.openBrowserAsync(target).catch(() => Linking.openURL(target));
}

export type ResourceBook = {
  id: string;
  title: string;
  author: string | null;
  description: string | null;
  price: string | null;
  cover_path: string | null;
  order_url: string | null;
  sort_order: number;
  is_published: boolean;
};

export function useResourceBooks() {
  return useQuery({
    queryKey: ['resource-books'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('resource_books')
        .select('id, title, author, description, price, cover_path, order_url, sort_order, is_published')
        .order('sort_order')
        .order('title');
      if (error) throw error;
      return data as ResourceBook[];
    },
  });
}

/** cover_path holds either a file in the covers bucket or an external https:// image link. */
export const isCoverLink = (p: string | null | undefined): p is string => !!p && /^https:\/\//i.test(p);

export const resourceCoverUrl = (b: Pick<ResourceBook, 'cover_path'>) =>
  !b.cover_path ? null : isCoverLink(b.cover_path) ? b.cover_path : supabase.storage.from('covers').getPublicUrl(b.cover_path).data.publicUrl;

const removeStoredCover = async (p: string | null | undefined) => {
  if (p && !isCoverLink(p)) await supabase.storage.from('covers').remove([p]);
};

export type ResourceInput = Omit<ResourceBook, 'id' | 'cover_path'> & {
  cover: PickedFile | null;
  /** https:// image link; used when no file is picked. '' clears a previous link. */
  coverUrl?: string;
};

export async function saveResourceBook(input: ResourceInput, existing?: ResourceBook) {
  let cover_path: string | null | undefined;
  let uploaded: string | undefined;
  if (input.cover) {
    const ext = input.cover.mimeType === 'image/png' ? 'png' : input.cover.mimeType === 'image/webp' ? 'webp' : 'jpg';
    cover_path = `resource-${uuid()}.${ext}`;
    const bytes = await new File(input.cover.uri).arrayBuffer();
    const { error } = await supabase.storage
      .from('covers')
      .upload(cover_path, bytes, { contentType: input.cover.mimeType ?? 'image/jpeg', upsert: false });
    if (error) throw error;
    uploaded = cover_path;
  } else if (input.coverUrl !== undefined) {
    const link = input.coverUrl.trim();
    if (link) cover_path = link;
    else if (isCoverLink(existing?.cover_path)) cover_path = null;
  }
  const row = {
    title: input.title.trim(),
    author: input.author?.trim() || null,
    description: input.description?.trim() || null,
    price: input.price?.trim() || null,
    order_url: input.order_url?.trim() || null,
    sort_order: input.sort_order,
    is_published: input.is_published,
    ...(cover_path !== undefined ? { cover_path } : {}),
  };
  const { error } = existing
    ? await supabase.from('resource_books').update(row).eq('id', existing.id)
    : await supabase.from('resource_books').insert(row);
  if (error) {
    await removeStoredCover(uploaded);
    throw error;
  }
  if (cover_path !== undefined && existing?.cover_path !== cover_path) await removeStoredCover(existing?.cover_path);
}

export async function deleteResourceBook(b: ResourceBook) {
  const { error } = await supabase.from('resource_books').delete().eq('id', b.id);
  if (error) throw error;
  await removeStoredCover(b.cover_path);
}
