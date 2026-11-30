import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { supabase } from '@/lib/supabase';

export type Board = {
  id: string;
  kind: 'general' | 'chapter' | 'book';
  name: string;
  description: string | null;
  book_id: string | null;
  thread_count: number;
  last_activity: string | null;
};

export type ThreadSummary = {
  id: string;
  title: string;
  author_name: string;
  pinned: boolean;
  locked: boolean;
  hidden: boolean;
  reply_count: number;
  last_post_at: string;
  created_at: string;
};

export type Thread = {
  id: string;
  board_id: string;
  title: string;
  pinned: boolean;
  locked: boolean;
  hidden_at: string | null;
};

export type Reaction = { emoji: string; count: number; mine: boolean };

export type Post = {
  id: string;
  author_id: string;
  author_name: string;
  author_role: 'member' | 'chapter_admin' | 'admin' | null;
  body: string;
  is_opening: boolean;
  hidden: boolean;
  edited: boolean;
  created_at: string;
  reactions: Reaction[];
  is_mine: boolean;
};

export const REACTIONS = ['🙏', '❤️', '🔥', '💡'] as const;

/** Friendly message for errors the forum can raise. */
export function forumError(e: unknown) {
  const err = e as { code?: string; message?: string };
  if (err?.code === 'P0429') return err.message!;
  if (err?.code === '42501') return 'This thread is locked or you no longer have access.';
  if (err?.code === '23514') return 'That post is too short or too long.';
  if (err?.message?.includes('Network request failed')) return "You're offline. Try again when connected.";
  return err?.message ?? 'Something went wrong.';
}

export function useBoards() {
  return useQuery({
    queryKey: ['boards'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_boards');
      if (error) throw error;
      return data as Board[];
    },
  });
}

export function useBoardForBook(bookId: string) {
  const boards = useBoards();
  return boards.data?.find((b) => b.book_id === bookId);
}

export function useThreads(boardId: string) {
  return useQuery({
    queryKey: ['threads', boardId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_threads', { p_board: boardId });
      if (error) throw error;
      return data as ThreadSummary[];
    },
  });
}

export function useThread(threadId: string) {
  return useQuery({
    queryKey: ['thread', threadId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('forum_threads')
        .select('id, board_id, title, pinned, locked, hidden_at')
        .eq('id', threadId)
        .maybeSingle();
      if (error) throw error;
      return data as Thread | null;
    },
  });
}

export function usePosts(threadId: string) {
  return useQuery({
    queryKey: ['posts', threadId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_posts', { p_thread: threadId });
      if (error) throw error;
      return data as Post[];
    },
  });
}

/** Live updates: refetch the thread when someone posts, edits, or reacts. */
export function useLiveThread(threadId: string, postIds: string[]) {
  const qc = useQueryClient();
  const idsKey = postIds.join(',');
  useEffect(() => {
    const ids = new Set(idsKey.split(','));
    const refresh = () => qc.invalidateQueries({ queryKey: ['posts', threadId] });
    const channel = supabase
      .channel(`thread:${threadId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'forum_posts', filter: `thread_id=eq.${threadId}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'post_reactions' }, (payload) => {
        const row = (payload.new ?? payload.old) as { post_id?: string };
        if (row?.post_id && ids.has(row.post_id)) refresh();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [threadId, idsKey, qc]);
}

export function useCreateThread() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ boardId, title, body }: { boardId: string; title: string; body: string }) => {
      const { data, error } = await supabase.rpc('create_thread', { p_board: boardId, p_title: title, p_body: body });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (_id, { boardId }) => {
      qc.invalidateQueries({ queryKey: ['threads', boardId] });
      qc.invalidateQueries({ queryKey: ['boards'] });
    },
  });
}

export function usePostActions(threadId: string, userId: string | undefined) {
  const qc = useQueryClient();
  const key = ['posts', threadId];
  const refresh = () => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ['thread', threadId] });
  };

  const reply = useMutation({
    mutationFn: async (body: string) => {
      const { error } = await supabase.from('forum_posts').insert({ thread_id: threadId, author_id: userId, body });
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  const edit = useMutation({
    mutationFn: async ({ post, body }: { post: Post; body: string }) => {
      const { error } = await supabase.from('forum_posts').update({ body }).eq('id', post.id);
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  const remove = useMutation({
    mutationFn: async (post: Post) => {
      const { error } = await supabase
        .from('forum_posts')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', post.id);
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  const react = useMutation({
    mutationFn: async ({ post, emoji }: { post: Post; emoji: string }) => {
      const mine = post.reactions.find((r) => r.emoji === emoji)?.mine;
      const { error } = mine
        ? await supabase.from('post_reactions').delete().match({ post_id: post.id, user_id: userId, emoji })
        : await supabase.from('post_reactions').insert({ post_id: post.id, user_id: userId, emoji });
      if (error) throw error;
    },
    // Optimistic toggle so taps feel instant.
    onMutate: ({ post, emoji }) =>
      qc.setQueryData<Post[]>(key, (old) =>
        old?.map((p) => {
          if (p.id !== post.id) return p;
          const existing = p.reactions.find((r) => r.emoji === emoji);
          const reactions = existing
            ? p.reactions
                .map((r) => (r.emoji === emoji ? { ...r, mine: !r.mine, count: r.count + (r.mine ? -1 : 1) } : r))
                .filter((r) => r.count > 0)
            : [...p.reactions, { emoji, count: 1, mine: true }];
          return { ...p, reactions };
        }),
      ),
    onSettled: refresh,
  });

  const report = useMutation({
    mutationFn: async ({ target, id, reason }: { target: 'post' | 'thread'; id: string; reason: string }) => {
      const { error } = await supabase
        .from('content_reports')
        .insert({ target_type: target, target_id: id, reporter_id: userId, reason });
      if (error && error.code !== '23505') throw error;
    },
  });

  const moderate = useMutation({
    mutationFn: async ({ target, id, action }: { target: 'post' | 'thread'; id: string; action: string }) => {
      const { error } = await supabase.rpc('moderate_forum', { p_target: target, p_id: id, p_action: action });
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  return { reply, edit, remove, react, report, moderate };
}

// ---- Moderator report queue -----------------------------------------

export type OpenReport = {
  target_type: 'post' | 'thread' | 'reflection';
  target_id: string;
  thread_id: string | null;
  devotional_id: string | null;
  excerpt: string;
  author_name: string;
  report_count: number;
  reasons: string;
  first_reported: string;
};

export function useOpenReports(enabled: boolean) {
  return useQuery({
    queryKey: ['open-reports'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_open_reports');
      if (error) throw error;
      return data as OpenReport[];
    },
  });
}

export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 604800) return `${Math.floor(s / 86400)}d`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
