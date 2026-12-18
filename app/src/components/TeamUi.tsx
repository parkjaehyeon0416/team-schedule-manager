/**
 * ★ v18.48 — 팀 화면 공통 조각 (디자인 TEAM_DETAIL·TEAM_NOTICE_*·TEAM_SETTLEMENT*·TEAM_ALBUM*·ATTENDANCE 공통 스타일)
 *   아바타(사진 또는 이름 첫 글자, 팔레트는 디자인 AVB/AVT), 역할 태그, 체크 상자, 안내 상자, 탭, 아래에서 올라오는 시트
 */
import React from 'react';
import { View, Text, Image, Pressable, Modal, StyleSheet, ViewStyle, KeyboardAvoidingView, Platform } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { SERVER_BASE_URL } from '../api/axiosInstance';
import { colors } from '../theme/designTokens';
import ModalBottomSafeArea, { MODAL_UNDER_SYSTEM_BARS } from './ModalBottomSafeArea';

export const AVB = ['#FFE3C2', '#D6ECFF', '#D9F6F1', '#ECE5FF', '#FFE0E0', '#E5ECF5'];
export const AVT = ['#B95E00', '#0A6CE0', '#0B8574', '#6B4FD8', '#C03A3E', '#5F7290'];

export const ROLE_COLORS: Record<string, [string, string]> = {
  '팀장': ['#FFF2E2', '#B95E00'],
  '부팀장': ['#E8F3FF', '#0A6CE0'],
  '팀원': ['#EEF2F7', '#5F7290'],
  '나간 팀원': ['#F3F4F6', '#8A96A8'],
  // ★ v18.78 — 역할은 아니지만 모양이 역할 태그와 같아서 함께 둠: 팀원 목록의 '차단함' 표시(TEAM_DETAIL_BLOCKED)
  '차단함': ['#FFECEC', '#E5484D'],
};

/** users.avatar_color의 DB 기본값 — 아무도 고르지 않은 값이라 '고른 색 없음'으로 봄 */
const DEFAULT_AVATAR_COLOR = '#1F3864';

/** 사람마다 같은 색 — 직접 고른 아바타 색이 있으면 그 색, 없으면 id로 팔레트 선택
 *  ★ v18.68 QA — 가입하면 누구나 DB 기본값(#1F3864)이 들어 있어서 팀원 아바타가 전부 같은 남색이었음
 *    → 기본값은 고른 색이 아닌 것으로 보고 디자인처럼 팀원마다 다른 파스텔(AVB/AVT)로 */
export function avatarColors(id: number, picked?: string | null): [string, string] {
  if (picked && picked.toUpperCase() === DEFAULT_AVATAR_COLOR) picked = null;
  const i = picked ? AVB.indexOf(picked.toUpperCase()) : -1;
  if (i >= 0) return [AVB[i], AVT[i]];
  if (picked) {
    // 팔레트 밖 색(예전 버전에서 고른 진한 색 등)은 밝기에 따라 글자를 흰색/남색으로
    const hex = picked.replace('#', '');
    const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.substr(i, 2), 16) || 0);
    return [picked, r * 0.299 + g * 0.587 + b * 0.114 < 150 ? '#FFFFFF' : colors.textPrimary];
  }
  return [AVB[id % AVB.length], AVT[id % AVT.length]];
}

/** ★ v18.68 — 사용자 id를 모를 때(옛 서버 응답 등) 이름으로 늘 같은 번호를 만들어 avatarColors에 넘김
 *  (팀 활동 아바타가 "이름 길이 + 줄 번호"로 색을 골라 같은 사람도 줄마다 색이 달랐던 문제의 대비책) */
export function stableNameId(name: string): number {
  let h = 0;
  for (let k = 0; k < name.length; k++) h = (h * 31 + name.charCodeAt(k)) % 1000003;
  return h;
}

export function Avatar({ id, name, color, image, size = 40 }: {
  id: number; name: string; color?: string | null; image?: string | null; size?: number;
}) {
  if (image) {
    return <Image source={{ uri: `${SERVER_BASE_URL}/storage/${image}` }} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  }
  const [bg, fg] = avatarColors(id, color);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: fg, fontSize: Math.round(size * 0.4), fontWeight: '700' }}>{(name || '?').charAt(0)}</Text>
    </View>
  );
}

