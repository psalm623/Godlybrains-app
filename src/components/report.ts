import { Alert } from 'react-native';

const REASONS = ['Spam', 'Offensive or hurtful', 'Off-topic', 'False teaching or misleading'];

/** Ask the user why they're reporting, then call onReason. */
export function chooseReportReason(onReason: (reason: string) => void) {
  Alert.alert('Report', 'Why are you reporting this? Chapter leaders will review it.', [
    ...REASONS.map((r) => ({ text: r, onPress: () => onReason(r) })),
    { text: 'Cancel', style: 'cancel' as const },
  ]);
}
