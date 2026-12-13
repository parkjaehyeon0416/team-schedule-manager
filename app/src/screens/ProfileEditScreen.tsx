/**
 * 프로필 설정 화면 — DESIGN-CANVAS 기준, PROFILE_EDIT.dc.html
 * ★ 디자인은 이름/이메일도 편집 가능해 보이지만 백엔드에 이름·이메일 변경 API가 없어
 *   읽기 전용으로 표시함. "활동 지역/경력/주요 공정/소개"는 User가 아니라 명함(BusinessCard)
 *   데이터라 이 화면에서 프로필(전화/카카오)과 명함 정보를 함께 저장함 — 명함 화면의
 *   "명함 수정"도 이 화면으로 연결됨(디자인 원본의 링크 구조와 동일).
 */
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, TextInput, ScrollView, Alert, Image } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import LinearGradient from '../components/Gradient';
import { launchImageLibrary } from 'react-native-image-picker';
import AppHeader from '../components/AppHeader';
import { useAuthStore } from '../store/authStore';
import { updateProfile, uploadAvatar } from '../api/profileApi';
import { getMyBusinessCard, saveBusinessCard } from '../api/businessCardApi';
import { getWorkTypes } from '../api/workTypesApi';
import { SERVER_BASE_URL } from '../api/axiosInstance';
import { formatPhoneInput, stripPhoneFormatting } from '../utils/phone';
import type { WorkType } from '../types/api';
import { colors, radius, spacing } from '../theme/designTokens';
import { avatarColors } from '../components/TeamUi';

