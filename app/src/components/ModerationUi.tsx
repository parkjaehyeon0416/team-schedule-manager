/**
 * ★ v18.78 — 신고·차단 공통 UI (Apple 1.2: 부적절한 콘텐츠 신고 + 다른 사용자 차단)
 *   디자인: REPORT_SHEET · REPORT_SHEET_ETC · REPORT_SHEET_DONE · BLOCK_CONFIRM
 *          (⋯ 메뉴 모양: TEAM_NOTICE_MENU_MINE · TEAM_NOTICE_MENU_OTHER · TEAM_ALBUM_VIEWER_MENU)
 *   쓰는 곳: 팀 공지(TeamNoticeListScreen) · 팀 앨범 사진 보기(TeamAlbumSiteScreen) · 팀 상세 팀원 메뉴(TeamDetailScreen)
 *   서버: POST /content-reports, POST /blocks (moderationApi.ts — reportContent / blockUser)
 *
 * ── 내보내는 것 ─────────────────────────────────────────────
 *  1) ReportSheet        신고 시트(아래에서 올라옴). 사유 5개 라디오 · '기타'면 자세한 내용(선택, 300자) · 안내 · [취소][신고하기].
 *                        [신고하기]는 사유를 골라야 켜지고, 누르면 reportContent를 직접 부름(보내는 중 빙글이, 닫기 막음).
 *                        실패하면 서버 메시지를 시트 안에 빨간 글씨로(하루 30건 429 · 대상 없음 404 · 내 것 422 등) — 시트는 그대로.
 *                        성공하면 onDone(result) — 부모가 visible=false로 닫고 토스트를 띄움(result.message).
 *                        디자인에 "이 사람도 차단" 선택이 없어서 그리지 않음(result.blocked는 서버 값 그대로 — 지금은 늘 false).
 *  2) BlockConfirmDialog 차단 확인 창. "{name}님을 차단할까요?" · 설명 · [취소][차단].
 *                        [차단]을 누르면 blockUser(userId)를 이 컴포넌트가 직접 부름(빙글이). 실패하면 서버 메시지를 창 안에.
 *                        성공하면 onDone({ userId, message }) — 부모가 visible=false로 닫고 토스트 + 목록 다시 불러오기.
 *  3) ActionMenuHost + MoreButton   ⋯ 버튼과 그 아래 작은 흰 메뉴(줄 높이 46, 빨간 줄 = danger, 줄 묶음 사이 6px 회색 띠).
 *                        메뉴는 Modal이 아니라 ActionMenuHost 안에 겹쳐 그림 → ⋯ 버튼이 어디(스크롤 목록 카드 안, 사진 보기 Modal
 *                        머리줄)에 있든 버튼 바로 아래(자리가 없으면 위)에 뜨고, 빈 곳을 누르거나 안드로이드 뒤로가기로 닫힘.
 *                        메뉴 줄을 누르면 메뉴가 먼저 닫히고 item.onPress가 불림(바로 ReportSheet를 열어도 됨 — Modal 겹침 문제 없음).
 *                        ActionMenu(메뉴 판 모양만) · useActionMenu(직접 만든 버튼에서 열기)도 내보냄.
 *  4) ModerationToast + useToast   REPORT_SHEET_DONE의 토스트(남색 반투명 + 청록 동그라미 체크, 누르면 닫힘).
 *  5) 도우미: reportBlockItems(신고하기 · ○○ 차단하기 두 줄), MENU_ICONS, REPORT_KIND_LABEL, MODAL_SWAP_DELAY
 *
 * ── 꼭 지킬 것 ─────────────────────────────────────────────
 *  - MoreButton은 반드시 ActionMenuHost 안에 둘 것. 화면 맨 바깥 <View style={styles.screen}>을
 *    <ActionMenuHost style={styles.screen}>으로 바꾸면 됨(사진 보기 Modal이면 그 Modal 안의 맨 바깥 View를 바꿈).
 *  - 다른 Modal(사진 보기 viewer 등) 위에서 신고 시트·차단 창을 띄울 땐 ReportSheet/BlockConfirmDialog를 그 Modal의
 *    "자식"으로 렌더할 것. iOS는 Modal 위에 형제 Modal을 띄우면 안 뜸(이미 다른 화면을 띄운 상태라 거절됨).
 *  - 아래 시트(BottomSheet — 팀 상세 팀원 메뉴)를 닫고 바로 이어서 ReportSheet/BlockConfirmDialog를 열 땐
 *    askKick처럼 MODAL_SWAP_DELAY만큼 기다린 뒤 visible=true(iOS는 닫히는 Modal이 있으면 새 Modal이 안 뜰 수 있음).
 *    ⋯ 메뉴(ActionMenuHost)에서 여는 건 Modal이 아니라 기다릴 필요 없음.
 *  - 사진 보기 Modal 안에서는 안드로이드 뒤로가기가 메뉴가 아니라 그 Modal의 onRequestClose로 감(BackHandler가 안 불림).
 *    ★ v18.78 — 그래서 Host에 apiRef를 주고 onRequestClose에서 메뉴가 열려 있으면 메뉴만 닫음:
 *      const viewerMenu = useRef<ActionMenuHandle>(null);
 *      <Modal onRequestClose={() => (viewerMenu.current?.isOpen() ? viewerMenu.current.close() : closeViewer())}>
 *        <ActionMenuHost apiRef={viewerMenu} ...>
 *
 * ── 사용 예: 팀 공지 카드 ⋯ (TEAM_NOTICE_MENU_MINE / _OTHER) ─────────
 *   const { toast, showToast, hideToast } = useToast();
 *   const [rep, setRep] = useState<TeamNotice | null>(null);   // 신고할 공지
 *   const [blk, setBlk] = useState<{ id: number; name: string } | null>(null);
 *   <ActionMenuHost style={styles.screen}>
 *     ...카드 머리줄 오른쪽...
 *     <MoreButton
 *       accessibilityLabel={`${n.author?.name} 공지 더보기`}
 *       style={{ marginTop: -6, marginRight: -8 }}
 *       items={() => {
 *         const manage: ActionMenuItem[] = [
 *           ...(canManage ? [{ key: 'pin', label: n.pinned ? '고정 해제' : '맨 위에 고정', icon: MENU_ICONS.pin, onPress: () => togglePin(n) }] : []),
 *           ...(n.can_delete ? [{ key: 'del', label: '삭제', icon: MENU_ICONS.delete, danger: true, onPress: () => remove(n) }] : []),
 *         ];
 *         return [...manage, ...reportBlockItems({
 *           afterManage: manage.length > 0,
 *           onReport: n.can_report ? () => setRep(n) : undefined,
 *           blockLabel: '작성자 차단하기',
 *           onBlock: n.can_block ? () => setBlk({ id: n.author!.id, name: n.author!.name }) : undefined,
 *         })];
 *       }}
 *     />
 *     <ModerationToast message={toast} onPress={hideToast} bottom={24} />
 *     <ReportSheet visible={!!rep} targetType="team_notice" targetId={rep?.id ?? 0} name={rep?.author?.name ?? ''}
 *       onClose={() => setRep(null)} onDone={r => { setRep(null); showToast(r.message); }} />
 *     <BlockConfirmDialog visible={!!blk} userId={blk?.id ?? 0} name={blk?.name ?? ''}
 *       onClose={() => setBlk(null)} onDone={r => { setBlk(null); showToast(r.message); load(); }} />
 *   </ActionMenuHost>
 *
 * ── 사용 예: 사진 보기 머리줄 ⋯ (TEAM_ALBUM_VIEWER_MENU) — viewer Modal 안 ─────
 *   <Modal visible={!!view} ...>
 *     <ActionMenuHost style={styles.viewer}>
 *       ...머리줄: <MoreButton dark menuRight={12} menuGap={8} items={reportBlockItems({ onReport, onBlock, blockLabel: '올린 사람 차단하기' })} />
 *       <ModerationToast message={toast} onPress={hideToast} bottom={40} />
 *       <ReportSheet ... targetType="photo" targetId={view.id} name={view.uploader?.name ?? ''} />   ← viewer Modal의 자식
 *       <BlockConfirmDialog ... />                                                              ← viewer Modal의 자식
 *     </ActionMenuHost>
 *   </Modal>
 *
 * ── 사용 예: 팀원 신고 (TEAM_DETAIL_REPORT_USER) ─────
 *   <ReportSheet visible={!!repUser} targetType="user" targetId={repUser.id} teamId={team.id} name={repUser.name} ... />
 *   → 신고 대상 줄: "사용자 · 오가상". targetType 'user'면 teamId 필수(서버 검증).
 */
