import { StatusBar } from 'expo-status-bar';
import {
  ClerkLoaded,
  ClerkProvider,
  useAuth,
  useSSO,
  useSignIn,
  useSignUp,
  useUser,
} from '@clerk/clerk-expo';
import * as AuthSession from 'expo-auth-session';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

WebBrowser.maybeCompleteAuthSession();

export default function App() {
  const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;

  if (!publishableKey) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.card}>
          <Text style={styles.title}>Clerk setup needed</Text>
          <Text style={styles.message}>
            Add EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY to your environment, then restart the app.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const tokenCache = {
    async getToken(key: string) {
      return SecureStore.getItemAsync(key);
    },
    async saveToken(key: string, value: string) {
      return SecureStore.setItemAsync(key, value);
    },
  };

  return (
    <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache}>
      <ClerkLoaded>
        <AuthScreen />
      </ClerkLoaded>
    </ClerkProvider>
  );
}

function AuthScreen() {
  const { isLoaded: authLoaded, isSignedIn, signOut } = useAuth();
  const { user } = useUser();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [needsVerification, setNeedsVerification] = useState(false);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { signIn, setActive: setSignInActive, isLoaded: signInLoaded } = useSignIn();
  const { signUp, setActive: setSignUpActive, isLoaded: signUpLoaded } = useSignUp();
  const { startSSOFlow } = useSSO();

  const isSignup = mode === 'signup';

  const isValid = useMemo(() => {
    const hasEmail = email.trim().includes('@');
    const hasPassword = password.trim().length >= 6;

    if (isSignup) {
      return name.trim().length >= 2 && hasEmail && hasPassword;
    }

    return hasEmail && hasPassword;
  }, [email, isSignup, name, password]);

  const onSubmit = async () => {
    if (!isValid) {
      setMessage('Please fill all fields correctly.');
      return;
    }

    if (!signInLoaded || !signUpLoaded || submitting) {
      return;
    }

    setSubmitting(true);
    setMessage('');

    try {
      if (isSignup) {
        const result = await signUp.create({
          firstName: name.trim(),
          emailAddress: email.trim(),
          password,
        });

        if (result.status === 'complete' && result.createdSessionId) {
          await setSignUpActive({ session: result.createdSessionId });
          setNeedsVerification(false);
          setVerificationCode('');
          setMessage('Account created successfully ✅');
        } else {
          await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
          setNeedsVerification(true);
          setMessage('We sent a verification code to your email.');
        }

        return;
      }

      const result = await signIn.create({
        identifier: email.trim(),
        password,
      });

      if (result.status === 'complete' && result.createdSessionId) {
        await setSignInActive({ session: result.createdSessionId });
        setMessage('Logged in successfully ✅');
      } else {
        setMessage('Sign in needs extra steps. Please check your Clerk settings.');
      }
    } catch (error: unknown) {
      const fallback = isSignup ? 'Signup failed. Please try again.' : 'Login failed. Please try again.';

      if (typeof error === 'object' && error !== null && 'errors' in error) {
        const clerkError = error as { errors?: Array<{ longMessage?: string; message?: string }> };
        const firstError = clerkError.errors?.[0];
        setMessage(firstError?.longMessage ?? firstError?.message ?? fallback);
      } else {
        setMessage(fallback);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const onVerifyEmailCode = async () => {
    if (!verificationCode.trim() || submitting || !signUpLoaded) {
      return;
    }

    setSubmitting(true);
    setMessage('');

    try {
      const result = await signUp.attemptEmailAddressVerification({
        code: verificationCode.trim(),
      });

      if (result.status === 'complete' && result.createdSessionId) {
        await setSignUpActive({ session: result.createdSessionId });
        setNeedsVerification(false);
        setVerificationCode('');
        setMessage('Email verified and account ready ✅');
      } else {
        setMessage('Verification is not complete yet.');
      }
    } catch (error: unknown) {
      if (typeof error === 'object' && error !== null && 'errors' in error) {
        const clerkError = error as { errors?: Array<{ longMessage?: string; message?: string }> };
        const firstError = clerkError.errors?.[0];
        setMessage(firstError?.longMessage ?? firstError?.message ?? 'Invalid code. Please try again.');
      } else {
        setMessage('Invalid code. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const onSocialLogin = async (strategy: 'oauth_google' | 'oauth_apple') => {
    if (submitting) {
      return;
    }

    setSubmitting(true);
    setMessage('');

    try {
      const redirectUrl = AuthSession.makeRedirectUri({
        scheme: 'mobileapp',
        path: 'oauth-callback',
      });

      const { createdSessionId, setActive, signIn, signUp } = await startSSOFlow({
        strategy,
        redirectUrl,
      });

      if (createdSessionId && setActive) {
        await setActive({ session: createdSessionId });
        setMessage('Social login successful ✅');
      } else if (signIn || signUp) {
        setMessage('Social login needs additional verification in Clerk.');
      }
    } catch (error: unknown) {
      if (typeof error === 'object' && error !== null && 'errors' in error) {
        const clerkError = error as { errors?: Array<{ longMessage?: string; message?: string }> };
        const firstError = clerkError.errors?.[0];
        setMessage(firstError?.longMessage ?? firstError?.message ?? 'Social login failed.');
      } else {
        setMessage('Social login failed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!authLoaded) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" />
          <Text style={styles.message}>Loading authentication...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (isSignedIn) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.card}>
          <Text style={styles.title}>Welcome</Text>
          <Text style={styles.message}>{user?.primaryEmailAddress?.emailAddress ?? 'Signed in'}</Text>

          <Pressable
            onPress={() => {
              setMessage('');
              void signOut();
            }}
            style={styles.submitButton}
          >
            <Text style={styles.submitButtonText}>Logout</Text>
          </Pressable>
        </View>
        <StatusBar style="auto" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.title}>Clerk Auth</Text>

        <View style={styles.tabs}>
          <Pressable
            onPress={() => {
              setMode('login');
              setNeedsVerification(false);
              setVerificationCode('');
              setMessage('');
            }}
            style={[styles.tabButton, mode === 'login' && styles.tabButtonActive]}
          >
            <Text style={styles.tabButtonText}>Login</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              setMode('signup');
              setNeedsVerification(false);
              setVerificationCode('');
              setMessage('');
            }}
            style={[styles.tabButton, mode === 'signup' && styles.tabButtonActive]}
          >
            <Text style={styles.tabButtonText}>Signup</Text>
          </Pressable>
        </View>

        {isSignup ? (
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Full name"
            style={styles.input}
          />
        ) : null}

        <TextInput
          value={email}
          onChangeText={setEmail}
          placeholder="Email"
          autoCapitalize="none"
          keyboardType="email-address"
          style={styles.input}
        />

        <TextInput
          value={password}
          onChangeText={setPassword}
          placeholder="Password (min 6 chars)"
          secureTextEntry
          style={styles.input}
        />

        <Pressable
          onPress={() => {
            void onSubmit();
          }}
          style={[styles.submitButton, (!isValid || submitting) && styles.submitButtonDisabled]}
        >
          <Text style={styles.submitButtonText}>
            {submitting ? 'Please wait...' : isSignup ? 'Create Account' : 'Login'}
          </Text>
        </Pressable>

        <View style={styles.socialButtonsWrap}>
          <Pressable
            onPress={() => {
              void onSocialLogin('oauth_google');
            }}
            style={[styles.submitButton, submitting && styles.submitButtonDisabled]}
          >
            <Text style={styles.submitButtonText}>Continue with Google</Text>
          </Pressable>
        </View>

        {needsVerification ? (
          <>
            <TextInput
              value={verificationCode}
              onChangeText={setVerificationCode}
              placeholder="Email verification code"
              keyboardType="number-pad"
              style={styles.input}
            />

            <Pressable
              onPress={() => {
                void onVerifyEmailCode();
              }}
              style={[
                styles.submitButton,
                (!verificationCode.trim() || submitting) && styles.submitButtonDisabled,
              ]}
            >
              <Text style={styles.submitButtonText}>Verify Email</Text>
            </Pressable>
          </>
        ) : null}

        {message ? <Text style={styles.message}>{message}</Text> : null}
      </View>

      <StatusBar style="auto" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    gap: 12,
  },
  loadingWrap: {
    alignItems: 'center',
    gap: 12,
  },
  socialButtonsWrap: {
    gap: 8,
    marginTop: 4,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 4,
  },
  tabs: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 2,
  },
  tabButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#222',
    borderRadius: 10,
    paddingVertical: 10,
  },
  tabButtonActive: {
    backgroundColor: '#eee',
  },
  tabButtonText: {
    textAlign: 'center',
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderColor: '#999',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  submitButton: {
    marginTop: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#222',
    paddingVertical: 12,
  },
  submitButtonDisabled: {
    opacity: 0.5,
  },
  submitButtonText: {
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
  },
  message: {
    marginTop: 4,
    textAlign: 'center',
    fontSize: 14,
  },
});