export default function ProfileEditScreen() {
  const navigation = useNavigation<any>();
  const { user, updateUser } = useAuthStore();

  const [kakaoTalkId, setKakaoTalkId] = useState(user?.kakao_talk_id ?? '');
  const [avatarImagePath, setAvatarImagePath] = useState(user?.avatar_image_path ?? null);
  const [serviceArea, setServiceArea] = useState('');
  const [yearsExperience, setYearsExperience] = useState('');
  const [tagline, setTagline] = useState('');
  const [workTypes, setWorkTypes] = useState<WorkType[]>([]);
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  // ★ v18.76 — 명함을 불러온 뒤에만 빈 칸을 null(지움)로 보냄. 못 불러왔을 때 지우면 기존 명함 값이 날아감
  const [cardLoaded, setCardLoaded] = useState(false);

  useEffect(() => {
    getMyBusinessCard()
      .then(card => {
        setCardLoaded(true);
        if (card) {
          setServiceArea(card.service_area ?? '');
          setYearsExperience(card.years_experience ? String(card.years_experience) : '');
          setTagline(card.tagline ?? '');
          setSelectedTypes(card.specialty ? card.specialty.split(',').map(s => s.trim()).filter(Boolean) : []);
        }
      })
      .catch(() => {});
    getWorkTypes().then(setWorkTypes).catch(() => {});
  }, []);

  if (!user) return null;

  const avatarUri = avatarImagePath ? `${SERVER_BASE_URL}/storage/${avatarImagePath}` : null;
  // ★ v18.68 — 내정보·팀 화면과 같은 색 규칙(TeamUi avatarColors). 예전엔 이 화면만 5색(id % 5)이라 같은 사람도 화면마다 색이 달랐음
  const [avatarBg, avatarFg] = avatarColors(user.id, user.avatar_color);

  const toggleType = (name: string) => {
    setSelectedTypes(prev => (prev.includes(name) ? prev.filter(t => t !== name) : [...prev, name]));
  };

  const handlePickImage = async () => {
    const result = await launchImageLibrary({ mediaType: 'photo', quality: 0.8, maxWidth: 800, maxHeight: 800 });
    const asset = result.assets?.[0];
    if (!asset?.uri) return;
    setUploadingImage(true);
    try {
      const updated = await uploadAvatar(asset.uri, asset.fileName ?? 'avatar.jpg', asset.type ?? 'image/jpeg');
      setAvatarImagePath(updated.avatar_image_path);
      await updateUser(updated);
    } catch (e: any) {
      Alert.alert('업로드 실패', e?.response?.data?.message || '이미지 업로드에 실패했습니다.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      // ★ v18.66 — 휴대폰 번호는 여기서 안 보냄(본인 확인 + 문자 인증 거치는 [변경] 화면에서만 바뀜)
      // ★ v18.76 — 지운 칸은 null로 보냄(예전엔 undefined라 키가 빠져 서버 값이 그대로 남았음 — PUT은 보낸 키만 바꿈)
      const updated = await updateProfile({
        kakao_talk_id: kakaoTalkId.trim() || null,
      });
      await updateUser(updated);
      const cleared = cardLoaded ? null : undefined; // 명함을 못 불러왔으면 빈 칸은 안 보냄(기존 값 유지)
      await saveBusinessCard({
        display_name: user.name,
        contact_phone: stripPhoneFormatting(user.phone ?? '') || undefined,
        service_area: serviceArea.trim() || cleared,
        years_experience: yearsExperience ? Number(yearsExperience) : cleared,
        specialty: selectedTypes.length > 0 ? selectedTypes.join(',') : cleared,
        tagline: tagline.trim() || cleared,
      });
      Alert.alert('완료', '프로필이 저장되었습니다.', [{ text: '확인', onPress: () => navigation.goBack() }]);
    } catch (e: any) {
      Alert.alert('저장 실패', e?.response?.data?.message || '프로필 저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.screen}>
      <AppHeader leftType="back" title="프로필 설정" />
      <ScrollView automaticallyAdjustKeyboardInsets contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.avatarWrap}>
          <View style={styles.avatarOuter}>
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
            ) : (
              <View style={[styles.avatarFallback, { backgroundColor: avatarBg }]}>
                <Text style={[styles.avatarFallbackText, { color: avatarFg }]}>{user.name.charAt(0)}</Text>
              </View>
            )}
            <Pressable style={styles.avatarEditBtn} onPress={handlePickImage} disabled={uploadingImage}>
              <Icon name="camera-outline" size={16} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>이름</Text>
          <View style={[styles.inputWrap, styles.inputWrapDisabled]}>
            <Text style={styles.disabledText}>{user.name}</Text>
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>휴대폰 번호</Text>
          {/* ★ v18.66 — 읽기 전용 + [변경]: 번호는 문자 본인 확인에 쓰여서 PhoneChange 화면에서 인증 후에만 바뀜 */}
          <View style={[styles.inputWrap, styles.inputWrapDisabled, styles.phoneRow]}>
            <Text style={[styles.disabledText, { flex: 1 }]} numberOfLines={1}>
              {user.phone ? formatPhoneInput(user.phone) : '등록된 번호가 없어요'}
            </Text>
            <Pressable onPress={() => navigation.navigate('PhoneChange')} style={styles.phoneBtn} accessibilityRole="button" hitSlop={6}>
              <Text style={styles.phoneBtnText}>{user.phone ? '변경' : '등록'}</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>이메일</Text>
          <View style={[styles.inputWrap, styles.inputWrapDisabled]}>
            <Text style={styles.disabledText}>{user.email}</Text>
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>카카오톡 아이디</Text>
          <View style={styles.inputWrap}>
            <TextInput
              style={styles.input}
              value={kakaoTalkId}
              onChangeText={setKakaoTalkId}
              placeholder="카카오톡 검색용 아이디 (선택)"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
            />
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>활동 지역</Text>
          <View style={styles.inputWrap}>
            <TextInput
              style={styles.input}
              value={serviceArea}
              onChangeText={setServiceArea}
              placeholder="예: 인천 서구"
              placeholderTextColor={colors.muted}
            />
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>경력 (년)</Text>
          <View style={styles.inputWrap}>
            <TextInput
              style={styles.input}
              value={yearsExperience}
              onChangeText={setYearsExperience}
              placeholder="예: 8"
              placeholderTextColor={colors.muted}
              keyboardType="numeric"
            />
          </View>
        </View>

        <View style={{ gap: 8 }}>
          <Text style={styles.label}>주요 공정</Text>
          <View style={styles.chipWrap}>
            {workTypes.map(wt => {
              const on = selectedTypes.includes(wt.name);
              return (
                <Pressable key={wt.id} style={[styles.chip, on && styles.chipOn]} onPress={() => toggleType(wt.name)}>
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{wt.name}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>소개</Text>
          <TextInput
            style={styles.textarea}
            value={tagline}
            onChangeText={setTagline}
            placeholder="한 줄 소개를 입력하세요"
            placeholderTextColor={colors.muted}
            multiline
            numberOfLines={2}
          />
        </View>

        <Pressable onPress={handleSave} disabled={saving} style={{ marginTop: 4 }}>
          <LinearGradient colors={[colors.primaryLight, colors.primaryDark]} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={[styles.saveBtn, saving && { opacity: 0.7 }]}>
            <Text style={styles.saveBtnText}>저장하기</Text>
          </LinearGradient>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md },

  avatarWrap: { alignItems: 'center', paddingTop: spacing.xs },
  avatarOuter: { width: 88, height: 88 },
  avatarImage: { width: 88, height: 88, borderRadius: 44 },
  avatarFallback: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center' },
  avatarFallbackText: { fontSize: 33, fontWeight: '700' },
  avatarEditBtn: {
    position: 'absolute', right: -4, bottom: -4, width: 32, height: 32, borderRadius: 16,
    borderWidth: 2, borderColor: '#FFFFFF', backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center',
  },

  field: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600', color: colors.textPrimary },
  inputWrap: { height: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.surface, paddingHorizontal: 14, justifyContent: 'center' },
  inputWrapDisabled: { backgroundColor: '#F3F6FA' },
  disabledText: { fontSize: 14, color: colors.textSecondary },
  input: { fontSize: 14, color: colors.textPrimary, padding: 0 },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 7 }, // ★ v18.66
  phoneBtn: { height: 34, paddingHorizontal: 14, borderRadius: 8, borderWidth: 1, borderColor: '#BFDBFB', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  phoneBtnText: { fontSize: 13, fontWeight: '700', color: colors.primaryDark },

  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { height: 34, paddingHorizontal: 14, borderRadius: 17, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: '#E8F3FF', borderColor: '#BFDBFB' },
  chipText: { fontSize: 13, color: colors.textSecondary },
  chipTextOn: { color: colors.primaryDark, fontWeight: '700' },

  textarea: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, padding: 12, fontSize: 14, color: colors.textPrimary, minHeight: 56, textAlignVertical: 'top' },

  saveBtn: { height: 52, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  saveBtnText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
});