import React, { createContext, useCallback, useContext, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  View, Text, TextInput, Pressable, Modal, ScrollView, KeyboardAvoidingView, Keyboard, ActivityIndicator,
  StyleSheet, Platform, BackHandler, AccessibilityInfo,
} from 'react-native';
import type { StyleProp, ViewStyle, ViewProps } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import ModalBottomSafeArea, { MODAL_UNDER_SYSTEM_BARS } from './ModalBottomSafeArea';
import {
  reportContent, blockUser, REPORT_REASONS, REPORT_DETAIL_MAX,
  type ReportReason, type ReportResult, type ReportTargetType,
} from '../api/moderationApi';
import { colors } from '../theme/designTokens';

/* ────────────────────────────── 공통 도우미 ────────────────────────────── */

/** 신고 대상 줄의 종류 글자 — "공지 · 김팀장" / "사진 · 오가상" / "사용자 · 오가상" (디자인 openReport의 kind) */
export const REPORT_KIND_LABEL: Record<ReportTargetType, string> = {
  team_notice: '공지',
  photo: '사진',
  user: '사용자',
};

/** ⋯ 메뉴 아이콘(MaterialCommunityIcons) — 디자인 SVG와 같은 모양 */
export const MENU_ICONS = {
  pin: 'pin-outline', // 맨 위에 고정 / 고정 해제(디자인은 둘 다 같은 핀)
  delete: 'trash-can-outline',
  report: 'alert-outline', // 세모 느낌표
  block: 'cancel', // 동그라미 빗금
} as const;

/** ★ v18.78 — 아래 시트(Modal)를 닫고 다른 Modal을 이어서 열 때 기다릴 시간(ms). TeamDetailScreen askKick과 같은 값
 *  (iOS 슬라이드 닫힘 300~500ms라 여유 있게 500, 안드로이드는 Dialog 방식이라 320) */
export const MODAL_SWAP_DELAY = Platform.OS === 'ios' ? 500 : 320;

/** 실패 응답 → 보여 줄 문구. 서버 메시지가 있으면 그대로(하루 신고 한도·요청 과다 429, 대상 없음 404, 내 것 422 등) */
function errorText(e: any, fallback: string): string {
  const res = e?.response;
  const msg = res?.data?.message;
  if (typeof msg === 'string' && msg.trim()) return msg;
  if (res?.status === 429) return '요청이 너무 많아요. 잠시 후 다시 시도해주세요.';
  if (!res) return '인터넷 연결을 확인하고 다시 시도해주세요.';
  return fallback;
}

function ErrorLine({ children, center }: { children: string; center?: boolean }) {
  return (
    <View style={[s.errRow, center && s.errRowCenter]} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Icon name="information-outline" size={13} color={colors.danger} />
      <Text style={[s.errText, center && s.errTextCenter]}>{children}</Text>
    </View>
  );
}

/* ────────────────────────────── 1) 신고 시트 ────────────────────────────── */

