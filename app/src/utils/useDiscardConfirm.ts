import { useEffect, useRef } from 'react';
import { Alert } from 'react-native';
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
    Alert.alert('작성을 그만둘까요?', '입력한 내용이 저장되지 않아요.', [
      { text: '계속 작성', style: 'cancel' },
      { text: '나가기', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  return () => {
    leaving.current = true;
  };
}
