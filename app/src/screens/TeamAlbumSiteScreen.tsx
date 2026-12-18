/**
 * 현장별 앨범 — DESIGN-CANVAS 기준, TEAM_ALBUM_SITE.dc.html (★ v18.48)
 * 단계(전체/시공 전/중/후/기타) · 올린 사람 필터, 3열 사진 격자(60장씩 더 불러오기), 크게 보기(올린 사람·날짜·저장).
 * 오른쪽 위 카메라: 이 현장을 수정할 수 있는 사람(팀장·부팀장·개인 현장 주인)만 사진 올리기.
 * ★ v18.66 — 갤러리에서 여러 장(최대 10장)을 골라 같은 단계로 한꺼번에 올림. 단계 고르기는 안드로이드 Alert가
 *   버튼을 3개까지만 보여줘서(기타·취소가 안 보였음) 아래에서 올라오는 선택 창으로 바꿈.
 * ★ v18.78 — 크게 보기 머리줄 ⋯ 메뉴(TEAM_ALBUM_VIEWER_MENU): 남이 올린 사진만(can_report · can_block)
 *   [신고하기] → 신고 시트(TEAM_ALBUM_REPORT, 사진 신고) · [올린 사람 차단하기] → 차단 확인 → 크게 보기를 닫고 다시 불러오기.
 *   신고 시트·차단 창은 크게 보기 Modal의 자식으로 그림(iOS는 Modal 위에 형제 Modal을 띄우면 안 뜸).
 * ★ v18.78 — 사진 삭제(TEAM_ALBUM_VIEWER_MENU_LEADER · _MINE · TEAM_ALBUM_DELETE_CONFIRM · TEAM_ALBUM_DELETED):
 *   팀장·부팀장은 누구 사진이든, 팀원은 자기가 올린 사진만(서버 can_delete). ⋯ 메뉴 맨 위 [사진 삭제](빨강) —
 *   남의 사진이면 회색 띠 아래 [신고하기] · [올린 사람 차단하기]. 확인 창 → 삭제 → 크게 보기 닫고 목록에 "사진을 삭제했어요".
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator, Image, Modal, Alert, Platform, PermissionsAndroid, Dimensions } from 'react-native';
import { useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import ViewShot from 'react-native-view-shot';
import { CameraRoll } from '@react-native-camera-roll/camera-roll';
import dayjs from 'dayjs';
import AppHeader from '../components/AppHeader';
import { getTeamAlbumPhotos, deleteTeamAlbumPhoto } from '../api/teamApi';
import type { AlbumPhoto, AlbumPhotoPage, PhotoStage } from '../api/teamApi';
import { uploadSitePhoto } from '../api/siteApi';
import { SERVER_BASE_URL } from '../api/axiosInstance';
import { pickImages, toPhotoFile } from '../utils/pickImage';
import type { PhotoFile } from '../utils/pickImage';
import { uploadSequentially, showUploadSummary } from '../utils/uploadPhotos';
import { Avatar } from '../components/TeamUi';
import ModalBottomSafeArea, { MODAL_UNDER_SYSTEM_BARS } from '../components/ModalBottomSafeArea';
import { useLightStatusBarWhile } from '../components/FocusStatusBar';
import {
  ReportSheet, BlockConfirmDialog, PhotoDeleteDialog, ActionMenuHost, MoreButton, reportBlockItems, ModerationToast, useToast,
  MODAL_SWAP_DELAY, MENU_ICONS, type ActionMenuHandle, type ActionMenuItem,
} from '../components/ModerationUi';
import { STAGE_LABEL, STAGE_BG } from './TeamAlbumScreen';
import { colors, spacing } from '../theme/designTokens';

const STAGES: (PhotoStage | null)[] = [null, 'before', 'during', 'after', 'other'];
const UPLOAD_STAGES: PhotoStage[] = ['before', 'during', 'after', 'other'];
// ★ v18.66 — 갤러리에서 한 번에 고를 수 있는 사진 수
const PHOTOS_PER_PICK = 10;
const SIDE = (Dimensions.get('window').width - 6) / 3;

export default function TeamAlbumSiteScreen() {
  const route = useRoute<any>();
  const { teamId, siteId } = route.params as { teamId: number; siteId: number };
  const [stage, setStage] = useState<PhotoStage | null>(null);
  const [uploader, setUploader] = useState<number | null>(null);
  const [page, setPage] = useState<AlbumPhotoPage | null>(null);
  const [items, setItems] = useState<AlbumPhoto[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [view, setView] = useState<AlbumPhoto | null>(null);
  // ★ v18.68 — 크게 보기(어두운 남색 화면)가 떠 있는 동안만 밝은 상태바 아이콘
  const lightStatusBar = useLightStatusBarWhile(!!view);
  const [saving, setSaving] = useState(false);
  const shotRef = useRef<any>(null);
  // ★ v18.66 — 단계 고르기를 기다리는 사진들, 올리는 중 진행 상황(2/5), 중복 실행 방지
  const [pendingFiles, setPendingFiles] = useState<PhotoFile[] | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number } | null>(null);
  const busyRef = useRef(false);
  // ★ v18.78 — 크게 보기 ⋯ 메뉴: 신고 시트(지금 보는 사진) · 차단 확인 창(올린 사람) · 토스트 · 차단 뒤 크게 보기 닫기 타이머
  const insets = useSafeAreaInsets();
  const { toast, showToast, hideToast } = useToast();
  const [reporting, setReporting] = useState(false);
  const [blocking, setBlocking] = useState(false); // 차단할 사람 = 지금 보는 사진을 올린 사람(view.uploader)
  const [deleting, setDeleting] = useState(false); // ★ v18.78 사진 삭제 확인 창
  // ★ v18.78 — 차단·삭제가 끝나 크게 보기가 곧 닫히는 중(MODAL_SWAP_DELAY 동안): ⋯ 메뉴를 숨겨 같은 일을 또 못 하게 하고,
  //   그 사이 사용자가 닫기·뒤로가기로 먼저 닫아도 토스트("…님을 차단했어요" · "사진을 삭제했어요")는 목록 화면에 띄움
  const [closing, setClosing] = useState(false);
  const pendingToast = useRef<string | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current); }, []);
  // ★ v18.78 QA — 크게 보기 안 토스트는 아래 줄(올린 사람·저장) 바로 위에(디자인: 아래 줄 높이 100일 때 bottom 96).
  //   기기 하단 바 여백만큼 아래 줄 높이가 달라져서 실제 높이를 재서 맞춤
  const [viewerFootH, setViewerFootH] = useState(100);
  const viewerMenu = useRef<ActionMenuHandle>(null); // ★ v18.78 — 크게 보기 ⋯ 메뉴(뒤로가기 때 열려 있는지 보려고)

  const load = useCallback(async (p = 1) => {
    const r = await getTeamAlbumPhotos(teamId, { site_id: siteId, category: stage ?? undefined, uploader: uploader ?? undefined, page: p });
    setPage(r);
    setItems(prev => (p === 1 ? r.items : [...prev, ...r.items]));
  }, [teamId, siteId, stage, uploader]);

  // ★ v18.66 — 올리는 도중 필터를 바꿔도 끝난 뒤엔 "지금" 필터로 새로고침하도록 최신 load를 들고 있음
  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; }, [load]);

  useEffect(() => { load(1).catch(() => setPage(null)); }, [load]);

  const more = async () => {
    if (!page || loadingMore) return;
    setLoadingMore(true);
    try { await load(page.page + 1); } finally { setLoadingMore(false); }
  };

  // ★ v18.66 — ① 사진 여러 장 고르기 → ② 단계 선택 창 → ③ 한 장씩 차례로 올리고 끝나면 한 번만 새로고침
  const upload = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      const assets = await pickImages(PHOTOS_PER_PICK);
      const files = assets.map(a => toPhotoFile(a)).filter((f): f is PhotoFile => f !== null);
      if (files.length > 0) setPendingFiles(files);
    } finally {
      busyRef.current = false;
    }
  };

  const uploadAs = async (c: PhotoStage) => {
    const files = pendingFiles;
    setPendingFiles(null);
    if (!files || files.length === 0 || busyRef.current) return;
    busyRef.current = true;
    setUploadProgress({ current: 0, total: files.length });
    try {
      const result = await uploadSequentially(
        files,
        f => uploadSitePhoto(siteId, f, c),
        (current, total) => setUploadProgress({ current, total }),
      );
      if (result.done > 0) loadRef.current(1).catch(() => {});
      showUploadSummary(result);
    } finally {
      setUploadProgress(null);
      busyRef.current = false;
    }
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      if (Platform.OS === 'android' && Platform.Version < 29) {
        const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE);
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          Alert.alert('권한 필요', '사진 저장을 위해 저장소 접근 권한이 필요합니다.');
          return;
        }
      }
      const uri = await shotRef.current?.capture?.();
      if (!uri) throw new Error('capture failed');
      await CameraRoll.save(uri, { type: 'photo', album: '현장메이트' });
      Alert.alert('저장 완료', '사진을 갤러리에 저장했어요.');
    } catch {
      Alert.alert('저장 실패', '사진을 저장하지 못했어요.');
    } finally {
      setSaving(false);
    }
  };

  // ★ v18.78 — 크게 보기 닫기. 신고·차단 창 상태도 비움(viewer 안에 그려져서, 남아 있으면 다음 사진을 열 때 바로 떠 버림)
  const closeViewer = () => {
    if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null; }
    setReporting(false);
    setBlocking(false);
    setDeleting(false);
    setClosing(false);
    const after = pendingToast.current; // ★ v18.78 차단·삭제 뒤 닫히는 중이었으면 그 토스트를 목록 화면에
    pendingToast.current = null;
    setView(null);
    if (after) showToast(after);
    else hideToast();
  };

  // ★ v18.78 — 차단·삭제 성공 뒤: 확인 창이 다 닫힌 다음(MODAL_SWAP_DELAY) 크게 보기를 닫고 목록 화면에 토스트.
  //   iOS는 위 Modal(확인 창)이 닫히는 중에 아래 Modal(크게 보기)을 같이 닫으면 안 닫힐 수 있음
  const closeViewerSoon = (message: string) => {
    pendingToast.current = message;
    setClosing(true);
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => {
      closeTimer.current = null;
      closeViewer();
    }, MODAL_SWAP_DELAY);
  };

  // ★ v18.78 — 크게 보기에서 안드로이드 뒤로가기: ⋯ 메뉴가 열려 있으면 메뉴만 닫음(공지 목록과 같게).
  //   Modal 안이라 뒤로가기가 메뉴(BackHandler)가 아니라 이 onRequestClose로 옴
  const onViewerBack = () => {
    if (viewerMenu.current?.isOpen()) viewerMenu.current.close();
    else closeViewer();
  };

  // ★ v18.78 — 차단 성공: 차단 확인 창 닫기 → (창이 다 닫힌 뒤) 크게 보기 닫고 목록 화면에 토스트.
  //   iOS는 위 Modal(차단 창)이 닫히는 중에 아래 Modal(크게 보기)을 같이 닫으면 안 닫힐 수 있어서 MODAL_SWAP_DELAY만큼 기다림.
  //   차단한 사람 사진·'올린 사람' 칩은 서버가 빼고 줌 → 1쪽부터 다시 불러옴.
  //   그 사람으로 거르고 있었으면 '모든 사람'으로 돌림(칩이 사라져 되돌릴 방법이 없어짐) — 거름이 바뀌면 useEffect가 다시 불러옴.
  const onBlocked = (r: { userId: number; message: string }) => {
    setBlocking(false);
    closeViewerSoon(r.message);
    if (uploader === r.userId) setUploader(null);
    else loadRef.current(1).catch(() => {});
  };

  // ★ v18.78 — 사진 삭제(확인 창의 [삭제]). 실패하면 throw → 확인 창 안에 빨간 글자.
  //   이미 지워진 사진(404)이면 지워진 것으로 보고 같은 흐름. 목록에서 바로 빼고, 사진 수·'올린 사람' 칩은 1쪽부터 다시 받아 맞춤
  const deleteViewed = async () => {
    const target = view;
    if (!target) return;
    try {
      await deleteTeamAlbumPhoto(teamId, target.id);
    } catch (e: any) {
      if (e?.response?.status !== 404) throw e;
    }
    setDeleting(false);
    setItems(prev => prev.filter(p => p.id !== target.id));
    closeViewerSoon('사진을 삭제했어요');
    loadRef.current(1).catch(() => {});
  };

  // ★ v18.78 — 크게 보기 ⋯ 메뉴 줄: [사진 삭제](지울 수 있을 때) → 회색 띠 → [신고하기] · [올린 사람 차단하기](남의 사진)
  const viewerMenuItems = (p: AlbumPhoto): ActionMenuItem[] => {
    const manage: ActionMenuItem[] = p.can_delete
      ? [{ key: 'delete', label: '사진 삭제', icon: MENU_ICONS.delete, danger: true, onPress: () => setDeleting(true) }]
      : [];
    return [
      ...manage,
      ...reportBlockItems({
        onReport: p.can_report ? () => setReporting(true) : undefined,
        blockLabel: '올린 사람 차단하기',
        onBlock: p.can_block && p.uploader ? () => setBlocking(true) : undefined,
        afterManage: manage.length > 0,
      }),
    ];
  };

  const chip = (label: string, on: boolean, dark: boolean, onPress: () => void, key: string) => (
    <Pressable key={key} onPress={onPress} accessibilityState={{ selected: on }}
      style={[styles.chip, on && (dark ? styles.chipDarkOn : styles.chipOn)]}>
      <Text style={[styles.chipText, on && { color: dark ? '#FFFFFF' : colors.primaryDark }]}>{label}</Text>
    </Pressable>
  );

  const site = page?.site;

  return (
    <View style={styles.screen}>
      <AppHeader
        leftType="back"
        title="현장 앨범"
        rightContent={site?.can_upload ? (
          <Pressable onPress={upload} style={styles.headerBtn} accessibilityLabel="사진 올리기" disabled={!!uploadProgress}>
            {uploadProgress ? <ActivityIndicator color={colors.primaryDark} /> : <Icon name="camera-outline" size={22} color={colors.textPrimary} />}
          </Pressable>
        ) : undefined}
      />
      {/* ★ v18.66 — 여러 장 올리는 중 진행 표시 */}
      {!!uploadProgress && (
        <View style={styles.uploadBanner}>
          <ActivityIndicator size="small" color={colors.primaryDark} />
          <Text style={styles.uploadBannerText}>사진 올리는 중 {uploadProgress.current}/{uploadProgress.total}</Text>
        </View>
      )}
      {!page ? (
        <View style={styles.center}><ActivityIndicator color={colors.primary} /></View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={{ gap: 2 }}>
            <Text style={styles.title}>{site?.name ?? '현장'}</Text>
            <Text style={styles.muted}>{[site?.address, `사진 ${page.total}장`].filter(Boolean).join(' · ')}</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow} style={styles.bleed}>
            {STAGES.map(s => chip(s ? STAGE_LABEL[s] : '전체', stage === s, false, () => setStage(s), s ?? 'all'))}
          </ScrollView>
          {page.uploaders.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow} style={styles.bleed}>
              {chip('모든 사람', uploader === null, true, () => setUploader(null), 'all')}
              {page.uploaders.map(u => chip(u.name, uploader === u.id, true, () => setUploader(u.id), String(u.id)))}
            </ScrollView>
          )}
          <View style={[styles.grid, styles.bleed]}>
            {items.map(p => (
              <Pressable key={p.id} onPress={() => { lightStatusBar(); setView(p); }} style={styles.cell}
                accessibilityLabel={`${STAGE_LABEL[p.category]} 사진 · ${p.uploader?.name ?? ''} · ${dayjs(p.created_at).format('M월 D일')}`}>
                <Image source={{ uri: `${SERVER_BASE_URL}${p.url}` }} style={styles.cellImg} />
                <View style={[styles.stageTag, { backgroundColor: STAGE_BG[p.category] }]}>
                  <Text style={styles.stageText}>{STAGE_LABEL[p.category]}</Text>
                </View>
              </Pressable>
            ))}
          </View>
          {items.length === 0 && <Text style={styles.none}>조건에 맞는 사진이 없어요.</Text>}
          {page.page < page.pages && (
            <Pressable style={styles.moreBtn} onPress={more} disabled={loadingMore}>
              {loadingMore ? <ActivityIndicator color={colors.primaryDark} /> : <Text style={styles.moreText}>사진 더 불러오기 (60장씩)</Text>}
            </Pressable>
          )}
        </ScrollView>
      )}

      {/* ★ v18.66 — 올릴 사진의 단계 고르기(고른 사진 전부 같은 단계로) */}
      <Modal visible={!!pendingFiles} animationType="slide" transparent onRequestClose={() => setPendingFiles(null)} {...MODAL_UNDER_SYSTEM_BARS}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setPendingFiles(null)} accessibilityLabel="닫기" />
        {/* ★ v18.70 — 기기 하단 바와 겹치는 높이만큼 아래 여백을 더함(ModalBottomSafeArea)
            ★ v18.70 QA — 어두운 배경은 기기 상단·하단 바 뒤까지 덮음(MODAL_UNDER_SYSTEM_BARS) */}
        <ModalBottomSafeArea style={styles.sheet}>
          <Text style={styles.sheetTitle}>어떤 사진인가요?</Text>
          {!!pendingFiles && pendingFiles.length > 1 && (
            <Text style={styles.sheetSub}>고른 사진 {pendingFiles.length}장을 모두 같은 단계로 올려요.</Text>
          )}
          {UPLOAD_STAGES.map(c => (
            <Pressable key={c} style={styles.sheetRow} onPress={() => uploadAs(c)}>
              <View style={[styles.sheetDot, { backgroundColor: STAGE_BG[c] }]} />
              <Text style={styles.sheetRowText}>{STAGE_LABEL[c]}</Text>
            </Pressable>
          ))}
          <Pressable style={styles.sheetCancel} onPress={() => setPendingFiles(null)}>
            <Text style={styles.sheetCancelText}>취소</Text>
          </Pressable>
        </ModalBottomSafeArea>
      </Modal>

      {/* ★ v18.78 — 차단 뒤 크게 보기가 닫히면 목록 화면에 뜨는 토스트(크게 보기가 떠 있을 땐 그 안의 토스트가 뜸 — 두 번 읽히지 않게) */}
      {!view && <ModerationToast message={toast} onPress={hideToast} />}

      <Modal visible={!!view} animationType="fade" onRequestClose={onViewerBack} statusBarTranslucent>
        {view && (
          // ★ v18.78 — 맨 바깥 틀이 ⋯ 메뉴를 그릴 자리(ActionMenuHost — 메뉴는 Modal이 아니라 이 안에 겹쳐 그려짐)
          <ActionMenuHost style={styles.viewer} accessibilityViewIsModal apiRef={viewerMenu}>
            {/* ★ v18.78 — 머리줄을 기기 상단 바(아이폰 다이내믹 아일랜드 등) 아래로: 최소 44(디자인), 상단 바가 더 높으면 그만큼 */}
            <View style={[styles.viewerTop, { marginTop: Math.max(insets.top, 44) }]}>
              <View style={[styles.viewerStage, { backgroundColor: STAGE_BG[view.category] }]}>
                <Text style={styles.viewerStageText}>{STAGE_LABEL[view.category]}</Text>
              </View>
              <View style={styles.viewerActions}>
                {/* ★ v18.78 — ⋯: 남이 올린 사진(신고·차단) 또는 지울 수 있는 사진(팀장·부팀장 · 내 사진). 차단·삭제 뒤 닫히는 중엔 숨김 */}
                {!closing && (view.can_report || view.can_block || view.can_delete) && (
                  <MoreButton
                    dark
                    menuGap={8}
                    menuRight={12}
                    accessibilityLabel="사진 더보기"
                    items={() => viewerMenuItems(view)}
                  />
                )}
                <Pressable onPress={closeViewer} accessibilityLabel="닫기" style={styles.headerBtn}>
                  <Icon name="close" size={24} color="#FFFFFF" />
                </Pressable>
              </View>
            </View>
            <View style={styles.viewerBody}>
              <ViewShot ref={shotRef} options={{ format: 'jpg', quality: 0.95 }} style={{ width: '100%' }}>
                <Image source={{ uri: `${SERVER_BASE_URL}${view.url}` }} style={styles.viewerImg} resizeMode="contain" />
              </ViewShot>
            </View>
            {/* ★ v18.70 — 아래 줄(올린 사람·저장)도 기기 하단 바와 겹치는 높이만큼 위로(ModalBottomSafeArea) */}
            <ModalBottomSafeArea style={styles.viewerFoot} onLayout={e => setViewerFootH(Math.round(e.nativeEvent.layout.height))}>
              <Avatar id={view.uploader?.id ?? 0} name={view.uploader?.name ?? '?'} color={view.uploader?.avatar_color} image={view.uploader?.avatar_image_path} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.viewerName}>{view.uploader?.name ?? '알 수 없음'}</Text>
                <Text style={styles.viewerSub}>{dayjs(view.created_at).format('M월 D일')} 올림 · {view.site.name}</Text>
              </View>
              <Pressable onPress={save} style={styles.saveBtn} accessibilityLabel="사진 저장" disabled={saving}>
                {saving ? <ActivityIndicator color="#FFFFFF" /> : <Icon name="tray-arrow-down" size={20} color="#FFFFFF" />}
              </Pressable>
            </ModalBottomSafeArea>

            {/* ★ v18.78 — 신고 접수 토스트(크게 보기는 그대로). 디자인 bottom 96 = 아래 줄 높이(100) - 4 */}
            <ModerationToast message={toast} onPress={hideToast} bottom={viewerFootH - 4} />
            {/* ★ v18.78 — 신고 시트·차단 확인 창은 크게 보기 Modal의 "자식"(iOS는 형제 Modal이면 위에 안 뜸, 안드로이드도 이 순서로 위에 뜸) */}
            <ReportSheet
              visible={reporting}
              targetType="photo"
              targetId={view.id}
              name={view.uploader?.name ?? '알 수 없음'}
              onClose={() => setReporting(false)}
              onDone={r => { setReporting(false); showToast(r.message); }}
            />
            {/* 이름은 view에서 읽음 — 창이 흐려지며 닫히는 동안에도 "○○님을 차단할까요?"가 비지 않게(view는 창이 다 닫힌 뒤에 비움) */}
            <BlockConfirmDialog
              visible={blocking}
              userId={view.uploader?.id ?? 0}
              name={view.uploader?.name ?? ''}
              onClose={() => setBlocking(false)}
              onDone={onBlocked}
              overDarkModal
            />
            {/* ★ v18.78 — 사진 삭제 확인(TEAM_ALBUM_DELETE_CONFIRM) */}
            <PhotoDeleteDialog
              visible={deleting}
              onConfirm={deleteViewed}
              onClose={() => setDeleting(false)}
              overDarkModal
            />
          </ActionMenuHost>
        )}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  headerBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: spacing.lg, paddingTop: 4, paddingBottom: spacing.xl, gap: 12 },
  bleed: { marginHorizontal: -spacing.lg },
  title: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  muted: { fontSize: 12, color: colors.textSecondary },
  chipRow: { gap: 6, paddingHorizontal: spacing.lg, paddingBottom: 2 },
  chip: { height: 34, paddingHorizontal: 13, borderRadius: 17, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FFFFFF', justifyContent: 'center' },
  chipOn: { backgroundColor: '#E8F3FF', borderColor: '#7DBBFF' },
  chipDarkOn: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 3 },
  cell: { width: SIDE, height: SIDE, backgroundColor: '#E9F1FA' },
  cellImg: { width: '100%', height: '100%' },
  stageTag: { position: 'absolute', left: 5, top: 5, height: 17, paddingHorizontal: 5, borderRadius: 4, justifyContent: 'center' },
  stageText: { fontSize: 9, fontWeight: '700', color: '#FFFFFF' },
  none: { padding: 40, textAlign: 'center', color: colors.textSecondary, fontSize: 14 },
  moreBtn: { height: 46, borderRadius: 12, borderWidth: 1, borderColor: '#BFDBFB', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  moreText: { color: colors.primaryDark, fontSize: 14, fontWeight: '700' },
  viewer: { flex: 1, backgroundColor: '#0B1426' },
  viewerTop: { marginTop: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 16, paddingRight: 8 },
  viewerActions: { flexDirection: 'row', alignItems: 'center' }, // ★ v18.78 — ⋯ · 닫기
  viewerStage: { height: 24, paddingHorizontal: 9, borderRadius: 6, justifyContent: 'center' },
  viewerStageText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  viewerBody: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 20 },
  viewerImg: { width: '100%', aspectRatio: 3 / 4, backgroundColor: '#0B1426' },
  viewerFoot: { paddingTop: 16, paddingHorizontal: 20, paddingBottom: 40, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'rgba(255,255,255,0.04)' },
  viewerName: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
  viewerSub: { fontSize: 12, color: 'rgba(255,255,255,0.7)' },
  saveBtn: { width: 44, height: 44, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  // ★ v18.66 — 올리는 중 표시 · 단계 선택 창
  uploadBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: spacing.lg, marginBottom: 8, paddingHorizontal: 12, height: 36, borderRadius: 10, backgroundColor: '#E8F3FF' },
  uploadBannerText: { fontSize: 13, fontWeight: '600', color: colors.primaryDark },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(16,42,86,0.4)' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: 28 },
  sheetTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  sheetSub: { fontSize: 13, color: colors.textSecondary, marginTop: 4 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.borderHairline },
  sheetDot: { width: 10, height: 10, borderRadius: 5 },
  sheetRowText: { fontSize: 15, color: colors.textPrimary },
  sheetCancel: { marginTop: 12, height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  sheetCancelText: { fontSize: 15, fontWeight: '600', color: colors.textSecondary },
});
