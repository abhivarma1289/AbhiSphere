import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Fab,
  IconButton,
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
import AddIcon from "@mui/icons-material/Add";
import CallSplitIcon from "@mui/icons-material/CallSplit";
import WhatsAppIcon from "@mui/icons-material/WhatsApp";
import { usePageHeader } from "../../../layouts/header";
import { money } from "../../expenses/types";
import { useExpenseSettings } from "../../expenses/useExpenseSettings";
import { addDebtPayment, debtSummary, listDebts, settleDebt } from "../api";
import { whatsappReminder } from "../contacts";
import DebtSheet from "../components/DebtSheet";
import SplitSheet from "../components/SplitSheet";
import type { Debt, DebtDirection, DebtSummary } from "../types";

const short = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : "numeric" });

/** "Overdue · 1 Dec" (red) · "Due in 3 days" (amber) · "Return by 15 Jan" */
function dueChip(d: Debt): { label: string; color: "error" | "warning" | "default" } | null {
  if (!d.dueAt || d.settledAt) return null;
  const days = Math.ceil((new Date(d.dueAt).getTime() - Date.now()) / 86_400_000);
  if (days < 0) return { label: `Overdue · ${short(d.dueAt)}`, color: "error" };
  if (days <= 3) return { label: days === 0 ? "Due today" : `Due in ${days} day${days > 1 ? "s" : ""}`, color: "warning" };
  return { label: `${d.direction === "borrowed" ? "Give back" : "Get back"} by ${short(d.dueAt)}`, color: "default" };
}

/**
 * 🤝 Lend & borrow (N15): what I owe · what's owed to me · per person.
 * Add (type a name or pick from contacts), part-repayments, settle, split a bill,
 * and a WhatsApp reminder for money people owe you (you press send).
 */
