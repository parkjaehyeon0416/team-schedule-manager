import { useEffect, useRef } from 'react';
import { Alert, Platform } from 'react-native';
import { useNavigation, usePreventRemove } from '@react-navigation/native';

/**
 * ★ v18.76 — 작성 중인 폼을 나갈 때 확인.
 * 헤더 뒤로·안드로이드 뒤로 버튼·iOS 시트 내려 닫기 모두 막고 "작성을 그만둘까요?"를 물어요.
 *
 * values: 폼 값 묶음. ready가 처음 true가 된 렌더의 값을 기준으로 삼아, 그 뒤 값이 달라졌을 때만 물어요.
 *         (비동기로 채우는 기본값·수정 모드 값이 '변경'으로 잡히지 않게 ready는 초기 로딩이 끝난 뒤 true로)
 * 반환값: allowLeave — 저장에 성공한 뒤 goBack/replace/popTo 하기 직전에 부르면 확인 없이 나가요.
 *
 * 주의: 화면 안에서 조기 return(로딩 스피너 등)보다 위에서 불러야 해요(훅 규칙).
 */
export function useDiscardConfirm(values: unknown, ready = true): () => void {
  const navigation = useNavigation<any>();
  const snap = JSON.stringify(values);
  const base = useRef<string | null>(null);
  const leaving = useRef(false);

  useEffect(() => {
    if (ready && base.current === null) base.current = snap;
  }, [ready, snap]);

  const dirty = base.current !== null && base.current !== snap;

  usePreventRemove(dirty, ({ data }) => {
    if (leaving.current) {
      navigation.dispatch(data.action);
      return;
    }
    const ask = () =>
      Alert.alert('작성을 그만둘까요?', '입력한 내용이 저장되지 않아요.', [
        { text: '계속 작성', style: 'cancel' },
        { text: '나가기', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
      ]);
    // ★ v18.78 — 아이폰에서 화면 왼쪽 끝을 밀어 뒤로가기(네이티브가 막고 POP으로 알려 줌)는 화면 전환을 되돌리는 중이라
    //   바로 띄우면 확인 창이 안 뜰 수 있음(시뮬레이터 점검에서 밀어도 아무 창이 안 떴음) → 되돌리기가 끝난 뒤 띄움.
    //   헤더 ←(GO_BACK)·안드로이드 뒤로는 그대로 바로
    if (Platform.OS === 'ios' && data.action.type === 'POP') setTimeout(ask, 450);
    else ask();
  });

  return () => {
    leaving.current = true;
  };
}
