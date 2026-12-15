import { Box, ButtonBase, Stack, Typography } from "@mui/material";
import { money, type TrendPoint } from "../types";

type Props = {
  months: string[]; // "2026-10" … every month in the window
  points: TrendPoint[];
  selected?: string; // highlighted month
  onPick?: (month: string) => void;
};

const SPENT = "#ef5350";
const RECEIVED = "#22a861";

/**
 * 📈 Money in / out per month — two slim bars per month (spent · received).
 * Tap a month to open it. Many months → scrolls sideways.
 */
export default function TrendBars({ months, points, selected, onPick }: Props) {
  const by = new Map(points.map((p) => [p.month, p]));
  const max = Math.max(1, ...points.map((p) => Math.max(p.debit, p.credit)));
  const H = 110;
  return (
    <Box>
      <Stack direction="row" spacing={2} sx={{ mb: 1 }}>
        <Legend color={SPENT} label="Spent" />
        <Legend color={RECEIVED} label="Received" />
      </Stack>
      <Stack direction="row" spacing={0.5} sx={{ overflowX: "auto", pb: 0.5, scrollbarWidth: "none", "&::-webkit-scrollbar": { display: "none" } }}>
        {months.map((m) => {
          const p = by.get(m);
          const [y, mo] = m.split("-").map(Number);
          const label = new Date(y, mo - 1, 1).toLocaleDateString(undefined, { month: "short" });
          const on = m === selected;
          return (
            <ButtonBase
              key={m}
              onClick={() => onPick?.(m)}
              title={`${label}: spent ${money(p?.debit ?? 0)} · received ${money(p?.credit ?? 0)}`}
              sx={{ flex: "1 0 40px", flexDirection: "column", borderRadius: 2, py: 0.75, bgcolor: on ? "action.selected" : "transparent" }}
            >
              <Stack direction="row" alignItems="flex-end" spacing={0.5} sx={{ height: H }}>
                {[
                  [p?.debit ?? 0, SPENT],
                  [p?.credit ?? 0, RECEIVED],
                ].map(([v, c], i) => (
                  <Box
                    key={i}
                    sx={{
                      width: 10,
                      height: Math.max(2, ((v as number) / max) * H),
                      bgcolor: c as string,
                      opacity: (v as number) ? (on || !selected ? 1 : 0.55) : 0.2,
                      borderRadius: "4px 4px 2px 2px",
                      transition: "height .5s cubic-bezier(.2,.8,.2,1), opacity .2s",
                    }}
                  />
                ))}
              </Stack>
              <Typography variant="caption" sx={{ mt: 0.5, fontWeight: on ? 700 : 400, color: on ? "text.primary" : "text.secondary" }}>
                {label}
              </Typography>
            </ButtonBase>
          );
        })}
      </Stack>
    </Box>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <Stack direction="row" spacing={0.75} alignItems="center">
      <Box sx={{ width: 10, height: 10, borderRadius: 0.75, bgcolor: color }} />
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
    </Stack>
  );
}
