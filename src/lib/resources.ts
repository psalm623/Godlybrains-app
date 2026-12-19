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

export const resourceCoverUrl = (b: Pick<ResourceBook, 'cover_path'>) =>
  b.cover_path ? supabase.storage.from('covers').getPublicUrl(b.cover_path).data.publicUrl : null;

export type ResourceInput = Omit<ResourceBook, 'id' | 'cover_path'> & { cover: PickedFile | null };

export async function saveResourceBook(input: ResourceInput, existing?: ResourceBook) {
  let cover_path: string | undefined;
  if (input.cover) {
    const ext = input.cover.mimeType === 'image/png' ? 'png' : input.cover.mimeType === 'image/webp' ? 'webp' : 'jpg';
    cover_path = `resource-${uuid()}.${ext}`;
    const bytes = await new File(input.cover.uri).arrayBuffer();
    const { error } = await supabase.storage
      .from('covers')
      .upload(cover_path, bytes, { contentType: input.cover.mimeType ?? 'image/jpeg', upsert: false });
    if (error) throw error;
  }
  const row = {
    title: input.title.trim(),
    author: input.author?.trim() || null,
    description: input.description?.trim() || null,
    price: input.price?.trim() || null,
    order_url: input.order_url?.trim() || null,
    sort_order: input.sort_order,
    is_published: input.is_published,
    ...(cover_path ? { cover_path } : {}),
  };
  const { error } = existing
    ? await supabase.from('resource_books').update(row).eq('id', existing.id)
    : await supabase.from('resource_books').insert(row);
  if (error) {
    if (cover_path) await supabase.storage.from('covers').remove([cover_path]);
    throw error;
  }
  if (existing?.cover_path && cover_path) await supabase.storage.from('covers').remove([existing.cover_path]);
}

export async function deleteResourceBook(b: ResourceBook) {
  const { error } = await supabase.from('resource_books').delete().eq('id', b.id);
  if (error) throw error;
  if (b.cover_path) await supabase.storage.from('covers').remove([b.cover_path]);
}
