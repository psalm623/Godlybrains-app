import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BookCover } from '@/components/book-cover';
import { BrandBar, Logo } from '@/components/brand';
import { EventCard } from '@/components/event-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Brand } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { usePastDevotionals } from '@/lib/devotionals';
import { useEvents } from '@/lib/events';
import { useBooks } from '@/lib/library';
import { useMyStats } from '@/lib/progress';
import { useProgress } from '@/lib/reading-sync';
import { useAuth } from '@/providers/auth-provider';

export default function Home() {
  const theme = useTheme();
  const { session, profile } = useAuth();
  const devotionals = usePastDevotionals();
  const stats = useMyStats();
  const books = useBooks();
  const events = useEvents(true);
  const nextEvent = events.data?.find((e) => !e.cancelled);
  const { all: progress } = useProgress(session?.user.id);

  const firstName = profile?.full_name?.split(' ')[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const today = devotionals.today;
  const streak = stats.data?.stats?.current_streak ?? 0;
  const reading = (books.data ?? [])
    .filter((b) => progress[b.id] && progress[b.id].page < progress[b.id].totalPages)
    .sort((a, b) => progress[b.id].updatedAt.localeCompare(progress[a.id].updatedAt))[0];

  async function refresh() {
    await Promise.all([devotionals.refetch(), stats.refetch(), books.refetch(), events.refetch()]);
  }

  return (
    <ThemedView style={{ flex: 1 }}>
      <SafeAreaView edges={['top']} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={devotionals.isRefetching} onRefresh={refresh} />}>
          {/* Hero */}
          <View style={styles.hero}>
            <View style={{ flex: 1, gap: 4 }}>
              <ThemedText type="small" style={{ color: theme.primary, fontWeight: 700, letterSpacing: 1 }}>
                {greeting.toUpperCase()}
              </ThemedText>
              <ThemedText type="subtitle" style={styles.heroName}>
                {firstName ?? 'Friend'} 👋
              </ThemedText>
              <BrandBar style={{ width: 56, marginTop: 4 }} />
            </View>
            <Logo width={92} />
          </View>

          {/* Word for Today */}
          <Pressable
            disabled={!today}
            onPress={() => today && router.push({ pathname: '/devotional/[id]', params: { id: today.id } })}
            style={({ pressed }) => [styles.word, { transform: [{ scale: pressed ? 0.99 : 1 }] }]}>
            <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
              <View style={{ flex: 1, backgroundColor: Brand.magenta }} />
              <View style={{ flex: 1.6, backgroundColor: Brand.purple }} />
            </View>
            <View style={styles.wordInner}>
              <ThemedText type="smallBold" style={styles.wordEyebrow}>
                ✦ WORD FOR TODAY
              </ThemedText>
              {today ? (
                <>
                  <ThemedText style={styles.wordVerse} numberOfLines={5}>
                    “{today.scripture_text ?? today.title}”
                  </ThemedText>
                  <ThemedText type="smallBold" style={styles.wordRef}>
                    — {today.scripture_ref}
                  </ThemedText>
                  <View style={styles.wordFooter}>
                    <ThemedText type="small" style={{ color: '#fff', flex: 1 }} numberOfLines={1}>
                      {today.title}
                    </ThemedText>
                    <View style={styles.readPill}>
                      <ThemedText type="smallBold" style={{ color: Brand.purple, fontSize: 13 }}>
                        Read devotional →
                      </ThemedText>
                    </View>
                  </View>
                </>
              ) : (
                <ThemedText style={styles.wordVerse}>
                  {devotionals.isPending
                    ? 'Loading today’s word…'
                    : '“Thy word is a lamp unto my feet, and a light unto my path.”'}
                </ThemedText>
              )}
            </View>
          </Pressable>

          {/* At a glance */}
          <View style={styles.statsRow}>
            <Glance
              icon="🔥"
              value={`${streak}`}
              label={streak === 1 ? 'day streak' : 'day streak'}
              onPress={() => router.push('/progress')}
            />
            <Glance
              icon="🏅"
              value={`${stats.data?.badges.filter((b) => b.awarded_at).length ?? 0}`}
              label="badges earned"
              onPress={() => router.push('/progress')}
            />
            <Glance
              icon="📄"
              value={`${stats.data?.stats?.total_pages ?? 0}`}
              label="pages read"
              onPress={() => router.push('/progress')}
            />
          </View>

          {/* Next event */}
          {nextEvent && (
            <Section title="Next event">
              <EventCard event={nextEvent} />
            </Section>
          )}

          {/* Continue reading */}
          {reading && (
            <Section title="Continue reading">
              <Pressable
                onPress={() => router.push({ pathname: '/book/[id]', params: { id: reading.id } })}
                style={[styles.readingCard, { backgroundColor: theme.backgroundElement }]}>
                <BookCover book={reading} width={56} />
                <View style={{ flex: 1, gap: 4 }}>
                  <ThemedText type="smallBold" numberOfLines={1}>
                    {reading.title}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    Page {progress[reading.id].page} of {progress[reading.id].totalPages}
                  </ThemedText>
                  <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
                    <View
                      style={{
                        height: 6,
                        borderRadius: 3,
                        backgroundColor: theme.primary,
                        width: `${Math.round((progress[reading.id].page / progress[reading.id].totalPages) * 100)}%`,
                      }}
                    />
                  </View>
                </View>
                <ThemedText style={{ color: theme.primary, fontSize: 22 }}>›</ThemedText>
              </Pressable>
            </Section>
          )}

          {/* Explore */}
          <Section title="Explore">
            <View style={styles.grid}>
              <Tile icon="📚" title="Library" text="Books to read, even offline" onPress={() => router.push('/library')} tint={Brand.magenta} />
              <Tile icon="💬" title="Community" text="Discuss & pray together" onPress={() => router.push('/community')} tint={Brand.purple} />
              <Tile icon="📅" title="Events" text="Meetings & book reviews" onPress={() => router.push('/events')} tint={Brand.purple} />
              <Tile icon="🔥" title="Progress" text="Streaks & badges" onPress={() => router.push('/progress')} tint={Brand.magenta} />
              <Tile icon="🛒" title="Resource Centre" text="Godly Brains books to order" onPress={() => router.push('/resources')} tint={Brand.purple} />
              <Tile icon="☀️" title="Devotionals" text="Past daily readings" onPress={() => router.push('/devotionals')} tint={Brand.magenta} />
            </View>
          </Section>

          {/* About */}
          <Section title="About Godly Brains">
            <View style={[styles.about, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText style={[styles.tagline, { color: theme.secondary }]}>Molding lives, making global impact…</ThemedText>
              <ThemedText style={styles.aboutText}>
                The vision of the Godly Brains is to help young people discover their{' '}
                <ThemedText style={[styles.aboutText, { fontWeight: 800, color: theme.primary }]}>PURPOSE</ThemedText>, develop their{' '}
                <ThemedText style={[styles.aboutText, { fontWeight: 800, color: theme.primary }]}>LEADERSHIP</ThemedText> potentials, and be
                driven by biblical <ThemedText style={[styles.aboutText, { fontWeight: 800, color: theme.primary }]}>INTEGRITY</ThemedText>.
              </ThemedText>
              <ThemedText style={styles.aboutText}>
                The Godly Brains is not a church or denomination, but serves as a Christian growth and resource center, a
                charismatic teaching fellowship, and an international outreach center which provides regular training
                opportunity for people of all races, tribes and colors, thereby fulfilling the great commission mandate of
                our Lord.
              </ThemedText>
              <View style={{ gap: 12, marginTop: 4 }}>
                <Feature icon="📚" title="Read anywhere" text="Download books once and read offline, with your place saved." />
                <Feature icon="☀️" title="Daily devotional" text="A short reading, scripture and prayer every day." />
                <Feature icon="🤝" title="Grow together" text="Chapter boards, book discussions and shared reflections." />
                <Feature icon="🔥" title="Build a habit" text="Streaks and badges that reward steady, daily reading." />
              </View>
            </View>
          </Section>

          <View style={styles.footer}>
            <BrandBar style={{ width: 80 }} />
            <ThemedText type="small" themeColor="textSecondary">
              Godly Brains · {profile?.chapter_id ? 'Reading with your chapter' : 'Welcome'}
            </ThemedText>
          </View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <ThemedText type="smallBold" themeColor="textSecondary" style={{ letterSpacing: 1 }}>
        {title.toUpperCase()}
      </ThemedText>
      {children}
    </View>
  );
}

function Glance({ icon, value, label, onPress }: { icon: string; value: string; label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} style={[styles.glance, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText style={{ fontSize: 20 }}>{icon}</ThemedText>
      <ThemedText style={styles.glanceValue}>{value}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 12, lineHeight: 16 }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

function Tile({ icon, title, text, onPress, tint }: { icon: string; title: string; text: string; onPress: () => void; tint: string }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        { backgroundColor: theme.backgroundElement, borderTopColor: tint, opacity: pressed ? 0.85 : 1 },
      ]}>
      <ThemedText style={{ fontSize: 26 }}>{icon}</ThemedText>
      <ThemedText type="smallBold">{title}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 12, lineHeight: 16 }}>
        {text}
      </ThemedText>
    </Pressable>
  );
}

