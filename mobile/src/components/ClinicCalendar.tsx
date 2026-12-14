import React, { useState } from "react";
import { View, Text, Pressable } from "react-native";
import { Language, translate, formatDate } from "../lib/i18n";
export const localDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function ClinicCalendar({
  value,
  onChange,
  lang,
  calendar,
  color,
}: {
  value: string;
  onChange: (v: string) => void;
  lang: Language;
  calendar: string;
  color: string;
}) {
  const [cursor, C] = useState(new Date(value + "T12:00:00"));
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
    <View style={{ gap: 14 }}>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Pressable
          accessibilityLabel={translate(lang, "previous_month")}
          style={{ padding: 12 }}
          onPress={() => {
            const d = new Date(start);
            d.setDate(d.getDate() - 1);
            C(d);
          }}
        >
          <Text style={{ color, fontSize: 22 }}>
            {lang === "en" ? "‹" : "›"}
          </Text>
        </Pressable>
        <Text style={{ color, fontSize: 16, fontWeight: "700" }}>
          {new Intl.DateTimeFormat(lang, {
            calendar,
            year: "numeric",
            month: "long",
          }).format(cursor)}
        </Text>
        <Pressable
          accessibilityLabel={translate(lang, "next_month")}
          style={{ padding: 12 }}
          onPress={() => C(end)}
        >
          <Text style={{ color, fontSize: 22 }}>
            {lang === "en" ? "›" : "‹"}
          </Text>
        </Pressable>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {Array.from({ length: start.getDay() }, (_, i) => (
          <View key={"s" + i} style={{ width: "14.28%" }} />
        ))}
        {dates.map((d) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={formatDate(localDay(d), lang, calendar, false)}
            accessibilityState={{ selected: localDay(d) === value }}
            key={localDay(d)}
            onPress={() => onChange(localDay(d))}
            style={{
              width: "14.28%",
              paddingVertical: 12,
              alignItems: "center",
              backgroundColor:
                localDay(d) === value ? "#14766b" : "transparent",
              borderRadius: 8,
            }}
          >
            <Text style={{ color: localDay(d) === value ? "white" : color }}>
              {new Intl.DateTimeFormat(lang, {
                calendar,
                day: "numeric",
              }).format(d)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
