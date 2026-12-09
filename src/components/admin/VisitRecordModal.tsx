import { useState, useEffect, useCallback, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Settings, ChevronDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { format } from "date-fns";
import { getSchoolYear, getSchoolYearStart, getSchoolYearEnd, isSameSchoolYear } from "@/lib/schoolYear";
import QuickInputSettings, { type Preset } from "./QuickInputSettings";

interface Visit {
  id: string;
  student_name: string;
  student_grade: number;
  student_class: string;
  student_number: number;
  health_issue: string | null;
  treatment: string | null;
  medication: string | null;
  temperature: string | null;
  visited_at: string;
}

interface HistoryRecord {
  id: string;
  student_name: string;
  visited_at: string;
  health_issue: string | null;
  treatment: string | null;
  temperature: string | null;
  visit_type: string;
  self_treatment_item: string | null;
}

interface Props {
  open: boolean;
  onClose: () => void;
  visit: Visit | null;
  onSave: (data: { health_issue: string; treatment: string; medication: string; temperature: string; visitedAt: string }) => void;
  onDelete?: (visitId: string) => void;
  teacherId: string;
}

const toDatetimeLocal = (iso: string) => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// PostgREST가 요청한 RPC 함수를 찾지 못했을 때의 오류 코드 (새 DB 함수가 아직 배포되지 않은 경우).
// PostgreSQL의 42883은 함수 내부에서 호출한 다른 함수가 없을 때도 나므로 대체 조건에 넣지 않는다.
const RPC_NOT_FOUND = "PGRST202";

/**
 * 이 방문과 같은 학생(학년도·학년·반·번호·이름)의 이전 방문 기록을 최근 순으로 최대 50건 가져온다.
 * 학년·반·번호는 해마다, 드물게는 같은 해에도 다른 학생에게 쓰이므로 이름과 학년도까지 대조한다.
 * 조회에 실패하면 null을 반환한다.
 */
async function loadStudentHistory(
  teacherId: string,
  visit: { id: string; student_grade: number; student_class: string; student_number: number; student_name: string; visited_at: string }
): Promise<HistoryRecord[] | null> {
  const visitDate = new Date(visit.visited_at);
  const schoolYear = getSchoolYear(visitDate);
  const { data, error } = await supabase.rpc("get_student_visits_in_range", {
    p_teacher_id: teacherId,
    p_grade: visit.student_grade,
    p_class: visit.student_class,
    p_number: visit.student_number,
    p_name: visit.student_name,
    p_start: getSchoolYearStart(schoolYear).toISOString(),
    p_end: getSchoolYearEnd(schoolYear).toISOString(),
    p_exclude_id: visit.id,
    p_limit: 50,
  });
  if (!error) return (data || []) as unknown as HistoryRecord[];
  if (error.code !== RPC_NOT_FOUND) return null;

  // 새 DB 함수가 아직 배포되지 않은 경우에만: 기존 함수로 받아 와서 화면에서 거른다.
  const fallback = await supabase.rpc("get_student_visits_decrypted", {
    p_teacher_id: teacherId,
    p_grade: visit.student_grade,
    p_class: visit.student_class,
    p_number: visit.student_number,
    p_limit: 500,
  });
  if (fallback.error) return null;
  return ((fallback.data || []) as unknown as HistoryRecord[])
    .filter(
      (v) =>
        v.id !== visit.id &&
        v.student_name === visit.student_name &&
        isSameSchoolYear(new Date(v.visited_at), visitDate)
    )
    .slice(0, 50);
}

export default function VisitRecordModal({ open, onClose, visit, onSave, onDelete, teacherId }: Props) {
  const [healthIssue, setHealthIssue] = useState("");
  const [treatment, setTreatment] = useState("");
  const [medication, setMedication] = useState("");
  const [temperature, setTemperature] = useState("");
  const [visitedAt, setVisitedAt] = useState("");
  const [presets, setPresets] = useState<Preset[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState(false);

  const fetchPresets = useCallback(async () => {
    if (!teacherId) return;
    const { data } = await supabase
      .from("quick_input_presets")
      .select("slot_number, label, health_issue, treatment, medication")
      .eq("teacher_id", teacherId)
      .order("slot_number");
    if (data) setPresets(data);
  }, [teacherId]);

  // 창을 닫거나 다른 방문을 열면 값이 바뀐다. 늦게 도착한 이전 요청의 응답은 버린다.
  const historyRequestRef = useRef(0);

  const fetchHistory = useCallback(async () => {
    if (!visit || !teacherId) return;
    const requestId = ++historyRequestRef.current;
    setHistory([]);
    setHistoryError(false);
    setHistoryLoading(true);

    const records = await loadStudentHistory(teacherId, visit);

    if (requestId !== historyRequestRef.current) return;
    if (records === null) {
      setHistoryError(true);
    } else {
      setHistory(records);
    }
    setHistoryLoading(false);
  }, [visit, teacherId]);

  useEffect(() => {
    if (open) {
      fetchPresets();
      fetchHistory();
    }
    return () => {
      // 닫힘·방문 변경 시 진행 중인 조회를 무효화한다.
      historyRequestRef.current++;
    };
  }, [open, fetchPresets, fetchHistory]);

  useEffect(() => {
    if (visit) {
      setHealthIssue(visit.health_issue || "");
      setTreatment(visit.treatment || "");
      setMedication(visit.medication || "");
      setTemperature(visit.temperature || "");
      setVisitedAt(toDatetimeLocal(visit.visited_at));
    }
  }, [visit]);

  // F1~F8 + Alt+1~9 keyboard shortcuts
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.altKey && /^[1-9]$/.test(e.key)) {
        e.preventDefault();
        const extraPresets = presets.filter((p) => p.slot_number > 8).slice(0, 9);
        const idx = parseInt(e.key) - 1;
        if (extraPresets[idx]) {
          applyPreset(extraPresets[idx].slot_number);
        }
        return;
      }
      const match = e.key.match(/^F(\d)$/);
      if (!match) return;
      const num = parseInt(match[1]);
      if (num < 1 || num > 8) return;
      e.preventDefault();
      const preset = presets.find((p) => p.slot_number === num);
      if (preset) {
        setHealthIssue(preset.health_issue);
        setTreatment(preset.treatment);
        setMedication(preset.medication);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, presets]);

  const applyPreset = (slot: number) => {
    const preset = presets.find((p) => p.slot_number === slot);
    if (preset) {
      setHealthIssue(preset.health_issue);
      setTreatment(preset.treatment);
      setMedication(preset.medication);
    }
  };

  if (!visit) return null;

  return (
    <>
      <Dialog open={open} onOpenChange={onClose}>
        <DialogContent className="max-w-5xl max-h-[90vh]">
          <DialogHeader>
            <DialogTitle className="text-lg">
              {visit.student_name} ({visit.student_grade}학년 {visit.student_class}반 {visit.student_number}번)
            </DialogTitle>
            <div className="flex items-center gap-2">
              <Label className="text-sm text-muted-foreground whitespace-nowrap">방문 일시</Label>
              <Input
                type="datetime-local"
                value={visitedAt}
                onChange={(e) => setVisitedAt(e.target.value)}
                className="w-[210px] h-8 text-sm"
              />
            </div>
          </DialogHeader>

          <div className="flex gap-6">
            {/* Left: Form */}
            <div className="flex-1 min-w-0 space-y-4">
              {/* Quick Input Buttons */}
              <div className="space-y-1">
                <div className="flex items-center gap-1.5">
                  {Array.from({ length: 4 }, (_, i) => i + 1).map((slot) => {
                    const preset = presets.find((p) => p.slot_number === slot);
                    const hasContent = preset && (preset.health_issue || preset.treatment || preset.medication);
                    return (
                      <Button
                        key={slot}
                        variant={hasContent ? "secondary" : "outline"}
                        size="sm"
                        className="h-7 w-[6.5rem] px-1 text-xs"
                        onClick={() => applyPreset(slot)}
                        title={preset?.label || `F${slot}`}
                      >
                        <span className="font-mono mr-1 opacity-60">F{slot}</span>
                        {preset?.label ? (
                          <span className="max-w-[4rem] truncate">{preset.label}</span>
                        ) : null}
                      </Button>
                    );
                  })}
                  {presets.filter((p) => p.slot_number > 8).length > 0 && (
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button variant="outline" size="sm" className="h-7 flex-1 px-2 text-xs">
                          빠른 입력 추가 <ChevronDown className="h-3 w-3 ml-0.5" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-2 pointer-events-auto" align="start">
                        <div className="space-y-1 max-h-48 overflow-y-auto">
                          {presets
                            .filter((p) => p.slot_number > 8)
                            .slice(0, 9)
                            .map((preset, index) => (
                              <Button
                                key={preset.slot_number}
                                variant="ghost"
                                size="sm"
                                className="w-full justify-start h-8 text-xs"
                                onClick={() => applyPreset(preset.slot_number)}
                              >
                                <span className="font-mono text-[10px] opacity-50 mr-1.5">#{index + 1}</span>
                                <span className="font-semibold mr-2">{preset.label || `프리셋 ${index + 1}`}</span>
                                <span className="text-muted-foreground truncate">
                                  {preset.health_issue || preset.treatment || ""}
                                </span>
                                <span className="ml-auto text-[10px] opacity-40">Alt+{index + 1}</span>
                              </Button>
                            ))}
                        </div>
                      </PopoverContent>
                    </Popover>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {Array.from({ length: 4 }, (_, i) => i + 5).map((slot) => {
                    const preset = presets.find((p) => p.slot_number === slot);
                    const hasContent = preset && (preset.health_issue || preset.treatment || preset.medication);
                    return (
                      <Button
                        key={slot}
                        variant={hasContent ? "secondary" : "outline"}
                        size="sm"
                        className="h-7 w-[6.5rem] px-1 text-xs"
                        onClick={() => applyPreset(slot)}
                        title={preset?.label || `F${slot}`}
                      >
                        <span className="font-mono mr-1 opacity-60">F{slot}</span>
                        {preset?.label ? (
                          <span className="max-w-[4rem] truncate">{preset.label}</span>
                        ) : null}
                      </Button>
                    );
                  })}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="ml-auto flex-1 h-7 px-2 text-xs text-muted-foreground"
                    onClick={() => setSettingsOpen(true)}
                  >
                    <Settings className="h-3.5 w-3.5 mr-1" />
                    빠른 입력 설정
                  </Button>
                </div>
              </div>

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label>증상</Label>
                  <Textarea
                    placeholder="예: 두통, 복통, 넘어져서 무릎 찰과상..."
                    value={healthIssue}
                    onChange={(e) => setHealthIssue(e.target.value)}
                    rows={2}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>처치 및 조치</Label>
                  <Textarea
                    placeholder="예: 소독 후 밴드 부착, 냉찜질..."
                    value={treatment}
                    onChange={(e) => setTreatment(e.target.value)}
                    rows={2}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>투약 내용</Label>
                  <Textarea
                    placeholder="예: 타이레놀 1정, 소화제..."
                    value={medication}
                    onChange={(e) => setMedication(e.target.value)}
                    rows={2}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>체온</Label>
                  <Input
                    placeholder="예: 37.5"
                    value={temperature}
                    onChange={(e) => setTemperature(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* Right: History */}
            <div className="w-[280px] shrink-0 border-l pl-4">
              <h3 className="text-sm font-semibold mb-3">📋 이전 방문 기록</h3>
              {historyLoading ? (
                <p className="text-xs text-muted-foreground">불러오는 중...</p>
              ) : historyError ? (
                <div className="space-y-2">
                  <p className="text-xs text-destructive">이전 방문 기록을 불러오지 못했습니다</p>
                  <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={fetchHistory}>
                    다시 시도
                  </Button>
                </div>
              ) : history.length === 0 ? (
                <p className="text-xs text-muted-foreground">이전 방문 기록이 없습니다</p>
              ) : (
                <ScrollArea className="h-[380px]">
                  <div className="space-y-0 text-xs">
                    {history.map((h) => {
                      const getTempDisplay = (temp: string | null) => {
                        if (!temp) return <span className="text-muted-foreground">-</span>;
                        const n = parseFloat(temp);
                        const color = isNaN(n) ? "text-muted-foreground"
                          : n >= 38 ? "text-red-600"
                          : n >= 37 ? "text-yellow-600"
                          : "text-green-600";
                        return <span className={`font-medium ${color}`}>{temp}°C</span>;
                      };
                      return (
                        <div key={h.id} className="border-b border-muted/30 py-2">
                          <div className="flex justify-between items-center">
                            <span>
                              <span className="text-muted-foreground">{format(new Date(h.visited_at), "MM/dd HH:mm")}</span>
                              <span className="ml-2 font-medium">{h.health_issue || (h.visit_type === "self_treatment" ? "스스로 치료" : "-")}</span>
                            </span>
                            {getTempDisplay(h.temperature)}
                          </div>
                          {(h.treatment || (h.visit_type === "self_treatment" && h.self_treatment_item)) && (
                            <div className="text-muted-foreground mt-0.5 pl-1">
                              └ {h.treatment || h.self_treatment_item}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </ScrollArea>
              )}
            </div>
          </div>

          <DialogFooter className="flex justify-between sm:justify-between">
            {onDelete && visit ? (
              <Button variant="destructive" onClick={() => {
                if (confirm("이 기록을 삭제하시겠습니까?")) {
                  onDelete(visit.id);
                }
              }}>
                삭제
              </Button>
            ) : <div />}
            <div className="flex gap-2">
              <Button variant="outline" onClick={onClose}>
                취소
              </Button>
              <Button onClick={() => onSave({ health_issue: healthIssue, treatment, medication, temperature, visitedAt })}>
                저장
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <QuickInputSettings
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        teacherId={teacherId}
        presets={presets}
        onPresetsUpdated={fetchPresets}
      />
    </>
  );
}