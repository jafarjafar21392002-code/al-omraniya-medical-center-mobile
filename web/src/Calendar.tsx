import React, { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatDate, Language, translate } from "../../mobile/src/lib/i18n";
export const localDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function Calendar({
  value,
  onChange,
  lang,
  calendar,
}: {
  value: string;
  onChange: (s: string) => void;
  lang: Language;
  calendar: string;
}) {
  const [cursor, setCursor] = useState(new Date(value + "T12:00:00"));
  const fmt = new Intl.DateTimeFormat("en-u-nu-latn", {
    calendar,
    day: "numeric",
  });
  const start = new Date(cursor);
  while (fmt.format(start) !== "1") start.setDate(start.getDate() - 1);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  while (fmt.format(end) !== "1") end.setDate(end.getDate() + 1);
  const dates: Date[] = [];
  for (let d = new Date(start); d < end; d.setDate(d.getDate() + 1))
    dates.push(new Date(d));
  return (
    <section className="calendar" aria-label={translate(lang, "calendar")}>
      <header>
        <button
          type="button"
          title={translate(lang, "previous_month")}
          onClick={() => {
            const d = new Date(start);
            d.setDate(d.getDate() - 1);
            setCursor(d);
          }}
        >
          {lang === "en" ? (
            <ChevronLeft size={18} />
          ) : (
            <ChevronRight size={18} />
          )}
        </button>
        <strong>
          {new Intl.DateTimeFormat(lang, {
            calendar,
            month: "long",
            year: "numeric",
          }).format(cursor)}
        </strong>
        <button
          type="button"
          title={translate(lang, "next_month")}
          onClick={() => setCursor(end)}
        >
          {lang === "en" ? (
            <ChevronRight size={18} />
          ) : (
            <ChevronLeft size={18} />
          )}
        </button>
      </header>
      <div className="week">
        {Array.from({ length: 7 }, (_, i) => (
          <small key={i}>
            {new Intl.DateTimeFormat(lang, { weekday: "short" }).format(
              new Date(2026, 10, 1 + i),
            )}
          </small>
        ))}
      </div>
      <div className="days">
        {Array.from({ length: start.getDay() }, (_, i) => (
          <span key={"blank" + i} />
        ))}
        {dates.map((d) => (
          <button
            type="button"
            key={localDay(d)}
            aria-label={formatDate(d.toISOString(), lang, calendar, false)}
            aria-pressed={value === localDay(d)}
            className={value === localDay(d) ? "chosen" : ""}
            onClick={() => onChange(localDay(d))}
          >
            {new Intl.DateTimeFormat(lang, { calendar, day: "numeric" }).format(
              d,
            )}
          </button>
        ))}
      </div>
    </section>
  );
}
