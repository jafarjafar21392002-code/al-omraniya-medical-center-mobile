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
// "booked" is shown to everyone as a pending request until the doctor accepts
// it; a cancellation with reason "rejected" is shown as rejected.
const statusKey = (x: any) =>
  x.status === "booked"
    ? "pending"
    : x.status === "cancelled" && x.cancel_reason === "rejected"
      ? "rejected"
      : x.status;
const STATUS_KEYS = [
  "pending",
  "confirmed",
  "completed",
  "rejected",
  "cancelled",
  "no_show",
];
const STATUS_COLORS: Record<string, string> = {
  pending: "#b7791f",
  confirmed: "#14766b",
  completed: "#2f6f9f",
  rejected: "#b4432a",
  cancelled: "#7a828c",
  no_show: "#8b3a62",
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
    doctors: {
      ios: "stethoscope",
      android: "medical_services",
      web: "medical_services",
    },
    schedule: { ios: "clock", android: "schedule", web: "schedule" },
    departments: {
      ios: "square.grid.2x2",
      android: "category",
      web: "category",
    },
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
        if (user.role === "patient") DEP(await api("/departments"));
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
  // Clear the previous screen's rows first so a screen never renders rows of
  // another type (for example appointments on the notifications screen).
  const nav = (next: string) => {
    if (next !== tab) I([]);
    router.setParams({ tab: next });
  };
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
  const setStatus = (x: any, status: string) =>
    confirm(async () => {
      await api(`/appointments/${x.id}/status`, { status });
      await load();
    });
  const reject = (x: any) =>
    confirm(async () => {
      await api(`/appointments/${x.id}/reject`, {});
      await load();
    });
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
  const primary =
    user?.role === "patient"
      ? ["home", "doctors", "appointments", "records", "profile"]
      : user?.role === "doctor"
        ? ["home", "appointments", "schedule", "patients", "profile"]
        : user?.role === "admin"
          ? ["home", "appointments", "users", "departments", "profile"]
          : ["home", "platform", "profile"];
  const secondary = menu.filter((v) => !primary.includes(v));
  const badge = (x: any) => {
    const k = statusKey(x);
    return (
      <Text
        style={[s.badge, { backgroundColor: STATUS_COLORS[k] || "#7a828c" }]}
      >
        {t(k)}
      </Text>
    );
  };
  const tiles = (keys: string[], source: any) => (
    <View style={s.grid}>
      {keys.map((k) => (
        <View
          key={k}
          style={[s.stat, keys.length % 3 !== 0 && { flexBasis: "45%" }]}
        >
          <Text style={s.statValue}>{String(source?.[k] ?? 0)}</Text>
          <Text style={s.statLabel}>{t(k)}</Text>
        </View>
      ))}
    </View>
  );
  const apptRow = (x: any, actions?: React.ReactNode) =>
    card(
      <>
        <View style={[s.row, { justifyContent: "space-between" }]}>
          <View style={{ flex: 1, gap: 4 }}>
            {title(user.role === "doctor" ? x.patient : x.doctor)}
            {user.role !== "doctor" && x.specialty ? text(x.specialty) : null}
            {user.role === "admin"
              ? text(t("patient") + ": " + x.patient)
              : null}
            {text(date(x.starts_at))}
          </View>
          {badge(x)}
        </View>
        {actions}
      </>,
      x.id,
    );
  // Rows of the previous screen stay in `items` until the next load finishes.
  const appointmentsOnly = items.filter((x) => x.status && x.starts_at);
  const upcomingItems = appointmentsOnly
    .filter((x) => new Date(x.starts_at) > new Date())
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const isToday = (v: string) => localDay(new Date(v)) === localDay(new Date());
  function renderHome() {
    if (user.role === "superadmin")
      return card(
        <>
          {title(t("centers") + " · " + items.length)}
          {text(
            t("active_centers") + " · " + items.filter((c) => c.active).length,
          )}
          {text(
            t("inactive_centers") +
              " · " +
              items.filter((c) => !c.active).length,
          )}
          {button("platform", () => nav("platform"))}
        </>,
      );
    if (user.role === "patient") {
      const next = upcomingItems.find((x) => ACTIVE.includes(x.status));
      return (
        <>
          <View style={s.hero}>
            <Text style={s.heroTitle}>{t("welcome") + "، " + user.name}</Text>
            <Text style={s.heroText}>{t("patient_home_hint")}</Text>
            {button("find_doctor", () => nav("doctors"), true)}
          </View>
          {title(t("next_appointment"))}
          {next
            ? apptRow(
                next,
                <>
                  {text(t("msg_" + statusKey(next)))}
                  {button("appointments", () => nav("appointments"), true)}
                </>,
              )
            : card(text(t("no_upcoming")))}
          {deps.some((d) => d.active) && (
            <>
              {title(t("specialties"))}
              <View style={s.grid}>
                {deps
                  .filter((d) => d.active)
                  .map((d) => (
                    <Pressable
                      key={d.id}
                      accessibilityRole="button"
                      style={s.tile}
                      onPress={() => {
                        DE(String(d.id));
                        nav("doctors");
                      }}
                    >
                      <Text style={s.tileText}>{d.name}</Text>
                    </Pressable>
                  ))}
              </View>
            </>
          )}
        </>
      );
    }
    if (user.role === "doctor") {
      const pending = upcomingItems.filter((x) => x.status === "booked");
      const today = appointmentsOnly
        .filter((x) => ACTIVE.includes(x.status) && isToday(x.starts_at))
        .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
      const later = upcomingItems
        .filter((x) => x.status === "confirmed" && !isToday(x.starts_at))
        .slice(0, 5);
      return (
        <>
          <View style={s.hero}>
            <Text style={s.heroTitle}>{t("welcome") + "، " + user.name}</Text>
            <Text style={s.heroText}>{t("doctor_home_hint")}</Text>
          </View>
          {tiles(["today", "pending", "confirmed", "patients"], stats)}
          {title(t("pending_requests") + " · " + pending.length)}
          {pending.length
            ? pending.map((x) =>
                apptRow(
                  x,
                  <View style={s.row}>
                    {button("accept", () => setStatus(x, "confirmed"))}
                    {button("reject", () => reject(x), true)}
                  </View>,
                ),
              )
            : card(text(t("no_pending")))}
          {title(t("today_schedule"))}
          {today.length
            ? today.map((x) => apptRow(x))
            : card(text(t("no_today")))}
          {later.length > 0 && title(t("upcoming"))}
          {later.map((x) => apptRow(x))}
          {button("manage_schedule", () => nav("schedule"), true)}
        </>
      );
    }
    return (
      <>
        <View style={s.hero}>
          <Text style={s.heroTitle}>{t("welcome") + "، " + user.name}</Text>
          <Text style={s.heroText}>{t("admin_home_hint")}</Text>
        </View>
        {tiles(
          [
            "doctors",
            "patients",
            "appointments",
            "today",
            "pending",
            "confirmed",
            "completed",
            "cancelled",
            "no_show",
          ],
          stats,
        )}
        {stats?.trend?.length > 0 &&
          card(
            <>
              {title(t("stats"))}
              {stats.trend.map((x: any) => (
                <View key={x.day} style={s.row}>
                  <Text style={[s.text, { width: 110 }]}>
                    {formatDate(x.day, lang, calendar, false)}
                  </Text>
                  <View
                    style={{
                      height: 12,
                      borderRadius: 6,
                      width: Math.max(
                        6,
                        (x.count /
                          Math.max(...stats.trend.map((y: any) => y.count))) *
                          150,
                      ),
                      backgroundColor: "#38aa91",
                    }}
                  />
                  {text(String(x.count))}
                </View>
              ))}
            </>,
          )}
        {title(t("quick_actions"))}
        <View style={s.grid}>
          {[
            "appointments",
            "users",
            "departments",
            "schedule",
            "settings",
            "stats",
          ].map((v) => (
            <Pressable
              key={v}
              accessibilityRole="button"
              style={s.tile}
              onPress={() => nav(v)}
            >
              <Text style={s.tileText}>{t(v)}</Text>
            </Pressable>
          ))}
        </View>
        {title(t("recent_appointments"))}
        {appointmentsOnly.slice(0, 5).map((x) => apptRow(x))}
      </>
    );
  }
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
            {text(user ? t(user.role) + " · " + user.name : t("care"))}
            <Text style={s.demoTag}>{t("demo")}</Text>
          </View>
          {user && user.role !== "superadmin" && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("notifications")}
              onPress={() => nav("notifications")}
              style={s.iconButton}
            >
              <SymbolView
                name={{
                  ios: "bell",
                  android: "notifications",
                  web: "notifications",
                }}
                size={24}
                tintColor={dark ? "#a0e4d1" : "#14766b"}
              />
            </Pressable>
          )}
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
        {(!user || tab === "profile") && (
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
        )}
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
            {tab === "profile" &&
              card(
                <>
                  {text(t("signed_in_as"))}
                  {title(user.name)}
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
            {tab === "profile" &&
              secondary.length > 0 &&
              card(
                <>
                  {title(t("more"))}
                  <View style={s.grid}>
                    {secondary.map((v) => (
                      <Pressable
                        key={v}
                        accessibilityRole="button"
                        onPress={() => nav(v)}
                        style={s.tile}
                      >
                        <Text style={s.tileText}>{t(v)}</Text>
                      </Pressable>
                    ))}
                  </View>
                </>,
              )}
            {tab !== "home" && title(t(tab))}
            {tab === "home" && renderHome()}
            {tab === "doctors" && !selected && (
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
                  {[{ id: "", name: t("all"), active: true }, ...deps]
                    .filter((d) => d.active)
                    .map((d) => (
                      <Pressable
                        key={d.id || "all"}
                        accessibilityRole="button"
                        accessibilityState={{
                          selected: department === String(d.id),
                        }}
                        onPress={() => DE(String(d.id))}
                        style={[
                          s.chip,
                          department === String(d.id) && s.selected,
                        ]}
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
                  .map((d) => {
                    const free = items.filter((x) => x.doctor_id === d.id);
                    return card(
                      <>
                        {title(d.name)}
                        {text(d.specialty)}
                        {text(
                          free.length
                            ? t("next_free") + ": " + date(free[0].starts_at)
                            : t("no_free_slots"),
                        )}
                        {button("view", () => {
                          SD(d);
                          if (free.length)
                            DAY(localDay(new Date(free[0].starts_at)));
                        })}
                      </>,
                      d.id,
                    );
                  })}
              </>
            )}
            {tab === "doctors" &&
              selected &&
              (() => {
                const free = items.filter((x) => x.doctor_id === selected.id);
                const onDay = free.filter(
                  (x) => localDay(new Date(x.starts_at)) === day,
                );
                const book = (x: any) =>
                  confirm(async () => {
                    await api("/appointments", { slot_id: x.id });
                    SD(null);
                    M(t("msg_pending"));
                    nav("appointments");
                  });
                return (
                  <>
                    {button("back", () => SD(null), true)}
                    <View style={s.hero}>
                      <Text style={s.heroTitle}>{selected.name}</Text>
                      <Text style={s.heroText}>{selected.specialty}</Text>
                      {selected.bio ? (
                        <Text style={s.heroText}>{selected.bio}</Text>
                      ) : null}
                      {selected.phone ? (
                        <Text style={s.heroText}>{selected.phone}</Text>
                      ) : null}
                    </View>
                    {title(t("slots"))}
                    {card(
                      <ClinicCalendar
                        value={day}
                        onChange={DAY}
                        lang={lang}
                        calendar={calendar}
                        color={dark ? "#e4f5f0" : "#153d3a"}
                      />,
                    )}
                    {onDay.length ? (
                      <View style={s.grid}>
                        {onDay.map((x) => (
                          <Pressable
                            key={x.id}
                            accessibilityRole="button"
                            style={[s.button, s.slot]}
                            disabled={busy}
                            onPress={() => book(x)}
                          >
                            <Text style={s.buttonText}>
                              {new Intl.DateTimeFormat(lang, {
                                hour: "2-digit",
                                minute: "2-digit",
                              }).format(new Date(x.starts_at))}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    ) : (
                      card(text(t("no_slots_day")))
                    )}
                    {free.length > 0 && title(t("next_free"))}
                    {free.slice(0, 4).map((x) => (
                      <Pressable
                        key={"n" + x.id}
                        accessibilityRole="button"
                        style={[s.button, s.secondary]}
                        disabled={busy}
                        onPress={() => book(x)}
                      >
                        <Text
                          style={[
                            s.buttonText,
                            { color: dark ? "#ceeee3" : "#14665e" },
                          ]}
                        >
                          {date(x.starts_at)}
                        </Text>
                      </Pressable>
                    ))}
                  </>
                );
              })()}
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
                  {["", ...STATUS_KEYS].map((v) => (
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
                          appointmentsOnly.filter(
                            (x) => !v || statusKey(x) === v,
                          ).length}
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
                {!appointmentsOnly.length && card(text(t("no_appointments")))}
                {appointmentsOnly
                  .filter(
                    (x) =>
                      (!statusFilter || statusKey(x) === statusFilter) &&
                      (!search ||
                        (x.doctor + " " + x.patient)
                          .toLowerCase()
                          .includes(search.toLowerCase())),
                  )
                  .map((x) => {
                    const active = ACTIVE.includes(x.status),
                      started = new Date(x.starts_at) <= new Date(),
                      staff = ["doctor", "admin"].includes(user.role);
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
                          {badge(x)}
                          {x.reschedule_count > 0
                            ? text(t("rescheduled") + " ×" + x.reschedule_count)
                            : null}
                        </View>
                        {text(t("msg_" + statusKey(x)))}
                        <View style={s.actions}>
                          {user.role === "patient" &&
                            ["rejected", "cancelled"].includes(statusKey(x)) &&
                            button("find_doctor", () => nav("doctors"), true)}
                          {active &&
                            !started &&
                            ["patient", "admin"].includes(user.role) &&
                            button(
                              "reschedule",
                              () =>
                                void run(async () => {
                                  FS(
                                    await api(
                                      "/slots?doctor_id=" + x.doctor_id,
                                    ),
                                  );
                                  MV(x);
                                }),
                              true,
                            )}
                          {staff &&
                            x.status === "booked" &&
                            button("accept", () => setStatus(x, "confirmed"))}
                          {staff &&
                            x.status === "booked" &&
                            !started &&
                            button("reject", () => reject(x), true)}
                          {staff &&
                            x.status === "confirmed" &&
                            button(
                              "unconfirm",
                              () => setStatus(x, "booked"),
                              true,
                            )}
                          {staff &&
                            active &&
                            started &&
                            button(
                              "mark_no_show",
                              () => setStatus(x, "no_show"),
                              true,
                            )}
                          {staff &&
                            x.status === "no_show" &&
                            button(
                              "restore_booking",
                              () => setStatus(x, "booked"),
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
                        </View>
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
          {primary.map((v) => (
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
              <Text style={s.bottomText} numberOfLines={1}>
                {t(v)}
              </Text>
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
    iconButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: dark ? "#19332f" : "#e3f3ee",
    },
    hero: {
      backgroundColor: "#14766b",
      borderRadius: 18,
      padding: 20,
      gap: 10,
    },
    heroTitle: { color: "white", fontSize: 22, fontWeight: "800" },
    heroText: { color: "#d8f3ea", fontSize: 15, lineHeight: 23 },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
    actions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
    slot: { flexBasis: "30%", flexGrow: 1 },
    tile: {
      flexGrow: 1,
      flexBasis: "45%",
      minHeight: 56,
      borderRadius: 14,
      padding: 14,
      justifyContent: "center",
      backgroundColor: dark ? "#19332f" : "white",
      borderWidth: 1,
      borderColor: dark ? "#35574a" : "#dce9e7",
    },
    tileText: {
      fontSize: 15,
      fontWeight: "700",
      color: dark ? "#e4f5f0" : "#153d3a",
    },
    stat: {
      flexGrow: 1,
      flexBasis: "30%",
      borderRadius: 14,
      padding: 12,
      gap: 2,
      backgroundColor: dark ? "#19332f" : "white",
      borderWidth: 1,
      borderColor: dark ? "#35574a" : "#dce9e7",
    },
    statValue: {
      fontSize: 24,
      fontWeight: "800",
      color: dark ? "#a0e4d1" : "#14766b",
    },
    statLabel: { fontSize: 13, color: dark ? "#c0d8d1" : "#425c59" },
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
      paddingVertical: 10,
      alignItems: "center",
      gap: 2,
      borderRadius: 10,
    },
    bottomText: {
      fontSize: 11,
      fontWeight: "600",
      color: dark ? "#c0d8d1" : "#425c59",
    },
    message: {
      color: dark ? "#ffcb94" : "#8c4c15",
      fontSize: 15,
      lineHeight: 24,
    },
  });
