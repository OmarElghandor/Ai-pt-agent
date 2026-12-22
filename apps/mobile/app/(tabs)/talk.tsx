import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { UpgradeButton } from '../../src/paywall/UpgradeButton';
import { usePaywallState } from '../../src/paywall/usePaywallState';
import { uiFont } from '../../src/ui/type';
import {
  readLastTalkMode,
  writeLastTalkMode,
  type TalkModeId,
} from '../../src/talk/prefs';

const MODES: Array<{
  id: TalkModeId;
  href:
    | '/talk/practice'
    | '/talk/chat'
    | '/talk/session'
    | '/talk/custom'
    | '/roleplay';
  titleKey: string;
  hintKey: string;
}> = [
  {
    id: 'practice',
    href: '/talk/practice',
    titleKey: 'talk.practice',
    hintKey: 'talk.practiceHint',
  },
  {
    id: 'free',
    href: '/talk/chat',
    titleKey: 'talk.freeChat',
    hintKey: 'talk.freeChatHint',
  },
  {
    id: 'session',
    href: '/talk/session',
    titleKey: 'talk.session',
    hintKey: 'talk.sessionHint',
  },
  {
    id: 'custom',
    href: '/talk/custom',
    titleKey: 'talk.custom',
    hintKey: 'talk.customHint',
  },
  {
    id: 'roleplay',
    href: '/roleplay',
    titleKey: 'talk.roleplay',
    hintKey: 'talk.roleplayHint',
  },
];

export default function TalkTab() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { showUpgradeButton } = usePaywallState();
  const [last, setLast] = useState<TalkModeId | null>(null);

  useFocusEffect(
    useCallback(() => {
      void readLastTalkMode().then(setLast);
    }, []),
  );

  return (
    <ScrollView
      contentContainerStyle={{
        paddingTop: insets.top + 12,
        paddingHorizontal: 16,
        paddingBottom: 24,
        backgroundColor: tokens.paper,
        gap: 20,
        flexGrow: 1,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <View style={{ flex: 1 }}>
          <Text style={[{ fontSize: 24, color: tokens.primary }, uiFont('bold')]}>
            {t('talk.title')}
          </Text>
          <Text style={[{ fontSize: 14, color: tokens.inkMuted }, uiFont()]}>
            {t('talk.subtitle')}
          </Text>
        </View>
        {showUpgradeButton ? <UpgradeButton /> : null}
      </View>
      <View style={{ gap: 12 }}>
        {MODES.map((mode) => {
          const selected = last === mode.id;
          return (
            <Pressable
              key={mode.id}
              onPress={() => {
                void writeLastTalkMode(mode.id);
                setLast(mode.id);
                router.push(mode.href);
              }}
              style={{
                minHeight: 112,
                borderRadius: 20,
                paddingHorizontal: 20,
                paddingVertical: 20,
                justifyContent: 'center',
                gap: 4,
                backgroundColor: selected ? tokens.primary : tokens.card,
                borderWidth: selected ? 2 : 0,
                borderColor: tokens.action,
                shadowColor: tokens.ink,
                shadowOpacity: 0.08,
                shadowRadius: 10,
                shadowOffset: { width: 0, height: 2 },
                elevation: 2,
              }}
            >
              <Text
                style={[
                  {
                    fontSize: 24,
                    color: selected ? tokens.paper : tokens.primary,
                  },
                  uiFont('bold'),
                ]}
              >
                {t(mode.titleKey)}
              </Text>
              <Text
                style={[
                  {
                    fontSize: 16,
                    color: selected ? tokens.primaryTint : tokens.inkMuted,
                  },
                  uiFont(),
                ]}
              >
                {t(mode.hintKey)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}
