/**
 * ★ v18.78 — 내정보 › 차단한 사용자 (Apple 1.2) — DESIGN-CANVAS 기준, BLOCKED_USERS.dc.html + BLOCKED_USERS_EMPTY.dc.html
 *   안내 상자 · "차단한 사용자 N명" · 흰 카드 목록(아바타 · 이름 · 팀 · 차단한 날 · [차단 해제]) · 빈 상태 · 토스트.
 *   [차단 해제]는 디자인대로 확인 창 없이 바로 풂(DELETE /blocks/{id}, 다시 차단하면 되돌릴 수 있음)
 *   → 성공하면 그 줄을 빼고 토스트 "{이름}님 차단을 해제했어요"(디자인 문구), 실패하면 다른 화면처럼 Alert에 서버 메시지.
 *   서버: GET /blocks(최근 차단 순, 탈퇴한 사람 제외) · DELETE /blocks/{userId} — api/moderationApi.ts
 *   차단은 팀 공지 · 팀 앨범 사진 보기의 ⋯ 메뉴, 팀 상세 팀원 메뉴에서(components/ModerationUi BlockConfirmDialog).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Alert, Image } from 'react-native';
import dayjs from 'dayjs';
import AppHeader from '../components/AppHeader';
import LoadFailed from '../components/LoadFailed';
import { Avatar, InfoNote } from '../components/TeamUi';
import { ModerationToast, useToast } from '../components/ModerationUi';
import { getBlockedUsers, unblockUser } from '../api/moderationApi';
import type { BlockedUser } from '../api/moderationApi';
import { colors, shadow } from '../theme/designTokens';
import { ICONS } from '../assets/icons';

// ★ v18.78 — 디자인 줄 아래 글자 "{팀 이름} · 2026.10.14 차단". 팀 이름(team_name)은 GET /blocks가 같이 있었던(있는) 팀 이름을 줌
type BlockedRow = BlockedUser;

const subLine = (u: BlockedRow) => {
  const day = u.blocked_at ? dayjs(u.blocked_at) : null;
  return [u.team_name, day?.isValid() ? `${day.format('YYYY.MM.DD')} 차단` : null].filter(Boolean).join(' · ');
};

export default function BlockedUsersScreen() {
  const [items, setItems] = useState<BlockedRow[] | null>(null); // null = 아직 못 불러옴(불러오는 중 · 실패)
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null); // 차단 해제 중인 사람
  // 다시 그려지기 전 연타로 해제 요청이 두 번 나가지 않게
  const inFlight = useRef(false);
  const { toast, showToast, hideToast } = useToast();

  const load = useCallback(() => {
    setFailed(false);
    getBlockedUsers()
      .then(list => setItems(list))
      .catch(() => setFailed(true));
  }, []);

  useEffect(load, [load]);

  const unblock = async (u: BlockedRow) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusyId(u.id);
    try {
      await unblockUser(u.id);
      // 디자인처럼 그 줄만 빼고(다시 불러오지 않음 — 서버는 이미 풀림) 토스트
      setItems(list => (list ?? []).filter(x => x.id !== u.id));
      showToast(`${u.name}님 차단을 해제했어요`);
    } catch (e: any) {
      const res = e?.response;
      Alert.alert(
        '차단 해제 실패',
        res?.data?.message || (res ? '다시 시도해주세요.' : '인터넷 연결을 확인하고 다시 시도해주세요.'),
      );
    } finally {
      inFlight.current = false;
      setBusyId(null);
    }
  };

  if (!items) {
    return (
      <View style={styles.screen}>
        <AppHeader leftType="back" title="차단한 사용자" />
        {failed
          ? <LoadFailed message="차단한 사용자 목록을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해주세요." onRetry={load} />
          : <View style={styles.center}><ActivityIndicator color={colors.primary} /></View>}
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <AppHeader leftType="back" title="차단한 사용자" />
      <ScrollView contentContainerStyle={styles.content}>
        <InfoNote>차단한 사람의 공지 · 사진 · 팀 활동은 나에게 보이지 않아요. 상대에게는 차단 사실이 알려지지 않아요.</InfoNote>

        {items.length > 0 ? (
          <>
            <Text style={styles.count}>차단한 사용자 {items.length}명</Text>
            <View style={styles.card}>
              {items.map((u, i) => {
                const busy = busyId === u.id;
                const sub = subLine(u);
                return (
                  <View key={u.id} style={[styles.row, i < items.length - 1 && styles.rowLine]}>
                    <Avatar id={u.id} name={u.name} color={u.avatar_color} image={u.avatar_image_path} size={44} />
                    <View style={styles.rowText}>
                      <Text style={styles.name} numberOfLines={1}>{u.name}</Text>
                      {!!sub && <Text style={styles.sub} numberOfLines={1}>{sub}</Text>}
                    </View>
                    <Pressable
                      onPress={() => unblock(u)}
                      disabled={busyId !== null}
                      style={({ pressed }) => [styles.unblockBtn, pressed && styles.unblockBtnPressed]}
                      accessibilityRole="button"
                      accessibilityLabel={`${u.name} 차단 해제`}
                      accessibilityState={{ disabled: busyId !== null, busy }}
                    >
                      {busy
                        ? <ActivityIndicator size="small" color={colors.primaryDark} />
                        : <Text style={styles.unblockText}>차단 해제</Text>}
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </>
        ) : (
          // BLOCKED_USERS_EMPTY
          <View style={styles.empty}>
            {/* 디자인 3D 그림(내정보 '차단한 사용자' 줄과 같은 그림) 80×80 */}
            <Image source={ICONS.blocked} style={styles.emptyArt} resizeMode="contain" accessibilityIgnoresInvertColors />
            <Text style={styles.emptyTitle}>차단한 사용자가 없어요</Text>
            <Text style={styles.emptyDesc}>공지 · 사진의 ⋯ 메뉴나 팀원 메뉴에서{'\n'}원하지 않는 사람을 차단할 수 있어요.</Text>
          </View>
        )}
      </ScrollView>

      <ModerationToast message={toast} onPress={hideToast} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  // 디자인 main: 위 4 · 좌우 16 · 아래 24 · 간격 12
  content: { paddingTop: 4, paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
  count: { fontSize: 13, color: colors.textSecondary },
  card: {
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderCard, borderRadius: 16, paddingHorizontal: 16,
    ...shadow.card,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: colors.borderHairline },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textSecondary },
  // [차단 해제] — 높이 36 · 좌우 14 · 모서리 10 · 테두리 #DDEAF7 · 글자 13 굵게 #3B4F70(로그인 연결 관리 [해제]와 같은 모양)
  unblockBtn: {
    height: 36, minWidth: 82, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center',
  },
  unblockBtnPressed: { backgroundColor: '#F3F8FE' },
  unblockText: { fontSize: 13, fontWeight: '700', color: '#3B4F70' },
  empty: { alignItems: 'center', gap: 10, paddingVertical: 64, paddingHorizontal: 20 },
  emptyArt: { width: 80, height: 80 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  emptyDesc: { fontSize: 14, lineHeight: 22, color: colors.textSecondary, textAlign: 'center' },
});
