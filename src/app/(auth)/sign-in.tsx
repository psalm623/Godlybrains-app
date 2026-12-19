import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandBar, Logo } from '@/components/brand';
import { openPrivacyPolicy } from '@/lib/resources';
import { Button, Field } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { supabase } from '@/lib/supabase';

export default function SignIn() {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!email || !password || (mode === 'sign-up' && !fullName.trim())) {
      Alert.alert('Please fill in every field.');
      return;
    }
    setBusy(true);
    const { data, error } =
      mode === 'sign-in'
        ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
        : await supabase.auth.signUp({
            email: email.trim(),
            password,
            options: { data: { full_name: fullName.trim() } },
          });
    setBusy(false);
    if (error) Alert.alert(error.message);
    else if (mode === 'sign-up' && !data.session) Alert.alert('Check your email to confirm your account.');
    // On success the auth listener updates the session and the router redirects.
  }

  return (
    <ThemedView style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={[styles.container, { flexGrow: 1 }]}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets>
          <View style={styles.hero}>
            <Logo width={230} />
          </View>
          <ThemedText type="subtitle" style={styles.heading}>
            {mode === 'sign-in' ? 'Welcome back' : 'Join Godly Brains'}
          </ThemedText>
          <BrandBar style={{ width: 56, alignSelf: 'center' }} />
          <ThemedText themeColor="textSecondary" style={{ textAlign: 'center', marginTop: 6 }}>
            {mode === 'sign-in'
              ? 'Sign in to keep reading with your chapter.'
              : 'Read, reflect and grow with readers on your campus.'}
          </ThemedText>

          <View style={styles.form}>
            {mode === 'sign-up' && (
              <Field placeholder="Full name" value={fullName} onChangeText={setFullName} autoComplete="name" />
            )}
            <Field
              placeholder="Email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
            />
            <Field
              placeholder="Password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
            />
            <Button title={mode === 'sign-in' ? 'Sign in' : 'Create account'} onPress={submit} busy={busy} />
            <Button
              variant="ghost"
              title={mode === 'sign-in' ? 'New here? Create an account' : 'Have an account? Sign in'}
              onPress={() => setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')}
            />
            <Pressable onPress={openPrivacyPolicy} hitSlop={8} style={{ alignSelf: 'center', marginTop: 4 }}>
              <ThemedText type="small" themeColor="textSecondary" style={{ textDecorationLine: 'underline' }}>
                {mode === 'sign-up' ? 'By creating an account you agree to our Privacy Policy' : 'Privacy Policy'}
              </ThemedText>
            </Pressable>
          </View>
        </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { justifyContent: 'center', padding: 24, gap: 8 },
  hero: { alignItems: 'center', marginBottom: 20 },
  heading: { fontSize: 28, lineHeight: 34, fontWeight: 800, textAlign: 'center' },
  form: { gap: 12, marginTop: 24 },
});
