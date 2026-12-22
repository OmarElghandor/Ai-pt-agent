import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { uiFont } from '../ui/type';
import { manageSubscriptions } from './purchases';

export function BillingIssueBanner() {
  const { t } = useTranslation();
  return (
    <View style={styles.banner}>
      <Text style={[styles.text, uiFont('semibold')]}>
        {t('paywall.billingIssueBanner')}
      </Text>
      <Pressable
        onPress={() => void manageSubscriptions()}
        style={styles.btn}
      >
        <Text style={[styles.btnText, uiFont('bold')]}>
          {t('paywall.manage')}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: tokens.attentionBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.attention,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  text: {
    flex: 1,
    fontSize: 13,
    color: tokens.attention,
  },
  btn: {
    backgroundColor: tokens.attention,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  btnText: {
    fontSize: 12,
    color: tokens.paper,
  },
});
