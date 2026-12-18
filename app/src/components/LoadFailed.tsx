/**
 * ★ v18.75 — 상세 화면을 불러오지 못했을 때(지워진 항목·권한 없음·인터넷 끊김) 보여 주는 안내.
 *   예전엔 `loading || !data`일 때 로딩 표시만 띄워서, 실패해도 끝없이 도는 것처럼 보였음.
 */
import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { colors, radius } from '../theme/designTokens';

type Props = {
  message: string;
  onRetry?: () => void;
};

export default function LoadFailed({ message, onRetry }: Props) {
  return (
    <View style={styles.box}>
      <Icon name="alert-circle-outline" size={36} color={colors.muted} />
      <Text style={styles.text}>{message}</Text>
      {onRetry && (
        <Pressable style={({ pressed }) => [styles.btn, pressed && { opacity: 0.8 }]} onPress={onRetry} accessibilityRole="button">
          <Text style={styles.btnText}>다시 시도</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 12 },
  text: { fontSize: 15, lineHeight: 22, color: colors.textSecondary, textAlign: 'center' },
  btn: { marginTop: 4, height: 44, paddingHorizontal: 22, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primary, justifyContent: 'center' },
  btnText: { fontSize: 15, fontWeight: '700', color: colors.primary },
});