export default function DebtsPage() {
  const { categoriesFor, emojiFor } = useExpenseSettings();
  const [status, setStatus] = useState<"open" | "settled">("open");
  const [person, setPerson] = useState<string | undefined>();
  const [items, setItems] = useState<Debt[] | null>(null);
  const [summary, setSummary] = useState<DebtSummary | null>(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [sheet, setSheet] = useState<{ debt?: Debt; direction?: DebtDirection } | null>(null);
  const [splitOpen, setSplitOpen] = useState(false);
  const [paying, setPaying] = useState<Debt | null>(null);
  const [payAmount, setPayAmount] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [list, sum] = await Promise.all([listDebts(status), debtSummary()]);
      setItems(list);
      setSummary(sum);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load");
    }
  }, [status]);
  useEffect(() => {
    void load();
  }, [load]);

  usePageHeader(
    {
      title: "Lend & borrow",
      actions: (
        <Tooltip title="Split a bill">
          <IconButton onClick={() => setSplitOpen(true)} aria-label="split a bill">
            <CallSplitIcon />
          </IconButton>
        </Tooltip>
      ),
    },
    [],
  );

  async function settle(d: Debt) {
    try {
      await settleDebt(d._id);
      navigator.vibrate?.(12);
      setToast(d.direction === "borrowed" ? `Paid back ${d.person.name} 🎉` : `${d.person.name} paid you back 🎉`);
      void load();
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Couldn't update");
    }
  }

  async function pay() {
    if (!paying) return;
    const v = Number(payAmount);
    if (!(v > 0)) return;
    try {
      await addDebtPayment(paying._id, { amount: v });
      setPaying(null);
      void load();
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Couldn't add it");
    }
  }

  const shown = (items ?? []).filter((d) => !person || d.person.name.toLowerCase() === person.toLowerCase());

  return (
    <Box sx={{ maxWidth: 720, mx: "auto", pb: 12 }}>
      {/* totals */}
      <Stack direction="row" spacing={1.5}>
        <Box sx={{ flex: 1, p: 2, borderRadius: 4, bgcolor: "surface.main", border: 1, borderColor: "divider" }}>
          <Typography variant="caption" color="text.secondary">
            You owe
          </Typography>
          <Typography sx={{ fontSize: 24, fontWeight: 700, color: "error.main" }}>{summary ? money(summary.iOwe) : <Skeleton width={80} />}</Typography>
        </Box>
        <Box sx={{ flex: 1, p: 2, borderRadius: 4, bgcolor: "surface.main", border: 1, borderColor: "divider" }}>
          <Typography variant="caption" color="text.secondary">
            Owed to you
          </Typography>
          <Typography sx={{ fontSize: 24, fontWeight: 700, color: "success.main" }}>{summary ? money(summary.owedToMe) : <Skeleton width={80} />}</Typography>
        </Box>
      </Stack>
      {!!summary?.overdue && (
        <Alert severity="warning" sx={{ mt: 1.5 }}>
          {summary.overdue} overdue — past the return date
        </Alert>
      )}

      {/* people — tap to see only theirs */}
      {!!summary?.people.length && (
        <Stack direction="row" spacing={1} sx={{ mt: 2, overflowX: "auto", pb: 0.5, scrollbarWidth: "none", "&::-webkit-scrollbar": { display: "none" } }}>
          {summary.people.map((p) => (
            <Chip
              key={p.name}
              avatar={<Avatar>{p.name.charAt(0).toUpperCase()}</Avatar>}
              label={`${p.name} ${p.net > 0 ? "+" : p.net < 0 ? "−" : ""}${money(Math.abs(p.net))}`}
              color={person?.toLowerCase() === p.name.toLowerCase() ? "primary" : "default"}
              variant={person?.toLowerCase() === p.name.toLowerCase() ? "filled" : "outlined"}
              onClick={() => setPerson(person?.toLowerCase() === p.name.toLowerCase() ? undefined : p.name)}
              sx={{ flexShrink: 0, "& .MuiChip-label": { color: p.net < 0 ? "error.main" : p.net > 0 ? "success.main" : undefined } }}
            />
          ))}
        </Stack>
      )}

      <Box>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 2.5, mb: 1 }}>
          <ToggleButtonGroup exclusive size="small" value={status} onChange={(_, s: "open" | "settled" | null) => s && setStatus(s)}>
            <ToggleButton value="open" sx={{ textTransform: "none", px: 2 }}>
              Open
            </ToggleButton>
            <ToggleButton value="settled" sx={{ textTransform: "none", px: 2 }}>
              Settled
            </ToggleButton>
          </ToggleButtonGroup>
          <Button size="small" startIcon={<CallSplitIcon />} onClick={() => setSplitOpen(true)} sx={{ textTransform: "none" }}>
            Split a bill
          </Button>
        </Stack>

        {error && <Alert severity="error">{error}</Alert>}
        {items === null ? (
          <Stack spacing={1}>
            {[0, 1].map((i) => (
              <Skeleton key={i} variant="rounded" height={110} />
            ))}
          </Stack>
        ) : !shown.length ? (
          <Box sx={{ textAlign: "center", py: 6, color: "text.secondary" }}>
            <Typography sx={{ fontSize: 40 }}>🤝</Typography>
            <Typography>{status === "open" ? "No open money with anyone." : "Nothing settled yet."}</Typography>
            <Typography variant="body2">Tap + or tell the AI "I took 6k from Jagadesh, return in a month".</Typography>
          </Box>
        ) : (
          <Stack spacing={1.25}>
            {shown.map((d) => {
              const due = dueChip(d);
              const borrowed = d.direction === "borrowed";
              const wa =
                !borrowed && !d.settledAt
                  ? whatsappReminder(d.person, `Hi ${d.person.name}, a gentle reminder about the ${money(d.remaining)} ${d.note ? `(${d.note}) ` : ""}— whenever you can 🙂`)
                  : undefined;
              return (
                <Box
                  key={d._id}
                  onClick={() => setSheet({ debt: d })}
                  sx={{ p: 1.75, borderRadius: 4, border: 1, borderColor: due?.color === "error" ? "error.main" : "divider", cursor: "pointer", opacity: d.settledAt ? 0.7 : 1 }}
                >
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Avatar sx={{ bgcolor: borrowed ? "error.light" : "success.light", color: "#fff" }}>{d.person.name.charAt(0).toUpperCase()}</Avatar>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography noWrap sx={{ fontWeight: 600 }}>
                        {borrowed ? `You borrowed from ${d.person.name}` : `${d.person.name} owes you`}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" noWrap component="div">
                        {[short(d.date), d.note].filter(Boolean).join(" · ")}
                      </Typography>
                    </Box>
                    <Box sx={{ textAlign: "right" }}>
                      <Typography sx={{ fontWeight: 700, color: d.settledAt ? "text.secondary" : borrowed ? "error.main" : "success.main" }}>
                        {money(d.settledAt ? d.amount : d.remaining)}
                      </Typography>
                      {d.paid > 0 && !d.settledAt && (
                        <Typography variant="caption" color="text.secondary">
                          of {money(d.amount)}
                        </Typography>
                      )}
                    </Box>
                  </Stack>
                  {d.paid > 0 && !d.settledAt && (
                    <LinearProgress variant="determinate" value={(d.paid / d.amount) * 100} color={borrowed ? "error" : "success"} sx={{ mt: 1.25, height: 6, borderRadius: 3 }} />
                  )}
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1.25 }} onClick={(e) => e.stopPropagation()}>
                    {d.settledAt ? (
                      <Chip size="small" color="success" variant="outlined" label={`Settled ${short(d.settledAt)}`} />
                    ) : (
                      <>
                        {due && <Chip size="small" color={due.color} variant={due.color === "default" ? "outlined" : "filled"} label={due.label} />}
                        <Box sx={{ flex: 1 }} />
                        {wa && (
                          <IconButton size="small" component="a" href={wa} target="_blank" rel="noopener" aria-label="remind on WhatsApp" sx={{ color: "#25D366" }}>
                            <WhatsAppIcon fontSize="small" />
                          </IconButton>
                        )}
                        <Button
                          size="small"
                          onClick={() => {
                            setPaying(d);
                            setPayAmount(String(d.remaining));
                          }}
                          sx={{ textTransform: "none" }}
                        >
                          Part paid
                        </Button>
                        <Button size="small" variant="contained" disableElevation onClick={() => void settle(d)} sx={{ textTransform: "none", borderRadius: 5 }}>
                          {borrowed ? "Paid back" : "Got it back"}
                        </Button>
                      </>
                    )}
                  </Stack>
                </Box>
              );
            })}
          </Stack>
        )}
      </Box>

      {/* ➕ add: I borrowed / I lent */}
      <Portal>
        <Fab
          color="primary"
          aria-label="add"
          onClick={() => setSheet({})}
          sx={{ position: "fixed", right: 16, bottom: { xs: "calc(16px + max(var(--bottom-nav, 0px), env(safe-area-inset-bottom)))", md: 24 } }}
        >
          <AddIcon />
        </Fab>
      </Portal>

      {/* part repayment */}
      <Dialog open={!!paying} onClose={() => setPaying(null)} fullWidth maxWidth="xs">
        <DialogTitle>{paying?.direction === "borrowed" ? `Paid ${paying?.person.name}` : `${paying?.person.name} paid you`}</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            label={`Amount (left: ${money(paying?.remaining ?? 0)})`}
            value={payAmount}
            onChange={(e) => setPayAmount(e.target.value.replace(/[^\d.]/g, ""))}
            slotProps={{ htmlInput: { inputMode: "decimal" } }}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPaying(null)}>Cancel</Button>
          <Button variant="contained" disabled={!(Number(payAmount) > 0)} onClick={() => void pay()}>
            Add
          </Button>
        </DialogActions>
      </Dialog>

      <DebtSheet open={!!sheet} debt={sheet?.debt} initialDirection={sheet?.direction} onClose={() => setSheet(null)} onSaved={() => void load()} />
      <SplitSheet
        open={splitOpen}
        onClose={() => setSplitOpen(false)}
        onSaved={(msg) => {
          setToast(msg);
          void load();
        }}
        categories={categoriesFor("debit")}
        emojiFor={emojiFor}
      />
      <Snackbar open={!!toast} autoHideDuration={2500} onClose={() => setToast("")} message={toast} />
    </Box>
  );
}
