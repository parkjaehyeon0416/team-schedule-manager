/**
 * 팀 상세 화면 — DESIGN-CANVAS 기준, TEAM_DETAIL.dc.html (★ v18.48 재구성)
 * 메뉴 타일(팀 공지 · 정산표[팀장] · 현장 앨범 · 근태 현황[팀장·부팀장]) + 탭(팀 정보 / 팀원 / 팀 일정 / 활동).
 * 팀원을 누르면 연락하기 시트, 팀장은 거기서 부팀장 지정/해제. 팀 나가기는 오른쪽 위 ⋯ 메뉴.
 * ★ v18.68 — 팀장은 시트에서 "팀에서 내보내기"(TEAM_DETAIL_MEMBER_MENU / _KICK / _KICKED).
 * ★ v18.78 — 시트에 신고하기 · 차단하기 / 차단 해제(팀장·부팀장·팀원 모두, 나 자신은 제외), 목록에 '차단함' 표시
 *   (TEAM_DETAIL_MEMBER_MENU · _MEMBER_MENU_MEMBER · _REPORT_USER · _BLOCK · _BLOCKED). 신고 시트 · 차단 확인 창은 ModerationUi 공통.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Alert, ActivityIndicator, ScrollView, Image, Linking, Modal, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import LinearGradient from '../components/Gradient';
import Clipboard from '@react-native-clipboard/clipboard';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import AppHeader from '../components/AppHeader';
import { MODAL_UNDER_SYSTEM_BARS } from '../components/ModalBottomSafeArea'; // ★ v18.70 QA — 확인 창 어두운 배경이 기기 바 뒤까지
import { getMyTeams, getTeamMembers, leaveTeam, setSubLeader, getTeamActivities, kickTeamMember } from '../api/teamApi';
import type { TeamActivity } from '../api/teamApi';
import { getSchedules } from '../api/schedulesApi';
import { SERVER_BASE_URL } from '../api/axiosInstance';
import { useAuthStore } from '../store/authStore';
import type { Team, TeamMember, Schedule } from '../types/api';
import { colors, radius, spacing } from '../theme/designTokens';
import { ICONS } from '../assets/icons';
import { scheduleLocationLabel } from '../utils/scheduleLocation';
import { Avatar, RoleTag, SegTabs, BottomSheet, ROLE_COLORS, stableNameId } from '../components/TeamUi';
import { isPlanLocked } from '../utils/planLock';
import { formatPhoneInput } from '../utils/phone';
import { unblockUser } from '../api/moderationApi';
import { ReportSheet, BlockConfirmDialog, MENU_ICONS, MODAL_SWAP_DELAY } from '../components/ModerationUi';

dayjs.extend(relativeTime);

const roleOf = (m: TeamMember) => (m.role_id <= 2 ? '팀장' : m.is_sub_leader ? '부팀장' : '팀원');
// ★ v18.68 QA — 번호는 숫자만 저장돼 있어서(가입·번호 변경 모두) 디자인처럼 010-1234-5678로 보여줌
const phoneText = (p?: string | null) => (p ? formatPhoneInput(p) : '연락처 없음');

export default function TeamDetailScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const teamId: number = route.params?.teamId;
  const me = useAuthStore(s => s.user);

  const [tab, setTab] = useState(1);
  const [loading, setLoading] = useState(true);
  const [team, setTeam] = useState<Team | null>(null);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [activities, setActivities] = useState<TeamActivity[] | null>(null);
  const [pick, setPick] = useState<TeamMember | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  // ★ v18.71 — … 메뉴는 헤더 바로 아래(헤더 높이 = 56 + 위쪽 안전 영역). 예전 고정 54는 아이폰에서 다이내믹 아일랜드 높이만큼 위로 올라가 헤더를 덮었음
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState('');
  const [kick, setKick] = useState<TeamMember | null>(null); // 내보내기 확인 대상(닫히는 동안에도 이름 유지)
  const [kickOpen, setKickOpen] = useState(false);
  const [kicking, setKicking] = useState(false);
  // ★ v18.78 — 신고 · 차단 대상(내보내기처럼 닫히는 동안에도 이름이 남게 대상과 열림을 따로 둠)
  const [rep, setRep] = useState<TeamMember | null>(null);
  const [repOpen, setRepOpen] = useState(false);
  const [blk, setBlk] = useState<TeamMember | null>(null);
  const [blkOpen, setBlkOpen] = useState(false);
  const unblocking = useRef(false); // 차단 해제 연타 막기
  const { height: winH } = useWindowDimensions();
  const tabRef = useRef(1); // 지금 탭(비동기 완료 시점에 활동 탭을 보고 있는지) — openTab에서만 바뀜
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swapTimer = useRef<ReturnType<typeof setTimeout> | null>(null); // 시트를 닫고 다음 창(내보내기 · 신고 · 차단)을 띄울 때

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    if (swapTimer.current) clearTimeout(swapTimer.current);
  }, []);

  const showToast = (t: string) => {
    setToast(t);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2200);
  };

  const load = useCallback(async () => {
    try {
      const [teams, memberList] = await Promise.all([getMyTeams(), getTeamMembers(teamId)]);
      setTeam(teams.find(t => t.id === teamId) ?? null);
      setMembers(memberList);
      const now = new Date();
      const list = await getSchedules(now.getFullYear(), now.getMonth() + 1);
      setSchedules(list.filter(s => s.team_id === teamId).sort((a, b) => a.date.localeCompare(b.date)));
    } catch {
      setTeam(null);
    } finally {
      setLoading(false);
    }
  }, [teamId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  // ★ v18.78 — 활동 목록 요청 번호: 차단·해제로 다시 받을 때 그 전에 나간 요청이 늦게 와서
  //   (차단한 사람 활동이 들어 있는) 옛 목록으로 덮어쓰지 않게, 마지막 요청의 응답만 반영
  const actSeq = useRef(0);
  const fetchActivities = () => {
    const seq = ++actSeq.current;
    getTeamActivities(teamId, 20)
      .then(a => { if (seq === actSeq.current) setActivities(a); })
      .catch(() => { if (seq === actSeq.current) setActivities([]); });
  };

  const openTab = (i: number) => {
    setTab(i);
    tabRef.current = i;
    if (i === 3 && activities === null) fetchActivities();
  };

  const handleLeave = () => {
    setMenuOpen(false);
    if (!team) return;
    Alert.alert('팀 나가기', `정말 "${team.name}"에서 나가시겠습니까?`, [
      { text: '취소', style: 'cancel' },
      {
        text: '나가기',
        style: 'destructive',
        onPress: async () => {
          try {
            await leaveTeam(team.id);
            navigation.popTo('TeamList');
          } catch (e: any) {
            Alert.alert('실패', e?.response?.data?.message || '팀 나가기에 실패했습니다.');
          }
        },
      },
    ]);
  };

  const toggleSub = async () => {
    if (!pick || !team) return;
    const target = pick;
    const next = !target.is_sub_leader;
    setPick(null);
    try {
      await setSubLeader(team.id, target.id, next);
      setMembers(ms => ms.map(m => (m.id === target.id ? { ...m, is_sub_leader: next } : m)));
      showToast(`${target.name}님이 ${next ? '부팀장으로' : '팀원으로'} 바뀌었어요`);
    } catch (e: any) {
      if (!isPlanLocked(e)) Alert.alert('변경 실패', e?.response?.data?.message || '다시 시도해주세요.');
    }
  };

  // 시트(Modal)가 닫히는 도중 다른 Modal을 바로 띄우면 iOS에서 안 뜰 수 있어 닫힘 애니메이션 뒤에 띄움
  // (iOS 슬라이드 닫힘은 300~500ms라 여유 있게 500ms, Android는 Dialog 방식이라 320ms — MODAL_SWAP_DELAY)
  const openAfterSheet = (open: () => void) => {
    if (swapTimer.current) clearTimeout(swapTimer.current);
    swapTimer.current = setTimeout(open, MODAL_SWAP_DELAY);
  };

  // ★ v18.68 — 팀원 내보내기: 시트를 닫고 확인 대화상자를 띄움
  const askKick = () => {
    if (!pick) return;
    const target = pick;
    setPick(null);
    openAfterSheet(() => { setKick(target); setKickOpen(true); });
  };

  // ★ v18.78 — 팀원 신고(TEAM_DETAIL_REPORT_USER) · 차단 확인(TEAM_DETAIL_BLOCK): 시트를 닫고 띄움
  const askReport = () => {
    if (!pick) return;
    const target = pick;
    setPick(null);
    openAfterSheet(() => { setRep(target); setRepOpen(true); });
  };

  const askBlock = () => {
    if (!pick) return;
    const target = pick;
    setPick(null);
    openAfterSheet(() => { setBlk(target); setBlkOpen(true); });
  };

  const markBlocked = (userId: number, blocked: boolean) =>
    setMembers(ms => ms.map(m => (m.id === userId ? { ...m, is_blocked: blocked } : m)));

  // 차단하면 그 사람의 팀 활동이 안 보이고, 풀면 다시 보임(서버가 거름) → 불러 둔 활동 목록은 버리고 새로
  const reloadActivities = () => {
    actSeq.current++; // 이미 나간 요청의 응답은 버림
    setActivities(null);
    if (tabRef.current === 3) fetchActivities();
  };

  // ★ v18.78 — 차단 해제(TEAM_DETAIL_BLOCKED): 확인 창 없이 바로(디자인), 시트를 닫고 토스트
  const doUnblock = async () => {
    if (!pick || unblocking.current) return;
    const target = pick;
    setPick(null);
    unblocking.current = true;
    try {
      await unblockUser(target.id);
      markBlocked(target.id, false);
      showToast(`${target.name}님 차단을 해제했어요`); // ★ v18.78 디자인 문구(TEAM_DETAIL_BLOCKED)
      reloadActivities();
      load(); // 팀 공지 새 글 수 · 앨범 사진 수도 차단에 따라 달라짐
    } catch (e: any) {
      Alert.alert('차단 해제 실패', e?.response?.data?.message || (e?.response ? '다시 시도해주세요.' : '인터넷 연결을 확인하고 다시 시도해주세요.'));
    } finally {
      unblocking.current = false;
    }
  };

  const doKick = async () => {
    if (!kick || !kickOpen || !team || kicking) return;
    const target = kick;
    setKicking(true);
    try {
      const msg = await kickTeamMember(team.id, target.id);
      setKickOpen(false);
      setMembers(ms => ms.filter(m => m.id !== target.id));
      showToast(msg || `${target.name}님을 팀에서 내보냈어요`);
      load(); // 팀원 수 · 팀 일정 수 다시 맞춤
    } catch (e: any) {
      setKickOpen(false);
      // 403(권한 없음) · 404(팀 없음) · 422(이미 팀원이 아님 / 팀장) — 서버 메시지 그대로
      if (!isPlanLocked(e)) Alert.alert('내보내기 실패', e?.response?.data?.message || '다시 시도해주세요.');
      load(); // 이미 나간 팀원 등 화면과 서버가 어긋났을 수 있어 다시 불러옴
    } finally {
      setKicking(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.screen}>
        <AppHeader leftType="back" title="팀 상세" />
        <View style={styles.centerBox}><ActivityIndicator color={colors.primary} /></View>
      </View>
    );
  }

  if (!team) {
    return (
      <View style={styles.screen}>
        <AppHeader leftType="back" title="팀 상세" />
        <View style={styles.centerBox}><Text style={styles.emptyText}>팀 정보를 찾을 수 없습니다.</Text></View>
      </View>
    );
  }

  const isLeader = !!team.is_leader;
  const isSub = !!team.is_sub_leader;
  const myRole = isLeader ? '팀장' : isSub ? '부팀장' : '팀원';
  const [mrbg, mrfg] = ROLE_COLORS[myRole];
  const leaders = members.filter(m => m.role_id <= 2).map(m => m.name).join(', ');
  const subs = members.filter(m => m.role_id > 2 && m.is_sub_leader).map(m => m.name).join(', ');
  const coverUri = team.photo_path ? `${SERVER_BASE_URL}/storage/${team.photo_path}` : null;
  // 팀원 메뉴 시트의 줄 목록 최대 높이 = 화면 − 안전 영역 − (손잡이 · 이름 줄 · 닫기 버튼 · 여백 ≈ 200) − 위쪽 어두운 띠 40
  const sheetRowsMax = Math.max(220, winH - insets.top - insets.bottom - 240);

  const tiles = [
    { key: 'notice', icon: ICONS.megaphone, label: '팀 공지', sub: team.notice_unread ? `새 글 ${team.notice_unread}` : '공지 보기', show: true, go: () => navigation.navigate('TeamNoticeList', { teamId }) },
    { key: 'settle', icon: ICONS.income, label: '정산표', sub: '팀장 전용', show: isLeader, go: () => navigation.navigate('TeamSettlement', { teamId }) },
    { key: 'album', icon: ICONS.site, label: '현장 앨범', sub: `사진 ${team.photo_count ?? 0}장`, show: true, go: () => navigation.navigate('TeamAlbum', { teamId }) },
    { key: 'att', icon: ICONS.schedule, label: '근태 현황', sub: '팀장 · 부팀장', show: isLeader || isSub, go: () => navigation.navigate('Attendance', { teamId }) },
  ].filter(t => t.show);

  const activityText = (a: TeamActivity) =>
    a.type === 'join' ? `${a.actor_name}님이 팀에 참여했어요`
      : a.type === 'notice' ? `${a.actor_name}님이 팀 공지를 올렸어요`
        : a.type === 'photos' ? `${a.actor_name}님이 현장 사진 ${a.count ?? 1}장을 올렸어요`
          : `${a.actor_name}님이 일정을 추가했어요`;

  return (
    <View style={styles.screen}>
      <AppHeader
        leftType="back"
        title="팀 상세"
        rightContent={
          <Pressable onPress={() => setMenuOpen(v => !v)} style={styles.headerBtn} accessibilityLabel="더보기">
            <Icon name="dots-horizontal" size={22} color={colors.textPrimary} />
          </Pressable>
        }
      />
      {menuOpen && (
        <View style={[styles.menuBox, { top: insets.top + 54 }]}>
          <Pressable style={styles.menuItem} onPress={handleLeave}>
            <Text style={[styles.menuItemText, { color: colors.danger }]}>팀 나가기</Text>
          </Pressable>
        </View>
      )}
      <ScrollView contentContainerStyle={styles.content}>
        {coverUri ? (
          <Image source={{ uri: coverUri }} style={styles.cover} />
        ) : (
          <LinearGradient colors={['#E9F1FA', '#D7E5F4']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cover}>
            <Icon name="image-outline" size={22} color="#7F95B2" />
            <Text style={styles.coverText}>팀 대표 사진</Text>
          </LinearGradient>
        )}

        <View style={styles.headRow}>
          <View style={styles.headIcon}><Image source={ICONS.team} style={{ width: 38, height: 38 }} resizeMode="contain" /></View>
          <View style={styles.headTextBox}>
            <Text style={styles.headName}>{team.name}</Text>
            <Text style={styles.headSub}>팀원 {members.length}명 · 이번 달 일정 {schedules.length}건</Text>
          </View>
          <View style={[styles.myRoleTag, { backgroundColor: mrbg }]}>
            <Text style={[styles.myRoleText, { color: mrfg }]}>내 역할 · {myRole}</Text>
          </View>
        </View>

        <View style={styles.tileRow}>
          {tiles.map(t => (
            <Pressable key={t.key} style={styles.tile} onPress={t.go}>
              <Image source={t.icon} style={{ width: 36, height: 36 }} resizeMode="contain" />
              <Text style={styles.tileLabel}>{t.label}</Text>
              <Text style={styles.tileSub}>{t.sub}</Text>
            </Pressable>
          ))}
        </View>

        <SegTabs items={['팀 정보', `팀원 ${members.length}`, '팀 일정', '활동']} active={tab} onPick={openTab} />

        {tab === 0 && (
          <View style={[styles.card, { paddingVertical: 6 }]}>
            {[
              ['팀명', team.name],
              ['팀 설명', team.description || '-'],
              ['주요 공정', team.specialty ? team.specialty.split(',').map(s => s.trim()).filter(Boolean).join(' · ') : '-'],
              ['팀장', leaders || '-'],
              ['부팀장', subs || '-'],
              ['생성일', team.created_at ? dayjs(team.created_at).format('YYYY년 M월 D일') : '-'],
            ].map(([label, value], i, arr) => (
              <View key={label} style={[styles.infoRow, i !== arr.length - 1 && styles.rowDivider]}>
                <Text style={styles.infoLabel}>{label}</Text>
                <Text style={styles.infoValue}>{value}</Text>
              </View>
            ))}
          </View>
        )}

        {tab === 1 && (
          <View style={{ gap: 8 }}>
            <Text style={styles.hint}>{isLeader ? '팀원을 누르면 연락하기 · 부팀장 지정을 할 수 있어요' : '팀원을 누르면 연락처를 볼 수 있어요'}</Text>
            <View style={styles.card}>
              {members.map((m, i) => {
                const mine = m.id === me?.id;
                return (
                  <Pressable key={m.id} disabled={mine} onPress={() => setPick(m)}
                    style={[styles.memberRow, i !== members.length - 1 && styles.rowDivider]}>
                    <Avatar id={m.id} name={m.name} color={m.avatar_color} image={m.avatar_image_path} />
                    <View style={styles.rowTextBox}>
                      <Text style={styles.memberName}>{m.name} <Text style={styles.meTag}>{mine ? '(나)' : ''}</Text></Text>
                      <Text style={styles.memberSub}>{phoneText(m.phone)}</Text>
                    </View>
                    {/* ★ v18.78 — 내가 차단한 팀원(TEAM_DETAIL_BLOCKED). 차단해도 목록에서 빠지지 않음(배정 · 정산에 필요) */}
                    {!mine && !!m.is_blocked && <RoleTag role="차단함" />}
                    <RoleTag role={roleOf(m)} />
                    <Icon name="dots-horizontal" size={18} color={colors.muted} />
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {tab === 2 && (
          schedules.length === 0 ? (
            <View style={styles.emptyCard}><Text style={styles.emptyText}>이번 달 팀 일정이 없습니다.</Text></View>
          ) : (
            <View style={[styles.card, { paddingVertical: 2 }]}>
              {schedules.map((s, i) => (
                <Pressable key={s.id} style={[styles.scheduleRow, i !== schedules.length - 1 && styles.rowDivider]}
                  onPress={() => navigation.navigate('ScheduleDetail', { id: s.id })}>
                  <View style={styles.scheduleIcon}><Icon name="calendar-month-outline" size={17} color={colors.accentDark} /></View>
                  <View style={styles.rowTextBox}>
                    <Text style={styles.memberName} numberOfLines={1}>{s.title || scheduleLocationLabel(s) || s.work_type_relation?.name || '일정'}</Text>
                    <Text style={styles.memberSub}>
                      {dayjs(s.date).format('M월 D일')}{s.start_time && s.end_time ? ` · ${s.start_time.slice(0, 5)} - ${s.end_time.slice(0, 5)}` : ''}
                    </Text>
                  </View>
                  <Icon name="chevron-right" size={16} color={colors.muted} />
                </Pressable>
              ))}
            </View>
          )
        )}

        {tab === 3 && (
          activities === null ? (
            <View style={styles.emptyCard}><ActivityIndicator color={colors.primary} /></View>
          ) : activities.length === 0 ? (
            <View style={styles.emptyCard}><Text style={styles.emptyText}>아직 활동 내역이 없습니다.</Text></View>
          ) : (
            <View style={[styles.card, { paddingVertical: 2 }]}>
              {activities.map((a, i) => (
                <View key={`${a.type}-${a.created_at}-${i}`} style={[styles.scheduleRow, i !== activities.length - 1 && styles.rowDivider]}>
                  {/* ★ v18.68 — 사용자 id로 색을 골라 같은 사람은 늘 같은 색(팀원 탭과 동일). 예전엔 이름 길이+줄 번호라 줄마다 달랐음 */}
                  <Avatar id={a.actor_id ?? stableNameId(a.actor_name)} name={a.actor_name} color={a.actor_color} image={a.actor_avatar} size={32} />
                  <View style={styles.rowTextBox}>
                    <Text style={styles.memberName}>{activityText(a)}</Text>
                    <Text style={styles.memberSub}>{dayjs(a.created_at).locale('ko').fromNow()}</Text>
                  </View>
                </View>
              ))}
            </View>
          )
        )}

        <View style={styles.footerRow}>
          {isLeader && (
            <Pressable style={styles.secondaryBtn} onPress={() => navigation.navigate('TeamCreate', { team })}>
              <Text style={styles.secondaryBtnText}>팀 정보 수정</Text>
            </Pressable>
          )}
          <Pressable style={{ flex: 1 }} onPress={() => navigation.navigate('TeamInvite', { teamId: team.id })}>
            <LinearGradient colors={[colors.primaryLight, colors.primaryDark]} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={styles.primaryBtn}>
              <Icon name="account-plus-outline" size={18} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>팀원 초대</Text>
            </LinearGradient>
          </Pressable>
        </View>
      </ScrollView>

      {!!toast && (
        <View style={styles.toast} accessibilityLiveRegion="polite">
          <Icon name="check" size={16} color="#FFFFFF" />
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}

      <BottomSheet visible={!!pick} onClose={() => setPick(null)} label="팀원 메뉴">
        {pick && (
          <>
            <View style={styles.sheetHead}>
              <Avatar id={pick.id} name={pick.name} color={pick.avatar_color} image={pick.avatar_image_path} size={48} />
              <View style={{ gap: 2 }}>
                <Text style={styles.sheetName}>{pick.name}</Text>
                <Text style={styles.memberSub}>{roleOf(pick)} · {phoneText(pick.phone)}</Text>
              </View>
            </View>
            {/* ★ v18.78 — 신고 · 차단 줄이 더해져 팀장 보기는 6줄 → 작은 화면 · 큰 글씨에서 시트가 화면 위로 넘치지 않게
                줄 목록만 스크롤(넉넉한 화면에서는 내용 높이 그대로라 스크롤 없음) */}
            <ScrollView style={{ maxHeight: sheetRowsMax }} bounces={false}>
              {/* ★ v18.68 QA — 디자인처럼 전화하기 · 카카오톡 ID 복사 줄은 늘 보임(예전엔 정보가 없으면 줄째 숨겨
                  카카오톡 ID를 등록 안 한 팀원은 메뉴가 빠져 보였음). 없으면 눌리지 않고 '등록된 …가 없어요'.
                  전화하기 아이콘이 종 그림인 건 디자인 에셋 그대로(TEAM_DETAIL_MEMBER_MENU의 이미지 = icons/bell.png) */}
              <Pressable style={[styles.sheetRow, styles.rowDivider]} disabled={!pick.phone}
                accessibilityRole="button" accessibilityState={{ disabled: !pick.phone }}
                onPress={() => { setPick(null); Linking.openURL(`tel:${pick.phone}`); }}>
                <View style={styles.sheetIcon}><Image source={ICONS.bell} style={{ width: 28, height: 28 }} resizeMode="contain" /></View>
                <View style={styles.sheetTextBox}>
                  <Text style={[styles.memberName, !pick.phone && styles.rowOffText]}>전화하기</Text>
                  {!pick.phone && <Text style={styles.memberSub}>등록된 번호가 없어요</Text>}
                </View>
                {!!pick.phone && <Icon name="chevron-right" size={16} color={colors.muted} />}
              </Pressable>
              <Pressable style={[styles.sheetRow, styles.rowDivider]} disabled={!pick.kakao_talk_id}
                accessibilityRole="button" accessibilityState={{ disabled: !pick.kakao_talk_id }}
                onPress={() => { Clipboard.setString(pick.kakao_talk_id!); setPick(null); showToast('카카오톡 ID를 복사했어요'); }}>
                <View style={styles.sheetIcon}><Image source={ICONS.megaphone} style={{ width: 28, height: 28 }} resizeMode="contain" /></View>
                <View style={styles.sheetTextBox}>
                  <Text style={[styles.memberName, !pick.kakao_talk_id && styles.rowOffText]}>카카오톡 ID 복사</Text>
                  {!pick.kakao_talk_id && <Text style={styles.memberSub}>등록된 카카오톡 ID가 없어요</Text>}
                </View>
              </Pressable>
              {isLeader && pick.role_id > 2 && (
                <Pressable style={styles.sheetRow} onPress={toggleSub}>
                  <View style={[styles.sheetIcon, { backgroundColor: '#E8F3FF' }]}><Image source={ICONS.profile} style={{ width: 28, height: 28 }} resizeMode="contain" /></View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.subLabel}>{pick.is_sub_leader ? '부팀장 해제' : '부팀장으로 지정'}</Text>
                    {/* 디자인 문구('팀 공지 쓰기 · 근태 현황 보기 권한이 생겨요')에 '팀 일정 배정'을 더한 건 일부러 —
                        부팀장은 실제로 팀 일정·현장 등록과 팀원 배정도 할 수 있어서(서버 User::canAssignIn) 빼면 권한을 덜 알려 줌 */}
                    <Text style={styles.memberSub}>
                      {pick.is_sub_leader ? '팀원으로 바뀌고 일정 배정 · 근태 현황 권한이 없어져요' : '팀 일정 배정 · 팀 공지 쓰기 · 근태 현황 보기 권한이 생겨요'}
                    </Text>
                  </View>
                </Pressable>
              )}
              {isLeader && pick.role_id > 2 && pick.id !== me?.id && (
                <Pressable style={[styles.sheetRow, styles.topLine]} onPress={askKick} accessibilityRole="button">
                  <View style={[styles.sheetIcon, styles.dangerIcon]}>
                    <Icon name="logout" size={20} color={colors.danger} />
                  </View>
                  <View style={styles.sheetTextBox}>
                    <Text style={styles.dangerLabel}>팀에서 내보내기</Text>
                    <Text style={styles.memberSub}>팀 일정 · 공지 · 앨범을 더 이상 볼 수 없게 돼요</Text>
                  </View>
                </Pressable>
              )}
              {/* ★ v18.78 — 신고하기 · 차단하기 / 차단 해제: 역할과 상관없이 다른 사람에게만(나 자신은 시트가 안 열리지만 한 번 더 막음).
                  윗줄 선은 바로 위가 부팀장 · 내보내기 줄(아래 선 없음)일 때만 — 카카오톡 줄 바로 아래면 그 줄의 아래 선과 겹쳐 두 줄로 보임 */}
              {pick.id !== me?.id && (
                <>
                  <Pressable style={[styles.sheetRow, isLeader && pick.role_id > 2 && styles.topLine]} onPress={askReport}
                    accessibilityRole="button" accessibilityLabel={`${pick.name}님 신고하기`}>
                    <View style={[styles.sheetIcon, styles.reportIcon]}>
                      <Icon name={MENU_ICONS.report} size={20} color="#B95E00" />
                    </View>
                    <View style={styles.sheetTextBox}>
                      <Text style={styles.strongLabel}>신고하기</Text>
                      <Text style={styles.memberSub}>운영자에게 알려요 · 상대에게는 알려지지 않아요</Text>
                    </View>
                  </Pressable>
                  {pick.is_blocked ? (
                    <Pressable style={[styles.sheetRow, styles.topLine]} onPress={doUnblock}
                      accessibilityRole="button" accessibilityLabel={`${pick.name}님 차단 해제`}>
                      <View style={[styles.sheetIcon, styles.unblockIcon]}>
                        <Icon name={MENU_ICONS.block} size={20} color={colors.textSecondary} />
                      </View>
                      <View style={styles.sheetTextBox}>
                        <Text style={styles.strongLabel}>차단 해제</Text>
                        <Text style={styles.memberSub}>다시 이 사람의 공지 · 사진 · 활동이 보여요</Text>
                      </View>
                    </Pressable>
                  ) : (
                    <Pressable style={[styles.sheetRow, styles.topLine]} onPress={askBlock}
                      accessibilityRole="button" accessibilityLabel={`${pick.name}님 차단하기`}>
                      <View style={[styles.sheetIcon, styles.dangerIcon]}>
                        <Icon name={MENU_ICONS.block} size={20} color={colors.danger} />
                      </View>
                      <View style={styles.sheetTextBox}>
                        <Text style={styles.dangerLabel}>차단하기</Text>
                        <Text style={styles.memberSub}>이 사람의 공지 · 사진 · 활동이 안 보여요</Text>
                      </View>
                    </Pressable>
                  )}
                </>
              )}
            </ScrollView>
            <Pressable style={styles.closeBtn} onPress={() => setPick(null)}>
              <Text style={styles.closeBtnText}>닫기</Text>
            </Pressable>
          </>
        )}
      </BottomSheet>

      {/* ── 팀원 내보내기 확인 (TEAM_DETAIL_KICK) ── */}
      <Modal transparent {...MODAL_UNDER_SYSTEM_BARS} visible={kickOpen} animationType="fade" onRequestClose={() => { if (!kicking) setKickOpen(false); }}>
        <View style={styles.dim}>
          <View style={styles.dialog} accessibilityRole="alert" accessibilityLabel="팀원 내보내기 확인">
            <View style={styles.dialogIcon}><Icon name="logout" size={26} color={colors.danger} /></View>
            <Text style={styles.dialogTitle}>{kick?.name}님을 팀에서 내보낼까요?</Text>
            <Text style={styles.dialogDesc}>내보내면 팀 일정 · 공지 · 앨범을 더 이상 볼 수 없어요.{'\n'}지금까지 함께한 일정과 정산 기록은 남아요.</Text>
            <Text style={styles.dialogNote}>다시 함께하려면 초대 링크를 새로 보내야 해요.</Text>
            <View style={styles.dialogBtns}>
              <Pressable onPress={() => setKickOpen(false)} disabled={kicking} style={[styles.dialogBtn, styles.dialogCancel]} accessibilityRole="button">
                <Text style={[styles.dialogBtnText, styles.dialogCancelText]}>취소</Text>
              </Pressable>
              <Pressable onPress={doKick} disabled={kicking} style={[styles.dialogBtn, styles.dialogDanger]} accessibilityRole="button"
                accessibilityLabel="내보내기" accessibilityState={{ disabled: kicking, busy: kicking }}>
                {kicking ? <ActivityIndicator color="#FFFFFF" /> : <Text style={[styles.dialogBtnText, styles.dialogDangerText]}>내보내기</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── ★ v18.78 팀원 신고 (TEAM_DETAIL_REPORT_USER) — 신고 대상 줄 "사용자 · 이름", 팀원 신고는 team_id 필수 ── */}
      <ReportSheet
        visible={repOpen}
        targetType="user"
        targetId={rep?.id ?? 0}
        teamId={team.id}
        name={rep?.name ?? ''}
        onClose={() => setRepOpen(false)}
        onDone={r => {
          setRepOpen(false);
          if (r.blocked && rep) { markBlocked(rep.id, true); reloadActivities(); load(); } // 지금 시트엔 '함께 차단' 선택이 없어 늘 false
          showToast(r.message);
        }}
      />

      {/* ── ★ v18.78 팀원 차단 확인 (TEAM_DETAIL_BLOCK) — 차단해도 팀원 목록에는 남고 '차단함' 표시 ── */}
      <BlockConfirmDialog
        visible={blkOpen}
        userId={blk?.id ?? 0}
        name={blk?.name ?? ''}
        onClose={() => setBlkOpen(false)}
        onDone={r => {
          setBlkOpen(false);
          markBlocked(r.userId, true);
          showToast(r.message);
          reloadActivities();
          load(); // 팀 공지 새 글 수 · 앨범 사진 수에서도 차단한 사람 것은 빠짐
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: spacing.lg, paddingTop: 4, paddingBottom: spacing.xl, gap: spacing.md },
  headerBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  menuBox: { position: 'absolute', top: 54, right: 14, zIndex: 10, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.borderCard, paddingVertical: 4, elevation: 4 },
  menuItem: { paddingHorizontal: 18, paddingVertical: 12 },
  menuItemText: { fontSize: 14, fontWeight: '600', color: colors.textPrimary },

  cover: { width: '100%', height: 120, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', gap: 4 },
  coverText: { fontSize: 11, color: '#7F95B2' },

  headRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headIcon: { width: 48, height: 48, borderRadius: 14, backgroundColor: '#F2F7FE', alignItems: 'center', justifyContent: 'center' },
  headTextBox: { flex: 1, minWidth: 0, gap: 3 },
  headName: { fontSize: 18, fontWeight: '800', color: colors.textPrimary },
  headSub: { fontSize: 13, color: colors.textSecondary },
  myRoleTag: { height: 26, paddingHorizontal: 9, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  myRoleText: { fontSize: 12, fontWeight: '700' },

  tileRow: { flexDirection: 'row', gap: 8 },
  tile: { flex: 1, minWidth: 0, alignItems: 'center', gap: 6, paddingVertical: 12, paddingHorizontal: 4, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderCard, borderRadius: 14 },
  // ★ v18.71 — 줄 높이 고정: iOS에서 '정산표' 칸 글자만 1~3pt 위로 떠서 네 칸이 안 맞았음(글자에 따라 줄 높이가 달라짐)
  tileLabel: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: colors.textPrimary },
  tileSub: { fontSize: 10, lineHeight: 14, color: colors.textSecondary },

  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.borderCard, paddingHorizontal: spacing.lg, shadowColor: '#102A56', shadowOpacity: 0.05, shadowRadius: 10, elevation: 1 },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.borderHairline },
  infoRow: { flexDirection: 'row', gap: 12, paddingVertical: 9 },
  infoLabel: { width: 78, fontSize: 13, color: colors.textSecondary },
  infoValue: { flex: 1, fontSize: 14, color: colors.textPrimary, fontWeight: '500' },
  hint: { fontSize: 12, color: colors.textSecondary },

  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  rowTextBox: { flex: 1, minWidth: 0, gap: 2 },
  memberName: { fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  meTag: { color: colors.textSecondary, fontWeight: '400' },
  memberSub: { fontSize: 12, color: colors.textSecondary },

  scheduleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  scheduleIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: '#FFF1DE', alignItems: 'center', justifyContent: 'center' },

  emptyCard: { padding: spacing.xl, alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.borderCard },
  emptyText: { color: colors.textSecondary, fontSize: 13 },

  footerRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  primaryBtn: { height: 48, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  secondaryBtn: { flex: 1, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: '#BFDBFB' },
  secondaryBtnText: { color: colors.primaryDark, fontSize: 15, fontWeight: '700' },

  toast: { position: 'absolute', left: 16, right: 16, bottom: 24, zIndex: 15, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 12, backgroundColor: 'rgba(16,42,86,0.92)', flexDirection: 'row', alignItems: 'center', gap: 8 },
  toastText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600', flex: 1 },

  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sheetName: { fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  sheetIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#F2F7FE', alignItems: 'center', justifyContent: 'center' },
  subLabel: { fontSize: 14, fontWeight: '700', color: colors.primaryDark },
  topLine: { borderTopWidth: 1, borderTopColor: colors.borderHairline },
  dangerIcon: { backgroundColor: '#FFECEC' }, // 내보내기 · 차단하기
  reportIcon: { backgroundColor: '#FFF2E2' }, // ★ v18.78 신고하기
  unblockIcon: { backgroundColor: '#EEF2F7' }, // ★ v18.78 차단 해제
  sheetTextBox: { flex: 1, gap: 2 },
  rowOffText: { color: colors.muted },
  dangerLabel: { fontSize: 14, fontWeight: '700', color: colors.danger },
  strongLabel: { fontSize: 14, fontWeight: '700', color: colors.textPrimary }, // ★ v18.78 신고하기 · 차단 해제

  dim: { flex: 1, backgroundColor: 'rgba(16,42,86,0.45)', justifyContent: 'center', padding: 24 },
  dialog: {
    backgroundColor: '#FFFFFF', borderRadius: 20, paddingTop: 24, paddingHorizontal: 22, paddingBottom: 20, alignItems: 'center', gap: 10,
    shadowColor: '#102A56', shadowOpacity: 0.25, shadowRadius: 25, shadowOffset: { width: 0, height: 20 }, elevation: 8,
  },
  dialogIcon: { width: 52, height: 52, borderRadius: 16, backgroundColor: '#FFECEC', alignItems: 'center', justifyContent: 'center' },
  dialogTitle: { marginTop: 4, fontSize: 18, fontWeight: '800', color: colors.textPrimary, textAlign: 'center' },
  dialogDesc: { fontSize: 14, lineHeight: 22, color: colors.textSecondary, textAlign: 'center' },
  dialogNote: { fontSize: 12, lineHeight: 18, color: colors.muted, textAlign: 'center' },
  dialogBtns: { flexDirection: 'row', gap: 8, alignSelf: 'stretch', marginTop: 8 },
  dialogBtn: { flex: 1, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  dialogCancel: { borderWidth: 1, borderColor: colors.border, backgroundColor: '#FFFFFF' },
  dialogBtnText: { fontSize: 15, fontWeight: '700' },
  dialogCancelText: { color: '#3B4F70' },
  dialogDanger: { backgroundColor: colors.danger },
  dialogDangerText: { color: '#FFFFFF' },
  closeBtn: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  closeBtnText: { fontSize: 15, fontWeight: '700', color: '#3B4F70' },
});
