/**
 * 견적서 상세 화면 — DESIGN-CANVAS 기준, ESTIMATE_DETAIL.dc.html
 * ★ "더보기" 메뉴는 디자인엔 없는 실제 동작(발송/완료 처리/삭제)을 담당 — 디자인은
 *   정적 목업이라 해당 메뉴의 구체적 항목이 없었음, 기능 보존을 위해 추가.
 */
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ActivityIndicator, Alert, ScrollView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import LinearGradient from '../components/Gradient';
import DateTimePicker from '@react-native-community/datetimepicker';
import dayjs from 'dayjs';
import AppHeader from '../components/AppHeader';
import LoadFailed from '../components/LoadFailed';
import { BottomSheet } from '../components/TeamUi';
import { getQuote, updateQuoteStatus, approveQuote, deleteQuote } from '../api/quoteApi';
import type { Quote } from '../types/api';
import { formatMoney } from '../utils/format';
import { colors, radius, spacing } from '../theme/designTokens';
import { siteShortLabel } from '../utils/scheduleLocation';

const STATUS_CHIP: Record<Quote['status'], { bg: string; fg: string; label: string }> = {
  draft: { bg: '#FFF2E2', fg: '#B95E00', label: '작성중' },
  sent: { bg: '#E8F3FF', fg: '#0A6CE0', label: '발송' },
  approved: { bg: '#E2F8F4', fg: '#0B8574', label: '완료' },
  rejected: { bg: '#FFF2F2', fg: '#E5484D', label: '반려' },
};

