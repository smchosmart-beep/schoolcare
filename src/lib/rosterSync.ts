import { addStudent, loadStudents } from "@/lib/students";
import { getSchoolYear } from "@/lib/schoolYear";

export interface JournalStudentRow {
  date: string; // yyyy-MM-dd
  grade: number;
  cls: string;
  num: number;
  name: string;
}

export interface RosterSyncResult {
  added: number;
  /** 지난 학년도 기록이라 명단에 넣지 않은 학생 수 */
  pastYear: number;
  /** 같은 학년·반·번호에 다른 학생이 이미 있어 넣지 못한 학생 수 */
  conflicted: number;
}

/**
 * 보건일지에 등장한 학생을 로컬 명단에 추가한다.
 * 명단에는 학년도 구분이 없으므로 이번 학년도 기록의 학생만 추가하고,
 * 같은 학생(학년·반·번호·이름)의 반복 방문은 한 번만 센다.
 */
export function syncRosterFromJournal(rows: JournalStudentRow[], now: Date = new Date()): RosterSyncResult {
  const currentSchoolYear = getSchoolYear(now);
  // 이미 명단에 있는 같은 학생은 추가도 충돌도 아닌 것으로 본다.
  const seen = new Set<string>(loadStudents().map((s) => `${s.grade}|${s.class}|${s.number}|${s.name}`));
  const pastYear = new Set<string>();
  const conflicted = new Set<string>();
  let added = 0;

  for (const r of rows) {
    const studentKey = `${r.grade}|${r.cls}|${r.num}|${r.name}`;
    if (getSchoolYear(new Date(`${r.date}T00:00:00`)) !== currentSchoolYear) {
      pastYear.add(studentKey);
      continue;
    }
    if (seen.has(studentKey)) continue;
    seen.add(studentKey);
    if (addStudent({ grade: r.grade, class: r.cls, number: r.num, name: r.name }).success) {
      added++;
    } else {
      conflicted.add(studentKey);
    }
  }

  // 올해 명단에 있는 학생이 작년 일지에도 나오면 '지난 학년도 제외'로 세지 않는다.
  for (const k of seen) pastYear.delete(k);

  return { added, pastYear: pastYear.size, conflicted: conflicted.size };
}