export type ReportDone = ReportResult & {
  /** 토스트에 띄울 문구 — 서버 문구("신고를 접수했어요. 운영자가 24시간 안에 확인할게요." / "이미 접수된 신고예요. …"),
   *  없으면 디자인 문구 "신고가 접수됐어요" */
  message: string;
};

export type ReportSheetProps = {
  visible: boolean;
  /** 'team_notice'(공지) | 'photo'(팀 앨범 사진 — site_files id) | 'user'(팀원) */
  targetType: ReportTargetType;
  /** 공지 id / 사진 id / 사용자 id */
  targetId: number;
  /** targetType이 'user'일 때 필수 — 어느 팀에서 신고했는지 */
  teamId?: number;
  /** 작성자 · 올린 사람 · 사용자 이름 → 신고 대상 줄 "공지 · {name}" */
  name: string;
  /** 대상 종류 글자를 바꾸고 싶을 때만(기본: 공지 / 사진 / 사용자) */
  kindLabel?: string;
  /** 취소 · 배경 누르기 · 뒤로가기 (보내는 중에는 불리지 않음) */
  onClose: () => void;
  /** 접수 성공 — 부모가 visible=false로 닫고 showToast(result.message). result.blocked = 함께 차단됐는지(지금 UI엔 선택 없음) */
  onDone: (result: ReportDone) => void;
};