export default function QuoteDetailScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const quoteId: number = route.params?.quoteId;
  const [quote, setQuote] = useState<Quote | null>(null);
  const [loading, setLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  // ★ v18.71 — … 메뉴는 헤더 바로 아래(헤더 높이 = 56 + 위쪽 안전 영역). 예전 고정 54는 아이폰에서 다이내믹 아일랜드 높이만큼 위로 올라가 헤더를 덮었음
  const insets = useSafeAreaInsets();
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  // ★ v18.78 — 아이폰 날짜 시트에서 고르는 중인 날짜([확인]을 눌러야 승인 확인으로 넘어감)
  const [iosDraftDate, setIosDraftDate] = useState(new Date());

  const load = useCallback(() => {
    setLoading(true);
    getQuote(quoteId)
      .then(setQuote)
      .catch(() => setQuote(null))
      .finally(() => setLoading(false));
  }, [quoteId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const handleSend = () => {
    setMenuOpen(false);
    Alert.alert('발송 처리', '이 견적서를 발송 상태로 변경할까요?', [
      { text: '취소', style: 'cancel' },
      { text: '발송', onPress: async () => { try { await updateQuoteStatus(quoteId, 'sent'); load(); } catch (e: any) { Alert.alert('실패', e?.response?.data?.message || '상태 변경에 실패했습니다.'); } } },
    ]);
  };

  // ★ v18.68 — 고른 날짜(희망 시공일이 없던 견적)를 승인 요청에 같이 보냄.
  //   예전엔 날짜를 골라도 서버로 안 넘어가서 승인이 항상 실패했고, 승인 전에 '발송'으로 바꾸면서 발송 알림이 잘못 쌓였음
  const doApprove = async (date?: string) => {
    try {
      const res = await approveQuote(quoteId, date);
      Alert.alert('완료', res.message || '견적이 승인되어 일정이 등록되었어요. 일당은 일정에서 직접 입력해 주세요.');
      load();
    } catch (e: any) {
      Alert.alert('실패', e?.response?.data?.message || '완료 처리에 실패했습니다.');
    }
  };

  // ★ v18.68 — 승인하면 일정은 일당 없이 등록된다는 안내를 먼저 보여 줌(견적 총액이 하루 일당으로 잡히던 문제)
  const confirmApprove = (date: string) => {
    Alert.alert(
      '견적 승인',
      `견적을 승인하면 ${dayjs(date).format('M월 D일')}에 일정이 등록돼요.\n\n일당은 비워 두고 등록되니, 필요하면 일정에서 직접 입력해 주세요.`,
      [
        { text: '취소', style: 'cancel' },
        { text: '승인', onPress: () => doApprove(quote?.desired_date ? undefined : date) },
      ],
    );
  };

  const handleComplete = () => {
    setMenuOpen(false);
    if (!quote) return;
    if (!quote.desired_date) {
      Alert.alert('희망 시공일 필요', '완료 처리하려면 먼저 시공 희망일을 선택해야 합니다.', [
        { text: '취소', style: 'cancel' },
        { text: '날짜 선택', onPress: () => { setIosDraftDate(new Date()); setDatePickerVisible(true); } },
      ]);
      return;
    }
    confirmApprove(quote.desired_date);
  };

  const handleDelete = () => {
    setMenuOpen(false);
    Alert.alert('견적 삭제', '이 견적서를 삭제할까요?', [
      { text: '취소', style: 'cancel' },
      { text: '삭제', style: 'destructive', onPress: async () => { try { await deleteQuote(quoteId); navigation.goBack(); } catch (e: any) { Alert.alert('실패', e?.response?.data?.message || '삭제에 실패했습니다.'); } } },
    ]);
  };

  if (loading || !quote) {
    return (
      <View style={styles.screen}>
        <AppHeader leftType="back" title="견적서 상세" />
        {/* ★ v18.75 — 지워진 견적·인터넷 끊김이면 끝없는 로딩 대신 안내 */}
        {loading
          ? <View style={styles.centerBox}><ActivityIndicator color={colors.primary} /></View>
          : <LoadFailed message="견적서를 불러오지 못했어요. 삭제된 견적서이거나 인터넷 연결이 끊겼을 수 있어요." onRetry={load} />}
      </View>
    );
  }

  const chip = STATUS_CHIP[quote.status];
  const siteLabel = quote.site ? siteShortLabel(quote.site) : quote.address;

  return (
    <View style={styles.screen}>
      <AppHeader
        leftType="back"
        title="견적서 상세"
        rightContent={
          <Pressable onPress={() => setMenuOpen(v => !v)} style={styles.headerRightBtn}>
            <Icon name="dots-horizontal" size={22} color={colors.textPrimary} />
          </Pressable>
        }
      />
      {menuOpen && (
        <View style={[styles.menuBox, { top: insets.top + 54 }]}>
          {quote.status === 'draft' && (
            <Pressable style={styles.menuItem} onPress={handleSend}><Text style={styles.menuItemText}>발송으로 변경</Text></Pressable>
          )}
          {quote.status !== 'approved' && (
            <Pressable style={styles.menuItem} onPress={handleComplete}><Text style={styles.menuItemText}>완료 처리 (일정 등록)</Text></Pressable>
          )}
          <Pressable style={styles.menuItem} onPress={handleDelete}><Text style={[styles.menuItemText, { color: colors.danger }]}>삭제</Text></Pressable>
        </View>
      )}
      {Platform.OS === 'android' && datePickerVisible && (
        <DateTimePicker
          value={new Date()}
          mode="date"
          display="default"
          locale="ko-KR"
          onChange={(e, d) => {
            setDatePickerVisible(false);
            // ★ v18.78 — 취소·뒤로가기로 닫아도 onChange(dismissed, 오늘)가 와서 오늘 날짜로 승인 확인 창이 뜨던 것. 고른 경우에만
            if (!d || e.type !== 'set') return;
            confirmApprove(dayjs(d).format('YYYY-MM-DD'));
          }}
        />
      )}
      {/* ★ v18.78 — 아이폰은 아래 시트(달력 + [취소]/[확인]). 예전엔 헤더 아래 작은 날짜 버튼(compact)이 계속 남고,
          달력을 닫기만 해도 onChange(dismissed, 오늘)가 와서 오늘 날짜로 승인 확인 창이 떴음(날짜를 고르면 두 번).
          themeVariant="light" — 다크 모드 아이폰에서 흰 시트 위 달력 글자가 흰색이 되지 않게 */}
      {Platform.OS === 'ios' && (
        <BottomSheet visible={datePickerVisible} onClose={() => setDatePickerVisible(false)} label="시공 희망일 선택">
          <Text style={styles.sheetTitle}>시공 희망일</Text>
          <DateTimePicker
            value={iosDraftDate}
            mode="date"
            display="inline"
            locale="ko-KR"
            themeVariant="light"
            accentColor={colors.primaryDark}
            style={styles.inlinePicker}
            onChange={(e, d) => {
              if (e.type === 'set' && d) setIosDraftDate(d);
            }}
          />
          <View style={styles.footerRow}>
            <Pressable style={styles.sheetCancelBtn} onPress={() => setDatePickerVisible(false)} accessibilityRole="button">
              <Text style={styles.sheetCancelText}>취소</Text>
            </Pressable>
            <Pressable
              style={{ flex: 1 }}
              onPress={() => { setDatePickerVisible(false); confirmApprove(dayjs(iosDraftDate).format('YYYY-MM-DD')); }}
              accessibilityRole="button"
            >
              <LinearGradient colors={[colors.primaryLight, colors.primaryDark]} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={styles.previewBtn}>
                <Text style={styles.previewBtnText}>확인</Text>
              </LinearGradient>
            </Pressable>
          </View>
        </BottomSheet>
      )}
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.headerCard}>
          <View style={styles.headerCardTop}>
            <Text style={styles.noText}>No. E-{quote.id}</Text>
            <View style={[styles.statusTag, { backgroundColor: chip.bg }]}>
              <Text style={[styles.statusTagText, { color: chip.fg }]}>{chip.label}</Text>
            </View>
          </View>
          <Text style={styles.titleText}>{quote.client_name ? `${quote.client_name} 고객` : '견적서'}</Text>
          <Text style={styles.amountText}>{formatMoney(quote.total_amount)}원</Text>
          <Text style={styles.metaText}>
            {quote.tax_type === 'exempt'
              ? '면세'
              : `공급가액 ${formatMoney(quote.supply_amount ?? Number(quote.total_amount) - Number(quote.vat_amount ?? 0))}원 + 부가세 ${formatMoney(quote.vat_amount ?? 0)}원`} · 희망일 {quote.desired_date ?? '미정'}
          </Text>
        </View>

        <Text style={styles.sectionTitle}>견적 항목</Text>
        <View style={styles.itemsCard}>
          {(quote.lines ?? []).map((l, i) => (
            <View key={l.id ?? i} style={styles.itemRow}>
              <View style={styles.itemIcon}><Icon name="view-grid-outline" size={16} color={colors.primaryDark} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemName}>{l.name}</Text>
                <Text style={styles.itemSpec}>{Number(l.quantity).toLocaleString()}{l.unit} × {formatMoney(l.unit_price)}원</Text>
              </View>
              <Text style={styles.itemAmount}>{formatMoney(l.amount ?? Number(l.quantity) * Number(l.unit_price))}원</Text>
            </View>
          ))}
          <View style={styles.itemsTotalRow}>
            <Text style={styles.itemsTotalLabel}>항목 합계</Text>
            <Text style={styles.itemsTotalValue}>{formatMoney(quote.subtotal_amount)}원</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>고객 · 현장</Text>
        <View style={styles.infoCard}>
          <View style={styles.infoRow}><Text style={styles.infoLabel}>고객명</Text><Text style={styles.infoValue}>{quote.client_name ?? '-'}</Text></View>
          <View style={styles.infoRow}><Text style={styles.infoLabel}>연락처</Text><Text style={styles.infoValue}>{quote.client_contact ?? '-'}</Text></View>
          <View style={styles.infoRow}><Text style={styles.infoLabel}>현장</Text><Text style={styles.infoValue}>{siteLabel ?? '-'}</Text></View>
          <View style={[styles.infoRow, { borderBottomWidth: 0 }]}><Text style={styles.infoLabel}>메모</Text><Text style={styles.infoValue}>{quote.memo ?? '-'}</Text></View>
        </View>

        <View style={styles.footerRow}>
          <Pressable style={styles.editBtn} onPress={() => navigation.navigate('QuoteEdit', { quote })}>
            <Text style={styles.editBtnText}>수정</Text>
          </Pressable>
          <Pressable style={{ flex: 1 }} onPress={() => navigation.navigate('QuotePreview', { quoteId })}>
            <LinearGradient colors={[colors.primaryLight, colors.primaryDark]} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={styles.previewBtn}>
              <Icon name="eye-outline" size={18} color="#FFFFFF" />
              <Text style={styles.previewBtnText}>미리보기</Text>
            </LinearGradient>
          </Pressable>
        </View>
      </ScrollView>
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

  headerCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderCard, borderRadius: radius.lg, padding: 18, gap: 6 },
  headerCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  noText: { fontSize: 12, color: colors.textSecondary },
  statusTag: { height: 24, paddingHorizontal: 9, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  statusTagText: { fontSize: 12, fontWeight: '700' },
  titleText: { fontSize: 18, fontWeight: '700', color: colors.textPrimary },
  amountText: { fontSize: 28, fontWeight: '800', color: colors.textPrimary },
  metaText: { fontSize: 12, color: colors.textSecondary },

  sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  itemsCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderCard, borderRadius: radius.lg, padding: 16, gap: 0 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.borderHairline },
  itemIcon: { width: 30, height: 30, borderRadius: 8, backgroundColor: '#E8F3FF', alignItems: 'center', justifyContent: 'center' },
  itemName: { fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  itemSpec: { fontSize: 12, color: colors.textSecondary },
  itemAmount: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  itemsTotalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 10 },
  itemsTotalLabel: { fontSize: 13, color: colors.textSecondary },
  itemsTotalValue: { fontSize: 15, fontWeight: '700', color: colors.primaryDark },

  infoCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderCard, borderRadius: radius.lg, paddingHorizontal: 16 },
  infoRow: { flexDirection: 'row', gap: 12, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.borderHairline },
  infoLabel: { width: 70, fontSize: 13, color: colors.textSecondary },
  infoValue: { flex: 1, fontSize: 14, fontWeight: '500', color: colors.textPrimary },

  footerRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  editBtn: { flex: 1, height: 48, borderRadius: radius.md, borderWidth: 1, borderColor: '#BFDBFB', alignItems: 'center', justifyContent: 'center' },
  editBtnText: { fontSize: 15, fontWeight: '700', color: colors.primaryDark },
  previewBtn: { height: 48, borderRadius: radius.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  previewBtnText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },

  // ★ v18.78 — 아이폰 날짜 시트([확인]은 아래 미리보기 버튼과 같은 모양)
  sheetTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  inlinePicker: { alignSelf: 'center' },
  sheetCancelBtn: { flex: 1, height: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  sheetCancelText: { fontSize: 15, fontWeight: '700', color: '#3B4F70' },
});
