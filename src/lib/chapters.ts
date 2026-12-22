import { useQuery } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase';

export type AdminChapter = {
  id: string;
  name: string;
  campus: string;
  city: string | null;
  is_active: boolean;
};

/** All chapters, including hidden ones (super admin view). */
export function useAdminChapters() {
  return useQuery({
    queryKey: ['admin-chapters'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('chapters')
        .select('id, name, campus, city, is_active')
        .order('campus');
      if (error) throw error;
      return data as AdminChapter[];
    },
  });
}

export async function saveChapter(
  input: { name: string; campus: string; city: string; is_active: boolean },
  id?: string,
) {
  const row = {
    name: input.name.trim(),
    campus: input.campus.trim(),
    city: input.city.trim() || null,
    is_active: input.is_active,
  };
  const { error } = id
    ? await supabase.from('chapters').update(row).eq('id', id)
    : await supabase.from('chapters').insert(row);
  if (error) {
    if (error.code === '23505') throw new Error('A chapter with that name already exists on this campus.');
    throw error;
  }
}