export function ReportSheet({ visible, targetType, targetId, teamId, name, kindLabel, onClose, onDone }: ReportSheetProps) {
  const insets = useSafeAreaInsets();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [detail, setDetail] = useState('');
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState('');
  // 다시 그려지기 전 연타로 신고가 두 번 나가지 않게(하루 30건 한도를 헛되이 쓰지 않게)
  const inFlight = useRef(false);
  const scrollRef = useRef<ScrollView>(null);
  const detailY = useRef(0);
  const detailFocused = useRef(false);

  // 열 때마다 새로 — 사유 · 자세한 내용 · 오류 비움
  useEffect(() => {
    if (visible) {
      setReason(null);
      setDetail('');
      setErr('');
    }
  }, [visible, targetType, targetId]);

  // 작은 화면에서 키보드가 올라와 시트가 줄어들면 '자세한 내용' 칸이 보이게 그 위치로 스크롤
  const scrollToDetail = useCallback(() => {
    setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, detailY.current - 8), animated: true }), 60);
  }, []);
  useEffect(() => {
    if (!visible) return;
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      if (detailFocused.current) scrollToDetail();
    });
    return () => sub.remove();
  }, [visible, scrollToDetail]);

  const etc = reason === 'etc';
  const kind = kindLabel ?? REPORT_KIND_LABEL[targetType];

  const close = () => {
    if (!inFlight.current) onClose();
  };
  // 키보드가 올라와 있으면 배경을 눌러도 먼저 키보드만 내림(바로 닫히면 쓰던 내용이 사라짐 — ReauthSheet와 같음)
  const onBackdrop = () => {
    if (Keyboard.isVisible()) Keyboard.dismiss();
    else close();
  };

  const pick = (r: ReportReason) => {
    if (inFlight.current) return;
    setReason(r);
    setErr('');
  };

  const send = async () => {
    if (!reason || inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setErr('');
    try {
      // 자세한 내용은 '기타'일 때만 보임 → 보이는 칸의 글만 보냄(다른 사유로 바꾸면 숨은 글은 안 보냄)
      const r = await reportContent({
        target_type: targetType,
        target_id: targetId,
        team_id: teamId,
        reason,
        detail: etc ? detail : undefined,
      });
      Keyboard.dismiss();
      // ★ v18.78 — 토스트는 디자인 문구 그대로(REPORT_SHEET_DONE). 서버 문구(r.message)는 쓰지 않음
      onDone({ ...r, message: '신고가 접수됐어요' });
    } catch (e: any) {
      setErr(errorText(e, '신고를 보내지 못했어요. 잠시 후 다시 시도해주세요.'));
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  return (
    // 입력칸이 있는 시트 — MODAL_UNDER_SYSTEM_BARS를 쓰지 않음(안드로이드가 창을 키보드만큼 줄여 주게, ModalBottomSafeArea 설명 참고)
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      {/* 키보드 피하기는 화면 전체를 덮는 맨 바깥 틀에서(시트 안에 두면 iOS에서 0만큼만 올라감 — v18.73).
          키보드만큼 줄어든 뒤에도 시트가 상단 바 아래에서 멈추게 paddingTop(디자인: 위쪽 어두운 띠 최소 40) */}
      <KeyboardAvoidingView style={[s.wrap, { paddingTop: Math.max(insets.top, 40) }]} behavior="padding">
        <Pressable style={s.backdrop} onPress={onBackdrop} accessibilityLabel="닫기" />
        {/* 흰 판 아래 여백 = 28 + 기기 하단 바와 겹치는 높이(ModalBottomSafeArea — iOS Modal 안에서도 맞음) */}
        <ModalBottomSafeArea style={s.sheet} accessibilityViewIsModal accessibilityLabel="신고하기" onAccessibilityEscape={close}>
          <View style={s.handle} />
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={s.body}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            <View style={s.head}>
              <Text style={s.title} accessibilityRole="header">신고하기</Text>
              <View style={s.targetChip}>
                <Text style={s.targetKey}>신고 대상</Text>
                <Text style={s.targetVal} numberOfLines={1}>{kind} · {name}</Text>
              </View>
            </View>

            <Text style={s.reasonLead}>신고 사유를 골라 주세요</Text>
            <View style={s.reasons} accessibilityRole="radiogroup" accessibilityLabel="신고 사유">
              {REPORT_REASONS.map(r => {
                const on = reason === r.key;
                return (
                  <Pressable
                    key={r.key}
                    onPress={() => pick(r.key)}
                    disabled={sending}
                    style={[s.reason, on && s.reasonOn]}
                    accessibilityRole="radio"
                    accessibilityLabel={r.label}
                    accessibilityState={{ checked: on, disabled: sending }}
                  >
                    <View style={on ? s.radioOn : s.radioOff} />
                    <Text style={[s.reasonText, on && s.reasonTextOn]}>{r.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            {/* REPORT_SHEET_ETC — '기타'를 고르면 자세한 내용(선택) */}
            {etc && (
              <View style={s.detailBox} onLayout={e => { detailY.current = e.nativeEvent.layout.y; }}>
                <View style={s.detailHead}>
                  <Text style={s.detailLabel}>자세한 내용</Text>
                  <Text style={s.detailCount}>선택 · {detail.length} / {REPORT_DETAIL_MAX}</Text>
                </View>
                <TextInput
                  accessibilityLabel="자세한 내용"
                  style={s.detailInput}
                  value={detail}
                  onChangeText={v => setDetail(v.slice(0, REPORT_DETAIL_MAX))}
                  placeholder="어떤 점이 문제인지 적어 주세요"
                  placeholderTextColor="#9AACC4"
                  multiline
                  maxLength={REPORT_DETAIL_MAX}
                  textAlignVertical="top"
                  editable={!sending}
                  onFocus={() => {
                    detailFocused.current = true;
                    if (Keyboard.isVisible()) scrollToDetail();
                  }}
                  onBlur={() => { detailFocused.current = false; }}
                />
              </View>
            )}

            <View style={s.info}>
              <Icon name="shield-check-outline" size={16} color={colors.primaryDark} style={s.infoIcon} />
              <Text style={s.infoText}>신고 내용은 운영자에게 전달되고 24시간 안에 확인해요. 신고한 사실은 상대에게 알려지지 않아요.</Text>
            </View>
          </ScrollView>

          {!!err && <ErrorLine>{err}</ErrorLine>}

          {/* 버튼 줄은 스크롤 밖 — 키보드가 올라와도 [신고하기]가 늘 보임 */}
          <View style={s.btns}>
            <Pressable
              onPress={close}
              disabled={sending}
              style={s.btnCancel}
              accessibilityRole="button"
              accessibilityState={{ disabled: sending }}
            >
              <Text style={s.btnCancelText}>취소</Text>
            </Pressable>
            <Pressable
              onPress={send}
              disabled={!reason || sending}
              style={[s.btnSubmit, !reason && s.btnSubmitOff]}
              accessibilityRole="button"
              accessibilityLabel="신고하기"
              accessibilityState={{ disabled: !reason || sending, busy: sending }}
            >
              {sending ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.btnSubmitText}>신고하기</Text>}
            </Pressable>
          </View>
        </ModalBottomSafeArea>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/* ────────────────────────────── 2) 차단 확인 창 ────────────────────────────── */

export type BlockConfirmDialogProps = {
  visible: boolean;
  /** 차단할 사람 id(공지 author.id · 사진 uploader.id · 팀원 id) */
  userId: number;
  /** 제목 "{name}님을 차단할까요?" */
  name: string;
  /** 취소 · 뒤로가기 (차단 요청 중에는 불리지 않음) */
  onClose: () => void;
  /** 차단 성공 — 부모가 visible=false로 닫고 showToast(result.message) 후 목록을 다시 불러옴
   *  (차단한 사람의 공지·사진이 숨겨짐). message = 서버 문구, 없으면 디자인 문구 "{name}님을 차단했어요" */
  onDone: (result: { userId: number; message: string }) => void;
  /** ★ v18.78 — 검은 사진 보기(Modal) 위에 띄울 때 true: 안드로이드 하단 바 뒤까지 그리지 않음
   *  (바 버튼이 밝은 화면용 어두운 색이라 검은 바탕에서 안 보임 — ModalBottomSafeArea 설명 참고) */
  overDarkModal?: boolean;
};

// ★ v18.78 — 검은 사진 보기 위의 확인 창 Modal 속성(상단 바만 덮고 하단 바는 피함)
const OVER_DARK_MODAL = { statusBarTranslucent: true } as const;

export function BlockConfirmDialog({ visible, userId, name, onClose, onDone, overDarkModal }: BlockConfirmDialogProps) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const inFlight = useRef(false);

  useEffect(() => {
    if (visible) setErr('');
  }, [visible, userId]);

  const close = () => {
    if (!inFlight.current) onClose();
  };

  // 차단 요청은 이 창이 직접 보냄(blockUser) — 부모는 결과만 받음
  const doBlock = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setErr('');
    try {
      await blockUser(userId);
      // ★ v18.78 — 토스트는 디자인 문구 그대로("{이름}님을 차단했어요"). 서버 문구는 쓰지 않음
      onDone({ userId, message: `${name}님을 차단했어요` });
    } catch (e: any) {
      setErr(errorText(e, '차단하지 못했어요. 잠시 후 다시 시도해주세요.'));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    // 입력칸 없는 확인 창 — 어두운 배경이 기기 상단·하단 바 뒤까지(팀원 내보내기 확인 창과 같은 틀)
    <Modal transparent {...(overDarkModal ? OVER_DARK_MODAL : MODAL_UNDER_SYSTEM_BARS)} visible={visible} animationType="fade" onRequestClose={close}>
      <View style={s.dim}>
        <View style={s.dialog} accessibilityRole="alert" accessibilityViewIsModal accessibilityLabel="차단 확인" onAccessibilityEscape={close}>
          <View style={s.dialogIcon}>
            <Icon name={MENU_ICONS.block} size={26} color={colors.danger} />
          </View>
          <Text style={s.dialogTitle}>{name}님을 차단할까요?</Text>
          <Text style={s.dialogDesc}>
            차단하면 이 사람이 쓴 공지 · 올린 사진 · 팀 활동이 나에게 보이지 않아요. 상대에게는 알려지지 않고, 내정보 › 차단한 사용자에서 언제든 풀 수 있어요.
          </Text>
          {!!err && <ErrorLine center>{err}</ErrorLine>}
          <View style={s.dialogBtns}>
            <Pressable
              onPress={close}
              disabled={busy}
              style={[s.dialogBtn, s.dialogCancel]}
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
            >
              <Text style={[s.dialogBtnText, s.dialogCancelText]}>취소</Text>
            </Pressable>
            <Pressable
              onPress={doBlock}
              disabled={busy}
              style={[s.dialogBtn, s.dialogDanger]}
              accessibilityRole="button"
              accessibilityLabel="차단"
              accessibilityState={{ disabled: busy, busy }}
            >
              {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={[s.dialogBtnText, s.dialogDangerText]}>차단</Text>}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/* ─────────────────── 2-1) ★ v18.78 사진 삭제 확인 창 (TEAM_ALBUM_DELETE_CONFIRM) ─────────────────── */

export type PhotoDeleteDialogProps = {
  visible: boolean;
  /** 실제 삭제 요청. 실패하면 throw → 창 안에 빨간 글자(서버 메시지)로 보이고 창은 그대로 */
  onConfirm: () => Promise<void>;
  /** 취소 · 뒤로가기 (삭제 요청 중에는 불리지 않음) */
  onClose: () => void;
  /** 검은 사진 보기 위에 띄울 때 true(BlockConfirmDialog와 같음) */
  overDarkModal?: boolean;
};

/** 팀 앨범 사진 보기의 [사진 삭제] 확인 — 디자인: 검은 배경 55% · 휴지통 아이콘 · "이 사진을 삭제할까요?" · [취소] [삭제] */
export function PhotoDeleteDialog({ visible, onConfirm, onClose, overDarkModal }: PhotoDeleteDialogProps) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const inFlight = useRef(false);

  useEffect(() => {
    if (visible) setErr('');
  }, [visible]);

  const close = () => {
    if (!inFlight.current) onClose();
  };

  const doDelete = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setErr('');
    try {
      await onConfirm();
    } catch (e: any) {
      setErr(errorText(e, '사진을 삭제하지 못했어요. 잠시 후 다시 시도해주세요.'));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <Modal transparent {...(overDarkModal ? OVER_DARK_MODAL : MODAL_UNDER_SYSTEM_BARS)} visible={visible} animationType="fade" onRequestClose={close}>
      <View style={[s.dim, s.dimBlack]}>
        <View style={[s.dialog, s.dialogOnBlack]} accessibilityRole="alert" accessibilityViewIsModal accessibilityLabel="사진 삭제 확인" onAccessibilityEscape={close}>
          <View style={s.dialogIcon}>
            <Icon name={MENU_ICONS.delete} size={26} color={colors.danger} />
          </View>
          <Text style={s.dialogTitle}>이 사진을 삭제할까요?</Text>
          <Text style={s.dialogDesc}>팀 앨범과 현장 · 일정 사진에서 함께 지워지고, 되돌릴 수 없어요.</Text>
          {!!err && <ErrorLine center>{err}</ErrorLine>}
          <View style={s.dialogBtns}>
            <Pressable
              onPress={close}
              disabled={busy}
              style={[s.dialogBtn, s.dialogCancel]}
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
            >
              <Text style={[s.dialogBtnText, s.dialogCancelText]}>취소</Text>
            </Pressable>
            <Pressable
              onPress={doDelete}
              disabled={busy}
              style={[s.dialogBtn, s.dialogDanger]}
              accessibilityRole="button"
              accessibilityLabel="삭제"
              accessibilityState={{ disabled: busy, busy }}
            >
              {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={[s.dialogBtnText, s.dialogDangerText]}>삭제</Text>}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/* ────────────────────────────── 3) ⋯ 작은 메뉴 ────────────────────────────── */

export type ActionMenuItem = {
  key: string;
  label: string;
  /** MaterialCommunityIcons 이름(MENU_ICONS 참고). 없으면 글자만 */
  icon?: string;
  /** 빨간 줄(삭제 · 차단하기) */
  danger?: boolean;
  /** 이 줄 위에 6px 회색 띠 — 내 글 관리 줄(고정·삭제)과 신고·차단 줄 사이(디자인 x.both) */
  groupStart?: boolean;
  onPress: () => void;
};

const MENU_ROW_H = 46;
const MENU_BAND_H = 6;
const MENU_MIN_W = 186;
const MENU_EDGE = 8; // 화면 가장자리와 띄울 최소 거리

const menuHeight = (items: ActionMenuItem[]) =>
  items.reduce((h, it, i) => h + MENU_ROW_H + (it.groupStart && i > 0 ? MENU_BAND_H : 0), 2 /* 테두리 위아래 */);

/** 신고하기 · ○○ 차단하기 두 줄(디자인 공통). onReport/onBlock이 없으면(can_report·can_block false) 그 줄은 뺌 */
export function reportBlockItems({ onReport, onBlock, blockLabel = '차단하기', afterManage = false }: {
  onReport?: () => void;
  onBlock?: () => void;
  /** '작성자 차단하기'(공지) · '올린 사람 차단하기'(사진) · '차단하기'(팀원) */
  blockLabel?: string;
  /** 앞에 고정·삭제 같은 관리 줄이 있으면 true → 신고 줄 위에 회색 띠 */
  afterManage?: boolean;
}): ActionMenuItem[] {
  const out: ActionMenuItem[] = [];
  if (onReport) out.push({ key: 'report', label: '신고하기', icon: MENU_ICONS.report, groupStart: afterManage, onPress: onReport });
  if (onBlock) out.push({ key: 'block', label: blockLabel, icon: MENU_ICONS.block, danger: true, groupStart: afterManage && !onReport, onPress: onBlock });
  return out;
}

/** 메뉴 판 모양만(위치는 style로). 보통은 ActionMenuHost + MoreButton을 쓰고, 이미 자기 위치 계산이 있는 화면에서만 직접 씀 */
export function ActionMenu({ items, onClose, style }: {
  items: ActionMenuItem[];
  /** 줄을 누르면 먼저 불림(메뉴 닫기) → 그다음 item.onPress */
  onClose: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[s.menu, style]} accessibilityRole="menu">
      {/* 둥근 모서리 자르기는 안쪽에서(바깥에 overflow hidden을 주면 iOS 그림자가 잘림) */}
      <View style={s.menuClip}>
        {items.map((it, i) => (
          <React.Fragment key={it.key}>
            {it.groupStart && i > 0 && <View style={s.menuBand} />}
            <Pressable
              onPress={() => { onClose(); it.onPress(); }}
              style={({ pressed }) => [s.menuRow, i > 0 && s.menuRowLine, pressed && s.menuRowPressed]}
              accessibilityRole="menuitem"
              accessibilityLabel={it.label}
            >
              {!!it.icon && <Icon name={it.icon} size={17} color={it.danger ? colors.danger : colors.textPrimary} />}
              <Text style={[s.menuText, it.danger && s.menuTextDanger]} numberOfLines={1}>{it.label}</Text>
            </Pressable>
          </React.Fragment>
        ))}
      </View>
    </View>
  );
}

type OpenOptions = {
  /** 버튼 아래와 메뉴 사이 간격(기본 0 — 공지 카드. 사진 보기 머리줄은 8) */
  gap?: number;
  /** 메뉴 오른쪽 끝을 Host 오른쪽에서 이만큼 띄워 고정(기본: ⋯ 버튼 오른쪽 끝 + 2 — 공지 카드. 사진 보기는 12) */
  right?: number;
};

type ActionMenuApi = {
  /** trigger(⋯ 버튼 View) 아래에 메뉴를 엶 — trigger는 이 Host 안에 있어야 함 */
  open: (trigger: View | null, items: ActionMenuItem[], opts?: OpenOptions) => void;
  close: () => void;
};

const MenuCtx = createContext<ActionMenuApi | null>(null);

/** 직접 만든 버튼에서 메뉴를 열 때: const menu = useActionMenu(); menu?.open(btnRef.current, items) */
export function useActionMenu(): ActionMenuApi | null {
  return useContext(MenuCtx);
}

/** ★ v18.78 — Modal 안의 Host를 부모가 다룰 때(apiRef): 메뉴가 열려 있는지 · 닫기 */
export type ActionMenuHandle = { isOpen: () => boolean; close: () => void };

/**
 * ⋯ 메뉴를 그릴 자리. 화면(또는 사진 보기 Modal 안) 맨 바깥 View 대신 씀 — View와 같은 props.
 *   메뉴가 열리면 Host 전체를 덮는 투명 층(빈 곳 누르면 닫힘) + 버튼 바로 아래 흰 메뉴를 맨 위에 그림.
 *   위치는 버튼과 Host를 같은 기준(measureInWindow)으로 재서 뺌 → 스크롤 · 상단 바 · Modal 여부와 상관없이 맞음.
 *   ★ v18.78 — apiRef: Modal 안에 둘 때 그 Modal의 onRequestClose에서 메뉴가 열려 있으면 메뉴만 닫게(아래 뒤로가기 설명 참고)
 */
export function ActionMenuHost({ children, apiRef, ...viewProps }: ViewProps & { apiRef?: React.Ref<ActionMenuHandle> }) {
  const hostRef = useRef<View>(null);
  const [menu, setMenu] = useState<{ items: ActionMenuItem[]; top: number; right: number } | null>(null);

  const close = useCallback(() => setMenu(null), []);
  useImperativeHandle(apiRef, () => ({ isOpen: () => menu !== null, close }), [menu, close]);

  // ★ v18.78 — 화면을 떠나면(알림을 눌러 새 화면이 위에 쌓이는 등) 메뉴를 닫음. 열린 채 남으면 아래 뒤로가기 처리가
  //   React Navigation 것보다 나중에 등록돼 먼저 불려서, 새 화면의 첫 뒤로가기를 안 보이는 메뉴 닫기로 먹어 버림
  const isFocused = useIsFocused();
  useEffect(() => { if (!isFocused) setMenu(null); }, [isFocused]);

  const open = useCallback((trigger: View | null, items: ActionMenuItem[], opts?: OpenOptions) => {
    const host = hostRef.current;
    if (!trigger || !host || items.length === 0) return;
    trigger.measureInWindow((tx, ty, tw, th) => {
      host.measureInWindow((hx, hy, hw, hh) => {
        if (![tx, ty, tw, th, hx, hy, hw, hh].every(Number.isFinite) || hw <= 0 || hh <= 0) return;
        const gap = opts?.gap ?? 0;
        const h = menuHeight(items);
        const x = tx - hx;
        const y = ty - hy;
        let top = y + th + gap;
        // 아래 자리가 모자라면(목록 맨 아래 카드) 버튼 위로, 그것도 안 되면 화면 안에 들어오게
        if (top + h > hh - MENU_EDGE) {
          const above = y - gap - h;
          top = above >= MENU_EDGE ? above : Math.max(MENU_EDGE, hh - h - MENU_EDGE);
        }
        const want = opts?.right ?? hw - (x + tw) + 2;
        const right = Math.max(MENU_EDGE, Math.min(want, hw - MENU_MIN_W - MENU_EDGE));
        setMenu({ items, top, right });
      });
    });
  }, []);

  // 안드로이드 뒤로가기 → 메뉴만 닫음(화면은 그대로). Modal 안에서는 Modal의 onRequestClose로 가서 여기 안 옴
  // (★ v18.78 — 그래서 Modal 안의 Host는 apiRef를 주고, 부모가 onRequestClose에서 isOpen()이면 close()만 부름)
  useEffect(() => {
    if (!menu) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setMenu(null);
      return true;
    });
    return () => sub.remove();
  }, [menu]);

  const api = useMemo(() => ({ open, close }), [open, close]);

  return (
    <View ref={hostRef} collapsable={false} {...viewProps}>
      <MenuCtx.Provider value={api}>{children}</MenuCtx.Provider>
      {menu && (
        <View style={s.menuLayer} onAccessibilityEscape={close}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="메뉴 닫기" />
          <ActionMenu items={menu.items} onClose={close} style={[s.menuPos, { top: menu.top, right: menu.right }]} />
        </View>
      )}
    </View>
  );
}

export type MoreButtonProps = {
  /** 메뉴 줄들. 누를 때 최신 상태로 만들도록 함수로 줘도 됨 */
  items: ActionMenuItem[] | (() => ActionMenuItem[]);
  /** 화면 읽기 이름 — 예) '김철수 공지 더보기'(디자인 menuLabel) · 사진 보기는 '더보기' */
  accessibilityLabel?: string;
  /** 어두운 바탕(사진 보기) — 44×44 흰 아이콘 24. 기본은 공지 카드 — 36×36 회색 아이콘 20 */
  dark?: boolean;
  /** 버튼 아래와 메뉴 사이 간격(기본 0, 사진 보기 머리줄은 8) */
  menuGap?: number;
  /** 메뉴 오른쪽 끝을 Host 오른쪽에서 이만큼 띄워 고정(기본: 버튼 오른쪽 끝에 맞춤, 사진 보기는 12) */
  menuRight?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** ⋯ 버튼 — ActionMenuHost 안 어디에 두든 누르면 바로 아래에 메뉴가 뜸 */
export function MoreButton({ items, accessibilityLabel = '더보기', dark, menuGap, menuRight, disabled, style }: MoreButtonProps) {
  const ref = useRef<View>(null);
  const menu = useContext(MenuCtx);
  const onPress = () => {
    if (!menu) {
      if (__DEV__) console.warn('MoreButton은 ActionMenuHost 안에 넣어야 메뉴가 열려요');
      return;
    }
    const list = typeof items === 'function' ? items() : items;
    menu.open(ref.current, list, { gap: menuGap, right: menuRight });
  };
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      disabled={disabled}
      hitSlop={4}
      style={({ pressed }) => [s.more, dark && s.moreDark, pressed && (dark ? s.morePressedDark : s.morePressed), style]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
    >
      <Icon name="dots-horizontal" size={dark ? 24 : 20} color={dark ? '#FFFFFF' : colors.textSecondary} />
    </Pressable>
  );
}

/* ────────────────────────────── 4) 토스트 ────────────────────────────── */

/** 토스트 상태 — showToast(문구)면 2.2초 뒤 저절로 사라짐(화면을 떠나면 타이머 정리) */
export function useToast(duration = 2200) {
  const [toast, setToast] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const showToast = useCallback((t: string) => {
    setToast(t);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(''), duration);
  }, [duration]);
  const hideToast = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setToast('');
  }, []);
  return { toast, showToast, hideToast };
}

/** REPORT_SHEET_DONE 토스트 — 화면 아래(기본 24, 사진 보기 Modal은 40)에 뜨고 누르면 닫힘. 빈 문구면 안 그림 */
export function ModerationToast({ message, onPress, bottom = 24, style }: {
  message: string;
  onPress?: () => void;
  bottom?: number;
  style?: StyleProp<ViewStyle>;
}) {
  // iOS VoiceOver는 accessibilityLiveRegion을 몰라서 직접 읽어 줌
  useEffect(() => {
    if (message && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
  }, [message]);
  if (!message) return null;
  return (
    <Pressable
      onPress={onPress}
      style={[s.toast, { bottom }, style]}
      accessibilityLiveRegion="polite"
      accessibilityLabel={message}
    >
      <View style={s.toastCheck}>
        <Icon name="check-bold" size={14} color="#FFFFFF" />
      </View>
      <Text style={s.toastText}>{message}</Text>
    </Pressable>
  );
}

/* ────────────────────────────── 스타일 (디자인 값 그대로) ────────────────────────────── */

const s = StyleSheet.create({
  // 신고 시트 틀 — TeamUi BottomSheet · ReauthSheet와 같은 짜임 + 디자인 값(위 모서리 24, 아래 28, 간격 14)
  wrap: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(16,42,86,0.45)' },
  sheet: {
    flexShrink: 1, backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingTop: 10, paddingHorizontal: 20, paddingBottom: 28, gap: 14,
    shadowColor: '#102A56', shadowOpacity: 0.15, shadowRadius: 15, shadowOffset: { width: 0, height: -10 },
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#D5DFEB' },
  body: { gap: 14 },
  head: { gap: 6 },
  title: { fontSize: 20, fontWeight: '700', color: colors.textPrimary },
  targetChip: {
    alignSelf: 'flex-start', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 6,
    height: 28, paddingHorizontal: 10, borderRadius: 8, backgroundColor: '#F1F4F8',
  },
  targetKey: { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  targetVal: { flexShrink: 1, fontSize: 13, fontWeight: '700', color: '#3B4F70' },
  reasonLead: { fontSize: 14, fontWeight: '700', color: colors.textPrimary, marginBottom: -4 },
  reasons: { gap: 6 },
  reason: {
    height: 50, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14,
    borderRadius: 12, borderWidth: 1, borderColor: '#E3ECF6', backgroundColor: '#FFFFFF',
  },
  reasonOn: { borderColor: '#7DBBFF', backgroundColor: '#F3F9FF' },
  reasonText: { fontSize: 15, fontWeight: '500', color: colors.textPrimary },
  reasonTextOn: { fontWeight: '700' },
  radioOn: { width: 20, height: 20, borderRadius: 10, borderWidth: 6, borderColor: colors.primary },
  radioOff: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: '#C5D5E8' },
  detailBox: { gap: 6 },
  detailHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  detailLabel: { fontSize: 13, fontWeight: '600', color: colors.textPrimary },
  detailCount: { fontSize: 13, fontWeight: '500', color: colors.muted },
  // 디자인 textarea rows=3(글자 14 · 줄 1.5 · 위아래 12) ≈ 90
  detailInput: {
    height: 90, borderWidth: 1, borderColor: colors.border, borderRadius: 12, backgroundColor: '#FFFFFF',
    paddingTop: 12, paddingBottom: 12, paddingHorizontal: 14, fontSize: 14, color: colors.textPrimary,
  },
  info: {
    flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingVertical: 12, paddingHorizontal: 14,
    borderRadius: 12, backgroundColor: colors.background,
  },
  infoIcon: { marginTop: 2 },
  infoText: { flex: 1, fontSize: 13, lineHeight: 20, color: '#3B4F70' },
  errRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: -4 },
  errRowCenter: { alignSelf: 'stretch', justifyContent: 'center', marginTop: 0 },
  errText: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.danger },
  errTextCenter: { flex: 0, flexShrink: 1, textAlign: 'center' },
  btns: { flexDirection: 'row', gap: 8 },
  btnCancel: {
    flex: 1, height: 52, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
  },
  btnCancelText: { fontSize: 16, fontWeight: '800', color: '#3B4F70' },
  btnSubmit: { flex: 2, height: 52, borderRadius: 14, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' },
  btnSubmitOff: { backgroundColor: '#F4C6C8' },
  btnSubmitText: { fontSize: 16, fontWeight: '800', color: '#FFFFFF' },

  // 차단 확인 창 — 팀원 내보내기 확인 창(TeamDetailScreen)과 같은 값
  dim: { flex: 1, backgroundColor: 'rgba(16,42,86,0.45)', justifyContent: 'center', padding: 24 },
  dialog: {
    backgroundColor: '#FFFFFF', borderRadius: 20, paddingTop: 24, paddingHorizontal: 22, paddingBottom: 20, alignItems: 'center', gap: 10,
    shadowColor: '#102A56', shadowOpacity: 0.25, shadowRadius: 25, shadowOffset: { width: 0, height: 20 }, elevation: 8,
  },
  // ★ v18.78 사진 삭제 확인 창(TEAM_ALBUM_DELETE_CONFIRM) — 검은 사진 보기 위라 배경 검정 55% · 그림자도 검정
  dimBlack: { backgroundColor: 'rgba(0,0,0,0.55)' },
  dialogOnBlack: { shadowColor: '#000000', shadowOpacity: 0.35 },
  dialogIcon: { width: 52, height: 52, borderRadius: 16, backgroundColor: '#FFECEC', alignItems: 'center', justifyContent: 'center' },
  dialogTitle: { marginTop: 4, fontSize: 18, fontWeight: '800', color: colors.textPrimary, textAlign: 'center' },
  dialogDesc: { fontSize: 14, lineHeight: 22, color: colors.textSecondary, textAlign: 'center' },
  dialogBtns: { flexDirection: 'row', gap: 8, alignSelf: 'stretch', marginTop: 8 },
  dialogBtn: { flex: 1, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  dialogCancel: { borderWidth: 1, borderColor: colors.border, backgroundColor: '#FFFFFF' },
  dialogBtnText: { fontSize: 15, fontWeight: '700' },
  dialogCancelText: { color: '#3B4F70' },
  dialogDanger: { backgroundColor: colors.danger },
  dialogDangerText: { color: '#FFFFFF' },

  // ⋯ 메뉴 — 최소 폭 186 · 모서리 14 · 그림자 0 12 32 rgba(16,42,86,.22) + 1px 테두리
  // 층은 형제(고정 버튼 elevation 6 등)보다 위에(안드로이드는 elevation이 그리는 순서를 정함, 바탕이 없어 그림자는 안 생김)
  menuLayer: { ...StyleSheet.absoluteFill, zIndex: 100, elevation: 24 },
  menuPos: { position: 'absolute' },
  menu: {
    minWidth: MENU_MIN_W, backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: 'rgba(16,42,86,0.06)',
    shadowColor: '#102A56', shadowOpacity: 0.22, shadowRadius: 16, shadowOffset: { width: 0, height: 12 }, elevation: 12,
  },
  menuClip: { borderRadius: 13, overflow: 'hidden' },
  menuRow: { height: MENU_ROW_H, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, backgroundColor: '#FFFFFF' },
  menuRowLine: { borderTopWidth: 1, borderTopColor: colors.borderHairline },
  menuRowPressed: { backgroundColor: '#F3F8FE' },
  menuBand: { height: MENU_BAND_H, backgroundColor: '#F3F6FA' },
  menuText: { fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  menuTextDanger: { color: colors.danger },
  more: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  moreDark: { width: 44, height: 44, borderRadius: 12 },
  morePressed: { backgroundColor: 'rgba(16,42,86,0.06)' },
  morePressedDark: { backgroundColor: 'rgba(255,255,255,0.12)' },

  // 토스트 — REPORT_SHEET_DONE: 좌우 16 · 위아래 13 · 모서리 12 · 남색 94% · 청록(#2CC4B2) 동그라미 체크
  toast: {
    position: 'absolute', left: 16, right: 16, zIndex: 50, elevation: 8,
    paddingVertical: 13, paddingHorizontal: 16, borderRadius: 12, backgroundColor: 'rgba(16,42,86,0.94)',
    flexDirection: 'row', alignItems: 'center', gap: 8,
  },
  toastCheck: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#2CC4B2', alignItems: 'center', justifyContent: 'center' },
  toastText: { flex: 1, color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
});
