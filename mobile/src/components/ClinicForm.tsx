import React, { useState } from "react";
import { View, Text, TextInput, Pressable, ScrollView } from "react-native";
import { ClinicCalendar, localDay } from "./ClinicCalendar";
import { Language } from "../lib/i18n";
import { extraClinicalFields } from "../lib/clinical";
export type Field = {
  key: string;
  type?: string;
  value?: string;
  required?: boolean;
  options?: { value: string; label: string }[];
};
export function ClinicForm({
  fields,
  onSubmit,
  t,
  busy,
  dark,
  label = "save",
  lang = "ar",
  calendar = "gregory",
  onDraft,
  initialValues = {},
}: {
  fields: Field[];
  onSubmit: (v: Record<string, string>) => void;
  t: (k: string) => string;
  busy: boolean;
  dark: boolean;
  label?: string;
  lang?: Language;
  calendar?: string;
  onDraft?: (v: Record<string, string>) => void;
  initialValues?: Record<string, string>;
}) {
  const [values, V] = useState<Record<string, string>>(() => ({
      ...Object.fromEntries(
        fields.map((f) => [f.key, f.value || f.options?.[0]?.value || ""]),
      ),
      ...initialValues,
    })),
    [error, E] = useState("");
  const color = dark ? "#e4f5f0" : "#173b38";
  const [medications, MC] = useState(
      Number(initialValues.medication_count) || 1,
    ),
    [diagnoses, DC] = useState(Number(initialValues.diagnosis_count) || 1);
  const expanded: Field[] =
    label === "finalize"
      ? [...fields, ...extraClinicalFields(medications, diagnoses)]
      : fields;
  const payload = () => ({
    ...values,
    medication_count: String(medications),
    diagnosis_count: String(diagnoses),
  });
  return (
    <View style={{ gap: 14 }}>
      {expanded.map((f) => (
        <View key={f.key} style={{ gap: 8 }}>
          <Text style={{ color, fontWeight: "600" }}>{t(f.key)}</Text>
          {f.type === "date" ? (
            <>
              <ClinicCalendar
                value={values[f.key] || localDay(new Date())}
                onChange={(v) => V({ ...values, [f.key]: v })}
                lang={lang}
                calendar={calendar}
                color={color}
              />
              {values[f.key] && (
                <Pressable onPress={() => V({ ...values, [f.key]: "" })}>
                  <Text style={{ color }}>{t("remove")}</Text>
                </Pressable>
              )}
            </>
          ) : f.options || f.type === "time" ? (
            <ScrollView horizontal contentContainerStyle={{ gap: 6 }}>
              {(
                f.options ||
                Array.from({ length: 48 }, (_, i) => {
                  const v =
                    String(Math.floor(i / 2)).padStart(2, "0") +
                    ":" +
                    (i % 2 ? "30" : "00");
                  return { value: v, label: v };
                })
              ).map((o) => (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ selected: values[f.key] === o.value }}
                  key={o.value}
                  onPress={() => V({ ...values, [f.key]: o.value })}
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    backgroundColor:
                      values[f.key] === o.value
                        ? "#14766b"
                        : dark
                          ? "#25473e"
                          : "#e1f2ef",
                  }}
                >
                  <Text
                    style={{
                      color: values[f.key] === o.value ? "white" : color,
                    }}
                  >
                    {o.label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : (
            <TextInput
              accessibilityLabel={t(f.key)}
              style={{
                borderWidth: 1,
                borderColor: dark ? "#3c5a50" : "#cbdad8",
                borderRadius: 10,
                padding: 13,
                color,
                textAlign: "auto",
                minHeight: 46,
              }}
              placeholderTextColor={dark ? "#acbfb8" : "#647b74"}
              value={values[f.key] || ""}
              onChangeText={(v) => V({ ...values, [f.key]: v })}
              secureTextEntry={f.type === "password"}
              keyboardType={
                f.type === "number"
                  ? "decimal-pad"
                  : f.type === "email"
                    ? "email-address"
                    : "default"
              }
              multiline={f.type === "textarea"}
              maxLength={f.type === "password" ? 72 : 10000}
              autoCapitalize={f.type === "email" ? "none" : "sentences"}
            />
          )}
        </View>
      ))}
      {error ? (
        <Text accessibilityRole="alert" style={{ color: "#bb5533" }}>
          {error}
        </Text>
      ) : null}
      {onDraft && (
        <Pressable
          disabled={busy}
          style={{
            padding: 14,
            backgroundColor: dark ? "#25473e" : "#e1f2ef",
            borderRadius: 10,
          }}
          onPress={() => onDraft(payload())}
        >
          <Text style={{ color, textAlign: "center" }}>{t("save_draft")}</Text>
        </Pressable>
      )}
      {label === "finalize" && (
        <View style={{ gap: 8 }}>
          <Pressable
            disabled={medications >= 30}
            onPress={() => MC(medications + 1)}
          >
            <Text style={{ color }}>
              {t("add")} · {t("prescription")}
            </Text>
          </Pressable>
          <Pressable
            disabled={diagnoses >= 30}
            onPress={() => DC(diagnoses + 1)}
          >
            <Text style={{ color }}>
              {t("add")} · {t("diagnosis")}
            </Text>
          </Pressable>
        </View>
      )}
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        style={{
          padding: 14,
          backgroundColor: "#14766b",
          borderRadius: 10,
          alignItems: "center",
          opacity: busy ? 0.5 : 1,
        }}
        onPress={() => {
          if (
            expanded.some((f) => (f.required ?? true) && !values[f.key]?.trim())
          ) {
            E(t("validation_error"));
            return;
          }
          E("");
          onSubmit(payload());
        }}
      >
        <Text style={{ color: "white", fontWeight: "700" }}>{t(label)}</Text>
      </Pressable>
    </View>
  );
}
