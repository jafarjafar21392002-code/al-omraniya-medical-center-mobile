import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  CalendarDays,
  Users,
  Stethoscope,
  HeartPulse,
  Bell,
  Settings,
  LogOut,
  RefreshCw,
  LayoutDashboard,
  Building2,
  ShieldCheck,
  Sun,
  Moon,
  Plus,
  Search,
  CheckCircle,
  FileText,
} from "lucide-react";
import { translate, formatDate, Language } from "../../mobile/src/lib/i18n";
import { api, setSession, session } from "./api";
import { Calendar, localDay } from "./Calendar";
import {
  extraClinicalFields,
  clinicalItems,
} from "../../mobile/src/lib/clinical";
import brand from "../../mobile/assets/images/amroniya.svg";
import "./style.css";
type Field = {
  key: string;
  type?: string;
  required?: boolean;
  options?: { value: string; label: string }[];
  value?: string | number;
  min?: number;
  max?: number;
};
const FormContext = React.createContext<any>(null);
function Form({
  fields,
  submit,
  label = "save",
  children,
}: {
  fields: Field[];
  submit: (v: any) => Promise<void>;
  label?: string;
  children?: React.ReactNode;
}) {
  const { t, busy, run, appointment, AP, N } = React.useContext(FormContext);
  const medications = Number(appointment?.draft?.medication_count) || 1,
    diagnoses = Number(appointment?.draft?.diagnosis_count) || 1;
  const expanded: Field[] =
    label === "finalize"
      ? [...fields, ...extraClinicalFields(medications, diagnoses)]
      : fields;
  function addEntry(e: React.MouseEvent<HTMLButtonElement>, kind: string) {
    const values = Object.fromEntries(new FormData(e.currentTarget.form!));
    AP({
      ...appointment,
      draft: {
        ...values,
        medication_count: String(medications),
        diagnosis_count: String(diagnoses),
        [kind]: String(
          (kind === "medication_count" ? medications : diagnoses) + 1,
        ),
      },
    });
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const values = Object.fromEntries(new FormData(e.currentTarget));
        void run(async () => {
          await submit(values);
          N(t("success"));
        });
      }}
    >
      <div className="form-grid">
        {expanded.map((f) => (
          <label key={f.key}>
            {t(f.key)}
            {f.options ? (
              <select
                name={f.key}
                defaultValue={f.value ?? f.options[0]?.value}
              >
                {f.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : f.type === "textarea" ? (
              <textarea
                name={f.key}
                defaultValue={
                  f.value ??
                  (label === "finalize"
                    ? appointment?.draft?.[f.key]
                    : undefined)
                }
                required={f.required ?? true}
                maxLength={10000}
              />
            ) : (
              <input
                name={f.key}
                type={f.type || "text"}
                defaultValue={
                  f.value ??
                  (label === "finalize"
                    ? appointment?.draft?.[f.key]
                    : undefined)
                }
                required={f.required ?? true}
                step={f.key === "monthly_price" ? 0.01 : undefined}
                min={f.min}
                max={f.max}
                maxLength={f.type === "password" ? 72 : 1000}
                autoComplete={
                  f.type === "password"
                    ? label === "login"
                      ? "current-password"
                      : "new-password"
                    : f.type === "email"
                      ? "email"
                      : undefined
                }
              />
            )}
          </label>
        ))}
      </div>
      {children}
      {label === "finalize" && (
        <>
          <input type="hidden" name="medication_count" value={medications} />
          <input type="hidden" name="diagnosis_count" value={diagnoses} />
          <div className="actions">
            <button
              type="button"
              className="secondary"
              disabled={medications >= 30}
              onClick={(e) => addEntry(e, "medication_count")}
            >
              {t("add")} · {t("prescription")}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={diagnoses >= 30}
              onClick={(e) => addEntry(e, "diagnosis_count")}
            >
              {t("add")} · {t("diagnosis")}
            </button>
          </div>
        </>
      )}
      <button disabled={busy} type="submit">
        {t(label)}
      </button>
      {label === "finalize" && appointment && (
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={(e) => {
            const values = Object.fromEntries(
              new FormData(e.currentTarget.form!),
            );
            void run(async () => {
              await api(`/appointments/${appointment.id}/draft`, values);
              AP({ ...appointment, draft: values });
              N(t("draft_saved"));
            });
          }}
        >
          {t("save_draft")}
        </button>
      )}
    </form>
  );
}

