import {
  Component,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  LayoutDashboard,
  Wallet,
  ArrowLeftRight,
  TrendingUp,
  Landmark,
  ClipboardList,
  HandCoins,
  PiggyBank,
  ChartNoAxesCombined,
  Sparkles,
  ChartColumn,
  Settings,
  Plus,
  Menu,
  WifiOff,
  Download,
  X,
} from "lucide-react";
import { registerSW } from "virtual:pwa-register";
import { Context, type DialogSpec } from "./context";
import type { State } from "./domain";
import { openDatabase, Repository } from "./storage";
import { editTransaction, editRecord } from "./forms";
import {
  AccountsPage,
  TransactionsPage,
  BudgetsPage,
  IncomePage,
  BondsPage,
  ObligationsPage,
  ReservesPage,
} from "./pages-records";
import { OverviewPage, ForecastPage, WindfallsPage } from "./pages-planning";
import { ReportsPage, SettingsPage } from "./pages-data";
import {
  RecurringPage,
  OccasionalPage,
  PrepaidPage,
  MonthlyReviewPage,
} from "./pages-expenses";
import { BackupCentre } from "./pages-backup";
import { CloudBackupMonitor } from "./cloud-backup-ui";
import { BudgetSuggestionPrompt } from "./category-suggestions-ui";
import { BackupReminder } from "./backup-health-ui";
import { WorkspaceSyncProvider } from "./workspace-sync-ui";
import { NotificationInbox } from "./pages-notifications";
import { APP_VERSION } from "./backup";
import { Button, Card, FormDialog, errorMessage } from "./ui";
import { timing } from "./performance";
import { BusinessesPage } from "./pages-connected";
import { untouchedWorkspace, connectedExample } from "./connected-example";

