import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Box, Fab, IconButton, LinearProgress, Portal, Skeleton, Snackbar, Stack, Tooltip, Typography } from "@mui/material";
import { useSearchParams } from "react-router-dom";
import AddIcon from "@mui/icons-material/Add";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import UploadFileOutlinedIcon from "@mui/icons-material/UploadFileOutlined";
import { useSmoothNavigate } from "../../../lib/useSmoothNavigate";
import { usePageHeader } from "../../../layouts/header";
import { expenseSummary, listExpenses, monthRange } from "../api";
import ExpenseSheet from "../components/ExpenseSheet";
import { CATEGORY_EMOJI, money, type Expense, type ExpenseSummary } from "../types";

const firstOfMonth = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), 1);

/** "Today" · "Yesterday" · "Mon 14 Dec" */
function dayLabel(d: Date): string {
  const day = new Date(d);
  day.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - day.getTime()) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return day.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** ⬇ the month as a CSV file (opens in Excel / Google Sheets) */
function downloadCsv(items: Expense[], month: Date) {
  const cell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const rows = [
    ["Date", "Time", "Type", "Amount", "Currency", "Category", "Merchant", "Note"],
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
      ]),
  ];
  const csv = "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n"); // BOM → Excel reads ₹ / Telugu fine
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `expenses-${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * 💸 Expenses (Wave 3): pick a month → totals (spent · received · saved) → where the money went → every entry by day.
 * "+" adds one; tap an entry to edit or delete it. The AI chat can add entries too ("spent 250 on lunch").
 */
export default function ExpensesPage() {
  const [params] = useSearchParams();
  // ?month=2026-11 (after importing a statement) → open that month
  const [month, setMonth] = useState(() => {
    const m = /^(\d{4})-(\d{2})$/.exec(params.get("month") ?? "");
    const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, 1) : firstOfMonth();
    return d > firstOfMonth() ? firstOfMonth() : d;
  });
  const [toast, setToast] = useState(() => (params.get("imported") ? `Imported ${params.get("imported")} entries` : ""));
  const [items, setItems] = useState<Expense[]>([]);
  const [summary, setSummary] = useState<ExpenseSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | undefined>();
  const navigate = useSmoothNavigate();

  const isThisMonth = month.getTime() === firstOfMonth().getTime();

  const load = useCallback(async () => {
    setError("");
    try {
      const range = monthRange(month);
      const [list, sum] = await Promise.all([listExpenses(range), expenseSummary(range)]);
      setItems(list.items);
      setSummary(sum);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load expenses");
    } finally {
      setLoading(false);
    }
  }, [month]);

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
        <Tooltip title="Download this month (CSV)">
          <span>
            <IconButton onClick={() => downloadCsv(items, month)} disabled={!items.length} aria-label="download CSV">
              <FileDownloadOutlinedIcon />
            </IconButton>
          </span>
        </Tooltip>
        </>
      ),
    },
    [items, month],
  );

  // entries grouped by day (newest first), with each day's spending
  const days = useMemo(() => {
    const map = new Map<string, { label: string; spent: number; items: Expense[] }>();
    for (const e of items) {
      const d = new Date(e.date);
      const key = d.toDateString();
      if (!map.has(key)) map.set(key, { label: dayLabel(d), spent: 0, items: [] });
      const g = map.get(key)!;
      g.items.push(e);
      if (e.type === "debit") g.spent += e.amount;
    }
    return [...map.values()];
  }, [items]);

  const shift = (n: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1));
  const openNew = () => {
    setEditing(undefined);
    setSheetOpen(true);
  };
  const topSpend = summary?.byCategory[0]?.total ?? 0;

  return (
    <Box sx={{ maxWidth: 720, mx: "auto", pb: 12 }}>
      {/* month picker */}
      <Stack direction="row" alignItems="center" justifyContent="center" spacing={1} sx={{ mb: 1.5 }}>
        <IconButton onClick={() => shift(-1)} aria-label="previous month">
          <ChevronLeftIcon />
        </IconButton>
        <Typography sx={{ fontWeight: 600, minWidth: 150, textAlign: "center" }}>
          {month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
        </Typography>
        <IconButton onClick={() => shift(1)} disabled={isThisMonth} aria-label="next month">
          <ChevronRightIcon />
        </IconButton>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {/* totals */}
      <Box sx={{ p: 2, borderRadius: 4, bgcolor: "surface.main", border: 1, borderColor: "divider" }}>
        <Typography variant="caption" color="text.secondary">
          Spent
        </Typography>
        <Typography sx={{ fontSize: 32, fontWeight: 700, color: "error.main", lineHeight: 1.2 }}>
          {summary ? money(summary.debit) : <Skeleton width={120} />}
        </Typography>
        <Stack direction="row" spacing={3} sx={{ mt: 1 }}>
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
        </Stack>
      </Box>

      {/* where the money went */}
      {!!summary?.byCategory.length && (
        <Box sx={{ mt: 2, p: 2, borderRadius: 4, border: 1, borderColor: "divider" }}>
          <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1.25 }}>
            Where it went
          </Typography>
          <Stack spacing={1.25}>
            {summary.byCategory.slice(0, 6).map((c) => (
              <Box key={c.category}>
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="body2">
                    {CATEGORY_EMOJI[c.category] ?? "💸"} {c.category}
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {money(c.total)}
                  </Typography>
                </Stack>
                <LinearProgress
                  variant="determinate"
                  value={topSpend ? (c.total / topSpend) * 100 : 0}
                  sx={{ mt: 0.5, height: 6, borderRadius: 3 }}
                />
              </Box>
            ))}
          </Stack>
        </Box>
      )}

      {/* every entry, by day */}
      {loading && !items.length ? (
        <Stack spacing={1} sx={{ mt: 2 }}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} variant="rounded" height={56} />
          ))}
        </Stack>
      ) : !items.length ? (
        <Box sx={{ textAlign: "center", py: 6, color: "text.secondary" }}>
          <Typography sx={{ fontSize: 40 }}>💸</Typography>
          <Typography>Nothing here for this month yet.</Typography>
          <Typography variant="body2">Tap + to add, import a bank statement (⬆ above), or tell the AI "spent 250 on lunch".</Typography>
        </Box>
      ) : (
        days.map((d) => (
          <Box key={d.label} sx={{ mt: 2.5 }}>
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
            <Box sx={{ borderRadius: 4, border: 1, borderColor: "divider", overflow: "hidden" }}>
              {d.items.map((e, i) => (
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
                    {CATEGORY_EMOJI[e.category] ?? "💸"}
                  </Box>
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography noWrap sx={{ fontWeight: 500 }}>
                      {e.merchant || e.note || e.category}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" noWrap component="div">
                      {[e.category, e.merchant && e.note, !e.noTime && timeOf(e.date)].filter(Boolean).join(" · ")}
                    </Typography>
                  </Box>
                  <Typography sx={{ fontWeight: 600, color: e.type === "debit" ? "text.primary" : "success.main", whiteSpace: "nowrap" }}>
                    {e.type === "debit" ? "−" : "+"}
                    {money(e.amount)}
                  </Typography>
                </Stack>
              ))}
            </Box>
          </Box>
        ))
      )}

      {/* ➕ thumb-reach add button (above the phone's bottom nav) */}
      <Portal>
        <Fab
          color="primary"
          aria-label="add expense"
          onClick={openNew}
          sx={{
            position: "fixed",
            right: 16,
            bottom: { xs: "calc(16px + max(var(--bottom-nav, 0px), env(safe-area-inset-bottom)))", md: 24 },
          }}
        >
          <AddIcon />
        </Fab>
      </Portal>

      <Snackbar open={!!toast} autoHideDuration={2500} onClose={() => setToast("")} message={toast} />
      <ExpenseSheet open={sheetOpen} expense={editing} onClose={() => setSheetOpen(false)} onSaved={() => void load()} />
    </Box>
  );
}
