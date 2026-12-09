import { describe, it, expect, beforeEach } from "vitest";
import { syncRosterFromJournal } from "./rosterSync";
import { loadStudents, saveStudents } from "./students";

const NOW = new Date(2026, 11, 9);
const row = (date: string, num: number, name: string) => ({ date, grade: 4, cls: "매", num, name });

describe("syncRosterFromJournal", () => {
  beforeEach(() => saveStudents([]));

  it("지난 학년도 기록의 학생은 명단에 넣지 않는다", () => {
    const r = syncRosterFromJournal([row("2025-11-03", 66, "한지우"), row("2026-02-27", 67, "허가온"), row("2026-03-03", 1, "강시호")], NOW);
    expect(r).toEqual({ added: 1, pastYear: 2, conflicted: 0 });
    expect(loadStudents().map((s) => s.name)).toEqual(["강시호"]);
  });

  it("같은 학생의 반복 방문은 한 번만 센다", () => {
    const r = syncRosterFromJournal([row("2026-04-01", 5, "박재현"), row("2026-05-01", 5, "박재현"), row("2025-05-01", 66, "한지우"), row("2025-06-01", 66, "한지우")], NOW);
    expect(r).toEqual({ added: 1, pastYear: 1, conflicted: 0 });
  });

  it("같은 번호에 이름이 다른 학생은 충돌로 한 명씩 센다", () => {
    const r = syncRosterFromJournal([row("2026-04-01", 66, "가"), row("2026-05-01", 66, "나"), row("2026-06-01", 66, "나")], NOW);
    expect(r).toEqual({ added: 1, pastYear: 0, conflicted: 1 });
    expect(loadStudents().map((s) => s.name)).toEqual(["가"]);
  });

  it("같은 번호에 다른 학생이 이미 명단에 있으면 충돌로 센다", () => {
    saveStudents([{ grade: 4, class: "매", number: 66, name: "기존" }]);
    const r = syncRosterFromJournal([row("2026-04-01", 66, "새학생")], NOW);
    expect(r).toEqual({ added: 0, pastYear: 0, conflicted: 1 });
  });

  it("이미 명단에 있는 같은 학생은 충돌로 세지 않는다", () => {
    saveStudents([{ grade: 4, class: "매", number: 5, name: "박재현" }]);
    const r = syncRosterFromJournal([row("2026-04-01", 5, "박재현")], NOW);
    expect(r).toEqual({ added: 0, pastYear: 0, conflicted: 0 });
    expect(loadStudents()).toHaveLength(1);
  });
});
