import { Box, ButtonBase, Stack } from "@mui/material";
import BackspaceOutlinedIcon from "@mui/icons-material/BackspaceOutlined";

/** big thumb-friendly number pad + dots (like a phone's lock screen) */
export default function PinPad({ value, length, onChange, disabled, shake }: { value: string; length: number; onChange: (v: string) => void; disabled?: boolean; shake?: boolean }) {
  const press = (d: string) => !disabled && value.length < length && onChange(value + d);
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"];
  return (
    <Stack alignItems="center" spacing={3}>
      <Stack
        direction="row"
        spacing={1.75}
        sx={{
          animation: shake ? "pinShake .4s" : "none",
          "@keyframes pinShake": { "0%,100%": { transform: "none" }, "25%": { transform: "translateX(-10px)" }, "75%": { transform: "translateX(10px)" } },
        }}
      >
        {Array.from({ length }, (_, i) => (
          <Box key={i} sx={{ width: 14, height: 14, borderRadius: "50%", border: 2, borderColor: "text.primary", bgcolor: i < value.length ? "text.primary" : "transparent", transition: "background-color .15s" }} />
        ))}
      </Stack>
      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, 72px)", gap: 2 }}>
        {keys.map((k, i) =>
          k === "" ? (
            <Box key={i} />
          ) : (
            <ButtonBase
              key={i}
              disabled={disabled}
              aria-label={k === "⌫" ? "delete" : k}
              onClick={() => (k === "⌫" ? onChange(value.slice(0, -1)) : press(k))}
              sx={{ width: 72, height: 72, borderRadius: "50%", fontSize: 28, fontWeight: 500, bgcolor: k === "⌫" ? "transparent" : "surface.main", "&:active": { bgcolor: "action.selected" }, opacity: disabled ? 0.4 : 1 }}
            >
              {k === "⌫" ? <BackspaceOutlinedIcon /> : k}
            </ButtonBase>
          ),
        )}
      </Box>
    </Stack>
  );
}