export function RoleTag({ role, big = false }: { role: string; big?: boolean }) {
  const [bg, fg] = ROLE_COLORS[role] ?? ROLE_COLORS['팀원'];
  return (
    <View style={[styles.roleTag, big && styles.roleTagBig, { backgroundColor: bg }]}>
      <Text style={[styles.roleTagText, big && { fontSize: 12 }, { color: fg }]}>{role}</Text>
    </View>
  );
}

export function CheckBox({ checked, size = 24 }: { checked: boolean; size?: number }) {
  return checked ? (
    <View style={[styles.checkOn, { width: size, height: size }]}>
      <Icon name="check" size={size - 6} color="#FFFFFF" />
    </View>
  ) : (
    <View style={[styles.checkOff, { width: size, height: size }]} />
  );
}

export function InfoNote({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return (
    <View style={[styles.info, style]}>
      <Icon name="information-outline" size={16} color={colors.primaryDark} style={{ marginTop: 1 }} />
      <Text style={styles.infoText}>{children}</Text>
    </View>
  );
}

/** 회색 바탕 안의 탭(디자인 segItems) */
export function SegTabs({ items, active, onPick }: { items: string[]; active: number; onPick: (i: number) => void }) {
  return (
    <View style={styles.segRow} accessibilityRole="tablist">
      {items.map((label, i) => {
        const on = i === active;
        return (
          <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onPick(i)}
            style={[styles.segBtn, on && styles.segBtnOn]}>
            <Text style={[styles.segText, on && styles.segTextOn]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** 아래에서 올라오는 시트(디자인 공통: 반투명 배경 + 둥근 흰 판 + 손잡이)
 *  ★ v18.70 — 흰 판 아래 여백 = 30 + 기기 하단 바와 겹치는 높이(ModalBottomSafeArea) → 버튼이 바에 안 가려짐
 *  ★ v18.70 QA — 어두운 배경이 기기 상단·하단 바 뒤까지 덮게(MODAL_UNDER_SYSTEM_BARS).
 *    단 입력칸이 있는 시트(withInput — 팀 공지 쓰기)는 예전처럼 상단만: 안드로이드가 창을 키보드만큼 줄여 줘야 시트가 키보드 위로 올라옴 */
export function BottomSheet({ visible, onClose, children, label, withInput }: {
  visible: boolean; onClose: () => void; children: React.ReactNode; label?: string; withInput?: boolean;
}) {
  const barProps = withInput ? { statusBarTranslucent: true } : MODAL_UNDER_SYSTEM_BARS;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} {...barProps}>
      {/* ★ v18.73 — 입력칸 시트는 iOS에서 Modal 맨 바깥(화면 전체)에서 키보드만큼 올림. 예전엔 시트 안쪽에 두어서
          자기 위치를 시트 기준으로 재는 바람에 0만큼만 올라가 [올리기]가 키보드에 가렸음(아이폰 시뮬레이터 녹화에서 발견) */}
      <KeyboardAvoidingView style={styles.sheetWrap} behavior={withInput && Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.sheetBackdrop} onPress={onClose} accessibilityLabel="닫기" />
        <ModalBottomSafeArea style={styles.sheet} accessibilityViewIsModal accessibilityLabel={label}>
          <View style={styles.sheetHandle} />
          {children}
        </ModalBottomSafeArea>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export const won = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`;

const styles = StyleSheet.create({
  roleTag: { height: 22, paddingHorizontal: 7, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  roleTagBig: { height: 24, paddingHorizontal: 9, borderRadius: 7 },
  roleTagText: { fontSize: 11, fontWeight: '700' },
  checkOn: { borderRadius: 6, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  checkOff: { borderRadius: 6, borderWidth: 1.5, borderColor: '#C5D5E8', backgroundColor: '#FFFFFF' },
  info: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingVertical: 12, paddingHorizontal: 14, backgroundColor: '#E8F3FF', borderRadius: 12 },
  infoText: { flex: 1, fontSize: 13, color: colors.primaryDark, lineHeight: 19.5 },
  segRow: { flexDirection: 'row', gap: 4, padding: 4, backgroundColor: '#EEF5FD', borderRadius: 12 },
  segBtn: { flex: 1, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
  segBtnOn: { backgroundColor: '#FFFFFF', borderColor: '#CFE3FA' },
  segText: { fontSize: 14, fontWeight: '500', color: colors.textSecondary },
  segTextOn: { color: colors.primaryDark, fontWeight: '700' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheetBackdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(16,42,86,0.45)' },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 10, paddingHorizontal: 20, paddingBottom: 30, gap: 12 },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#D5DFEB', marginBottom: 4 },
});
