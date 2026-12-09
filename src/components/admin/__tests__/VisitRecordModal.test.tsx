import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";

type Resolver = (v: { data: unknown; error: unknown }) => void;
const rpcCalls: { fn: string; args: Record<string, unknown>; resolve: Resolver }[] = [];

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (fn: string, args: Record<string, unknown>) =>
      new Promise((resolve) => rpcCalls.push({ fn, args, resolve })),
    from: () => ({
      select: () => ({ eq: () => ({ order: () => Promise.resolve({ data: [] }) }) }),
    }),
  },
}));

import VisitRecordModal from "../VisitRecordModal";

const visit = (id: string, num: number, visited_at = "2026-12-09T01:00:00Z") => ({
  id,
  student_name: id,
  student_grade: 4,
  student_class: "매",
  student_number: num,
  health_issue: null,
  treatment: null,
  medication: null,
  temperature: null,
  visited_at,
});

const record = (id: string, issue: string) => ({
  id,
  visited_at: "2026-11-01T01:00:00Z",
  health_issue: issue,
  treatment: null,
  temperature: null,
  visit_type: "teacher_visit",
  self_treatment_item: null,
});

const props = { onClose: () => {}, onSave: () => {}, teacherId: "t1" };

describe("VisitRecordModal 이전 방문 기록", () => {
  beforeEach(() => {
    rpcCalls.length = 0;
  });

  it("같은 학년도 범위로 조회하고 현재 방문은 제외한다", async () => {
    render(<VisitRecordModal {...props} open visit={visit("a", 66)} />);
    const call = rpcCalls.find((c) => c.fn === "get_student_visits_in_range")!;
    expect(call.args).toMatchObject({
      p_number: 66,
      p_exclude_id: "a",
      p_start: new Date(2026, 2, 1).toISOString(),
      p_end: new Date(2027, 2, 1).toISOString(),
      p_limit: 50,
    });
  });

  it("다른 방문으로 바뀐 뒤 늦게 도착한 이전 응답은 표시하지 않는다", async () => {
    const { rerender } = render(<VisitRecordModal {...props} open visit={visit("a", 66)} />);
    rerender(<VisitRecordModal {...props} open visit={visit("b", 67)} />);
    const [callA, callB] = rpcCalls.filter((c) => c.fn === "get_student_visits_in_range");
    expect(callB.args.p_number).toBe(67);

    await act(async () => callB.resolve({ data: [record("rb", "B학생기록")], error: null }));
    await act(async () => callA.resolve({ data: [record("ra", "A학생기록")], error: null }));

    expect(screen.getByText(/B학생기록/)).toBeInTheDocument();
    expect(screen.queryByText(/A학생기록/)).not.toBeInTheDocument();
  });

  it("새 DB 함수가 없으면 기존 함수 결과를 같은 학년도로 거른다", async () => {
    render(<VisitRecordModal {...props} open visit={visit("a", 66)} />);
    await act(async () => rpcCalls[0].resolve({ data: null, error: { message: "not found" } }));
    const fallback = rpcCalls.find((c) => c.fn === "get_student_visits_decrypted")!;
    await act(async () =>
      fallback.resolve({
        data: [
          { ...record("old", "작년기록"), visited_at: "2025-11-01T01:00:00Z" },
          record("new", "올해기록"),
          { ...record("a", "현재방문"), visited_at: "2026-12-09T01:00:00Z" },
        ],
        error: null,
      })
    );
    expect(screen.getByText(/올해기록/)).toBeInTheDocument();
    expect(screen.queryByText(/작년기록/)).not.toBeInTheDocument();
    expect(screen.queryByText(/현재방문/)).not.toBeInTheDocument();
  });
});
