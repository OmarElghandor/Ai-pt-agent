import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';
import { DEFAULT_COURSE_ID } from '@a-z-talkie/shared';

export default function App() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>A-Z Talkie</Text>
      <Text style={styles.sub}>Mobile shell · default course {DEFAULT_COURSE_ID}</Text>
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    marginBottom: 8,
  },
  sub: {
    fontSize: 14,
    opacity: 0.7,
    textAlign: 'center',
  },
});
