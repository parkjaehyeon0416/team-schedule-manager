import dayjs from 'dayjs';
import type { Site } from '../types/api';

export type SiteStatus = 'scheduled' | 'in_progress' | 'done';

/**
 * ★ v18.76 — 현장 상태 표시값. 서버의 sites.status는 기본값 'scheduled'로 저장된 뒤 날짜가 지나도 바뀌지 않아
 *   종료일이 지난 현장도 늘 '예정'으로 보이고, 현장 목록 '진행중'·'완료' 탭은 늘 비어 있었음.
 *   - 수정 화면에서 직접 고른 '진행중'·'완료'는 그대로 씀
 *   - 기본값('scheduled')이면 날짜로 계산: 종료일이 오늘보다 앞이면 완료, 시작일이 오늘 이전·오늘이면 진행중, 아니면 예정
 *   날짜는 서버가 'YYYY-MM-DD'로 내려 주므로 문자열 비교로 충분함(기준은 기기 날짜).
 */
export function siteDisplayStatus(
  s: Pick<Site, 'status' | 'start_date' | 'end_date'>,
  today: string = dayjs().format('YYYY-MM-DD'),
): SiteStatus {
  const raw = s.status ?? 'scheduled';
  if (raw !== 'scheduled') return raw;
  const start = s.start_date?.slice(0, 10);
  const end = s.end_date?.slice(0, 10);
  if (end && end < today) return 'done';
  if (start && start <= today) return 'in_progress';
  return 'scheduled';
}
