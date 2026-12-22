import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tokens } from '@a-z-talkie/shared';
import { Icon } from '../ui/Icon';
import { latinFont, uiFont } from '../ui/type';

export function TalkHeader({
  title,
  subtitle,
  subtitlePill,
  titleLtr,
  onBack,
  backLabel,
  right,
}: {
  title: string;
  subtitle?: string | null;
  subtitlePill?: boolean;
  titleLtr?: boolean;
  onBack: () => void;
  backLabel: string;
  right?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        paddingTop: insets.top + 4,
        paddingHorizontal: 12,
        paddingBottom: 8,
        borderBottomWidth: 1,
        borderBottomColor: tokens.divider,
        backgroundColor: tokens.paper,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
      }}
    >
      <Pressable
        onPress={onBack}
        accessibilityLabel={backLabel}
        style={{
          width: 40,
          height: 40,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="arrow_forward" size={24} color={tokens.ink} />
      </Pressable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          numberOfLines={1}
          style={[
            { fontSize: 16, color: tokens.ink },
            titleLtr ? latinFont : uiFont('semibold'),
          ]}
        >
          {title}
        </Text>
        {subtitle ? (
          subtitlePill ? (
            <View
              style={{
                alignSelf: 'flex-start',
                marginTop: 2,
                borderRadius: 12,
                backgroundColor: tokens.panel,
                paddingHorizontal: 10,
                paddingVertical: 2,
              }}
            >
              <Text
                numberOfLines={1}
                style={[
                  { fontSize: 11, color: tokens.ink },
                  uiFont('semibold'),
                ]}
              >
                {subtitle}
              </Text>
            </View>
          ) : (
            <Text
              numberOfLines={1}
              style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}
            >
              {subtitle}
            </Text>
          )
        ) : null}
      </View>
      {right}
    </View>
  );
}

export function TalkPageHeader({
  title,
  subtitle,
  onBack,
  backLabel,
}: {
  title: string;
  subtitle: string;
  onBack: () => void;
  backLabel: string;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        paddingTop: insets.top + 8,
        paddingHorizontal: 16,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
      }}
    >
      <Pressable
        onPress={onBack}
        accessibilityLabel={backLabel}
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          backgroundColor: tokens.card,
          alignItems: 'center',
          justifyContent: 'center',
          shadowColor: tokens.ink,
          shadowOpacity: 0.08,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 2 },
          elevation: 2,
        }}
      >
        <Icon name="arrow_forward" size={24} color={tokens.primary} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <Text style={[{ fontSize: 24, color: tokens.primary }, uiFont('bold')]}>
          {title}
        </Text>
        <Text style={[{ fontSize: 14, color: tokens.inkMuted }, uiFont()]}>
          {subtitle}
        </Text>
      </View>
    </View>
  );
}
