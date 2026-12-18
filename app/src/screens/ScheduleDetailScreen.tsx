// ═══════════════════════════════════════════════════════════════
// 📄 ScheduleDetailScreen.tsx — DESIGN-CANVAS 기준, SCHEDULE_DETAIL.dc.html
//   ★ 디자인은 사진을 2칸짜리 단순 그리드로 보여주지만, 기존에 이미 구현돼 있던
//     카테고리별(시공전/중/후/기타) 사진 관리 + 짝 지정 + 비교 화면 기능은 디자인보다
//     훨씬 많은 실제 기능이라 그대로 유지하고 외곽 스타일만 디자인에 맞춤.
// ═══════════════════════════════════════════════════════════════
import React, { useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ActivityIndicator, Alert, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import Clipboard from '@react-native-clipboard/clipboard';
import { pickImages, toPhotoFile } from '../utils/pickImage';
import type { PhotoFile } from '../utils/pickImage';
import { uploadSequentially, showUploadSummary } from '../utils/uploadPhotos';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import dayjs from 'dayjs';

import {
  getScheduleById,
  deleteSchedule,
  getSchedulePhotos,
  uploadSchedulePhoto,
  deleteSchedulePhoto,
  updateSchedulePhotoPair,
} from '../api/schedulesApi';
import { getMyTeams } from '../api/teamApi';
import type { Schedule, PhotoCategory, PhotoListResponse, SiteFile, Team } from '../types/api';
import { formatMoney } from '../utils/format';
import PhotoCategoryTabs from '../components/PhotoCategoryTabs';
import PhotoGrid from '../components/PhotoGrid';
import PhotoPairPicker from '../components/PhotoPairPicker';
import AppHeader from '../components/AppHeader';
import { scheduleAddress, scheduleLocationLabel } from '../utils/scheduleLocation';
import { colors, radius, spacing } from '../theme/designTokens';

const WEEKDAY_LABEL = ['일', '월', '화', '수', '목', '금', '토'];
const AVATAR_BG = ['#FFE3C2', '#D6ECFF', '#D9F6F1', '#ECE5FF', '#FFE0E0'];
const AVATAR_FG = ['#B95E00', '#0A6CE0', '#0B8574', '#6B4FD8', '#C03A3E'];
const REMINDER_TIME_LABEL: Record<string, string> = {
  day_before_20: '하루 전 오후 8시',
  day_before_09: '당일 오전 9시',
  hour_before_1: '시작 1시간 전',
  none: '알림 없음',
};

const CATEGORY_EMPTY_TEXT: Record<PhotoCategory, string> = {
  before: '시공 전 사진을 추가해 보세요',
  during: '시공 중 사진을 추가해 보세요',
  after: '시공 후 사진을 추가해 보세요',
  other: '기타 사진을 추가해 보세요',
};

const EMPTY_PHOTOS: PhotoListResponse = {
  before: [], during: [], after: [], other: [],
  counts: { before: 0, during: 0, after: 0, other: 0 },
};

type PendingPhoto = PhotoFile;

// ★ v18.66 — 갤러리에서 한 번에 고를 수 있는 사진 수
const PHOTOS_PER_PICK = 10;

export default function ScheduleDetailScreen({ route }: any) {
  const { id } = route.params;
  const navigation = useNavigation<any>();

  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [team, setTeam] = useState<Team | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // ★ v18.71 — … 메뉴는 헤더 바로 아래(헤더 높이 = 56 + 위쪽 안전 영역). 예전 고정 54는 아이폰에서 다이내믹 아일랜드 높이만큼 위로 올라가 헤더를 덮었음
  const insets = useSafeAreaInsets();

  const [photos, setPhotos] = useState<PhotoListResponse>(EMPTY_PHOTOS);
  const [currentCategory, setCurrentCategory] = useState<PhotoCategory>('before');

  const [pairPickerVisible, setPairPickerVisible] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState<PendingPhoto | null>(null);
  const [reassignPhotoId, setReassignPhotoId] = useState<number | null>(null);
  // ★ v18.66 — 여러 장 올리는 중 진행 상황(2/5), 사진 고르기·올리기 중복 실행 방지
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number } | null>(null);
  const busyRef = useRef(false);

  useFocusEffect(useCallback(() => {
    fetchDetail();
    fetchPhotos();
  }, [id]));

  const fetchDetail = async () => {
    try {
      setLoading(true);
      const data = await getScheduleById(id);
      setSchedule(data);
      if (data.team_id) {
        const teams = await getMyTeams().catch(() => []);
        setTeam(teams.find(t => t.id === data.team_id) ?? null);
      } else {
        setTeam(null);
      }
    } catch (e: any) {
      // 알림에서 이미 삭제된 일정을 눌렀을 때 등 — 404면 "삭제된 일정"으로 안내
      const gone = e?.response?.status === 404;
      Alert.alert(
        gone ? '삭제된 일정' : '조회 실패',
        gone ? '이미 삭제되었거나 볼 수 없는 일정이에요.' : e?.response?.data?.message || '일정 정보를 불러오지 못했습니다.',
        [{ text: '확인', onPress: () => navigation.goBack() }],
      );
    } finally {
      setLoading(false);
    }
  };

  const fetchPhotos = async () => {
    try {
      setPhotos(await getSchedulePhotos(id));
    } catch {}
  };

  // ★ v18.66 — 갤러리에서 여러 장(최대 10장)을 골라 지금 보고 있는 분류(시공 전/중/후/기타)로 한꺼번에 올림.
  //   시공 후 사진을 1장만 고르면 예전처럼 짝(시공 전 사진) 선택 창을 띄우고,
  //   여러 장이면 짝 없이 올린 뒤 사진을 길게 눌러 짝을 지정하도록 안내함.
  const handlePhotoUpload = async () => {
    // ★ v18.76 — 사진은 현장별로 모여서, 현장도 주소(주소 검색)도 없는 일정은 서버가 사진을 받지 않음.
    //   예전엔 사진을 다 고른 뒤에야 '업로드 실패'가 떴음 → 갤러리를 열기 전에 먼저 안내
    if (schedule && !schedule.site_id && !schedule.address) {
      Alert.alert('현장 정보가 필요해요', '사진은 현장별로 모여요. 일정에 현장을 고르거나 주소 검색으로 주소를 먼저 넣어 주세요.', [
        { text: '취소', style: 'cancel' },
        ...(schedule.can_edit !== false
          ? [{ text: '일정 수정', onPress: () => navigation.navigate('ScheduleCreate', { scheduleId: id }) }]
          : []),
      ]);
      return;
    }
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      const category = currentCategory; // 올리는 도중 분류 탭을 바꿔도 고른 순간의 분류로 올림
      const assets = await pickImages(PHOTOS_PER_PICK);
      if (assets.length === 0) return;
      const files = assets.map(a => toPhotoFile(a)).filter((f): f is PhotoFile => f !== null);
      if (files.length === 0) {
        Alert.alert('오류', '사진 정보를 읽을 수 없습니다.');
        return;
      }
      if (category === 'after' && files.length === 1) {
        setPendingPhoto(files[0]);
        setPairPickerVisible(true);
        return;
      }
      await uploadBatch(files, category);
    } finally {
      busyRef.current = false;
    }
  };

  // ★ v18.66 — 한 장씩 차례로 올리고, 끝난 뒤 사진 목록은 한 번만 새로고침 + 결과 알림 한 번
  const uploadBatch = async (files: PhotoFile[], category: PhotoCategory, pairedWithId?: number) => {
    setUploadProgress({ current: 0, total: files.length });
    try {
      const result = await uploadSequentially(
        files,
        f => uploadSchedulePhoto(id, f, category, undefined, pairedWithId),
        (current, total) => setUploadProgress({ current, total }),
      );
      if (result.done > 0) fetchPhotos();
      if (category === 'after' && files.length > 1 && result.done === result.total) {
        Alert.alert('사진 올리기 완료', `시공 후 사진 ${result.done}장을 올렸어요.\n비교 화면에 쓰려면 사진을 길게 눌러 짝(시공 전 사진)을 지정해주세요.`);
      } else {
        showUploadSummary(result);
      }
    } finally {
      setUploadProgress(null);
    }
  };

  const handlePairAssign = (photo: SiteFile) => {
    setReassignPhotoId(photo.id);
    setPairPickerVisible(true);
  };

  const handlePairSelect = async (pairedWithId: number | null) => {
    setPairPickerVisible(false);
    if (reassignPhotoId !== null) {
      const photoId = reassignPhotoId;
      setReassignPhotoId(null);
      try {
        await updateSchedulePhotoPair(id, photoId, pairedWithId);
        fetchPhotos();
      } catch (e: any) {
        Alert.alert('짝 지정 실패', e?.response?.data?.message || '다시 시도해주세요.');
      }
      return;
    }
    if (!pendingPhoto) return;
    const photo = pendingPhoto;
    setPendingPhoto(null);
    busyRef.current = true;
    try {
      await uploadBatch([photo], 'after', pairedWithId ?? undefined);
    } finally {
      busyRef.current = false;
    }
  };

  const handlePairCancel = () => {
    setPairPickerVisible(false);
    setPendingPhoto(null);
    setReassignPhotoId(null);
  };

  const handlePhotoDelete = async (photoId: number) => {
    try {
      await deleteSchedulePhoto(id, photoId);
      fetchPhotos();
    } catch (e: any) {
      Alert.alert('삭제 실패', e?.response?.data?.message || '다시 시도해주세요.');
    }
  };

  const handleComparePress = () => {
    navigation.navigate('PhotoCompare', {
      scheduleId: id,
      siteName: (schedule && scheduleLocationLabel(schedule)) || '현장',
    });
  };

  const handleCopyAddress = () => {
    if (!schedule) return;
    const addr = scheduleAddress(schedule);
    if (!addr) return;
    Clipboard.setString([addr, schedule.address_detail].filter(Boolean).join(' '));
    Alert.alert('복사 완료', '주소가 복사되었습니다.');
  };

  const handleDelete = () => {
    setMenuOpen(false);
    Alert.alert('일정 삭제', '이 일정을 삭제할까요?', [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: async () => {
          setDeleting(true);
          try {
            await deleteSchedule(id);
            navigation.popTo('MainTabs', { screen: 'Schedule' });
          } catch (e: any) {
            Alert.alert('삭제 실패', e?.response?.data?.message || '권한이 없거나 오류가 발생했습니다.');
          } finally {
            setDeleting(false);
          }
        },
      },
    ]);
  };

  if (loading || !schedule) {
    return (
      <View style={styles.screen}>
        <AppHeader leftType="back" title="일정 상세" />
        <View style={styles.centerBox}><ActivityIndicator color={colors.primary} /></View>
      </View>
    );
  }

  const pairedAfterCount = photos.after.filter(p => p.paired_with_id).length;
  const canCompare = pairedAfterCount > 0;
  const unpairedAfterCount = photos.after.filter(p => p.paired_with_id == null).length;
  const alreadyPairedBeforeIds = photos.after.filter(p => p.paired_with_id != null).map(p => p.paired_with_id as number);
  // ★ v18.76 — 짝 없는 시공 후 사진은 오류가 아님(보고서·명함은 짝 없이도 씀). 짝 지을 시공 전 사진이 남아 있을 때만
  //   중립 톤으로 안내 — 시공 전 사진이 없거나 전부 짝이 있으면 길게 눌러도 고를 게 없어서 안내·배지를 숨김
  const pairableBeforeCount = photos.before.filter(b => !alreadyPairedBeforeIds.includes(b.id)).length;
  const showPairHint = unpairedAfterCount > 0 && pairableBeforeCount > 0;
  const totalPhotos = photos.counts.before + photos.counts.during + photos.counts.after + photos.counts.other;

  // ★ v18.44 — 내 개인 일정이거나 그 팀의 팀장일 때만(서버가 판단해서 내려줌, 예전 서버면 항상 보임)
  const canEdit = schedule.can_edit !== false;
  const titleText = schedule.title || schedule.work_type_relation?.name || schedule.memo || '일정';
  const siteLabel = scheduleLocationLabel(schedule);
  const fullAddress = scheduleAddress(schedule);
  // ★ v18.76 — 근무시간은 분 단위로 "8시간 20분"(예전엔 '8.333333333333334시간').
  //   끝이 시작보다 이르면 다음 날 끝나는 야간 작업으로 봄(예전엔 '-16시간')
  const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  let workMinutes = schedule.start_time && schedule.end_time ? toMinutes(schedule.end_time) - toMinutes(schedule.start_time) : 0;
  if (workMinutes < 0) workMinutes += 24 * 60;
  const durationText = [
    Math.floor(workMinutes / 60) ? `${Math.floor(workMinutes / 60)}시간` : '',
    workMinutes % 60 ? `${workMinutes % 60}분` : '',
  ].filter(Boolean).join(' ');
  const timeLabel = schedule.start_time && schedule.end_time
    ? `${schedule.start_time.slice(0, 5)} - ${schedule.end_time.slice(0, 5)}${workMinutes > 0 ? ` (${durationText})` : ''}`
    : null;

  return (
    <View style={styles.screen}>
      <AppHeader
        leftType="back"
        title="일정 상세"
        rightContent={
          <Pressable onPress={() => setMenuOpen(v => !v)} style={styles.headerRightBtn}>
            <Icon name="dots-horizontal" size={22} color={colors.textPrimary} />
          </Pressable>
        }
      />
      {menuOpen && (
        <View style={[styles.menuBox, { top: insets.top + 54 }]}>
          <Pressable style={styles.menuItem} onPress={() => { setMenuOpen(false); navigation.navigate('ScheduleReports', { scheduleId: id }); }}>
            <Text style={styles.menuItemText}>자동 보고서 관리</Text>
          </Pressable>
          {canEdit && (
            <Pressable style={styles.menuItem} onPress={handleDelete}>
              <Text style={[styles.menuItemText, { color: colors.danger }]}>삭제</Text>
            </Pressable>
          )}
        </View>
      )}
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.headerCard}>
          <View style={[styles.badge, { backgroundColor: schedule.team_id ? '#FFF2E2' : '#E8F3FF' }]}>
            <Text style={[styles.badgeText, { color: schedule.team_id ? '#B95E00' : colors.primaryDark }]}>{schedule.team_id ? '팀 일정' : '개인 일정'}</Text>
          </View>
          <Text style={styles.title}>{titleText}</Text>
          <View style={styles.infoRow}>
            <Icon name="calendar-month-outline" size={18} color={colors.primaryDark} />
            <Text style={styles.infoText}>{dayjs(schedule.date).format('YYYY년 M월 D일')} ({WEEKDAY_LABEL[dayjs(schedule.date).day()]})</Text>
          </View>
          {!!timeLabel && (
            <View style={styles.infoRow}>
              <Icon name="clock-outline" size={18} color={colors.primaryDark} />
              <Text style={styles.infoText}>{timeLabel}</Text>
            </View>
          )}
          {!!siteLabel && (
            <Pressable style={styles.infoRow} onPress={handleCopyAddress}>
              <Icon name="map-marker-outline" size={18} color={colors.primaryDark} />
              <View style={{ flex: 1 }}>
                <Text style={styles.infoText}>{siteLabel}</Text>
                {!!fullAddress && fullAddress !== siteLabel && <Text style={styles.addressSub}>{fullAddress}</Text>}
              </View>
              {!!fullAddress && <Icon name="content-copy" size={14} color={colors.muted} />}
            </Pressable>
          )}
          {!!team && (
            <>
              <Pressable style={styles.infoRow} onPress={() => navigation.navigate('TeamDetail', { teamId: team.id })}>
                <Icon name="account-group-outline" size={18} color={colors.primaryDark} />
                <Text style={[styles.infoText, { fontWeight: '700' }]}>{team.name}{schedule.users?.length ? ` (${schedule.users.length}명)` : ''}</Text>
              </Pressable>
              {!!schedule.users?.length && (
                <View style={styles.avatarRow}>
                  {schedule.users.map((u, i) => (
                    <View key={u.id} style={[styles.avatar, { backgroundColor: AVATAR_BG[i % AVATAR_BG.length], marginLeft: i === 0 ? 0 : -8 }]}>
                      <Text style={[styles.avatarText, { color: AVATAR_FG[i % AVATAR_FG.length] }]}>{u.name.charAt(0)}</Text>
                    </View>
                  ))}
                </View>
              )}
            </>
          )}
        </View>

        <View style={styles.infoCard}>
          <Text style={styles.sectionTitle}>작업 정보</Text>
          <View style={styles.row}><Text style={styles.rowLabel}>공정</Text><Text style={styles.rowValue}>{schedule.work_type_relation?.name ?? schedule.work_type ?? '-'}</Text></View>
          <View style={styles.row}><Text style={styles.rowLabel}>공수</Text><Text style={styles.rowValue}>{parseFloat(schedule.work_units).toFixed(1)}공수</Text></View>
          <View style={styles.row}><Text style={styles.rowLabel}>단가</Text><Text style={styles.rowValue}>{schedule.daily_wage ? `${formatMoney(schedule.daily_wage)}원` : '-'}</Text></View>
          {Number(schedule.expenses) > 0 && (
            <View style={styles.row}><Text style={styles.rowLabel}>경비</Text><Text style={styles.rowValue}>{formatMoney(schedule.expenses)}원{schedule.expenses_memo ? ` (${schedule.expenses_memo})` : ''}</Text></View>
          )}
          {!!siteLabel && (schedule.site_id ? (
            <Pressable style={styles.row} onPress={() => navigation.navigate('SiteDetail', { siteId: schedule.site_id })}>
              <Text style={styles.rowLabel}>현장</Text>
              <Text style={[styles.rowValue, styles.rowLink]}>{siteLabel} ›</Text>
            </Pressable>
          ) : (
            <View style={styles.row}>
              <Text style={styles.rowLabel}>현장</Text>
              <Text style={styles.rowValue}>{siteLabel}</Text>
            </View>
          ))}
          <View style={[styles.row, { borderBottomWidth: 0 }]}><Text style={styles.rowLabel}>알림</Text><Text style={styles.rowValue}>{REMINDER_TIME_LABEL[schedule.reminder_time ?? ''] ?? '하루 전 오후 8시'}</Text></View>
        </View>

        {!!schedule.memo && (
          <View style={styles.memoCard}>
            <Text style={styles.memoTitle}>메모</Text>
            <Text style={styles.memoText}>{schedule.memo}</Text>
          </View>
        )}

        <View style={styles.photoHeaderRow}>
          <Text style={styles.sectionTitle}>현장 사진 ({totalPhotos}장)</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {canCompare && (
              <Pressable style={styles.photoActionBtn} onPress={handleComparePress}>
                <Icon name="compare-horizontal" size={14} color={colors.primaryDark} />
                <Text style={styles.photoActionBtnText}>비교</Text>
              </Pressable>
            )}
            {/* ★ v18.66 — 여러 장 올리는 중엔 "올리는 중 2/5"로 바뀌고 눌리지 않음 */}
            <Pressable style={styles.photoActionBtn} onPress={handlePhotoUpload} disabled={!!uploadProgress}>
              {uploadProgress ? (
                <>
                  <ActivityIndicator size="small" color={colors.primaryDark} style={styles.photoActionSpinner} />
                  <Text style={styles.photoActionBtnText}>올리는 중 {uploadProgress.current}/{uploadProgress.total}</Text>
                </>
              ) : (
                <>
                  <Icon name="plus" size={14} color={colors.primaryDark} />
                  <Text style={styles.photoActionBtnText}>추가</Text>
                </>
              )}
            </Pressable>
          </View>
        </View>

        {showPairHint && (
          <View style={styles.unpairedNotice}>
            <Icon name="information-outline" size={14} color={colors.primaryDark} />
            <Text style={styles.unpairedNoticeText}>짝을 지정하지 않은 시공 후 사진 {unpairedAfterCount}장은 비교 화면에 나오지 않아요. 사진을 길게 눌러 시공 전 사진과 짝을 지어 보세요.</Text>
          </View>
        )}

        <View style={styles.photoCard}>
          <PhotoCategoryTabs current={currentCategory} counts={photos.counts} onChange={setCurrentCategory} />
          <PhotoGrid
            photos={photos[currentCategory]}
            onDelete={handlePhotoDelete}
            onPairAssign={handlePairAssign}
            markUnpaired={pairableBeforeCount > 0}
            emptyText={CATEGORY_EMPTY_TEXT[currentCategory]}
          />
        </View>

        {canEdit ? (
          <View style={styles.footerRow}>
            <Pressable style={styles.editBtn} onPress={() => navigation.navigate('ScheduleCreate', { scheduleId: id })}>
              <Text style={styles.editBtnText}>수정</Text>
            </Pressable>
            <Pressable style={styles.deleteBtn} onPress={handleDelete} disabled={deleting}>
              {deleting ? <ActivityIndicator color={colors.danger} /> : <Text style={styles.deleteBtnText}>삭제</Text>}
            </Pressable>
          </View>
        ) : (
          <Text style={styles.readonlyHint}>팀 일정은 그 팀의 팀장 · 부팀장만 수정·삭제할 수 있어요.</Text>
        )}
      </ScrollView>

      <PhotoPairPicker
        visible={pairPickerVisible}
        beforePhotos={photos.before}
        alreadyPairedIds={alreadyPairedBeforeIds}
        onSelect={handlePairSelect}
        onCancel={handlePairCancel}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md },

  headerRightBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  menuBox: { position: 'absolute', top: 54, right: 14, zIndex: 10, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.borderCard, paddingVertical: 4, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 8, elevation: 4 },
  menuItem: { paddingVertical: 12, paddingHorizontal: 18 },
  menuItemText: { fontSize: 14, color: colors.textPrimary },

  headerCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderCard, borderRadius: radius.lg, padding: 18, gap: 10 },
  badge: { alignSelf: 'flex-start', height: 24, paddingHorizontal: 9, borderRadius: 7, justifyContent: 'center' },
  badgeText: { fontSize: 12, fontWeight: '700' },
  title: { fontSize: 21, fontWeight: '800', color: colors.textPrimary },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  infoText: { fontSize: 14, color: colors.textPrimary, flex: 1 },
  addressSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  avatarRow: { flexDirection: 'row', paddingLeft: 28 },
  avatar: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 12, fontWeight: '700' },

  infoCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderCard, borderRadius: radius.lg, padding: 16, gap: 4 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.borderHairline },
  rowLabel: { width: 60, fontSize: 13, color: colors.textSecondary },
  rowValue: { flex: 1, fontSize: 14, fontWeight: '500', color: colors.textPrimary },
  rowLink: { fontWeight: '700', color: colors.primaryDark },

  memoCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderCard, borderRadius: radius.lg, padding: 16, gap: 6 },
  memoTitle: { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  memoText: { fontSize: 14, color: colors.textPrimary, lineHeight: 21 },

  photoHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  photoActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 28, paddingHorizontal: 10, borderRadius: 14, borderWidth: 1, borderColor: '#BFDBFB' },
  photoActionBtnText: { fontSize: 12, fontWeight: '700', color: colors.primaryDark },
  photoActionSpinner: { transform: [{ scale: 0.7 }] }, // ★ v18.66 — 28px 높이 버튼 안에 들어가게
  unpairedNotice: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  unpairedNoticeText: { flex: 1, fontSize: 12, color: colors.textSecondary, lineHeight: 17 },
  photoCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderCard, borderRadius: radius.lg, padding: 12, gap: 8 },

  footerRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  readonlyHint: { fontSize: 12, color: colors.textSecondary, textAlign: 'center', marginTop: 4 },
  editBtn: { flex: 1, height: 48, borderRadius: radius.md, borderWidth: 1, borderColor: '#BFDBFB', alignItems: 'center', justifyContent: 'center' },
  editBtnText: { fontSize: 15, fontWeight: '700', color: colors.primaryDark },
  deleteBtn: { flex: 1, height: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.dangerBorder, backgroundColor: colors.dangerBg, alignItems: 'center', justifyContent: 'center' },
  deleteBtnText: { fontSize: 15, fontWeight: '700', color: colors.danger },
});
