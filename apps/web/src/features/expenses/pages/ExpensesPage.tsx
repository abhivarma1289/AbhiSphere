import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  ButtonBase,
  Chip,
  Fab,
  IconButton,
  ListItemIcon,
  Menu,
  MenuItem,
  LinearProgress,
  Portal,
  Skeleton,
  Snackbar,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import { useSearchParams } from "react-router-dom";
import AddIcon from "@mui/icons-material/Add";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import UploadFileOutlinedIcon from "@mui/icons-material/UploadFileOutlined";
import TuneIcon from "@mui/icons-material/Tune";
import PictureAsPdfOutlinedIcon from "@mui/icons-material/PictureAsPdfOutlined";
import GridOnOutlinedIcon from "@mui/icons-material/GridOnOutlined";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import { exportExcel, exportPdf } from "../export";
import { debtSummary } from "../../debts/api";
import type { DebtSummary } from "../../debts/types";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import { useSmoothNavigate } from "../../../lib/useSmoothNavigate";
import { usePageHeader } from "../../../layouts/header";
import { expenseSummary, expenseTrend, listExpenses } from "../api";
import ExpenseSheet from "../components/ExpenseSheet";
import ExpenseSettingsSheet from "../components/ExpenseSettingsSheet";
import TrendBars from "../components/TrendBars";
import { useExpenseSettings } from "../useExpenseSettings";
import { money, TRANSFER, type Expense, type ExpenseSummary, type TrendPoint } from "../types";
import {
  compareLabel,
  isLatest,
  labelOf,
  monthsOf,
  previousOf,
  rangeOf,
  shift,
  thisMonth,
  toDayInput,
  trendRangeOf,
  type Period,
} from "../period";

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** "Today" · "Yesterday" · "Mon 14 Dec" */
function dayLabel(d: Date): string {
  const day = new Date(d);
  day.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - day.getTime()) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return day.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: day.getFullYear() === today.getFullYear() ? undefined : "numeric",
  });
}

/** +12 / −8 (%) vs the previous period — undefined when there's nothing to compare */
function change(now: number, before: number): number | undefined {
  if (!before) return undefined;
  return Math.round(((now - before) / before) * 100);
}

