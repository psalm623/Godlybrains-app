import { AndroidAudioTypePresets, AudioSession, LiveKitRoom, useIsSpeaking, useLocalParticipant, useParticipants, useConnectionState } from '@livekit/react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ConnectionState, type Participant } from 'livekit-client';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Linking, PermissionsAndroid, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/brand';
import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Brand } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getRoomAccess, moderateParticipant, type RoomAccess } from '@/lib/audio-room';
import { useEvent } from '@/lib/events';

export default function AudioRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: event } = useEvent(id);
  const [access, setAccess] = useState<RoomAccess | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [audioReady, setAudioReady] = useState(false);

  useEffect(() => {
    let active = true;
    // Audio must be configured and the session started *before* connecting, or LiveKit
    // may not route remote audio. Prefer the loudspeaker: this is a group room, not a call.
    (async () => {
      try {
        await AudioSession.configureAudio({
          android: {
            preferredOutputList: ['bluetooth', 'headset', 'speaker', 'earpiece'],
            audioTypeOptions: AndroidAudioTypePresets.communication,
          },
          ios: { defaultOutput: 'speaker' },
        });
        await AudioSession.startAudioSession();
      } catch (e) {
        console.warn('Audio session setup failed', e);
      }
      if (active) setAudioReady(true);
    })();
    getRoomAccess(id)
      .then((a) => active && setAccess(a))
      .catch((e: Error) => active && setError(e.message));
    return () => {
      active = false;
      AudioSession.stopAudioSession();
    };
  }, [id]);

  return (
    <ThemedView style={{ flex: 1 }}>
      <Stack.Screen options={{ headerShown: false }} />
      <SafeAreaView style={{ flex: 1 }}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <ThemedText type="linkPrimary">‹ Leave</ThemedText>
          </Pressable>
        </View>
        <View style={styles.titleBlock}>
          <ThemedText type="smallBold" style={{ color: Brand.magenta, letterSpacing: 1.5 }}>
            🎙️ LIVE AUDIO ROOM
          </ThemedText>
          <ThemedText style={styles.title} numberOfLines={2}>
            {event?.title ?? 'Audio room'}
          </ThemedText>
        </View>

        {error ? (
          <View style={styles.center}>
            <ThemedText themeColor="textSecondary" style={{ textAlign: 'center' }}>
              {error}
            </ThemedText>
            <Button variant="outline" title="Back to event" onPress={() => router.back()} />
          </View>
        ) : !access || !audioReady ? (
          <View style={styles.center}>
            <ActivityIndicator />
            <ThemedText themeColor="textSecondary">Opening the room…</ThemedText>
          </View>
        ) : (
          <LiveKitRoom
            serverUrl={access.url}
            token={access.token}
            connect
            audio={false} // everyone joins muted
            video={false}
            onDisconnected={() => router.back()}
            onError={(e) => setError(e.message)}>
            <Room eventId={id} isHost={access.isHost} />
          </LiveKitRoom>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

const isHostP = (p: Participant) => {
  try {
    return !!JSON.parse(p.metadata || '{}').host;
  } catch {
    return false;
  }
};
const handUp = (p: Participant) => p.attributes?.hand === 'up';

function Room({ eventId, isHost }: { eventId: string; isHost: boolean }) {
  const theme = useTheme();
  const state = useConnectionState();
  const participants = useParticipants();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const myHand = handUp(localParticipant);
  const [onSpeaker, setOnSpeaker] = useState(true);

  async function toggleOutput() {
    const next = !onSpeaker;
    try {
      if (Platform.OS === 'ios') await AudioSession.selectAudioOutput(next ? 'force_speaker' : 'default');
      else await AudioSession.selectAudioOutput(next ? 'speaker' : 'earpiece');
      setOnSpeaker(next);
    } catch {
      Alert.alert('Couldn’t switch audio output');
    }
  }

  // Hosts first, then raised hands, then everyone else.
  const sorted = [...participants].sort(
    (a, b) => Number(isHostP(b)) - Number(isHostP(a)) || Number(handUp(b)) - Number(handUp(a)),
  );
  const hands = participants.filter(handUp).length;

  async function toggleMic() {
    // Android doesn't prompt on its own when WebRTC opens the mic; ask first.
    if (!isMicrophoneEnabled && Platform.OS === 'android') {
      const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, {
        title: 'Use your microphone?',
        message: 'Godly Brains needs the microphone so others in the room can hear you.',
        buttonPositive: 'Allow',
        buttonNegative: 'Not now',
      });
      if (result !== PermissionsAndroid.RESULTS.GRANTED) {
        Alert.alert('Microphone is off', 'You can still listen. To speak, allow the microphone in your phone settings.', [
          { text: 'OK', style: 'cancel' },
          { text: 'Open settings', onPress: () => Linking.openSettings() },
        ]);
        return;
      }
    }
    try {
      await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
      if (!isMicrophoneEnabled && myHand) await localParticipant.setAttributes({ hand: '' });
    } catch {
      Alert.alert('Microphone unavailable', 'Allow microphone access for Godly Brains in your phone settings.');
    }
  }

  function toggleHand() {
    localParticipant.setAttributes({ hand: myHand ? '' : 'up' }).catch(() => {});
  }

  function manage(p: Participant) {
    if (!isHost || p.identity === localParticipant.identity) return;
    Alert.alert(p.name || 'Participant', undefined, [
      {
        text: 'Mute',
        onPress: () => moderateParticipant(eventId, p.identity, 'mute').catch((e: Error) => Alert.alert(e.message)),
      },
      {
        text: 'Remove from room',
        style: 'destructive',
        onPress: () => moderateParticipant(eventId, p.identity, 'remove').catch((e: Error) => Alert.alert(e.message)),
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  if (state === ConnectionState.Connecting) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
        <ThemedText themeColor="textSecondary">Connecting…</ThemedText>
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <ThemedText type="small" themeColor="textSecondary" style={{ paddingHorizontal: 20 }}>
        {participants.length} {participants.length === 1 ? 'person' : 'people'} here
        {state === ConnectionState.Reconnecting ? ' · reconnecting…' : ''}
        {isHost && hands ? ` · ✋ ${hands} raised` : ''}
        {isHost ? ' · long-press someone to mute or remove' : ''}
      </ThemedText>

      <FlatList
        data={sorted}
        keyExtractor={(p) => p.identity}
        numColumns={3}
        contentContainerStyle={styles.grid}
        columnWrapperStyle={{ gap: 12 }}
        renderItem={({ item }) => (
          <Speaker
            participant={item}
            isMe={item.identity === localParticipant.identity}
            // Pass live state as props: participant objects mutate in place, so the tile
            // wouldn't otherwise re-render when a hand goes up or the mic toggles.
            hand={handUp(item)}
            muted={!item.isMicrophoneEnabled}
            onLongPress={() => manage(item)}
          />
        )}
      />

      <View style={[styles.controls, { backgroundColor: theme.backgroundElement }]}>
        <Pressable onPress={toggleHand} style={[styles.round, { backgroundColor: myHand ? Brand.purple : theme.background }]}>
          <ThemedText style={{ fontSize: 24 }}>✋</ThemedText>
        </Pressable>
        <Pressable onPress={toggleOutput} style={[styles.round, { backgroundColor: theme.background }]}>
          <ThemedText style={{ fontSize: 22 }}>{onSpeaker ? '🔊' : '📞'}</ThemedText>
        </Pressable>
        <Pressable
          onPress={toggleMic}
          style={[styles.mic, { backgroundColor: isMicrophoneEnabled ? Brand.magenta : theme.background, borderColor: Brand.magenta }]}>
          <ThemedText style={{ fontSize: 30 }}>{isMicrophoneEnabled ? '🎙️' : '🔇'}</ThemedText>
          <ThemedText type="smallBold" style={{ color: isMicrophoneEnabled ? Brand.purple : Brand.magenta, fontSize: 12 }}>
            {isMicrophoneEnabled ? 'Mute' : 'Unmute'}
          </ThemedText>
        </Pressable>
        <Pressable onPress={() => router.back()} style={[styles.round, { backgroundColor: theme.danger }]}>
          <ThemedText style={{ fontSize: 22, color: '#fff' }}>✕</ThemedText>
        </Pressable>
      </View>
    </View>
  );
}

function Speaker({
  participant,
  isMe,
  hand,
  muted,
  onLongPress,
}: {
  participant: Participant;
  isMe: boolean;
  hand: boolean;
  muted: boolean;
  onLongPress: () => void;
}) {
  const theme = useTheme();
  const speaking = useIsSpeaking(participant);
  return (
    <Pressable onLongPress={onLongPress} style={styles.speaker}>
      <View style={[styles.ring, { borderColor: speaking ? Brand.magenta : 'transparent' }]}>
        <Avatar name={participant.name} size={72} />
        {muted && (
          <View style={[styles.mutedBadge, { backgroundColor: theme.background }]}>
            <ThemedText style={{ fontSize: 12 }}>🔇</ThemedText>
          </View>
        )}
        {hand && (
          <View style={[styles.handBadge, { backgroundColor: theme.background }]}>
            <ThemedText style={{ fontSize: 14 }}>✋</ThemedText>
          </View>
        )}
      </View>
      <ThemedText type="smallBold" numberOfLines={1} style={{ textAlign: 'center' }}>
        {isMe ? 'You' : participant.name || 'Reader'}
      </ThemedText>
      {isHostP(participant) && (
        <ThemedText type="small" style={{ color: Brand.magenta, fontSize: 11, lineHeight: 14 }}>
          HOST
        </ThemedText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingVertical: 10 },
  titleBlock: { paddingHorizontal: 20, gap: 4, marginBottom: 10 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: 800 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  grid: { padding: 20, gap: 18 },
  speaker: { flex: 1 / 3, alignItems: 'center', gap: 6, maxWidth: '33%' },
  ring: { borderWidth: 3, borderRadius: 50, padding: 3 },
  mutedBadge: { position: 'absolute', right: 0, bottom: 0, borderRadius: 12, padding: 3 },
  handBadge: { position: 'absolute', left: 0, top: 0, borderRadius: 12, padding: 3 },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    margin: 16,
    borderRadius: 28,
    paddingVertical: 14,
  },
  round: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  mic: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
});