function Feature({ icon, title, text }: { icon: string; title: string; text: string }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
      <View style={[styles.featureIcon, { backgroundColor: theme.primarySoft }]}>
        <ThemedText style={{ fontSize: 18 }}>{icon}</ThemedText>
      </View>
      <View style={{ flex: 1 }}>
        <ThemedText type="smallBold">{title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {text}
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 22, paddingBottom: 120 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 },
  heroName: { fontSize: 30, lineHeight: 36, fontWeight: 800 },
  word: {
    borderRadius: 24,
    overflow: 'hidden',
    shadowColor: Brand.purple,
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  wordInner: { padding: 22, gap: 12 },
  wordEyebrow: { color: '#F7D6EF', letterSpacing: 1.5, fontSize: 12 },
  wordVerse: { color: '#fff', fontSize: 22, lineHeight: 33, fontFamily: 'serif', fontStyle: 'italic' },
  wordRef: { color: '#F7D6EF', letterSpacing: 0.5 },
  wordFooter: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  readPill: { backgroundColor: '#fff', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  statsRow: { flexDirection: 'row', gap: 10 },
  glance: { flex: 1, borderRadius: 18, padding: 14, gap: 2 },
  glanceValue: { fontSize: 22, lineHeight: 28, fontWeight: 800 },
  readingCard: { borderRadius: 18, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 14 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '48.5%', borderRadius: 18, padding: 16, gap: 4, borderTopWidth: 4 },
  about: { borderRadius: 20, padding: 18, gap: 10 },
  tagline: { fontFamily: 'serif', fontStyle: 'italic', fontSize: 18, lineHeight: 26 },
  aboutText: { fontSize: 15, lineHeight: 24 },
  featureIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  footer: { alignItems: 'center', gap: 10, marginTop: 8 },
});