const localPreview = ["localhost", "127.0.0.1"].includes(location.hostname);
const navigation = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "budgets", label: "Budgets", icon: Wallet },
  { id: "transactions", label: "Transactions", icon: ArrowLeftRight },
  { id: "accounts", label: "Accounts", icon: Wallet },
  { id: "inbox", label: "Transaction Inbox", icon: Download },
  { id: "income", label: "Income", icon: TrendingUp },
  { id: "businesses", label: "Businesses", icon: Landmark },
  { id: "bonds", label: "Bonds", icon: Landmark },
  { id: "obligations", label: "Debts", icon: HandCoins },
  { id: "reserves", label: "Reserves", icon: PiggyBank },
  { id: "forecast", label: "Forecast", icon: ChartNoAxesCombined },
  { id: "windfalls", label: "Windfalls", icon: Sparkles },
  { id: "reports", label: "Reports", icon: ChartColumn },
  { id: "recurring", label: "Recurring Expenses", icon: ClipboardList },
  { id: "occasional", label: "Occasional Expenses", icon: Sparkles },
  { id: "prepaid", label: "Prepaid Expenses", icon: Landmark },
  { id: "capture", label: "Savings Capture", icon: PiggyBank },
  { id: "review", label: "Monthly Review", icon: ChartColumn },
  { id: "backup", label: "Backup Centre", icon: Download },
  { id: "settings", label: "Settings", icon: Settings },
];
/** Most-used pages stay in view; the rest fold under "More". */
const mainNav = [
  "overview",
  "transactions",
  "budgets",
  "income",
  "obligations",
  "bonds",
];
const moreNav = [
  "accounts",
  "businesses",
  "recurring",
  "occasional",
  "prepaid",
  "reserves",
  "forecast",
  "windfalls",
  "capture",
  "review",
  "reports",
  "inbox",
];
const footerNav = ["backup", "settings"];
const ActivePage = memo(function ActivePage({ section }: { section: string }) {
  return (
    {
      overview: <OverviewPage />,
      accounts: <AccountsPage />,
      budgets: <BudgetsPage />,
      transactions: <TransactionsPage />,
      inbox: <NotificationInbox />,
      income: <IncomePage />,
      businesses: <BusinessesPage />,
      bonds: <BondsPage />,
      obligations: <ObligationsPage />,
      receivables: <ObligationsPage receivables />,
      reserves: <ReservesPage />,
      forecast: <ForecastPage />,
      windfalls: <WindfallsPage />,
      reports: <ReportsPage />,
      settings: <SettingsPage />,
      recurring: <RecurringPage />,
      occasional: <OccasionalPage />,
      prepaid: <PrepaidPage />,
      capture: <MonthlyReviewPage captureOnly />,
      review: <MonthlyReviewPage />,
      backup: <BackupCentre />,
    }[section] ?? <OverviewPage />
  );
});
let updateWorker: ((reloadPage?: boolean) => Promise<void>) | undefined;
export class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <main className="startup">
        <Card>
          <h1>Unable to display this view</h1>
          <p>Your data is safe. Reload the app.</p>
          <Button onClick={() => location.reload()}>Reload safely</Button>
        </Card>
      </main>
    ) : (
      this.props.children
    );
  }
}
export default function App() {
  const [repo, setRepo] = useState<Repository>();
  const [state, setState] = useState<State>();
  const [error, setError] = useState("");
  const [section, setSection] = useState(
    location.pathname === "/transaction-inbox/" ? "inbox" : "overview",
  );
  const [dialog, setDialog] = useState<DialogSpec>();
  const [toast, setToast] = useState("");
  const [saving, setSaving] = useState(0);
  const pendingWrites = useRef(0);
  const [preparedDownload, setPreparedDownload] = useState<{
    name: string;
    url: string;
  }>();
  const [drawer, setDrawer] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  useEffect(() => {
    if (moreNav.includes(section)) setMoreOpen(true);
  }, [section]);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [offlineReady, setOfflineReady] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);
  const [installEvent, setInstallEvent] = useState<
    Event & { prompt: () => Promise<void> }
  >();
  useEffect(() => {
    let active = true;
    let database: IDBDatabase;
    void (async () => {
      try {
        database = await openDatabase();
        if (!active) {
          database.close();
          return;
        }
        const repository = new Repository(database);
        let s = await repository.read();
        if (
          localPreview &&
          new URLSearchParams(location.search).get("example") === "1" &&
          untouchedWorkspace(s)
        )
          s = await repository.update(
            "Load fictional connected-finance preview",
            (draft) => {
              if (untouchedWorkspace(draft))
                Object.assign(draft, connectedExample());
            },
          );
        if (active) {
          setRepo(repository);
          setState(s);
        }
      } catch (e) {
        if (active) setError(errorMessage(e));
      }
    })();
    return () => {
      active = false;
      database?.close();
    };
  }, []);
  useEffect(() => {
    let active = true;
    let registration: ServiceWorkerRegistration | undefined;
    let checkingUpdate = false;
    const checkUpdate = async () => {
      if (active && registration?.waiting && navigator.serviceWorker.controller)
        setUpdateReady(true);
      if (
        !active ||
        !registration ||
        registration.installing ||
        checkingUpdate ||
        !navigator.onLine ||
        document.visibilityState !== "visible"
      )
        return;
      checkingUpdate = true;
      try {
        await registration.update();
        if (
          active &&
          registration.waiting &&
          navigator.serviceWorker.controller
        )
          setUpdateReady(true);
      } catch {
        // A failed network check must not disrupt the working offline app.
      } finally {
        checkingUpdate = false;
      }
    };
    const online = () => {
      setOffline(!navigator.onLine);
      void checkUpdate();
    };
    const visible = () => void checkUpdate();
    const updateInterval = window.setInterval(visible, 60 * 60 * 1000);
    window.addEventListener("online", online);
    window.addEventListener("offline", online);
    document.addEventListener("visibilitychange", visible);
    const install = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as Event & { prompt: () => Promise<void> });
    };
    window.addEventListener("beforeinstallprompt", install);
    const failed = (e: PromiseRejectionEvent) => {
      e.preventDefault();
      setToast(errorMessage(e.reason));
    };
    window.addEventListener("unhandledrejection", failed);
    const prepared = (event: Event) =>
      setPreparedDownload(
        (event as CustomEvent<{ name: string; url: string }>).detail,
      );
    window.addEventListener("pennywise-prepared-download", prepared);
    updateWorker = registerSW({
      onNeedRefresh: () => active && setUpdateReady(true),
      onOfflineReady: () => active && setOfflineReady(true),
      onRegisteredSW: (_url, current) => {
        registration = current;
        void checkUpdate();
      },
      onRegisterError: () => {
        if (active)
          setToast(
            "Offline cache registration failed. Use HTTPS and reload online.",
          );
      },
    });
    return () => {
      active = false;
      window.clearInterval(updateInterval);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", online);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("beforeinstallprompt", install);
      window.removeEventListener("unhandledrejection", failed);
      window.removeEventListener("pennywise-prepared-download", prepared);
    };
  }, []);
  useEffect(() => {
    if (!repo) return;
    if (typeof BroadcastChannel === "undefined") return;
    let channel: BroadcastChannel;
    try {
      channel = new BroadcastChannel("pennywise-revisions");
    } catch {
      return;
    }
    channel.onmessage = () => {
      void repo
        .read()
        .then((s) =>
          setState((current) =>
            !current || s.revision >= current.revision ? s : current,
          ),
        )
        .catch((e) => setToast(errorMessage(e)));
    };
    return () => channel.close();
  }, [repo]);
  useEffect(() => {
    if (state) document.documentElement.dataset.theme = state.settings.theme;
  }, [state]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), 6500);
    return () => clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    const leave = (event: BeforeUnloadEvent) => {
      if (pendingWrites.current || dialog) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dialog]);
  const navigate = useCallback((id: string) => {
    setSection(id);
    setDrawer(false);
    requestAnimationFrame(() =>
      document.getElementById("main-content")?.focus(),
    );
  }, []);
  const mutate = useCallback(
    async (action: string, change: (s: State) => void) => {
      if (!repo) throw new Error("Local storage is not ready");
      pendingWrites.current++;
      setSaving((n) => n + 1);
      try {
        const updated = await repo.update(action, change);
        const endState = timing("state-update");
        setState((current) =>
          !current || updated.revision >= current.revision ? updated : current,
        );
        endState();
        setToast("Saved on this device");
      } catch (e) {
        setToast(errorMessage(e));
        throw e;
      } finally {
        pendingWrites.current--;
        setSaving((n) => n - 1);
      }
    },
    [repo],
  );
  const app = useMemo(
    () =>
      repo && state
        ? {
            state,
            repo,
            mutate,
            dialog: setDialog,
            confirm: (
              title: string,
              description: string,
              action: () => Promise<void>,
            ) =>
              setDialog({
                title,
                description,
                fields: [],
                values: {},
                submit: action,
                submitLabel: "Confirm",
              }),
            notify: setToast,
            navigate,
            canApplySync: !dialog && saving === 0,
            hasOpenSyncForm: Boolean(dialog),
          }
        : undefined,
    [repo, state, mutate, navigate, dialog, saving],
  );
  if (error)
    return (
      <main className="startup">
        <Card>
          <h1>Local storage unavailable</h1>
          <p role="alert">{error}</p>
          <p>Nothing was overwritten. Close other Pennywise tabs and reload.</p>
          <Button onClick={() => location.reload()}>Retry</Button>
        </Card>
      </main>
    );
  if (!repo || !state || !app)
    return (
      <main className="startup">
        <div className="logo-mark">P</div>
        <h1>Pennywise</h1>
        <p role="status">Opening Pennywise…</p>
      </main>
    );
  const navItems = (ids: string[]) =>
    navigation
      .filter((n) => ids.includes(n.id))
      .map((n) => {
        const active =
          section === n.id ||
          (n.id === "obligations" && section === "receivables");
        return (
          <button
            key={n.id}
            className={active ? "active" : ""}
            aria-current={active ? "page" : undefined}
            onClick={() => app.navigate(n.id)}
          >
            <n.icon size={19} />
            {n.label}
          </button>
        );
      });
  return (
    <Context.Provider value={app}>
      <WorkspaceSyncProvider>
        <CloudBackupMonitor />
        <BudgetSuggestionPrompt />
        <div className="app-shell">
          <a className="skip-link" href="#main-content">
            Skip to main content
          </a>
          {drawer && (
            <button
              className="drawer-backdrop"
              aria-label="Close navigation"
              onClick={() => setDrawer(false)}
            />
          )}
          <aside className={`sidebar ${drawer ? "open" : ""}`}>
            <a
              className="brand"
              href="#overview"
              onClick={(e) => {
                e.preventDefault();
                app.navigate("overview");
              }}
            >
              <span className="logo-mark">P</span>
              <span>Pennywise</span>
            </a>
            <nav aria-label="Main navigation">
              {navItems(mainNav)}
              <details
                className="nav-more"
                open={moreOpen}
                onToggle={(e) => setMoreOpen(e.currentTarget.open)}
              >
                <summary>More</summary>
                {navItems(moreNav)}
              </details>
              <div className="nav-footer">{navItems(footerNav)}</div>
            </nav>
          </aside>
          <div className="workspace">
            <header className="topbar">
              <div>
                <button
                  className="icon-button mobile-menu"
                  aria-label="Open navigation"
                  onClick={() => setDrawer(true)}
                >
                  <Menu />
                </button>
              </div>
              <div className="actions">
                {offline && (
                  <span className="connection offline">
                    <WifiOff size={15} />
                    Offline
                  </span>
                )}
                {installEvent && (
                  <button
                    className="icon-button"
                    aria-label="Install Pennywise"
                    onClick={() => {
                      void installEvent.prompt();
                      setInstallEvent(undefined);
                    }}
                  >
                    <Download size={18} />
                  </button>
                )}
                <Button
                  aria-label="Quick add"
                  onClick={() =>
                    state.accounts.length
                      ? editTransaction(app)
                      : editRecord(app, "accounts")
                  }
                >
                  <Plus size={17} />
                  <span className="quick-add-label">Quick add</span>
                </Button>
                {saving > 0 && <span role="status">Saving locally...</span>}
              </div>
            </header>
            {localPreview && (
              <div className="notice local-preview-banner">
                LOCAL CONNECTED-FINANCE PREVIEW / Separate browser storage.
                Nothing here changes the deployed app.
              </div>
            )}
            {state.settings.demo && (
              <div className="demo-banner">
                Demo data. Remove it in Settings before adding your own.
              </div>
            )}
            {updateReady && (
              <div className="update-banner">
                <span>A new version is ready.</span>
                <Button secondary onClick={() => app.navigate("backup")}>
                  Backup Centre
                </Button>
                <Button
                  secondary
                  disabled={Boolean(dialog) || saving > 0}
                  onClick={() => {
                    void updateWorker?.(true);
                  }}
                >
                  Reload update
                </Button>
              </div>
            )}
            {offlineReady && (
              <div className="ready-banner" role="status">
                Ready to use offline.
                <button
                  className="icon-button"
                  aria-label="Dismiss offline notice"
                  onClick={() => setOfflineReady(false)}
                >
                  <X size={14} />
                </button>
              </div>
            )}
            <main id="main-content" tabIndex={-1}>
              {preparedDownload && (
                <Card className="prepared-download no-print">
                  <div>
                    <strong>Your portable file is ready.</strong>
                    <p>Download didn't start? Use this link.</p>
                    <small>
                      {preparedDownload.name} / link expires in 5 minutes
                    </small>
                  </div>
                  <a
                    className="button"
                    href={preparedDownload.url}
                    download={preparedDownload.name}
                  >
                    Save prepared file
                  </a>
                  <button
                    className="icon-button"
                    aria-label="Dismiss prepared file"
                    onClick={() => setPreparedDownload(undefined)}
                  >
                    <X size={17} />
                  </button>
                </Card>
              )}
              {/* Overview and Backup already show backup status. */}
              {section !== "backup" && section !== "overview" && (
                <BackupReminder />
              )}
              {!state.settings.setup && state.accounts.length === 0 && (
                <Card className="setup">
                  <div>
                    <h2>Welcome to Pennywise</h2>
                    <p>Add your first account to get started.</p>
                  </div>
                  <div className="actions">
                    <Button onClick={() => editRecord(app, "accounts")}>
                      Set up first account
                    </Button>
                    <Button
                      secondary
                      disabled={saving > 0}
                      onClick={() =>
                        void (async () => {
                          try {
                            await app.mutate(
                              "Complete progressive welcome",
                              (s) => {
                                s.settings.setup = true;
                              },
                            );
                            app.navigate("settings");
                          } catch {
                            /* The mutation already displays the error. */
                          }
                        })()
                      }
                    >
                      Skip for now
                    </Button>
                  </div>
                </Card>
              )}
              <ActivePage key={section} section={section} />
              <footer className="page-footer">
                Pennywise {APP_VERSION.split(".").slice(0, 2).join(".")} ·{" "}
                <button
                  className="text-button"
                  onClick={() => app.navigate("settings")}
                >
                  Terms
                </button>
              </footer>
            </main>
          </div>
          <nav className="bottom-nav" aria-label="Mobile navigation">
            {navigation
              .filter((n) =>
                ["overview", "transactions", "budgets", "income"].includes(
                  n.id,
                ),
              )
              .map((n) => (
                <button
                  key={n.id}
                  className={section === n.id ? "active" : ""}
                  onClick={() => app.navigate(n.id)}
                >
                  <n.icon size={20} />
                  <span>{n.label}</span>
                </button>
              ))}
            <button onClick={() => setDrawer(true)}>
              <Menu size={20} />
              <span>More</span>
            </button>
          </nav>
          {dialog && (
            <FormDialog
              key={dialog.title}
              spec={dialog}
              close={() =>
                setDialog((current) =>
                  current === dialog ? undefined : current,
                )
              }
            />
          )}
          {toast && (
            <div className="toast" role="status">
              {toast}
              <button
                aria-label="Dismiss notification"
                onClick={() => setToast("")}
              >
                <X size={14} />
              </button>
            </div>
          )}
        </div>
      </WorkspaceSyncProvider>
    </Context.Provider>
  );
}