/** ⬇ the entries as a CSV file (opens in Excel / Google Sheets) */
function downloadCsv(items: Expense[], name: string) {
  const cell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const rows = [
    ["Date", "Time", "Type", "Amount", "Currency", "Category", "Merchant", "Note", "Bank / card"],
    ...[...items]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((e) => [
        new Date(e.date).toLocaleDateString("en-CA"),
        e.noTime ? "" : timeOf(e.date),
        e.type === "debit" ? "Spent" : "Received",
        e.amount,
        e.currency,
        e.category,
        e.merchant ?? "",
        e.note,
        e.account ?? "",
      ]),
  ];
  const csv = "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n"); // BOM → Excel reads ₹ / Telugu fine
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `expenses-${name.replace(/[^\w-]+/g, "-")}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * 💸 Expenses — analysis:
 *   pick a month / year / your own dates · filter by bank
 *   → totals with "vs last month" · month-by-month trend · where the money went (tap a category → its entries)
 *   · per bank · every entry (newest first, or biggest first)
 */
export default function ExpensesPage() {
  const navigate = useSmoothNavigate();
  const [params] = useSearchParams();
  const { settings, save, categoriesFor, emojiFor } = useExpenseSettings();

  // ?month=2026-11 (after importing a statement) → open that month
  const [period, setPeriod] = useState<Period>(() => {
    const m = /^(\d{4})-(\d{2})$/.exec(params.get("month") ?? "");
    if (!m) return thisMonth();
    const p: Period = { mode: "month", year: Number(m[1]), month: Number(m[2]) - 1 };
    const now = thisMonth();
    return p.year * 12 + p.month > (now.mode === "month" ? now.year * 12 + now.month : 0) ? now : p;
  });
  const [account, setAccount] = useState<string | undefined>(); // undefined = all banks
  const [category, setCategory] = useState<string | undefined>(); // tapped category → only its entries
  const [sort, setSort] = useState<"newest" | "highest">("newest");

  const [items, setItems] = useState<Expense[]>([]);
  const [summary, setSummary] = useState<ExpenseSummary | null>(null);
  const [before, setBefore] = useState<ExpenseSummary | null>(null);
  const [trend, setTrend] = useState<TrendPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | undefined>();
  const [debts, setDebts] = useState<DebtSummary | null>(null); // 🤝 lend & borrow card
  useEffect(() => {
    debtSummary()
      .then(setDebts)
      .catch(() => {
        /* the card just stays hidden */
      });
  }, []);
  const [exportEl, setExportEl] = useState<HTMLElement | null>(null);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState(() => (params.get("imported") ? `Imported ${params.get("imported")} entries` : ""));

  const range = useMemo(() => rangeOf(period), [period]);
  const prevRange = useMemo(() => rangeOf(previousOf(period)), [period]);
  const trendRange = useMemo(() => trendRangeOf(period), [period]);

  const load = useCallback(async () => {
    setError("");
    try {
      const [list, sum, prev, tr] = await Promise.all([
        listExpenses(range, { account, category, sort }),
        expenseSummary(range, account),
        expenseSummary(prevRange, account),
        expenseTrend(trendRange, account),
      ]);
      setItems(list.items);
      setSummary(sum);
      setBefore(prev);
      setTrend(tr);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load expenses");
    } finally {
      setLoading(false);
    }
  }, [range, prevRange, trendRange, account, category, sort]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  usePageHeader(
    {
      title: "Expenses",
      actions: (
        <>
          <Tooltip title="Import a bank statement">
            <IconButton onClick={() => navigate("/dashboard/expenses/import")} aria-label="import statement">
              <UploadFileOutlinedIcon />
            </IconButton>
          </Tooltip>
          <Tooltip title="My categories & banks">
            <IconButton onClick={() => setSettingsOpen(true)} aria-label="categories and banks">
              <TuneIcon />
            </IconButton>
          </Tooltip>
          <Tooltip title="Download (PDF · Excel · CSV)">
            <span>
              <IconButton onClick={(e) => setExportEl(e.currentTarget)} disabled={!items.length || exporting} aria-label="download">
                <FileDownloadOutlinedIcon />
              </IconButton>
            </span>
          </Tooltip>
        </>
      ),
    },
    [items, period, exporting],
  );

  /** ⬇ PDF / Excel / CSV of exactly what's on screen (period · bank · category) */
  async function runExport(kind: "pdf" | "xlsx" | "csv") {
    setExportEl(null);
    if (kind === "csv") return downloadCsv(items, labelOf(period));
    setExporting(true);
    try {
      const input = {
        items,
        periodLabel: labelOf(period),
        compareLabel: category ? undefined : compareLabel(period),
        previousSpent: category ? undefined : before?.debit,
        account,
        category,
        emojiFor,
      };
      await (kind === "pdf" ? exportPdf(input) : exportExcel(input));
    } catch {
      setToast("Couldn't create the file — try again");
    } finally {
      setExporting(false);
    }
  }

  // entries grouped by day (newest first) — "Highest" shows one flat list instead
  const days = useMemo(() => {
    const map = new Map<string, { label: string; spent: number; items: Expense[] }>();
    for (const e of items) {
      const d = new Date(e.date);
      const key = d.toDateString();
      if (!map.has(key)) map.set(key, { label: dayLabel(d), spent: 0, items: [] });
      const g = map.get(key)!;
      g.items.push(e);
      if (e.type === "debit" && e.category !== TRANSFER) g.spent += e.amount;
    }
    return [...map.values()];
  }, [items]);

  function setMode(mode: Period["mode"] | null) {
    if (!mode || mode === period.mode) return;
    const now = new Date();
    if (mode === "month") setPeriod(thisMonth());
    else if (mode === "year") setPeriod({ mode: "year", year: now.getFullYear() });
    else setPeriod({ mode: "custom", from: toDayInput(new Date(now.getFullYear(), now.getMonth(), 1)), to: toDayInput(now) });
  }
  function openNew() {
    setEditing(undefined);
    setSheetOpen(true);
  }
  function pickCategory(c: string) {
    if (category === c) return setCategory(undefined);
    setCategory(c);
    setSort("highest"); // "where did my Food money go?" → biggest first
  }

  const topSpend = summary?.byCategory[0]?.total ?? 0;
  const spentChange = summary && before ? change(summary.debit, before.debit) : undefined;
  const prevCat = new Map((before?.byCategory ?? []).map((c) => [c.category, c.total]));
  const catTotal = category ? (summary?.byCategory.find((c) => c.category === category)?.total ?? 0) : 0;
  const banks = (summary?.byAccount ?? []).filter((a) => a.account);

  const row = (e: Expense, i: number, showDay = false) => (
    <Stack
      key={e._id}
      direction="row"
      alignItems="center"
      spacing={1.5}
      onClick={() => {
        setEditing(e);
        setSheetOpen(true);
      }}
      sx={{
        px: 1.5,
        py: 1.25,
        cursor: "pointer",
        borderTop: i ? 1 : 0,
        borderColor: "divider",
        "&:active": { bgcolor: "action.selected" },
        "@media (hover: hover)": { "&:hover": { bgcolor: "action.hover" } },
      }}
    >
      <Box sx={{ width: 40, height: 40, borderRadius: "50%", bgcolor: "surface.main", display: "grid", placeItems: "center", fontSize: 20, flexShrink: 0 }}>
        {emojiFor(e.category)}
      </Box>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography noWrap sx={{ fontWeight: 500 }}>
          {e.merchant || e.note || e.category}
        </Typography>
        <Typography variant="caption" color="text.secondary" noWrap component="div">
          {[e.source === "sync" && "🔄 synced", showDay && dayLabel(new Date(e.date)), e.category, e.merchant && e.note, !e.noTime && timeOf(e.date), account === undefined && e.account]
            .filter(Boolean)
            .join(" · ")}
        </Typography>
      </Box>
      <Typography
        sx={{
          fontWeight: 600,
          whiteSpace: "nowrap",
          color: e.category === TRANSFER ? "text.secondary" : e.type === "debit" ? "text.primary" : "success.main",
        }}
      >
        {e.type === "debit" ? "−" : "+"}
        {money(e.amount)}
      </Typography>
    </Stack>
  );

  const card = { mt: 2, p: 2, borderRadius: 4, border: 1, borderColor: "divider" } as const;

  return (
    <Box sx={{ maxWidth: 720, mx: "auto", pb: 12 }}>
      {/* 📅 month · year · my own dates */}
      <Box>
        <ToggleButtonGroup exclusive fullWidth size="small" value={period.mode} onChange={(_, m: Period["mode"] | null) => setMode(m)} sx={{ mb: 1 }}>
          <ToggleButton value="month" sx={{ textTransform: "none" }}>
            Month
          </ToggleButton>
          <ToggleButton value="year" sx={{ textTransform: "none" }}>
            Year
          </ToggleButton>
          <ToggleButton value="custom" sx={{ textTransform: "none" }}>
            Custom
          </ToggleButton>
        </ToggleButtonGroup>
        {period.mode === "custom" ? (
          <Stack direction="row" spacing={1} sx={{ my: 1.5 }}>
            <TextField
              type="date"
              size="small"
              label="From"
              fullWidth
              value={period.from}
              onChange={(e) => e.target.value && setPeriod({ ...period, from: e.target.value > period.to ? period.to : e.target.value })}
              slotProps={{ inputLabel: { shrink: true } }}
            />
            <TextField
              type="date"
              size="small"
              label="To"
              fullWidth
              value={period.to}
              onChange={(e) => e.target.value && setPeriod({ ...period, to: e.target.value < period.from ? period.from : e.target.value })}
              slotProps={{ inputLabel: { shrink: true } }}
            />
          </Stack>
        ) : (
          <Stack direction="row" alignItems="center" justifyContent="center" spacing={1} sx={{ mb: 1 }}>
            <IconButton onClick={() => setPeriod(shift(period, -1))} aria-label="previous">
              <ChevronLeftIcon />
            </IconButton>
            <Typography sx={{ fontWeight: 600, minWidth: 150, textAlign: "center" }}>{labelOf(period)}</Typography>
            <IconButton onClick={() => setPeriod(shift(period, 1))} disabled={isLatest(period)} aria-label="next">
              <ChevronRightIcon />
            </IconButton>
          </Stack>
        )}

        {/* 🏦 bank filter */}
        {settings.accounts.length > 0 && (
          <Stack direction="row" spacing={1} sx={{ mb: 1.5, overflowX: "auto", pb: 0.5, scrollbarWidth: "none", "&::-webkit-scrollbar": { display: "none" } }}>
            {[undefined, ...settings.accounts].map((a) => (
              <Chip
                key={a ?? "all"}
                label={a ? `🏦 ${a}` : "All banks"}
                color={account === a ? "primary" : "default"}
                variant={account === a ? "filled" : "outlined"}
                onClick={() => setAccount(a)}
                sx={{ flexShrink: 0 }}
              />
            ))}
          </Stack>
        )}
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {/* totals + "vs last month" */}
      <Box sx={{ p: 2, borderRadius: 4, bgcolor: "surface.main", border: 1, borderColor: "divider" }}>
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
          <Typography variant="caption" color="text.secondary">
            Spent
          </Typography>
          {spentChange !== undefined && spentChange !== 0 && (
            <Stack direction="row" alignItems="center" sx={{ color: spentChange > 0 ? "error.main" : "success.main" }}>
              {spentChange > 0 ? <ArrowUpwardIcon sx={{ fontSize: 14 }} /> : <ArrowDownwardIcon sx={{ fontSize: 14 }} />}
              <Typography variant="caption" sx={{ fontWeight: 600 }}>
                {Math.abs(spentChange)}% {compareLabel(period)}
              </Typography>
            </Stack>
          )}
        </Stack>
        <Typography sx={{ fontSize: 32, fontWeight: 700, color: "error.main", lineHeight: 1.2 }}>
          {summary ? money(summary.debit) : <Skeleton width={120} />}
        </Typography>
        <Stack direction="row" spacing={3} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
          <Box>
            <Typography variant="caption" color="text.secondary">
              Received
            </Typography>
            <Typography sx={{ fontWeight: 600, color: "success.main" }}>{summary ? money(summary.credit) : "…"}</Typography>
          </Box>
          <Box>
            <Typography variant="caption" color="text.secondary">
              Saved
            </Typography>
            <Typography sx={{ fontWeight: 600, color: (summary?.savings ?? 0) < 0 ? "error.main" : "text.primary" }}>
              {summary ? money(summary.savings) : "…"}
            </Typography>
          </Box>
          {!!before?.debit && (
            <Box>
              <Typography variant="caption" color="text.secondary">
                Spent {compareLabel(period).replace("vs ", "")}
              </Typography>
              <Typography sx={{ fontWeight: 600, color: "text.secondary" }}>{money(before.debit)}</Typography>
            </Box>
          )}
        </Stack>
      </Box>

      {/* 🤝 lend & borrow */}
      <ButtonBase
        onClick={() => navigate("/dashboard/expenses/debts")}
        sx={{ ...card, display: "flex", width: "100%", justifyContent: "space-between", textAlign: "left" }}
      >
        <Box>
          <Typography variant="subtitle2">🤝 Lend & borrow</Typography>
          <Typography variant="body2" color="text.secondary">
            {debts && (debts.iOwe || debts.owedToMe) ? (
              <>
                You owe{" "}
                <Box component="span" sx={{ color: "error.main", fontWeight: 600 }}>
                  {money(debts.iOwe)}
                </Box>{" "}
                · owed to you{" "}
                <Box component="span" sx={{ color: "success.main", fontWeight: 600 }}>
                  {money(debts.owedToMe)}
                </Box>
                {debts.overdue ? ` · ${debts.overdue} overdue` : ""}
              </>
            ) : (
              "Borrowed, lent, split a bill"
            )}
          </Typography>
        </Box>
        <ChevronRightRoundedIcon color="action" />
      </ButtonBase>

      {/* 🔄 auto-sync from bank alerts */}
      <ButtonBase
        onClick={() => navigate("/dashboard/expenses/sync")}
        sx={{ ...card, display: "flex", width: "100%", justifyContent: "space-between", textAlign: "left" }}
      >
        <Box>
          <Typography variant="subtitle2">🔄 Auto-sync from bank alerts</Typography>
          <Typography variant="body2" color="text.secondary">
            Gmail or SMS → added automatically, with the exact time
          </Typography>
        </Box>
        <ChevronRightRoundedIcon color="action" />
      </ButtonBase>

      {/* 📈 month by month — tap a month to open it */}
      {trend.length > 0 && (
        <Box sx={card}>
          <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>
            Month by month · tap a month
          </Typography>
          <TrendBars
            months={monthsOf(trendRange)}
            points={trend}
            selected={period.mode === "month" ? `${period.year}-${String(period.month + 1).padStart(2, "0")}` : undefined}
            onPick={(m) => {
              const [y, mo] = m.split("-").map(Number);
              setPeriod({ mode: "month", year: y, month: mo - 1 });
            }}
          />
        </Box>
      )}

      {/* 🧭 where it went — tap a category to see only its entries */}
      {!!summary?.byCategory.length && (
        <Box sx={card}>
          <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>
            Where it went · tap to see entries
          </Typography>
          <Stack spacing={0.5}>
            {summary.byCategory.map((c) => {
              const ch = change(c.total, prevCat.get(c.category) ?? 0);
              const on = category === c.category;
              return (
                <ButtonBase
                  key={c.category}
                  onClick={() => pickCategory(c.category)}
                  sx={{ display: "block", textAlign: "left", borderRadius: 2, px: 1, py: 0.75, bgcolor: on ? "action.selected" : "transparent" }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="body2" sx={{ fontWeight: on ? 700 : 400 }}>
                      {emojiFor(c.category)} {c.category}
                      <Typography component="span" variant="caption" color="text.secondary">
                        {" "}
                        · {c.count}
                      </Typography>
                    </Typography>
                    <Stack direction="row" spacing={1} alignItems="center">
                      {ch !== undefined && ch !== 0 && (
                        <Typography variant="caption" sx={{ color: ch > 0 ? "error.main" : "success.main", fontWeight: 600 }}>
                          {ch > 0 ? "↑" : "↓"}
                          {Math.abs(ch)}%
                        </Typography>
                      )}
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {money(c.total)}
                      </Typography>
                    </Stack>
                  </Stack>
                  <LinearProgress variant="determinate" value={topSpend ? (c.total / topSpend) * 100 : 0} sx={{ mt: 0.5, height: 6, borderRadius: 3 }} />
                </ButtonBase>
              );
            })}
          </Stack>
        </Box>
      )}

      {/* 🏦 per bank (only when entries have banks) */}
      {account === undefined && banks.length > 0 && (
        <Box sx={card}>
          <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>
            By bank · tap to filter
          </Typography>
          {summary!.byAccount.map((a) => (
            <ButtonBase
              key={a.account || "none"}
              onClick={() => setAccount(a.account)}
              sx={{ display: "flex", width: "100%", justifyContent: "space-between", borderRadius: 2, px: 1, py: 0.75 }}
            >
              <Typography variant="body2">{a.account ? `🏦 ${a.account}` : "No bank"}</Typography>
              <Typography variant="body2" component="div">
                <Box component="span" sx={{ color: "error.main", fontWeight: 600 }}>
                  −{money(a.debit)}
                </Box>{" "}
                <Box component="span" sx={{ color: "success.main", fontWeight: 600 }}>
                  +{money(a.credit)}
                </Box>
              </Typography>
            </ButtonBase>
          ))}
        </Box>
      )}

      {/* entries: one category's view or everything · newest / highest */}
      <Box>
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} sx={{ mt: 3, mb: 1, px: 0.5 }}>
          {category ? (
            <Chip label={`${emojiFor(category)} ${category} · ${money(catTotal)}`} onDelete={() => setCategory(undefined)} color="primary" />
          ) : (
            <Typography variant="subtitle2" color="text.secondary">
              {items.length} entries
            </Typography>
          )}
          <ToggleButtonGroup exclusive size="small" value={sort} onChange={(_, s: "newest" | "highest" | null) => s && setSort(s)}>
            <ToggleButton value="newest" sx={{ textTransform: "none", px: 1.5 }}>
              Newest
            </ToggleButton>
            <ToggleButton value="highest" sx={{ textTransform: "none", px: 1.5 }}>
              Highest
            </ToggleButton>
          </ToggleButtonGroup>
        </Stack>

        {loading && !items.length ? (
          <Stack spacing={1}>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} variant="rounded" height={56} />
            ))}
          </Stack>
        ) : !items.length ? (
          <Box sx={{ textAlign: "center", py: 6, color: "text.secondary" }}>
            <Typography sx={{ fontSize: 40 }}>💸</Typography>
            <Typography>Nothing here yet.</Typography>
            <Typography variant="body2">Tap + to add, import a bank statement (⬆ above), or tell the AI "spent 250 on lunch".</Typography>
          </Box>
        ) : sort === "highest" ? (
          <Box sx={{ borderRadius: 4, border: 1, borderColor: "divider", overflow: "hidden" }}>{items.map((e, i) => row(e, i, true))}</Box>
        ) : (
          days.map((d) => (
            <Box key={d.label} sx={{ mt: 2 }}>
              <Stack direction="row" justifyContent="space-between" sx={{ px: 0.5, mb: 0.75 }}>
                <Typography variant="subtitle2" color="text.secondary">
                  {d.label}
                </Typography>
                {d.spent > 0 && (
                  <Typography variant="caption" color="text.secondary">
                    {money(d.spent)} spent
                  </Typography>
                )}
              </Stack>
              <Box sx={{ borderRadius: 4, border: 1, borderColor: "divider", overflow: "hidden" }}>{d.items.map((e, i) => row(e, i))}</Box>
            </Box>
          ))
        )}
        {items.some((e) => e.category === TRANSFER) && (
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1.5, px: 0.5 }}>
            🔁 Transfers (between your own accounts, card bills) are listed but not counted in the totals.
          </Typography>
        )}
      </Box>

      {/* ➕ thumb-reach add button (above the phone's bottom nav) */}
      <Portal>
        <Fab
          color="primary"
          aria-label="add expense"
          onClick={openNew}
          sx={{ position: "fixed", right: 16, bottom: { xs: "calc(16px + max(var(--bottom-nav, 0px), env(safe-area-inset-bottom)))", md: 24 } }}
        >
          <AddIcon />
        </Fab>
      </Portal>

      <Menu anchorEl={exportEl} open={!!exportEl} onClose={() => setExportEl(null)}>
        <MenuItem onClick={() => void runExport("pdf")}>
          <ListItemIcon>
            <PictureAsPdfOutlinedIcon fontSize="small" />
          </ListItemIcon>
          PDF statement
        </MenuItem>
        <MenuItem onClick={() => void runExport("xlsx")}>
          <ListItemIcon>
            <GridOnOutlinedIcon fontSize="small" />
          </ListItemIcon>
          Excel (.xlsx)
        </MenuItem>
        <MenuItem onClick={() => void runExport("csv")}>
          <ListItemIcon>
            <DescriptionOutlinedIcon fontSize="small" />
          </ListItemIcon>
          CSV
        </MenuItem>
      </Menu>
      <Snackbar open={!!toast} autoHideDuration={2500} onClose={() => setToast("")} message={toast} />
      <ExpenseSheet
        open={sheetOpen}
        expense={editing}
        onClose={() => setSheetOpen(false)}
        onSaved={() => void load()}
        categoriesFor={categoriesFor}
        emojiFor={emojiFor}
        accounts={settings.accounts}
        onManage={() => setSettingsOpen(true)}
      />
      <ExpenseSettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onSave={save}
        onDeletedAll={(n) => {
          setToast(`Deleted ${n} expenses — starting fresh`);
          void load();
        }}
      />
    </Box>
  );
}