function App() {
  const [lang, L] = useState<Language>(
      (localStorage.getItem("language") as Language) || "ar",
    ),
    [dark, D] = useState(localStorage.getItem("theme") === "dark"),
    [calendar, C] = useState(
      localStorage.getItem("calendar") === "persian" ? "persian" : "gregory",
    );
  const [user, U] = useState<any>(null),
    [tab, T] = useState("home"),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [notice, N] = useState(""),
    [items, I] = useState<any[]>([]),
    [stats, ST] = useState<any>(null),
    [register, R] = useState(false),
    [ready, Ready] = useState(false);
  const [doctors, DR] = useState<any[]>([]),
    [deps, DEP] = useState<any[]>([]),
    [search, S] = useState(""),
    [department, DP] = useState(""),
    [selectedDoctor, SD] = useState<any>(null),
    [day, DAY] = useState(localDay(new Date())),
    [patient, PT] = useState<any>(null),
    [record, REC] = useState<any>(null),
    [appointment, AP] = useState<any>(null),
    [edit, EDIT] = useState<any>(null),
    [schedule, SC] = useState<any>(null),
    [plans, PL] = useState<any[]>([]),
    [billing, BILL] = useState<any>({ invoices: [], history: [] }),
    [confirm, CONF] = useState<null | (() => Promise<void>)>(null);
  const t = (key: string) => translate(lang, key),
    date = (v: string, time = true) => formatDate(v, lang, calendar, time);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "en" ? "ltr" : "rtl";
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("language", lang);
    localStorage.setItem("theme", dark ? "dark" : "light");
    localStorage.setItem("calendar", calendar);
  }, [lang, dark, calendar]);
  useEffect(() => {
    const saved = sessionStorage.getItem("session");
    if (saved) {
      try {
        setSession(JSON.parse(saved));
        void api("/profile")
          .then((p) => U({ ...p[0], center_id: session.user.center_id }))
          .catch(() => {
            setSession(null);
            sessionStorage.removeItem("session");
          })
          .finally(() => Ready(true));
      } catch {
        Ready(true);
      }
    } else Ready(true);
  }, []);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    B(true);
    E("");
    N("");
    try {
      await fn();
    } catch (e) {
      const code = e instanceof Error ? e.message : "network_error";
      E(t(code));
      if (code === "unauthorized") {
        clearSession();
      }
    } finally {
      B(false);
    }
  }
  async function load(next = tab) {
    T(next);
    I([]);
    EDIT(null);
    AP(null);
    REC(null);
    PT(null);
    N("");
    if (next === "home") {
      const a = await api(
        user.role === "superadmin" ? "/platform/centers" : "/appointments",
      );
      I(a);
      if (["admin", "doctor"].includes(user.role)) ST((await api("/stats"))[0]);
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
        const target =
          rows.find((d: any) => d.id === selectedDoctor?.id) || rows[0];
        SD(target);
        if (!target) {
          SC({ weekly: [], leaves: [] });
          return;
        }
        doctor = target.id;
      }
      SC(await api("/schedule?doctor_id=" + doctor));
      I(await api("/slots"));
    } else if (next === "subscription") {
      I(await api("/subscription"));
      PL(await api("/plans"));
      BILL({
        invoices: await api("/invoices"),
        history: await api("/subscription/history"),
      });
    } else if (next === "platform") {
      I(await api("/platform/centers"));
      PL(await api("/plans"));
    } else if (next === "access") {
      I(await api("/access-grants"));
      DR(await api("/doctors"));
    } else {
      I(await api("/" + next));
      if (next === "users" || next === "departments")
        DEP(await api("/departments"));
    }
  }
  useEffect(() => {
    if (user) void run(() => load("home"));
  }, [user?.id]);
  const labels = [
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
  const icons: any = {
    home: LayoutDashboard,
    doctors: Stethoscope,
    appointments: CalendarDays,
    records: HeartPulse,
    patients: Users,
    users: Users,
    departments: Building2,
    schedule: CalendarDays,
    notifications: Bell,
    profile: Users,
    audit: ShieldCheck,
    access: ShieldCheck,
    platform: Building2,
    settings: Settings,
    subscription: FileText,
    stats: Activity,
  };
  const Button = ({
    label,
    onClick,
    secondary = false,
  }: {
    label: string;
    onClick: () => void;
    secondary?: boolean;
  }) => (
    <button
      type="button"
      disabled={busy}
      className={secondary ? "secondary" : ""}
      onClick={onClick}
    >
      {t(label)}
    </button>
  );
  const opts = (rows: any[]) =>
    rows.map((x) => ({ value: String(x.id), label: x.name }));
  const status = (s: string) => <span className={"status " + s}>{t(s)}</span>;
  async function openRecord(p: any) {
    PT(p);
    REC(await api("/medical-records/" + p.id));
  }
  async function download(d: any) {
    const res = await fetch("/api/v1/documents/" + d.id, {
      headers: { Authorization: "Bearer " + session.token },
    });
    if (!res.ok) throw Error("forbidden");
    const url = URL.createObjectURL(await res.blob()),
      a = document.createElement("a");
    a.href = url;
    a.download = d.filename;
    a.click();
    URL.revokeObjectURL(url);
  }
  async function logout() {
    try {
      await api("/auth/logout", {});
    } finally {
      clearSession();
    }
  }
  function clearSession() {
    setSession(null);
    sessionStorage.removeItem("session");
    U(null);
    I([]);
    REC(null);
    ST(null);
    AP(null);
    PT(null);
    SC(null);
    CONF(null);
    EDIT(null);
    SD(null);
    DR([]);
    DEP([]);
    S("");
    DP("");
    PL([]);
    BILL({ invoices: [], history: [] });
    T("home");
  }
  const recordView = record && (
    <section className="panel clinical">
      <h2>
        {t("records")} · {patient?.name}
      </h2>
      <h3>{t("allergies")}</h3>
      {record.allergies.length ? (
        record.allergies.map((a: any) => (
          <p key={a.id} className="warning">
            {a.allergen} · {a.reaction} · {t(a.severity)}
          </p>
        ))
      ) : (
        <p>{t("empty")}</p>
      )}
      <h3>{t("history")}</h3>
      {record.history.map((a: any) => (
        <p key={a.id}>
          {t(a.entry_type)} · {a.description}
        </p>
      ))}
      {user?.role === "doctor" && (
        <details>
          <summary>{t("add")}</summary>
          <Form
            fields={[
              { key: "allergen" },
              { key: "reaction", required: false },
              {
                key: "severity",
                options: ["mild", "moderate", "severe"].map((v) => ({
                  value: v,
                  label: t(v),
                })),
              },
            ]}
            submit={async (v) => {
              await api(`/patients/${patient.id}/allergies`, v);
              await openRecord(patient);
            }}
          />
          <Form
            fields={[
              {
                key: "entry_type",
                options: ["condition", "surgery", "family", "other"].map(
                  (v) => ({ value: v, label: t(v) }),
                ),
              },
              { key: "description", type: "textarea" },
              { key: "onset_date", type: "date", required: false },
            ]}
            submit={async (v) => {
              if (!v.onset_date) delete v.onset_date;
              await api(`/patients/${patient.id}/history`, v);
              await openRecord(patient);
            }}
          />
        </details>
      )}
      {record.visits.map((v: any) => (
        <article key={v.id} className="visit">
          <header>
            <h3>{v.doctor}</h3>
            <span>{date(v.created_at)}</span>
          </header>
          <p>{v.notes}</p>
          <p>
            {t("follow_up")}: {v.follow_up}{" "}
            {v.follow_up_date && date(v.follow_up_date, false)}
          </p>
          {record.amendments
            ?.filter((a: any) => a.visit_id === v.id)
            .map((a: any) => (
              <p key={a.id}>
                {t("amendments")}: {a.note} · {date(a.created_at)}
              </p>
            ))}
          {user?.role === "doctor" && v.doctor_id === user.id && (
            <details>
              <summary>{t("amendments")}</summary>
              <Form
                key={register ? "register" : "login"}
                fields={[{ key: "note", type: "textarea" }]}
                submit={async (value) => {
                  await api(`/visits/${v.id}/amendments`, value);
                  await openRecord(patient);
                }}
              />
            </details>
          )}
          <h4>{t("diagnosis")}</h4>
          {record.diagnoses
            .filter((d: any) => d.visit_id === v.id)
            .map((d: any) => (
              <p key={d.id}>
                {d.description} {d.code}
              </p>
            ))}
          <h4>{t("prescription")}</h4>
          {record.prescriptions
            .filter((p: any) => p.visit_id === v.id)
            .map((p: any) => (
              <div key={p.id}>
                <p>{p.notes}</p>
                {p.items.map((d: any) => (
                  <p key={d.id}>
                    {d.medication_name} · {d.dosage} · {d.frequency} ·{" "}
                    {d.duration_days} {t("days")} · {d.instructions}
                  </p>
                ))}
              </div>
            ))}
          <h4>{t("vitals")}</h4>
          {record.vitals
            .filter((s: any) => s.visit_id === v.id)
            .map((s: any) => (
              <p key={s.id}>
                {s.legacy_text ||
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
                    .filter((k) => s[k] != null)
                    .map((k) => `${t(k)}: ${s[k]}`)
                    .join(" · ")}
              </p>
            ))}
        </article>
      ))}
      <h3>{t("report")}</h3>
      {record.reports.map((p: any) => (
        <article className="visit" key={p.id}>
          <header>
            <h4>{t(p.title)}</h4>
            {status(p.status)}
          </header>
          <p>{p.content}</p>
          {user?.role === "doctor" && (
            <div className="actions">
              {["published", "draft", "revoked"].map((s) => (
                <Button
                  key={s}
                  label={s}
                  secondary
                  onClick={() =>
                    void run(async () => {
                      await api(`/reports/${p.id}/status`, { status: s });
                      await openRecord(patient);
                    })
                  }
                />
              ))}
            </div>
          )}
          {record.documents
            .filter((d: any) => d.report_id === p.id)
            .map((d: any) => (
              <p key={d.id}>
                {d.filename}{" "}
                <Button
                  label="download"
                  secondary
                  onClick={() => void run(() => download(d))}
                />
              </p>
            ))}
          {user?.role === "doctor" && (
            <label>
              {t("upload")}
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  void run(async () => {
                    if (f.size > 2097152) throw Error("file_too_large");
                    const data = await new Promise<string>(
                      (resolve, reject) => {
                        const reader = new FileReader();
                        reader.onload = () =>
                          resolve(String(reader.result).split(",")[1]);
                        reader.onerror = reject;
                        reader.readAsDataURL(f);
                      },
                    );
                    await api("/documents", {
                      report_id: p.id,
                      filename: f.name,
                      mime_type: f.type,
                      data,
                    });
                    await openRecord(patient);
                  });
                }}
              />
            </label>
          )}
        </article>
      ))}
    </section>
  );
  if (!ready) return <div className="skeleton" aria-label={t("loading")} />;
  return (
    <FormContext.Provider value={{ t, busy, run, appointment, AP, N }}>
      <div className="app">
        {!user ? (
          <main className="auth">
            <section className="auth-intro">
              <img src={brand} width="74" height="74" alt="" />
              <h1>{t("brand")}</h1>
              <h2>{t("care")}</h2>
              <p>{t("onboarding")}</p>
              <span className="seal">
                <ShieldCheck size={18} /> {t("records")} · {t("appointments")} ·{" "}
                {t("follow_up")}
              </span>
            </section>
            <section className="panel auth-form">
              <div className="preferences">
                <select
                  aria-label="Language"
                  value={lang}
                  onChange={(e) => L(e.target.value as Language)}
                >
                  <option value="ar">العربية</option>
                  <option value="fa">فارسی</option>
                  <option value="en">English</option>
                </select>
                <button title="Theme" onClick={() => D(!dark)}>
                  {dark ? <Sun /> : <Moon />}
                </button>
              </div>
              <h2>{t(register ? "register" : "login")}</h2>
              <p>{t("welcome")}</p>
              {error && (
                <p role="alert" className="error">
                  {error}
                </p>
              )}
              {notice && (
                <p role="status" className="notice">
                  {notice}
                </p>
              )}
              <Form
                fields={[
                  ...(register
                    ? [
                        { key: "name" },
                        { key: "center_slug", value: "center-1" },
                      ]
                    : []),
                  { key: "email", type: "email" },
                  { key: "password", type: "password" },
                ]}
                label={register ? "register" : "login"}
                submit={async (v) => {
                  if (register) {
                    await api("/auth/register", v);
                    R(false);
                    N(t("registered"));
                  } else {
                    const s = await api("/auth/login", v);
                    const current = { token: s.token, user: s.user };
                    setSession(current);
                    sessionStorage.setItem("session", JSON.stringify(current));
                    U(s.user);
                  }
                }}
              />
              <Button
                label={register ? "login" : "register"}
                secondary
                onClick={() => {
                  R(!register);
                  E("");
                }}
              />
            </section>
          </main>
        ) : (
          <>
            <aside>
              <a
                className="wordmark"
                href="#"
                onClick={(e) => {
                  e.preventDefault();
                  void run(() => load("home"));
                }}
              >
                <img src={brand} width="42" height="42" alt="" />
                <strong>{t("brand")}</strong>
              </a>
              <small>{t(user.role)}</small>
              <nav>
                {labels.map((k) => {
                  const Icon = icons[k] || Activity;
                  return (
                    <button
                      key={k}
                      aria-current={tab === k ? "page" : undefined}
                      className={tab === k ? "selected" : ""}
                      onClick={() => void run(() => load(k))}
                    >
                      <Icon size={20} />
                      {t(k)}
                    </button>
                  );
                })}
              </nav>
              <div className="account">
                <strong>{user.name}</strong>
                <button onClick={() => void run(logout)}>
                  <LogOut size={18} />
                  {t("logout")}
                </button>
              </div>
            </aside>
            <div className="workspace">
              <header className="topbar">
                <div>
                  <small>{t("brand")}</small>
                  <h1>{t(tab)}</h1>
                </div>
                <div className="preferences">
                  <select
                    aria-label="Language"
                    value={lang}
                    onChange={(e) => L(e.target.value as Language)}
                  >
                    <option value="ar">العربية</option>
                    <option value="fa">فارسی</option>
                    <option value="en">English</option>
                  </select>
                  <select
                    aria-label={t("calendar")}
                    value={calendar}
                    onChange={(e) => C(e.target.value)}
                  >
                    <option value="gregory">{t("gregory")}</option>
                    <option value="persian">{t("persian")}</option>
                  </select>
                  <button title="Theme" onClick={() => D(!dark)}>
                    {dark ? <Sun size={20} /> : <Moon size={20} />}
                  </button>
                  <button
                    disabled={busy}
                    title={t("refresh")}
                    onClick={() => void run(() => load())}
                  >
                    <RefreshCw size={20} />
                  </button>
                </div>
              </header>
              <main>
                {error && (
                  <p role="alert" className="error">
                    {error}
                  </p>
                )}
                {notice && (
                  <p role="status" className="notice">
                    <CheckCircle size={18} />
                    {notice}
                  </p>
                )}
                {busy && <div className="skeleton" aria-label={t("loading")} />}
                {tab === "home" && (
                  <>
                    <section className="welcome">
                      <div>
                        <small>{t(user.role)}</small>
                        <h2>
                          {t("welcome")}، {user.name}
                        </h2>
                        <p>{t("care")}</p>
                      </div>
                      <HeartPulse size={62} />
                    </section>
                    {stats && (
                      <>
                        <div className="metrics">
                          {[
                            "appointments",
                            "completed",
                            "cancelled",
                            user.role === "doctor" ? "patients" : "doctors",
                          ].map((k) => (
                            <div key={k}>
                              <span>{t(k)}</span>
                              <strong>{stats[k]}</strong>
                            </div>
                          ))}
                        </div>
                        <section className="panel">
                          <h2>{t("stats")}</h2>
                          <div className="chart">
                            {stats.trend?.map((d: any) => (
                              <div key={d.day}>
                                <span
                                  style={{
                                    height:
                                      Math.max(
                                        5,
                                        Math.round(
                                          (d.count /
                                            Math.max(
                                              ...stats.trend.map(
                                                (s: any) => s.count,
                                              ),
                                            )) *
                                            100,
                                        ),
                                      ) + "%",
                                  }}
                                  title={String(d.count)}
                                >
                                  <b>{d.count}</b>
                                </span>
                                <small>{date(d.day, false)}</small>
                              </div>
                            ))}
                          </div>
                        </section>
                      </>
                    )}
                    {user.role === "superadmin" ? (
                      <>
                        <div className="metrics">
                          {[
                            ["centers", items.length],
                            [
                              "active_centers",
                              items.filter((c) => c.active).length,
                            ],
                            [
                              "inactive_centers",
                              items.filter((c) => !c.active).length,
                            ],
                            [
                              "users",
                              items.reduce(
                                (sum, c) => sum + Number(c.users),
                                0,
                              ),
                            ],
                          ].map(([label, count]) => (
                            <div key={label}>
                              <span>{t(String(label))}</span>
                              <strong>{count}</strong>
                            </div>
                          ))}
                        </div>
                        <section className="panel">
                          <h2>{t("centers")}</h2>
                          {items.map((c) => (
                            <div className="center-line" key={c.id}>
                              <Building2 size={20} />
                              <div>
                                <strong>{c.name}</strong>
                                <p>
                                  {c.slug} · {c.users} {t("users")}
                                </p>
                              </div>
                              {status(c.active ? c.status : "disabled")}
                            </div>
                          ))}
                          <Button
                            label="edit"
                            onClick={() => void run(() => load("platform"))}
                          />
                        </section>
                      </>
                    ) : (
                      <>
                        <h2>{t("next")}</h2>
                        {!busy &&
                          !items.some(
                            (x) =>
                              x.starts_at &&
                              new Date(x.starts_at) > new Date() &&
                              ["booked", "confirmed"].includes(x.status),
                          ) && <p className="panel">{t("empty")}</p>}
                        <div className="list">
                          {items
                            .filter(
                              (x) =>
                                x.starts_at &&
                                new Date(x.starts_at) > new Date() &&
                                ["booked", "confirmed"].includes(x.status),
                            )
                            .slice(0, 5)
                            .map((x) => (
                              <article className="panel row" key={x.id}>
                                <CalendarDays />
                                <div>
                                  <strong>
                                    {user.role === "doctor"
                                      ? x.patient
                                      : x.doctor}
                                  </strong>
                                  <p>{date(x.starts_at)}</p>
                                </div>
                                {status(x.status)}
                              </article>
                            ))}
                        </div>
                      </>
                    )}
                    {user.role === "patient" && (
                      <Button
                        label="book"
                        onClick={() => void run(() => load("doctors"))}
                      />
                    )}
                  </>
                )}
                {tab === "doctors" && (
                  <>
                    <div className="filters">
                      <label>
                        <Search size={18} />
                        <input
                          aria-label={t("search")}
                          placeholder={t("search")}
                          value={search}
                          onChange={(e) => S(e.target.value)}
                        />
                      </label>
                      <select
                        aria-label={t("departments")}
                        value={department}
                        onChange={(e) => DP(e.target.value)}
                      >
                        <option value="">{t("all")}</option>
                        {deps
                          .filter((d) => d.active)
                          .map((d) => (
                            <option value={d.id} key={d.id}>
                              {d.name}
                            </option>
                          ))}
                      </select>
                    </div>
                    <div className="booking-layout">
                      <section>
                        <div className="doctor-grid">
                          {doctors
                            .filter(
                              (d) =>
                                (d.name + " " + d.specialty)
                                  .toLowerCase()
                                  .includes(search.toLowerCase()) &&
                                (!department ||
                                  d.department_ids.includes(
                                    Number(department),
                                  )),
                            )
                            .map((d) => (
                              <button
                                className={
                                  "doctor-card " +
                                  (selectedDoctor?.id === d.id ? "current" : "")
                                }
                                key={d.id}
                                onClick={() => SD(d)}
                              >
                                <span className="avatar">
                                  <Stethoscope />
                                </span>
                                <strong>{d.name}</strong>
                                <span>{d.specialty}</span>
                                <small>{d.bio}</small>
                              </button>
                            ))}
                        </div>
                        {selectedDoctor && (
                          <section className="panel">
                            <h2>{selectedDoctor.name}</h2>
                            <p>{selectedDoctor.bio}</p>
                            <p>{selectedDoctor.phone}</p>
                            <div className="times">
                              {items
                                .filter(
                                  (s) =>
                                    s.doctor_id === selectedDoctor.id &&
                                    localDay(new Date(s.starts_at)) === day,
                                )
                                .map((s) => (
                                  <button
                                    key={s.id}
                                    onClick={() =>
                                      CONF(() => async () => {
                                        await api("/appointments", {
                                          slot_id: s.id,
                                        });
                                        await load("appointments");
                                      })
                                    }
                                  >
                                    {new Date(s.starts_at).toLocaleTimeString(
                                      lang,
                                      { hour: "2-digit", minute: "2-digit" },
                                    )}
                                  </button>
                                ))}
                            </div>
                            <p>
                              {t("date")}: {date(day, false)}
                            </p>
                          </section>
                        )}
                      </section>
                      <Calendar
                        value={day}
                        onChange={DAY}
                        lang={lang}
                        calendar={calendar}
                      />
                    </div>
                  </>
                )}
                {tab === "appointments" && (
                  <>
                    <div className="list">
                      {items.map((x) => (
                        <article key={x.id} className="panel appointment">
                          <header>
                            <div>
                              <h3>{x.doctor}</h3>
                              <p>{x.patient}</p>
                            </div>
                            {status(x.status)}
                          </header>
                          <p>
                            {date(x.starts_at)} · {x.duration_minutes}{" "}
                            {t("duration")}
                          </p>
                          {["booked", "confirmed"].includes(x.status) && (
                            <div className="actions">
                              <Button
                                label="cancel"
                                secondary
                                onClick={() =>
                                  CONF(() => async () => {
                                    await api(
                                      `/appointments/${x.id}/cancel`,
                                      {},
                                    );
                                    await load();
                                  })
                                }
                              />
                              {user.role === "doctor" &&
                                new Date(x.starts_at) <= new Date() && (
                                  <Button
                                    label="finalize"
                                    onClick={() => {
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
                                      });
                                    }}
                                  />
                                )}
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                    {appointment && (
                      <section className="panel">
                        <h2>
                          {t("finalize")} · {appointment.patient}
                        </h2>
                        <Form
                          fields={[
                            { key: "notes", type: "textarea" },
                            { key: "diagnosis", type: "textarea" },
                            { key: "code", required: false },
                            { key: "medication_name", required: false },
                            { key: "dosage", required: false },
                            { key: "frequency", required: false },
                            {
                              key: "duration_days",
                              type: "number",
                              required: false,
                              min: 1,
                              max: 365,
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
                            {
                              key: "report",
                              type: "textarea",
                              required: false,
                            },
                          ]}
                          label="finalize"
                          submit={async (v) => {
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
                            await api(
                              `/appointments/${appointment.id}/record`,
                              {
                                notes: v.notes,
                                ...clinicalItems(v),
                                vitals,
                                follow_up: v.follow_up,
                                follow_up_date: v.follow_up_date || undefined,
                                report: v.report,
                                published: false,
                              },
                            );
                            await load("appointments");
                          }}
                        />
                      </section>
                    )}
                    {recordView}
                  </>
                )}
                {tab === "records" && recordView}
                {tab === "patients" && (
                  <>
                    <div className="list">
                      {items.map((x) => (
                        <article className="panel row" key={x.id}>
                          <div>
                            <strong>{x.name}</strong>
                            <p>{x.phone}</p>
                          </div>
                          <Button
                            label="view"
                            onClick={() => void run(() => openRecord(x))}
                          />
                        </article>
                      ))}
                    </div>
                    {recordView}
                  </>
                )}
                {tab === "users" && (
                  <>
                    <details className="panel">
                      <summary>
                        <Plus size={18} />
                        {t("add")}
                      </summary>
                      <Form
                        fields={[
                          { key: "name" },
                          { key: "email", type: "email" },
                          { key: "password", type: "password" },
                          {
                            key: "role",
                            options: ["patient", "doctor", "admin"].map(
                              (v) => ({
                                value: v,
                                label: t(v),
                              }),
                            ),
                          },
                          { key: "specialty", required: false },
                        ]}
                        submit={async (v) => {
                          await api("/users", v);
                          await load();
                        }}
                      />
                    </details>
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            {["name", "email", "specialty", "active"].map(
                              (k) => (
                                <th key={k}>{t(k)}</th>
                              ),
                            )}
                            <th>{t("edit")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {items.map((x) => (
                            <tr key={x.id}>
                              <td>
                                {x.name}
                                <small>{t(x.role)}</small>
                              </td>
                              <td>{x.email}</td>
                              <td>{x.specialty}</td>
                              <td>{t(x.active ? "active" : "disable")}</td>
                              <td>
                                <Button
                                  label="edit"
                                  secondary
                                  onClick={() => EDIT(x)}
                                />{" "}
                                <Button
                                  label={x.active ? "disable" : "enable"}
                                  secondary
                                  onClick={() =>
                                    CONF(() => async () => {
                                      await api(`/users/${x.id}/status`, {
                                        active: !x.active,
                                      });
                                      await load();
                                    })
                                  }
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {edit && (
                      <section className="panel">
                        <Form
                          fields={[
                            { key: "name", value: edit.name },
                            {
                              key: "specialty",
                              value: edit.specialty || "",
                              required: false,
                            },
                            {
                              key: "phone",
                              value: edit.phone || "",
                              required: false,
                            },
                          ]}
                          submit={async (v) => {
                            await api("/users/" + edit.id, v);
                            await load();
                          }}
                        />
                        {edit.role === "doctor" && (
                          <Form
                            fields={[
                              { key: "department_id", options: opts(deps) },
                            ]}
                            submit={async (v) => {
                              await api(`/doctors/${edit.id}/departments`, {
                                department_ids: [Number(v.department_id)],
                              });
                              await load();
                            }}
                          />
                        )}
                      </section>
                    )}
                  </>
                )}
                {tab === "departments" && (
                  <>
                    <section className="panel">
                      <Form
                        fields={[{ key: "name" }]}
                        label="add"
                        submit={async (v) => {
                          await api("/departments", v);
                          await load();
                        }}
                      />
                    </section>
                    {items.map((x) => (
                      <section className="panel row" key={x.id}>
                        <strong>{x.name}</strong>
                        <Button label="edit" onClick={() => EDIT(x)} />
                        <Button
                          label={x.active ? "disable" : "enable"}
                          secondary
                          onClick={() =>
                            CONF(() => async () => {
                              await api("/departments/" + x.id, {
                                name: x.name,
                                active: !x.active,
                              });
                              await load();
                            })
                          }
                        />
                      </section>
                    ))}
                    {edit && (
                      <section className="panel">
                        <Form
                          fields={[{ key: "name", value: edit.name }]}
                          submit={async (v) => {
                            await api("/departments/" + edit.id, {
                              ...v,
                              active: edit.active,
                            });
                            await load();
                          }}
                        />
                      </section>
                    )}
                  </>
                )}
                {tab === "schedule" && (
                  <>
                    {user.role === "admin" && (
                      <select
                        aria-label={t("doctor")}
                        value={selectedDoctor?.id || ""}
                        onChange={(e) =>
                          void run(async () => {
                            const d = doctors.find(
                              (d) => d.id === Number(e.target.value),
                            );
                            SD(d);
                            SC(await api("/schedule?doctor_id=" + d.id));
                          })
                        }
                      >
                        {doctors.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    )}
                    <section className="panel">
                      <h2>{t("slots")}</h2>
                      <Form
                        fields={[
                          { key: "date", type: "date" },
                          { key: "time", type: "time" },
                          {
                            key: "duration_minutes",
                            type: "number",
                            value: 30,
                            min: 5,
                            max: 180,
                          },
                        ]}
                        label="add"
                        submit={async (v) => {
                          await api("/slots", {
                            doctor_id:
                              user.role === "admin"
                                ? selectedDoctor?.id
                                : undefined,
                            starts_at: new Date(
                              v.date + "T" + v.time,
                            ).toISOString(),
                            duration_minutes: Number(v.duration_minutes),
                          });
                          await load();
                        }}
                      />
                    </section>
                    <section className="panel">
                      <h2>{t("weekly")}</h2>
                      {schedule?.weekly.map((w: any) => (
                        <p key={w.id}>
                          {w.day_of_week} · {w.start_time} – {w.end_time}
                          <Button
                            label="remove"
                            secondary
                            onClick={() =>
                              CONF(() => async () => {
                                await api("/schedule", {
                                  doctor_id:
                                    user.role === "admin"
                                      ? selectedDoctor?.id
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
                              })
                            }
                          />
                        </p>
                      ))}
                      <Form
                        fields={[
                          {
                            key: "day_of_week",
                            type: "number",
                            min: 0,
                            max: 6,
                          },
                          { key: "start_time", type: "time" },
                          { key: "end_time", type: "time" },
                        ]}
                        label="add"
                        submit={async (v) => {
                          await api("/schedule", {
                            doctor_id:
                              user.role === "admin"
                                ? selectedDoctor?.id
                                : undefined,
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
                        }}
                      />
                      <Form
                        fields={[
                          { key: "from", type: "date" },
                          {
                            key: "days",
                            type: "number",
                            min: 1,
                            max: 60,
                            value: 7,
                          },
                        ]}
                        label="generate"
                        submit={async (v) => {
                          await api("/schedule/generate", {
                            doctor_id:
                              user.role === "admin"
                                ? selectedDoctor?.id
                                : undefined,
                            from: v.from,
                            days: Number(v.days),
                          });
                          await load();
                        }}
                      />
                    </section>
                    <section className="panel">
                      <h2>{t("leave")}</h2>
                      <Form
                        fields={[
                          { key: "starts_at", type: "datetime-local" },
                          { key: "ends_at", type: "datetime-local" },
                        ]}
                        label="add"
                        submit={async (v) => {
                          await api("/leaves", {
                            doctor_id:
                              user.role === "admin"
                                ? selectedDoctor?.id
                                : undefined,
                            starts_at: new Date(v.starts_at).toISOString(),
                            ends_at: new Date(v.ends_at).toISOString(),
                          });
                          await load();
                        }}
                      />
                      {schedule?.leaves.map((x: any) => (
                        <p key={x.id}>
                          {date(x.starts_at)} – {date(x.ends_at)}
                          <Button
                            label="remove"
                            secondary
                            onClick={() =>
                              CONF(() => async () => {
                                await api(`/leaves/${x.id}/remove`, {});
                                await load();
                              })
                            }
                          />
                        </p>
                      ))}
                    </section>
                    {items
                      .filter(
                        (s) =>
                          s.doctor_id ===
                          (user.role === "admin"
                            ? selectedDoctor?.id
                            : user.id),
                      )
                      .map((x) => (
                        <section className="panel row" key={x.id}>
                          <p>{date(x.starts_at)}</p>
                          <Button
                            label="disable"
                            secondary
                            onClick={() =>
                              CONF(() => async () => {
                                await api(`/slots/${x.id}/disable`, {});
                                await load();
                              })
                            }
                          />
                        </section>
                      ))}
                  </>
                )}
                {tab === "profile" && items[0] && (
                  <section className="panel">
                    <Form
                      fields={[
                        { key: "name", value: items[0].name },
                        {
                          key: "phone",
                          value: items[0].phone || "",
                          required: false,
                        },
                        {
                          key: "bio",
                          value: items[0].bio || "",
                          required: false,
                        },
                      ]}
                      submit={async (v) => {
                        await api("/profile", {
                          ...v,
                          language: lang,
                          theme: dark ? "dark" : "light",
                        });
                        U({ ...user, name: v.name });
                      }}
                    />
                  </section>
                )}
                {tab === "settings" && items[0] && (
                  <section className="panel">
                    <h2>{items[0].name}</h2>
                    <p>{items[0].slug}</p>
                    <Form
                      fields={[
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
                      ]}
                      submit={async (v) => {
                        await api("/settings", v);
                        await load();
                      }}
                    />
                  </section>
                )}
                {tab === "notifications" &&
                  items.map((x) => (
                    <article className="panel row" key={x.id}>
                      <Bell />
                      <div>
                        <strong>{t(x.message)}</strong>
                        <p>{date(x.created_at)}</p>
                      </div>
                      {!x.is_read && (
                        <Button
                          label="read"
                          secondary
                          onClick={() =>
                            void run(async () => {
                              await api(`/notifications/${x.id}/read`, {});
                              await load();
                            })
                          }
                        />
                      )}
                    </article>
                  ))}
                {tab === "access" && (
                  <>
                    <section className="panel">
                      <h2>{t("access")}</h2>
                      <Form
                        fields={[
                          { key: "doctor_id", options: opts(doctors) },
                          ...(user.role === "admin"
                            ? [{ key: "patient_id", type: "number" }]
                            : []),
                          { key: "reason" },
                          { key: "expires_at", type: "datetime-local" },
                        ]}
                        submit={async (v) => {
                          await api("/access-grants", {
                            doctor_id: Number(v.doctor_id),
                            patient_id:
                              user.role === "patient"
                                ? user.id
                                : Number(v.patient_id),
                            reason: v.reason,
                            expires_at: new Date(v.expires_at).toISOString(),
                          });
                          await load();
                        }}
                      />
                    </section>
                    {items.map((x) => (
                      <section
                        className="panel row"
                        key={x.doctor_id + "-" + x.patient_id}
                      >
                        <p>
                          #{x.patient_id} → #{x.doctor_id} · {x.reason} ·{" "}
                          {date(x.expires_at)}
                        </p>
                        {!x.revoked_at && (
                          <Button
                            label="revoked"
                            secondary
                            onClick={() =>
                              CONF(() => async () => {
                                await api("/access-grants", {
                                  ...x,
                                  revoke: true,
                                });
                                await load();
                              })
                            }
                          />
                        )}
                      </section>
                    ))}
                  </>
                )}
                {tab === "stats" && items[0] && (
                  <section className="panel">
                    <div className="metrics">
                      {[
                        "doctors",
                        "patients",
                        "appointments",
                        "completed",
                        "cancelled",
                      ].map((k) => (
                        <div key={k}>
                          <span>{t(k)}</span>
                          <strong>{items[0][k]}</strong>
                        </div>
                      ))}
                    </div>
                    <div className="chart">
                      {items[0].trend.map((x: any) => (
                        <div key={x.day}>
                          <span
                            style={{
                              height:
                                Math.max(
                                  4,
                                  (x.count /
                                    Math.max(
                                      ...items[0].trend.map(
                                        (x: any) => x.count,
                                      ),
                                    )) *
                                    100,
                                ) + "%",
                            }}
                          >
                            <b>{x.count}</b>
                          </span>
                          <small>{date(x.day, false)}</small>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
                {tab === "audit" && (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          {["date", "name", "description"].map((k) => (
                            <th key={k}>{t(k)}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((x) => (
                          <tr key={x.id}>
                            <td>{date(x.created_at)}</td>
                            <td>#{x.actor_id}</td>
                            <td>
                              {x.action} {x.entity_id && "#" + x.entity_id}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {tab === "subscription" && (
                  <section className="panel">
                    <p className="warning">{t("mock")}</p>
                    <Button
                      label="cancel"
                      secondary
                      onClick={() =>
                        CONF(() => async () => {
                          await api("/subscription/cancel", {});
                          await load();
                        })
                      }
                    />
                    {billing.invoices.map((i: any) => (
                      <p key={i.id}>
                        #{i.id} · {i.amount} · {t(i.status)} ·{" "}
                        {date(i.created_at)}
                      </p>
                    ))}
                    {billing.history.map((i: any) => (
                      <p key={i.id}>
                        {i.action} · {date(i.created_at)}
                      </p>
                    ))}
                    {items.map((x) => (
                      <div key={x.center_id}>
                        <h2>{x.name}</h2>
                        <p>
                          {t("max_users")}: {x.max_users}
                        </p>
                        <p>
                          {x.status} · {date(x.expires_at)}
                        </p>
                      </div>
                    ))}
                    <Form
                      fields={[{ key: "plan_id", options: opts(plans) }]}
                      submit={async (v) => {
                        await api("/subscription/mock-pay", {
                          plan_id: Number(v.plan_id),
                        });
                        await load();
                      }}
                    />
                  </section>
                )}
                {tab === "platform" && (
                  <>
                    <section className="panel">
                      <h2>
                        {t("add")} · {t("brand")}
                      </h2>
                      <Form
                        fields={[
                          { key: "name" },
                          { key: "slug" },
                          { key: "admin_name" },
                          { key: "email", type: "email" },
                          { key: "password", type: "password" },
                          { key: "plan_id", options: opts(plans) },
                        ]}
                        submit={async (v) => {
                          await api("/platform/centers", {
                            ...v,
                            plan_id: Number(v.plan_id),
                          });
                          await load();
                        }}
                      />
                    </section>
                    {items.map((x) => (
                      <section className="panel" key={x.id}>
                        <h2>{x.name}</h2>
                        <p>
                          {x.slug} · {x.users} {t("users")} · {x.status}
                        </p>
                        <Form
                          fields={[
                            {
                              key: "status",
                              value: x.status,
                              options: [
                                "trial",
                                "active",
                                "suspended",
                                "cancelled",
                              ].map((v) => ({ value: v, label: t(v) })),
                            },
                            {
                              key: "expires_at",
                              type: "datetime-local",
                              value:
                                localDay(new Date(x.expires_at)) +
                                "T" +
                                new Date(x.expires_at)
                                  .toTimeString()
                                  .slice(0, 5),
                            },
                            {
                              key: "plan_id",
                              value: x.plan_id,
                              options: opts(plans),
                            },
                          ]}
                          submit={async (v) => {
                            await api("/platform/centers/" + x.id, {
                              ...v,
                              active: x.active,
                              plan_id: Number(v.plan_id),
                              expires_at: new Date(v.expires_at).toISOString(),
                            });
                            await load();
                          }}
                        />
                        <Button
                          label={x.active ? "disable" : "enable"}
                          secondary
                          onClick={() =>
                            CONF(() => async () => {
                              await api("/platform/centers/" + x.id, {
                                active: !x.active,
                                status: x.status,
                                expires_at: x.expires_at,
                                plan_id: x.plan_id,
                              });
                              await load();
                            })
                          }
                        />
                      </section>
                    ))}
                    <h2>{t("plan")}</h2>
                    {[null, ...plans].map((plan) => (
                      <details className="panel" key={plan?.id ?? "new"}>
                        <summary>
                          {plan
                            ? plan.name +
                              " · " +
                              plan.max_users +
                              " " +
                              t("users") +
                              " · " +
                              plan.monthly_price
                            : t("add") + " · " + t("plan")}
                        </summary>
                        <Form
                          label={plan ? "save" : "add"}
                          fields={[
                            { key: "name", value: plan?.name },
                            {
                              key: "max_users",
                              type: "number",
                              min: 1,
                              value: plan?.max_users,
                            },
                            {
                              key: "monthly_price",
                              type: "number",
                              min: 0,
                              value: plan?.monthly_price,
                            },
                          ]}
                          submit={async (v) => {
                            await api(
                              "/platform/plans" + (plan ? "/" + plan.id : ""),
                              {
                                ...v,
                                max_users: Number(v.max_users),
                                monthly_price: Number(v.monthly_price),
                              },
                            );
                            await load();
                          }}
                        />
                      </details>
                    ))}
                  </>
                )}
                {!busy &&
                  !items.length &&
                  !record &&
                  ![
                    "doctors",
                    "home",
                    "profile",
                    "settings",
                    "schedule",
                    "platform",
                  ].includes(tab) && (
                    <div className="empty">
                      <CalendarDays size={36} />
                      <p>{t("empty")}</p>
                    </div>
                  )}
              </main>
            </div>
          </>
        )}
        {confirm && (
          <div className="modal-backdrop">
            <section
              role="dialog"
              aria-modal="true"
              aria-label={t("confirm")}
              className="panel modal"
            >
              <h2>{t("confirm")}</h2>
              <div className="actions">
                <Button
                  label="save"
                  onClick={() => {
                    const fn = confirm;
                    CONF(null);
                    void run(fn);
                  }}
                />
                <Button label="back" secondary onClick={() => CONF(null)} />
              </div>
            </section>
          </div>
        )}
      </div>
    </FormContext.Provider>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
