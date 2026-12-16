import React, { useEffect, useState, useEffectEvent } from "react";
import {
  View,
  Image,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
  useColorScheme,
  Platform,
  RefreshControl,
  TextInput,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as SecureStore from "expo-secure-store";
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { SymbolView } from "expo-symbols";
import { router, useLocalSearchParams } from "expo-router";
import Constants from "expo-constants";
import { ClinicForm, Field } from "../components/ClinicForm";
import { ClinicCalendar, localDay } from "../components/ClinicCalendar";
import { clinicalItems } from "../lib/clinical";
import { Language, translate, formatDate } from "../lib/i18n";
import { configuredServer, checkServer } from "../lib/server";
import { getRefresh, getToken, setRefresh, setToken } from "../lib/session";
// The academic demo APK may reach a backend on the local network over HTTP.
const LAN = Constants.expoConfig?.extra?.allowLanHttp === true;
const SESSION_KEY = "amroniya.session";
const ACTIVE = ["booked", "confirmed"];
const STATUS_COLORS: Record<string, string> = {
  booked: "#1f6f8b",
  confirmed: "#14766b",
  completed: "#4b7d3a",
  cancelled: "#7a828c",
  no_show: "#b4532a",
};
function afterDays(days: number) {
  return new Date(Date.now() + days * 86400000).toISOString();
}
export default function Home() {
  const navIcons: Record<string, { ios: any; android: any; web: any }> = {
    home: { ios: "house", android: "home", web: "home" },
    appointments: {
      ios: "calendar",
      android: "calendar_month",
      web: "calendar_month",
    },
    patients: { ios: "person.2", android: "group", web: "group" },
    users: { ios: "person.2", android: "group", web: "group" },
    records: {
      ios: "heart.text.square",
      android: "health_and_safety",
      web: "health_and_safety",
    },
    profile: {
      ios: "person.circle",
      android: "account_circle",
      web: "account_circle",
    },
    platform: { ios: "building.2", android: "domain", web: "domain" },
  };
  const system = useColorScheme(),
    params = useLocalSearchParams<{ tab?: string }>(),
    tab = params.tab || "home";
  const [url, U] = useState(
      configuredServer(process.env.EXPO_PUBLIC_API_URL || "", __DEV__, LAN),
    ),
    [draftServer, setDraftServer] = useState(url),
    [showConnection, toggleConnection] = useState(false),
    [user, S] = useState<any>(null),
    [lang, L] = useState<Language>("ar"),
    [dark, D] = useState(system === "dark"),
    [calendar, C] = useState("gregory"),
    [onboard, OB] = useState(true),
    [register, R] = useState(false),
    [busy, B] = useState(false),
    [message, M] = useState(""),
    [items, I] = useState<any[]>([]),
    [deps, DEP] = useState<any[]>([]),
    [doctors, DR] = useState<any[]>([]),
    [selected, SD] = useState<any>(null),
    [day, DAY] = useState(localDay(new Date())),
    [search, SEARCH] = useState(""),
    [department, DE] = useState(""),
    [patient, PT] = useState<any>(null),
    [record, REC] = useState<any>(null),
    [appointment, AP] = useState<any>(null),
    [editing, ED] = useState<any>(null),
    [schedule, SC] = useState<any>(null),
    [stats, ST] = useState<any>(null),
    [plans, PL] = useState<any[]>([]),
    [billing, BILL] = useState<any>({ invoices: [], history: [] }),
    [statusFilter, SF] = useState(""),
    [moving, MV] = useState<any>(null),
    [freeSlots, FS] = useState<any[]>([]),
    [restoring, setRestoring] = useState(Platform.OS !== "web");
  const s = styles(dark),
    t = (k: string) => translate(lang, k),
    date = (v: string) => formatDate(v, lang, calendar);
  const persist = async (key: string, v: string) => {
    if (Platform.OS !== "web") await SecureStore.setItemAsync(key, v);
  };
  const [preferencesLoaded, preferencesReady] = useState(Platform.OS === "web");
  useEffect(() => {
    if (Platform.OS !== "web")
      void SecureStore.getItemAsync("amroniya.preferences")
        .then((v) => {
          if (v) {
            const p = JSON.parse(v);
            L(p.lang || "ar");
            D(p.dark || false);
            const saved = configuredServer(p.url || "", __DEV__, LAN);
            if (saved) {
              U(saved);
              setDraftServer(saved);
            }
            if (p.calendar === "persian") C("persian");
            OB(false);
          }
        })
        .catch(() => {})
        .finally(() => preferencesReady(true));
  }, []);
  useEffect(() => {
    if (preferencesLoaded)
      void persist(
        "amroniya.preferences",
        JSON.stringify({ lang, dark, url, calendar }),
      );
  }, [lang, dark, url, calendar, preferencesLoaded]);
  async function rememberSession(refresh: string, server: string) {
    setRefresh(refresh);
    if (Platform.OS !== "web")
      await SecureStore.setItemAsync(
        SESSION_KEY,
        JSON.stringify({ refresh, server }),
      );
  }
  async function forgetSession() {
    setRefresh("");
    if (Platform.OS !== "web")
      await SecureStore.deleteItemAsync(SESSION_KEY).catch(() => {});
  }
  // Exchanges the stored refresh token for a new access token (rotated by the server).
  async function refreshSession(server = url) {
    if (!getRefresh() || !server) return null;
    const res = await fetch(server.replace(/\/$/, "") + "/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: getRefresh() }),
    });
    if (!res.ok) {
      if (res.status === 401) await forgetSession();
      return null;
    }
    const x = await res.json();
    await rememberSession(x.refresh_token, server);
    setToken(x.token);
    S(x.user);
    return x.token as string;
  }
  async function api(
    path: string,
    body?: unknown,
    retried = false,
  ): Promise<any> {
    if (!url) throw Error("invalid_server");
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(url.replace(/\/$/, "") + path, {
        signal: controller.signal,
        method: body === undefined ? "GET" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + getToken(),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const d = await res.json();
      if (!res.ok) {
        if (res.status === 401 && user) {
          if (!retried && path !== "/auth/logout" && (await refreshSession()))
            return api(path, body, true);
          clearSession();
          throw Error("session_expired");
        }
        throw Error(d.code || d.error || "server_error");
      }
      return d;
    } catch (e) {
      if (
        e instanceof TypeError ||
        (e instanceof Error && e.name === "AbortError")
      )
        throw Error("network_error");
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    B(true);
    M("");
    try {
      await fn();
    } catch (e) {
      M(t(e instanceof Error ? e.message : "network_error"));
    } finally {
      B(false);
    }
  }
  async function load(next = tab) {
    I([]);
    MV(null);
    FS([]);
    REC(null);
    PT(null);
    AP(null);
    ED(null);
    if (next === "home") {
      if (user.role === "superadmin") I(await api("/platform/centers"));
      else {
        I(await api("/appointments"));
        if (["doctor", "admin"].includes(user.role))
          ST((await api("/stats"))[0]);
      }
    } else if (next === "doctors") {
      DR(await api("/doctors"));
      DEP(await api("/departments"));
      I(await api("/slots"));
      SD(null);
    } else if (next === "records") {
      PT(user);
      REC(await api("/medical-records/" + user.id));
    } else if (next === "schedule") {
      let doctor = user.id;
      if (user.role === "admin") {
        const rows = await api("/doctors");
        DR(rows);
        const target = rows.find((d: any) => d.id === selected?.id) || rows[0];
        SD(target);
        if (!target) {
          SC({ weekly: [], leaves: [] });
          return;
        }
        doctor = target.id;
      }
      SC(await api("/schedule?doctor_id=" + doctor));
      I(await api("/slots"));
    } else if (next === "platform") {
      I(await api("/platform/centers"));
      PL(await api("/plans"));
    } else if (next === "subscription") {
      I(await api("/subscription"));
      PL(await api("/plans"));
      BILL({
        invoices: await api("/invoices"),
        history: await api("/subscription/history"),
      });
    } else if (next === "access") {
      I(await api("/access-grants"));
      DR(await api("/doctors"));
    } else {
      I(await api("/" + next));
      if (next === "users") DEP(await api("/departments"));
    }
  }
  // Restore the previous session after an app restart (native only).
  const restoreSession = useEffectEvent(async () => {
    try {
      const v = await SecureStore.getItemAsync(SESSION_KEY);
      if (!v) return;
      const p = JSON.parse(v);
      if (!p.refresh || !url || p.server !== url) return void forgetSession();
      setRefresh(p.refresh);
      const x = await refreshSession(p.server);
      if (x) OB(false);
    } catch {
      /* Server unreachable: show the sign-in screen, keep the stored session. */
    } finally {
      setRestoring(false);
    }
  });
  useEffect(() => {
    if (preferencesLoaded && Platform.OS !== "web")
      queueMicrotask(() => void restoreSession());
  }, [preferencesLoaded]);
  const synchronizeScreen = useEffectEvent(() => {
    if (user) void run(() => load());
  });
  useEffect(() => {
    queueMicrotask(() => synchronizeScreen());
  }, [tab, user?.id]);
  const nav = (next: string) => router.setParams({ tab: next });
  const button = (label: string, fn: () => void, secondary = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(label)}
      disabled={busy}
      onPress={fn}
      style={[s.button, secondary && s.secondary]}
    >
      <Text
        style={[
          s.buttonText,
          secondary && { color: dark ? "#ceeee3" : "#14665e" },
        ]}
      >
        {t(label)}
      </Text>
    </Pressable>
  );
  const form = (
    fields: Field[],
    submit: (v: Record<string, string>) => Promise<void>,
    label = "save",
    key = tab,
  ) => (
    <ClinicForm
      key={key}
      fields={
        label === "finalize"
          ? fields.map((f) => ({
              ...f,
              value: appointment?.draft?.[f.key] || f.value,
            }))
          : fields
      }
      t={t}
      busy={busy}
      dark={dark}
      lang={lang}
      calendar={calendar}
      initialValues={label === "finalize" ? appointment?.draft || {} : {}}
      onDraft={
        label === "finalize" && appointment
          ? (v) =>
              void run(async () => {
                await api(`/appointments/${appointment.id}/draft`, v);
                M(t("draft_saved"));
              })
          : undefined
      }
      label={label}
      onSubmit={(v) =>
        void run(async () => {
          await submit(v);
          M(t("success"));
        })
      }
    />
  );
  const opts = (rows: any[]) =>
    rows.map((x) => ({ value: String(x.id), label: x.name }));
  const confirm = (fn: () => Promise<void>) =>
    Platform.OS === "web"
      ? window.confirm(t("confirm")) && void run(fn)
      : Alert.alert(t("confirm"), "", [
          { text: t("back"), style: "cancel" },
          { text: t("save"), onPress: () => void run(fn) },
        ]);
  async function openRecord(p: any) {
    PT(p);
    REC(await api("/medical-records/" + p.id));
  }
  async function upload(report: number) {
    const result = await DocumentPicker.getDocumentAsync({
      type: ["application/pdf", "image/png", "image/jpeg"],
      copyToCacheDirectory: true,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    if ((asset.size || 0) > 2097152) throw Error("file_too_large");
    const data =
      Platform.OS === "web"
        ? await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(",")[1]);
            reader.onerror = reject;
            reader.readAsDataURL(asset.file!);
          })
        : await new File(asset.uri).base64();
    await api("/documents", {
      report_id: report,
      filename: asset.name,
      mime_type: asset.mimeType,
      data,
    });
    await openRecord(patient);
  }
  async function download(d: any) {
    const response = await fetch(
      url.replace(/\/$/, "") + "/documents/" + d.id,
      { headers: { Authorization: "Bearer " + getToken() } },
    );
    if (!response.ok) throw Error("forbidden");
    if (Platform.OS === "web") {
      const link = document.createElement("a"),
        object = URL.createObjectURL(await response.blob());
      link.href = object;
      link.download = d.filename;
      link.click();
      URL.revokeObjectURL(object);
    } else {
      const file = new File(
        Paths.cache,
        "amroniya-" + d.id + "-" + d.filename.replace(/[^\w.-]/g, "_"),
      );
      try {
        file.create({ overwrite: true });
        file.write(new Uint8Array(await response.arrayBuffer()));
        await Sharing.shareAsync(file.uri, { mimeType: d.mime_type });
      } finally {
        if (file.exists) file.delete();
      }
    }
  }
  const attachmentView = (p: any) => (
    <View style={{ gap: 10 }}>
      {record.documents
        .filter((d: any) => d.report_id === p.id)
        .map((d: any) => (
          <View key={d.id}>
            {text(d.filename)}
            {button("download", () => void run(() => download(d)), true)}
          </View>
        ))}
      {user.role === "doctor" &&
        button("upload", () => void run(() => upload(p.id)), true)}
    </View>
  );
  const card = (children: React.ReactNode, key?: string | number) => (
    <View key={key} style={s.card}>
      {children}
    </View>
  );
  const title = (v: string) => <Text style={s.title}>{v}</Text>,
    text = (v: string) => <Text style={s.text}>{v}</Text>;
  const rec =
    record &&
    card(
      <>
        {title(t("records") + " · " + patient?.name)}
        {title(t("allergies"))}
        {record.allergies.map((x: any) =>
          text(x.allergen + " · " + x.reaction + " · " + t(x.severity)),
        )}
        {title(t("history"))}
        {record.history.map((x: any) =>
          text(t(x.entry_type) + " · " + x.description),
        )}
        {user.role === "doctor" && (
          <>
            {form(
              [
                { key: "allergen" },
                { key: "reaction", required: false },
                {
                  key: "severity",
                  options: ["mild", "moderate", "severe"].map((v) => ({
                    value: v,
                    label: t(v),
                  })),
                },
              ],
              async (v) => {
                await api(`/patients/${patient.id}/allergies`, v);
                await openRecord(patient);
              },
              "add",
              "allergy-" + patient.id,
            )}
            {form(
              [
                {
                  key: "entry_type",
                  options: ["condition", "surgery", "family", "other"].map(
                    (v) => ({ value: v, label: t(v) }),
                  ),
                },
                { key: "description", type: "textarea" },
              ],
              async (v) => {
                await api(`/patients/${patient.id}/history`, v);
                await openRecord(patient);
              },
              "add",
              "history-" + patient.id,
            )}
          </>
        )}
        {record.visits.map((x: any) =>
          card(
            <>
              {title(x.doctor)}
              {text(date(x.created_at))}
              {text(x.notes)}
              {text(t("follow_up") + ": " + x.follow_up)}
              {record.amendments
                ?.filter((a: any) => a.visit_id === x.id)
                .map((a: any) => text(t("amendments") + ": " + a.note))}
              {user.role === "doctor" &&
                x.doctor_id === user.id &&
                form(
                  [{ key: "note", type: "textarea" }],
                  async (v) => {
                    await api(`/visits/${x.id}/amendments`, v);
                    await openRecord(patient);
                  },
                  "amendments",
                  "amend-" + x.id,
                )}
              {record.diagnoses
                .filter((d: any) => d.visit_id === x.id)
                .map((d: any) => text(t("diagnosis") + ": " + d.description))}
              {record.prescriptions
                .filter((d: any) => d.visit_id === x.id)
                .map((p: any) => (
                  <View key={p.id}>
                    {text(p.notes)}
                    {p.items.map((d: any) =>
                      text(
                        d.medication_name +
                          " · " +
                          d.dosage +
                          " · " +
                          d.frequency +
                          " · " +
                          d.duration_days +
                          " " +
                          t("days") +
                          " · " +
                          d.instructions,
                      ),
                    )}
                  </View>
                ))}
              {record.vitals
                .filter((d: any) => d.visit_id === x.id)
                .map((d: any) =>
                  text(
                    d.legacy_text ||
                      [
                        "bp_systolic",
                        "bp_diastolic",
                        "heart_rate",
                        "spo2",
                        "temperature_c",
                        "weight_kg",
                        "height_cm",
                        "bmi",
                      ]
                        .filter((k) => d[k] != null)
                        .map((k) => t(k) + ": " + d[k])
                        .join(" · "),
                  ),
                )}
            </>,
            x.id,
          ),
        )}
        {record.reports.map((x: any) =>
          card(
            <>
              {title(t(x.title))}
              {text(t(x.status))}
              {text(x.content)}
              {attachmentView(x)}
              {user.role === "doctor" && (
                <View style={s.row}>
                  {["published", "draft", "revoked"].map((v) => (
                    <View key={v}>
                      {button(
                        v,
                        () =>
                          void run(async () => {
                            await api(`/reports/${x.id}/status`, { status: v });
                            await openRecord(patient);
                          }),
                        true,
                      )}
                    </View>
                  ))}
                </View>
              )}
            </>,
            x.id,
          ),
        )}
      </>,
    );
  function clearSession() {
    setToken("");
    void forgetSession();
    S(null);
    I([]);
    REC(null);
    ST(null);
    PT(null);
    AP(null);
    ED(null);
    SC(null);
    SD(null);
    DEP([]);
    DR([]);
    PL([]);
    BILL({ invoices: [], history: [] });
    SEARCH("");
    DE("");
    R(false);
    nav("home");
  }
  async function saveServer() {
    const next = await checkServer(draftServer, __DEV__, LAN);
    if (user && next !== url) {
      try {
        await api("/auth/logout", {});
      } catch {
        /* Allow recovery from an unreachable old server. */
      }
      clearSession();
    }
    await persist(
      "amroniya.preferences",
      JSON.stringify({ lang, dark, url: next, calendar }),
    );
    U(next);
    setDraftServer(next);
    toggleConnection(false);
    M(t("verified_server"));
  }
  const connection = (
    <View style={{ gap: 10 }}>
      {button(
        "server_settings",
        () => {
          setDraftServer(url);
          toggleConnection(!showConnection);
        },
        true,
      )}
      {url ? text(url) : null}
      {(showConnection || !url) && (
        <>
          {text(t("server_switch"))}
          {LAN ? text(t("lan_hint")) : null}
          <TextInput
            value={draftServer}
            onChangeText={setDraftServer}
            editable={!busy}
            autoCorrect={false}
            autoCapitalize="none"
            keyboardType="url"
            placeholder={
              LAN ? "http://192.168.1.10:4000" : "https://clinic.example.org"
            }
            placeholderTextColor="#718b85"
            style={[s.input, { textAlign: "left", writingDirection: "ltr" }]}
            accessibilityLabel={t("api_url")}
          />
          {button("connect_server", () =>
            user ? confirm(saveServer) : void run(saveServer),
          )}
        </>
      )}
    </View>
  );
  const menu = [
    "home",
    ...(user?.role === "patient"
      ? ["doctors", "appointments", "records", "access"]
      : user?.role === "doctor"
        ? ["appointments", "patients", "schedule"]
        : user?.role === "admin"
          ? [
              "users",
              "departments",
              "schedule",
              "appointments",
              "stats",
              "audit",
              "access",
              "settings",
              "subscription",
            ]
          : ["platform"]),
    ...(["patient", "doctor", "admin"].includes(user?.role)
      ? ["notifications"]
      : []),
    "profile",
  ];
  if (!preferencesLoaded || restoring) return <ActivityIndicator />;
  return (
    <SafeAreaView
      style={[s.safe, { direction: lang === "en" ? "ltr" : "rtl" }]}
    >
      <View style={s.header}>
        <View style={s.row}>
          <Image
            source={require("../../assets/images/amroniya.png")}
            style={{ width: 44, height: 44, borderRadius: 10 }}
          />
          <View style={{ flex: 1 }}>
            {title(t("brand"))}
            {text(t("care"))}
            <Text style={s.demoTag}>{t("demo")}</Text>
          </View>
        </View>
      </View>
      <ScrollView
        contentContainerStyle={[
          s.page,
          { direction: lang === "en" ? "ltr" : "rtl" },
        ]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          user ? (
            <RefreshControl
              refreshing={busy}
              onRefresh={() => void run(() => load())}
            />
          ) : undefined
        }
      >
        <View style={s.row}>
          {(["ar", "fa", "en"] as Language[]).map((v) => (
            <Pressable
              key={v}
              onPress={() => L(v)}
              style={[s.chip, lang === v && s.selected]}
            >
              <Text style={s.text}>
                {v === "ar" ? "العربية" : v === "fa" ? "فارسی" : "English"}
              </Text>
            </Pressable>
          ))}
          {button(dark ? "Light" : "Dark", () => D(!dark), true)}
          {button(
            calendar === "gregory" ? "persian" : "gregory",
            () => C(calendar === "gregory" ? "persian" : "gregory"),
            true,
          )}
        </View>
        {message
          ? card(
              <Text accessibilityRole="alert" style={s.message}>
                {message}
              </Text>,
            )
          : null}
        {!user ? (
          <>
            {onboard
              ? card(
                  <>
                    {title(t("care"))}
                    {text(t("onboarding"))}
                    {button("continue", () => OB(false))}
                  </>,
                )
              : card(
                  <>
                    {title(t(register ? "register" : "login"))}
                    {connection}
                    {url && !showConnection
                      ? form(
                          [
                            ...(register
                              ? [
                                  { key: "name" },
                                  { key: "center_slug", value: "center-1" },
                                ]
                              : []),
                            { key: "email", type: "email" },
                            { key: "password", type: "password" },
                          ],
                          async (v) => {
                            if (register) {
                              await api("/auth/register", v);
                              R(false);
                              M(t("registered"));
                            } else {
                              const x = await api("/auth/login", v);
                              setToken(x.token);
                              await rememberSession(x.refresh_token, url);
                              S(x.user);
                              L(x.user.language || lang);
                              D(x.user.theme === "dark");
                              nav("home");
                            }
                          },
                          register ? "register" : "login",
                          url + (register ? "register" : "login"),
                        )
                      : null}
                    {url &&
                      !showConnection &&
                      button(
                        register ? "login" : "register",
                        () => R(!register),
                        true,
                      )}
                  </>,
                )}
          </>
        ) : (
          <>
            {card(
              <>
                {title(t("welcome") + "، " + user.name)}
                {text(t(user.role))}
                {button(
                  "logout",
                  () =>
                    void run(async () => {
                      try {
                        await api("/auth/logout", {});
                      } finally {
                        clearSession();
                      }
                    }),
                  true,
                )}
              </>,
            )}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.row}
            >
              {menu.map((v) => (
                <Pressable
                  accessibilityRole="tab"
                  disabled={busy}
                  accessibilityState={{ selected: tab === v }}
                  key={v}
                  style={[s.chip, tab === v && s.selected]}
                  onPress={() => nav(v)}
                >
                  <Text style={s.text}>{t(v)}</Text>
                </Pressable>
              ))}
            </ScrollView>
            {title(t(tab))}
            {tab === "home" && (
              <>
                {user.role === "superadmin" &&
                  card(
                    <>
                      {title(t("centers") + " · " + items.length)}
                      {text(
                        t("active_centers") +
                          " · " +
                          items.filter((c) => c.active).length,
                      )}
                      {text(
                        t("inactive_centers") +
                          " · " +
                          items.filter((c) => !c.active).length,
                      )}
                      {button("platform", () => nav("platform"))}
                    </>,
                  )}
                {stats &&
                  card(
                    <>
                      {title(t("stats"))}
                      {[
                        "appointments",
                        "completed",
                        "cancelled",
                        "doctors",
                        "patients",
                      ].map((k) => (
                        <View key={k} style={s.row}>
                          {text(t(k))}
                          {title(String(stats[k] || 0))}
                        </View>
                      ))}
                      {stats.trend?.map((x: any) => (
                        <View key={x.day} style={s.row}>
                          {text(formatDate(x.day, lang, calendar, false))}
                          <View
                            style={{
                              height: 12,
                              width: Math.max(
                                4,
                                (x.count /
                                  Math.max(
                                    ...stats.trend.map((s: any) => s.count),
                                  )) *
                                  120,
                              ),
                              backgroundColor: "#38aa91",
                            }}
                          />
                          {text(String(x.count))}
                        </View>
                      ))}
                    </>,
                  )}
                {items
                  .filter(
                    (x) =>
                      x.starts_at &&
                      new Date(x.starts_at) > new Date() &&
                      ACTIVE.includes(x.status),
                  )
                  .slice(0, 5)
                  .map((x) =>
                    card(
                      <>
                        {title(user.role === "doctor" ? x.patient : x.doctor)}
                        {text(date(x.starts_at))}
                        {text(t(x.status))}
                      </>,
                      x.id,
                    ),
                  )}
                {user.role === "patient" &&
                  button("book", () => nav("doctors"))}
              </>
            )}
            {tab === "doctors" && (
              <>
                <TextInput
                  style={s.input}
                  placeholder={t("search")}
                  placeholderTextColor="#647b74"
                  accessibilityLabel={t("search")}
                  value={search}
                  onChangeText={SEARCH}
                />
                <ScrollView horizontal contentContainerStyle={s.row}>
                  {button("all", () => DE(""), true)}
                  {deps
                    .filter((d) => d.active)
                    .map((d) => (
                      <Pressable
                        key={d.id}
                        onPress={() => DE(String(d.id))}
                        style={s.chip}
                      >
                        <Text style={s.text}>{d.name}</Text>
                      </Pressable>
                    ))}
                </ScrollView>
                {doctors
                  .filter(
                    (d) =>
                      (d.name + " " + d.specialty)
                        .toLowerCase()
                        .includes(search.toLowerCase()) &&
                      (!department ||
                        d.department_ids.includes(Number(department))),
                  )
                  .map((d) =>
                    card(
                      <>
                        {title(d.name)}
                        {text(d.specialty)}
                        {text(d.bio)}
                        {text(d.phone || "")}
                        {button("view", () => SD(d), true)}
                      </>,
                      d.id,
                    ),
                  )}
                {card(
                  <ClinicCalendar
                    value={day}
                    onChange={DAY}
                    lang={lang}
                    calendar={calendar}
                    color={dark ? "#e4f5f0" : "#153d3a"}
                  />,
                )}
                {selected &&
                  card(
                    <>
                      {title(selected.name)}
                      {items
                        .filter(
                          (s) =>
                            s.doctor_id === selected.id &&
                            localDay(new Date(s.starts_at)) === day,
                        )
                        .map((x) => (
                          <Pressable
                            key={x.id}
                            style={s.button}
                            onPress={() =>
                              confirm(async () => {
                                await api("/appointments", { slot_id: x.id });
                                nav("appointments");
                              })
                            }
                          >
                            <Text style={s.buttonText}>
                              {date(x.starts_at)}
                            </Text>
                          </Pressable>
                        ))}
                    </>,
                  )}
              </>
            )}
            {tab === "appointments" && (
              <>
                {user.role !== "patient" && (
                  <TextInput
                    style={s.input}
                    placeholder={t("search")}
                    placeholderTextColor="#647b74"
                    accessibilityLabel={t("search")}
                    value={search}
                    onChangeText={SEARCH}
                  />
                )}
                <ScrollView horizontal contentContainerStyle={s.row}>
                  {[
                    "",
                    "booked",
                    "confirmed",
                    "completed",
                    "no_show",
                    "cancelled",
                  ].map((v) => (
                    <Pressable
                      key={v || "all"}
                      accessibilityRole="button"
                      accessibilityState={{ selected: statusFilter === v }}
                      onPress={() => SF(v)}
                      style={[s.chip, statusFilter === v && s.selected]}
                    >
                      <Text style={s.text}>
                        {t(v || "all") +
                          " · " +
                          items.filter((x) => !v || x.status === v).length}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
                {moving &&
                  card(
                    <>
                      {title(t("choose_new_time") + " · " + moving.doctor)}
                      {text(t("reschedule") + ": " + date(moving.starts_at))}
                      {freeSlots.length
                        ? freeSlots.slice(0, 30).map((slot) => (
                            <Pressable
                              key={slot.id}
                              accessibilityRole="button"
                              style={s.button}
                              disabled={busy}
                              onPress={() =>
                                confirm(async () => {
                                  await api(
                                    `/appointments/${moving.id}/reschedule`,
                                    { slot_id: slot.id },
                                  );
                                  await load();
                                  M(t("appointment_rescheduled"));
                                })
                              }
                            >
                              <Text style={s.buttonText}>
                                {date(slot.starts_at)}
                              </Text>
                            </Pressable>
                          ))
                        : text(t("no_free_slots"))}
                      {button("back", () => MV(null), true)}
                    </>,
                  )}
                {!items.length && card(text(t("no_appointments")))}
                {items
                  .filter(
                    (x) =>
                      (!statusFilter || x.status === statusFilter) &&
                      (!search ||
                        (x.doctor + " " + x.patient)
                          .toLowerCase()
                          .includes(search.toLowerCase())),
                  )
                  .map((x) => {
                    const active = ACTIVE.includes(x.status),
                      started = new Date(x.starts_at) <= new Date(),
                      staff = ["doctor", "admin"].includes(user.role),
                      setStatus = (status: string) =>
                        confirm(async () => {
                          await api(`/appointments/${x.id}/status`, { status });
                          await load();
                        });
                    return card(
                      <>
                        {title(user.role === "doctor" ? x.patient : x.doctor)}
                        {user.role !== "doctor" && x.specialty
                          ? text(x.specialty)
                          : null}
                        {user.role === "admin"
                          ? text(t("patient") + ": " + x.patient)
                          : null}
                        {text(
                          date(x.starts_at) +
                            " · " +
                            x.duration_minutes +
                            " " +
                            t("minutes"),
                        )}
                        <View style={s.row}>
                          <Text
                            style={[
                              s.badge,
                              {
                                backgroundColor:
                                  STATUS_COLORS[x.status] || "#7a828c",
                              },
                            ]}
                          >
                            {t(x.status)}
                          </Text>
                          {x.reschedule_count > 0
                            ? text(t("rescheduled") + " ×" + x.reschedule_count)
                            : null}
                        </View>
                        {active &&
                          !started &&
                          ["patient", "admin"].includes(user.role) &&
                          button(
                            "reschedule",
                            () =>
                              void run(async () => {
                                FS(
                                  await api("/slots?doctor_id=" + x.doctor_id),
                                );
                                MV(x);
                              }),
                            true,
                          )}
                        {staff &&
                          x.status === "booked" &&
                          button("confirm_appointment", () =>
                            setStatus("confirmed"),
                          )}
                        {staff &&
                          x.status === "confirmed" &&
                          button("unconfirm", () => setStatus("booked"), true)}
                        {staff &&
                          active &&
                          started &&
                          button(
                            "mark_no_show",
                            () => setStatus("no_show"),
                            true,
                          )}
                        {staff &&
                          x.status === "no_show" &&
                          button(
                            "restore_booking",
                            () => setStatus("booked"),
                            true,
                          )}
                        {active &&
                          button(
                            "cancel",
                            () =>
                              confirm(async () => {
                                await api(`/appointments/${x.id}/cancel`, {});
                                await load();
                              }),
                            true,
                          )}
                        {user.role === "doctor" &&
                          active &&
                          started &&
                          button(
                            "finalize",
                            () =>
                              void run(async () => {
                                AP({
                                  ...x,
                                  draft: await api(
                                    `/appointments/${x.id}/draft`,
                                  ),
                                });
                                await openRecord({
                                  id: x.patient_id,
                                  name: x.patient,
                                });
                              }),
                          )}
                      </>,
                      x.id,
                    );
                  })}
                {appointment &&
                  card(
                    <>
                      {title(t("finalize") + " · " + appointment.patient)}
                      {form(
                        [
                          { key: "notes", type: "textarea" },
                          { key: "diagnosis", type: "textarea" },
                          { key: "medication_name", required: false },
                          { key: "dosage", required: false },
                          { key: "frequency", required: false },
                          {
                            key: "duration_days",
                            type: "number",
                            required: false,
                          },
                          { key: "instructions", required: false },
                          ...[
                            "bp_systolic",
                            "bp_diastolic",
                            "heart_rate",
                            "spo2",
                            "temperature_c",
                            "weight_kg",
                            "height_cm",
                          ].map((key) => ({
                            key,
                            type: "number",
                            required: false,
                          })),
                          { key: "follow_up", required: false },
                          {
                            key: "follow_up_date",
                            type: "date",
                            required: false,
                          },
                          { key: "report", type: "textarea", required: false },
                        ],
                        async (v) => {
                          const vitals: any = {};
                          for (const k of [
                            "bp_systolic",
                            "bp_diastolic",
                            "heart_rate",
                            "spo2",
                            "temperature_c",
                            "weight_kg",
                            "height_cm",
                          ])
                            if (v[k]) vitals[k] = Number(v[k]);
                          const x = await api(
                            `/appointments/${appointment.id}/record`,
                            {
                              notes: v.notes,
                              diagnosis: v.diagnosis,
                              vitals,
                              ...clinicalItems(v),
                              follow_up: v.follow_up,
                              follow_up_date: v.follow_up_date || undefined,
                              report: v.report,
                              published: false,
                            },
                          );
                          await load();
                          if (x.allergy_warnings?.length)
                            Alert.alert(
                              t("allergies"),
                              x.allergy_warnings.join(", "),
                            );
                        },
                        "finalize",
                        "visit-" + appointment.id,
                      )}
                    </>,
                  )}
                {rec}
              </>
            )}
            {tab === "records" && rec}
            {tab === "patients" && (
              <>
                {items.map((x) =>
                  card(
                    <>
                      {title(x.name)}
                      {text(x.phone || "")}
                      {button("view", () => void run(() => openRecord(x)))}
                    </>,
                    x.id,
                  ),
                )}
                {rec}
              </>
            )}
            {tab === "users" && (
              <>
                {card(
                  <>
                    {title(t("add"))}
                    {form(
                      [
                        { key: "name" },
                        { key: "email", type: "email" },
                        { key: "password", type: "password" },
                        {
                          key: "role",
                          options: ["patient", "doctor", "admin"].map((v) => ({
                            value: v,
                            label: t(v),
                          })),
                        },
                        { key: "specialty", required: false },
                      ],
                      async (v) => {
                        await api("/users", v);
                        await load();
                      },
                      "add",
                    )}
                  </>,
                )}
                {items.map((x) =>
                  card(
                    <>
                      {title(x.name)}
                      {text(x.email)}
                      {text(
                        t(x.role) + " · " + t(x.active ? "active" : "disable"),
                      )}
                      {button("edit", () => ED(x), true)}
                      {button(
                        x.active ? "disable" : "enable",
                        () =>
                          confirm(async () => {
                            await api(`/users/${x.id}/status`, {
                              active: !x.active,
                            });
                            await load();
                          }),
                        true,
                      )}
                    </>,
                    x.id,
                  ),
                )}
                {editing &&
                  card(
                    <>
                      {form(
                        [
                          { key: "name", value: editing.name },
                          {
                            key: "phone",
                            value: editing.phone || "",
                            required: false,
                          },
                          {
                            key: "specialty",
                            value: editing.specialty || "",
                            required: false,
                          },
                        ],
                        async (v) => {
                          await api("/users/" + editing.id, v);
                          await load();
                        },
                        "save",
                        "edit-" + editing.id,
                      )}
                      {editing.role === "doctor" &&
                        form(
                          [{ key: "department_id", options: opts(deps) }],
                          async (v) => {
                            await api(`/doctors/${editing.id}/departments`, {
                              department_ids: [Number(v.department_id)],
                            });
                            await load();
                          },
                          "save",
                          "link-" + editing.id,
                        )}
                    </>,
                  )}
              </>
            )}
            {tab === "departments" && (
              <>
                {card(
                  form(
                    [{ key: "name" }],
                    async (v) => {
                      await api("/departments", v);
                      await load();
                    },
                    "add",
                  ),
                )}
                {items.map((x) =>
                  card(
                    <>
                      {editing?.id === x.id
                        ? form(
                            [{ key: "name", value: x.name }],
                            async (v) => {
                              await api("/departments/" + x.id, {
                                name: v.name,
                                active: x.active,
                              });
                              await load();
                            },
                            "save",
                            "department-" + x.id,
                          )
                        : button("edit", () => ED(x), true)}
                      {title(x.name)}
                      {button(
                        x.active ? "disable" : "enable",
                        () =>
                          confirm(async () => {
                            await api("/departments/" + x.id, {
                              name: x.name,
                              active: !x.active,
                            });
                            await load();
                          }),
                        true,
                      )}
                    </>,
                    x.id,
                  ),
                )}
              </>
            )}
            {tab === "schedule" && (
              <>
                {user.role === "admin" &&
                  doctors.map((d) => (
                    <Pressable
                      key={d.id}
                      style={s.chip}
                      onPress={() =>
                        void run(async () => {
                          SD(d);
                          SC(await api("/schedule?doctor_id=" + d.id));
                        })
                      }
                    >
                      <Text style={s.text}>{d.name}</Text>
                    </Pressable>
                  ))}
                {card(
                  <>
                    {title(t("slots"))}
                    <ClinicCalendar
                      value={day}
                      onChange={DAY}
                      lang={lang}
                      calendar={calendar}
                      color={dark ? "#e4f5f0" : "#153d3a"}
                    />
                    {form(
                      [
                        { key: "time", type: "time", value: "10:00" },
                        {
                          key: "duration_minutes",
                          type: "number",
                          value: "30",
                        },
                      ],
                      async (v) => {
                        await api("/slots", {
                          doctor_id:
                            user.role === "admin" ? selected?.id : undefined,
                          starts_at: new Date(day + "T" + v.time).toISOString(),
                          duration_minutes: Number(v.duration_minutes),
                        });
                        await load();
                      },
                      "add",
                    )}
                  </>,
                )}
                {card(
                  <>
                    {title(t("weekly"))}
                    {schedule?.weekly.map((w: any) => (
                      <View key={w.id} style={s.row}>
                        {text(
                          w.day_of_week +
                            " · " +
                            w.start_time +
                            " – " +
                            w.end_time,
                        )}
                        {button(
                          "remove",
                          () =>
                            confirm(async () => {
                              await api("/schedule", {
                                doctor_id:
                                  user.role === "admin"
                                    ? selected?.id
                                    : undefined,
                                weekly: schedule.weekly
                                  .filter((v: any) => v.id !== w.id)
                                  .map((v: any) => ({
                                    day_of_week: v.day_of_week,
                                    start_time: v.start_time.slice(0, 5),
                                    end_time: v.end_time.slice(0, 5),
                                  })),
                              });
                              await load();
                            }),
                          true,
                        )}
                      </View>
                    ))}
                    {form(
                      [
                        { key: "day_of_week", type: "number" },
                        { key: "start_time", type: "time", value: "09:00" },
                        { key: "end_time", type: "time", value: "15:00" },
                      ],
                      async (v) => {
                        await api("/schedule", {
                          doctor_id:
                            user.role === "admin" ? selected?.id : undefined,
                          weekly: [
                            ...(schedule?.weekly || []).map((x: any) => ({
                              day_of_week: x.day_of_week,
                              start_time: x.start_time.slice(0, 5),
                              end_time: x.end_time.slice(0, 5),
                            })),
                            { ...v, day_of_week: Number(v.day_of_week) },
                          ],
                        });
                        await load();
                      },
                      "add",
                      "weekly",
                    )}
                    {form(
                      [{ key: "days", type: "number", value: "7" }],
                      async (v) => {
                        await api("/schedule/generate", {
                          doctor_id:
                            user.role === "admin" ? selected?.id : undefined,
                          from: day,
                          days: Number(v.days),
                        });
                        await load();
                      },
                      "generate",
                      "generate",
                    )}
                  </>,
                )}
                {card(
                  <>
                    {title(t("leave"))}
                    <ClinicCalendar
                      value={day}
                      onChange={DAY}
                      lang={lang}
                      calendar={calendar}
                      color={dark ? "#e4f5f0" : "#153d3a"}
                    />
                    {form(
                      [
                        { key: "start_time", type: "time", value: "09:00" },
                        { key: "end_time", type: "time", value: "17:00" },
                      ],
                      async (v) => {
                        await api("/leaves", {
                          doctor_id:
                            user.role === "admin" ? selected?.id : undefined,
                          starts_at: new Date(
                            day + "T" + v.start_time,
                          ).toISOString(),
                          ends_at: new Date(
                            day + "T" + v.end_time,
                          ).toISOString(),
                        });
                        await load();
                      },
                      "add",
                      "leave",
                    )}
                  </>,
                )}
                {schedule?.leaves.map((x: any) =>
                  card(
                    <>
                      {text(date(x.starts_at) + " – " + date(x.ends_at))}
                      {button(
                        "remove",
                        () =>
                          confirm(async () => {
                            await api(`/leaves/${x.id}/remove`, {});
                            await load();
                          }),
                        true,
                      )}
                    </>,
                    x.id,
                  ),
                )}
                {items
                  .filter(
                    (x) =>
                      x.doctor_id ===
                      (user.role === "admin" ? selected?.id : user.id),
                  )
                  .map((x) =>
                    card(
                      <>
                        {text(date(x.starts_at))}
                        {button(
                          "disable",
                          () =>
                            confirm(async () => {
                              await api(`/slots/${x.id}/disable`, {});
                              await load();
                            }),
                          true,
                        )}
                      </>,
                      x.id,
                    ),
                  )}
              </>
            )}
            {tab === "profile" && card(connection)}
            {tab === "profile" &&
              items[0] &&
              card(
                form(
                  [
                    { key: "name", value: items[0].name },
                    {
                      key: "phone",
                      value: items[0].phone || "",
                      required: false,
                    },
                    { key: "bio", value: items[0].bio || "", required: false },
                  ],
                  async (v) => {
                    await api("/profile", {
                      ...v,
                      language: lang,
                      theme: dark ? "dark" : "light",
                    });
                    S({ ...user, name: v.name });
                    M(t("success"));
                  },
                ),
              )}
            {tab === "settings" &&
              items[0] &&
              card(
                form(
                  [
                    {
                      key: "phone",
                      value: items[0].phone || "",
                      required: false,
                    },
                    {
                      key: "address",
                      value: items[0].address || "",
                      required: false,
                    },
                    {
                      key: "timezone",
                      value: items[0].timezone || "Asia/Damascus",
                    },
                  ],
                  async (v) => {
                    await api("/settings", v);
                    await load();
                  },
                ),
              )}
            {tab === "notifications" &&
              items.map((x) =>
                card(
                  <>
                    {title(t(x.message))}
                    {text(date(x.created_at))}
                    {!x.is_read &&
                      button(
                        "read",
                        () =>
                          void run(async () => {
                            await api(`/notifications/${x.id}/read`, {});
                            await load();
                          }),
                        true,
                      )}
                  </>,
                  x.id,
                ),
              )}
            {tab === "stats" &&
              items[0] &&
              card(
                <>
                  {[
                    "doctors",
                    "patients",
                    "appointments",
                    "completed",
                    "cancelled",
                  ].map((k) => text(t(k) + ": " + items[0][k]))}
                  {items[0].trend.map((x: any) =>
                    text(
                      formatDate(x.day, lang, calendar, false) + ": " + x.count,
                    ),
                  )}
                </>,
              )}
            {tab === "audit" &&
              items.map((x) =>
                card(
                  <>
                    {text(x.action + " · #" + x.actor_id)}
                    {text(date(x.created_at))}
                  </>,
                  x.id,
                ),
              )}
            {tab === "access" && (
              <>
                {card(
                  form(
                    [
                      { key: "doctor_id", options: opts(doctors) },
                      ...(user.role === "admin"
                        ? [{ key: "patient_id", type: "number" }]
                        : []),
                      { key: "reason" },
                      { key: "days", type: "number", value: "7" },
                    ],
                    async (v) => {
                      await api("/access-grants", {
                        doctor_id: Number(v.doctor_id),
                        patient_id:
                          user.role === "patient"
                            ? user.id
                            : Number(v.patient_id),
                        reason: v.reason,
                        expires_at: afterDays(Number(v.days)),
                      });
                      await load();
                    },
                  ),
                )}
                {items.map((x) =>
                  card(
                    <>
                      {text(
                        "#" +
                          x.patient_id +
                          " → #" +
                          x.doctor_id +
                          " · " +
                          x.reason,
                      )}
                      {text(date(x.expires_at))}
                      {!x.revoked_at &&
                        button(
                          "revoked",
                          () =>
                            confirm(async () => {
                              await api("/access-grants", {
                                ...x,
                                revoke: true,
                              });
                              await load();
                            }),
                          true,
                        )}
                    </>,
                    x.doctor_id + "-" + x.patient_id,
                  ),
                )}
              </>
            )}
            {tab === "subscription" &&
              card(
                <>
                  {text(t("mock"))}
                  {button(
                    "cancel",
                    () =>
                      confirm(async () => {
                        await api("/subscription/cancel", {});
                        await load();
                      }),
                    true,
                  )}
                  {billing.invoices.map((i: any) =>
                    text("#" + i.id + " · " + i.amount + " · " + t(i.status)),
                  )}
                  {billing.history.map((i: any) =>
                    text(i.action + " · " + date(i.created_at)),
                  )}
                  {items.map((x) =>
                    text(
                      x.name + " · " + x.status + " · " + date(x.expires_at),
                    ),
                  )}
                  {form(
                    [{ key: "plan_id", options: opts(plans) }],
                    async (v) => {
                      await api("/subscription/mock-pay", {
                        plan_id: Number(v.plan_id),
                      });
                      await load();
                    },
                  )}
                </>,
              )}
            {tab === "platform" && (
              <>
                {card(
                  form(
                    [
                      { key: "name" },
                      { key: "slug" },
                      { key: "admin_name" },
                      { key: "email", type: "email" },
                      { key: "password", type: "password" },
                      { key: "plan_id", options: opts(plans) },
                    ],
                    async (v) => {
                      await api("/platform/centers", {
                        ...v,
                        plan_id: Number(v.plan_id),
                      });
                      await load();
                    },
                    "add",
                  ),
                )}
                {items.map((x) =>
                  card(
                    <>
                      {title(x.name)}
                      {text(x.slug + " · " + x.users + " · " + x.status)}
                      {editing?.id === x.id
                        ? form(
                            [
                              {
                                key: "status",
                                value: x.status,
                                options: [
                                  "trial",
                                  "active",
                                  "suspended",
                                  "cancelled",
                                ].map((value) => ({ value, label: t(value) })),
                              },
                              {
                                key: "expires_at",
                                type: "date",
                                value: localDay(new Date(x.expires_at)),
                              },
                              {
                                key: "plan_id",
                                value: String(x.plan_id),
                                options: opts(plans),
                              },
                            ],
                            async (v) => {
                              const expiry = new Date(x.expires_at);
                              const [y, m, d] = v.expires_at
                                .split("-")
                                .map(Number);
                              expiry.setFullYear(y, m - 1, d);
                              await api("/platform/centers/" + x.id, {
                                active: x.active,
                                status: v.status,
                                plan_id: Number(v.plan_id),
                                expires_at: expiry.toISOString(),
                              });
                              await load();
                            },
                            "save",
                            "center-" + x.id,
                          )
                        : button("edit", () => ED(x), true)}
                      {button(
                        x.active ? "disable" : "enable",
                        () =>
                          confirm(async () => {
                            await api("/platform/centers/" + x.id, {
                              active: !x.active,
                              status: x.status,
                              expires_at: x.expires_at,
                              plan_id: x.plan_id,
                            });
                            await load();
                          }),
                        true,
                      )}
                    </>,
                    x.id,
                  ),
                )}
                {title(t("plan"))}
                {[null, ...plans].map((plan) =>
                  card(
                    <>
                      {plan &&
                        text(
                          plan.name +
                            " · " +
                            t("max_users") +
                            " " +
                            plan.max_users,
                        )}
                      {form(
                        [
                          { key: "name", value: plan?.name },
                          {
                            key: "max_users",
                            type: "number",
                            value: plan ? String(plan.max_users) : "",
                          },
                          {
                            key: "monthly_price",
                            type: "number",
                            value: plan ? String(plan.monthly_price) : "",
                          },
                        ],
                        async (v) => {
                          await api(
                            "/platform/plans" + (plan ? "/" + plan.id : ""),
                            {
                              name: v.name,
                              max_users: Number(v.max_users),
                              monthly_price: Number(v.monthly_price),
                            },
                          );
                          await load();
                        },
                        plan ? "save" : "add",
                        "plan-" + (plan?.id ?? "new"),
                      )}
                    </>,
                    "plan-" + (plan?.id ?? "new"),
                  ),
                )}
              </>
            )}
            {!busy &&
              !items.length &&
              !record &&
              ![
                "doctors",
                "profile",
                "settings",
                "schedule",
                "platform",
              ].includes(tab) &&
              text(t("empty"))}
          </>
        )}
        {busy && <ActivityIndicator size="large" color="#159887" />}
      </ScrollView>
      {user && (
        <View style={s.bottom}>
          {[
            "home",
            ...(user.role === "superadmin" ? [] : ["appointments"]),
            user.role === "admin"
              ? "users"
              : user.role === "doctor"
                ? "patients"
                : user.role === "superadmin"
                  ? "platform"
                  : "records",
            "profile",
          ].map((v) => (
            <Pressable
              accessibilityRole="tab"
              disabled={busy}
              accessibilityState={{ selected: tab === v }}
              key={v}
              style={[s.bottomItem, tab === v && s.selected]}
              onPress={() => nav(v)}
            >
              <SymbolView
                name={navIcons[v] || navIcons.home}
                size={22}
                tintColor={dark ? "#a0e4d1" : "#14766b"}
              />
              <Text style={s.text}>{t(v)}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </SafeAreaView>
  );
}
const styles = (dark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: dark ? "#102421" : "#f2f7f6" },
    header: {
      padding: 18,
      gap: 8,
      borderBottomWidth: 1,
      borderColor: dark ? "#35574a" : "#dce9e7",
    },
    page: {
      padding: 18,
      gap: 16,
      paddingBottom: 40,
      maxWidth: 900,
      width: "100%",
      alignSelf: "center",
    },
    card: {
      backgroundColor: dark ? "#19332f" : "white",
      padding: 18,
      borderRadius: 16,
      gap: 14,
      borderWidth: 1,
      borderColor: dark ? "#35574a" : "#dce9e7",
    },
    title: {
      fontSize: 20,
      fontWeight: "700",
      color: dark ? "#e4f5f0" : "#153d3a",
    },
    text: { fontSize: 14, lineHeight: 22, color: dark ? "#c0d8d1" : "#425c59" },
    badge: {
      color: "white",
      fontSize: 13,
      fontWeight: "700",
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
      overflow: "hidden",
    },
    demoTag: {
      alignSelf: "flex-start",
      fontSize: 12,
      fontWeight: "700",
      color: dark ? "#ffd9a8" : "#8a4b0f",
      backgroundColor: dark ? "#4a3517" : "#fff1dc",
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
      overflow: "hidden",
    },
    input: {
      borderWidth: 1,
      borderColor: "#9bb8ae",
      borderRadius: 10,
      padding: 13,
      color: dark ? "#e4f5f0" : "#173b38",
      minHeight: 46,
    },
    button: {
      backgroundColor: "#14766b",
      padding: 14,
      borderRadius: 10,
      alignItems: "center",
      minHeight: 46,
    },
    buttonText: { color: "white", fontWeight: "700" },
    secondary: { backgroundColor: dark ? "#275348" : "#e1f2ef" },
    row: {
      flexDirection: "row",
      gap: 8,
      flexWrap: "wrap",
      alignItems: "center",
    },
    chip: {
      padding: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: dark ? "#35574a" : "#dce9e7",
      minHeight: 44,
    },
    selected: { backgroundColor: dark ? "#27534a" : "#d9f2ea" },
    bottom: {
      flexDirection: "row",
      borderTopWidth: 1,
      borderColor: dark ? "#35574a" : "#dce9e7",
      backgroundColor: dark ? "#19332f" : "white",
      padding: 8,
      gap: 4,
    },
    bottomItem: {
      flex: 1,
      paddingVertical: 14,
      alignItems: "center",
      borderRadius: 10,
    },
    message: {
      color: dark ? "#ffcb94" : "#8c4c15",
      fontSize: 15,
      lineHeight: 24,
    },
  });
