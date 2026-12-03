"use client";

import { useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { labelStatus } from "@/components/prolx-os/records";
import { StatusBadge } from "@/components/prolx-os/ui-primitives";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type CalendarHoliday = {
  id: string;
  title: string;
  holiday_type: string;
  starts_on: string;
  ends_on: string;
  is_paid: boolean;
};

export type CalendarSchedule = {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
  grace_minutes: number;
  schedule_type: string;
  working_days?: number[];
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function WorkCalendar({
  holidays,
  schedules,
}: {
  holidays: CalendarHoliday[];
  schedules: CalendarSchedule[];
}) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth()); // 0-indexed

  const firstDay = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  // Convert JS getDay() (0=Sun..6=Sat) to Mon=0..Sun=6
  const startOffset = (firstDay.getDay() + 6) % 7;

  const defaultWorkingDays = new Set<number>(schedules[0]?.working_days ?? [1, 2, 3, 4, 5]);
  const monthLabel = firstDay.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  function prevMonth() {
    if (month === 0) {
      setYear((y) => y - 1);
      setMonth(11);
    } else {
      setMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (month === 11) {
      setYear((y) => y + 1);
      setMonth(0);
    } else {
      setMonth((m) => m + 1);
    }
  }

  function holidaysForDate(isoDate: string) {
    return holidays.filter((h) => isoDate >= h.starts_on && isoDate <= h.ends_on);
  }

  const cells: (number | null)[] = [
    ...Array.from({ length: startOffset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <section className="mb-5 rounded-xl border bg-card p-4 shadow-sm sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CalendarDays size={18} className="text-[#008C83]" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-foreground">{monthLabel}</h2>
            <p className="text-xs text-muted-foreground">
              {schedules[0]
                ? `Active schedule: ${schedules[0].name} (${schedules[0].start_time} – ${schedules[0].end_time})`
                : "No default work schedule configured yet."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Button type="button" size="icon" variant="outline" className="h-8 w-8" onClick={prevMonth} aria-label="Previous month">
            <ChevronLeft size={14} />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-xs"
            onClick={() => {
              setYear(now.getFullYear());
              setMonth(now.getMonth());
            }}
          >
            Today
          </Button>
          <Button type="button" size="icon" variant="outline" className="h-8 w-8" onClick={nextMonth} aria-label="Next month">
            <ChevronRight size={14} />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-muted-foreground">
        {WEEKDAYS.map((d) => (
          <div key={d} className="py-1.5">{d}</div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {cells.map((day, idx) => {
          if (day === null) {
            return <div key={`empty-${idx}`} className="min-h-[68px] rounded-lg bg-muted/15" />;
          }
          const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          const jsDay = new Date(year, month, day).getDay();
          const isoWeekday = jsDay === 0 ? 7 : jsDay; // 1=Mon..7=Sun
          const isWorkingDay = defaultWorkingDays.has(isoWeekday);
          const dayHolidays = holidaysForDate(iso);
          const isToday =
            year === now.getFullYear() && month === now.getMonth() && day === now.getDate();

          return (
            <div
              key={iso}
              className={cn(
                "min-h-[68px] rounded-lg border p-1.5 text-left text-xs transition-colors",
                dayHolidays.length > 0
                  ? "border-teal-300 bg-teal-50/70 dark:border-teal-800 dark:bg-teal-950/30"
                  : isWorkingDay
                    ? "bg-background"
                    : "bg-muted/35 text-muted-foreground",
                isToday && "ring-2 ring-[#008C83]"
              )}
            >
              <div className="flex items-center justify-between">
                <span className={cn("font-semibold", isToday && "text-[#008C83]")}>{day}</span>
                {!isWorkingDay && dayHolidays.length === 0 && (
                  <span className="text-[10px] text-muted-foreground">Off</span>
                )}
              </div>
              <div className="mt-1 space-y-0.5">
                {dayHolidays.slice(0, 2).map((h) => (
                  <div
                    key={h.id}
                    className="truncate rounded bg-[#008C83]/15 px-1 py-0.5 text-[10px] font-medium text-[#008C83] dark:text-[#5EEAD4]"
                    title={`${h.title} (${labelStatus(h.holiday_type)})`}
                  >
                    {h.title}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border bg-background" /> Working day
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-muted/60" /> Weekly off
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-teal-500/30" /> Holiday
        </span>
        {holidays.length > 0 && (
          <StatusBadge status="holiday" label={`${holidays.length} holiday${holidays.length === 1 ? "" : "s"} scheduled`} />
        )}
      </div>
    </section>
  );
}

