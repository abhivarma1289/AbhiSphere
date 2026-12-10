import { useState } from "react";
import {
  Avatar,
  Box,
  Button,
  ButtonBase,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import LogoutIcon from "@mui/icons-material/Logout";
import { getAuth, signOut } from "firebase/auth";
import { useAppTheme } from "../../theme/ThemeProvider";
import type { ThemePreference } from "../../theme/ThemeProvider";
import { ACCENTS, type Accent } from "../../theme/themes";
import { SPEECH_LANGS, useSpeechLang } from "../voice/speech-langs";
import { APP_NAME } from "../../config/brand";
import VoiceSettings from "../voice/VoiceSettings";

/** Light / Dark / Auto, each shown as a tiny preview of the app. */
const THEMES: { pref: ThemePreference; label: string; bg: string; card: string; split?: boolean }[] = [
  { pref: "light", label: "Light", bg: "#ffffff", card: "#f0f4f9" },
  { pref: "dark", label: "Dark", bg: "#131314", card: "#1e1f20" },
  { pref: "system", label: "Auto", bg: "#ffffff", card: "#f0f4f9", split: true },
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Box>
      <Typography variant="overline" color="text.secondary" sx={{ px: 0.5, letterSpacing: 1 }}>
        {title}
      </Typography>
      <Paper variant="outlined" sx={{ p: 2, mt: 0.5 }}>
        {children}
      </Paper>
    </Box>
  );
}

/** 👤 Profile: who's signed in, appearance, voice language, log out. */
export default function ProfilePage() {
  const user = getAuth().currentUser;
  const { preference, setPreference, accent, setAccent } = useAppTheme();
  const [speechLang, setSpeechLang] = useSpeechLang();
  const [confirmLogout, setConfirmLogout] = useState(false);

  const name = user?.displayName || user?.email?.split("@")[0] || "You";
  const letter = name.charAt(0).toUpperCase();
  const signInMethod = user?.providerData[0]?.providerId === "google.com" ? "Google" : "Email & password";

  return (
    <Stack spacing={3} sx={{ maxWidth: 560, mx: "auto" }}>
      {/* who */}
      <Stack alignItems="center" spacing={1} sx={{ pt: 1 }}>
        <Avatar
          src={user?.photoURL ?? undefined}
          sx={{ width: 88, height: 88, fontSize: 36, background: (t) => t.palette.brand.gradient, color: "#fff" }}
        >
          {letter}
        </Avatar>
        <Typography variant="h6" fontWeight={700} sx={{ wordBreak: "break-word", textAlign: "center" }}>
          {name}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ wordBreak: "break-all", textAlign: "center" }}>
          {user?.email}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          Signed in with {signInMethod}
        </Typography>
      </Stack>

      {/* appearance */}
      <Section title="Appearance">
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 1.5 }}>
          {THEMES.map((t) => {
            const selected = t.pref === preference;
            return (
              <ButtonBase
                key={t.pref}
                onClick={() => setPreference(t.pref)}
                aria-pressed={selected}
                sx={{ flexDirection: "column", borderRadius: 3, p: 0.5, gap: 0.75 }}
              >
                <Box
                  sx={{
                    position: "relative",
                    width: "100%",
                    aspectRatio: "3 / 4",
                    borderRadius: 3,
                    overflow: "hidden",
                    bgcolor: t.bg,
                    outline: "2px solid",
                    outlineColor: selected ? "primary.main" : "divider",
                    outlineOffset: selected ? 2 : 0,
                    p: 1,
                    display: "flex",
                    flexDirection: "column",
                    gap: 0.75,
                  }}
                >
                  {/* Auto = half light, half dark */}
                  {t.split && <Box sx={{ position: "absolute", inset: 0, left: "50%", bgcolor: "#131314" }} />}
                  <Box sx={{ position: "relative", height: 6, width: "55%", borderRadius: 3, background: (th) => th.palette.brand.gradient }} />
                  <Box sx={{ position: "relative", flex: 1, borderRadius: 2, bgcolor: t.card, opacity: t.split ? 0.9 : 1 }} />
                  <Box sx={{ position: "relative", height: 14, borderRadius: 2, bgcolor: t.card, opacity: t.split ? 0.9 : 1 }} />
                  {selected && (
                    <CheckCircleIcon
                      color="primary"
                      sx={{ position: "absolute", top: 4, right: 4, bgcolor: "background.default", borderRadius: "50%", fontSize: 20 }}
                    />
                  )}
                </Box>
                <Typography variant="caption" fontWeight={selected ? 700 : 500}>
                  {t.label}
                </Typography>
              </ButtonBase>
            );
          })}
        </Box>
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5 }}>
          Auto follows your phone's dark mode.
        </Typography>
      </Section>

      {/* colour theme — works with Light, Dark and Auto */}
      <Section title="Colour">
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", rowGap: 2, columnGap: 1 }}>
          {(Object.keys(ACCENTS) as Accent[]).map((key) => {
            const a = ACCENTS[key];
            const selected = key === accent;
            return (
              <ButtonBase
                key={key}
                onClick={() => setAccent(key)}
                aria-pressed={selected}
                sx={{ flexDirection: "column", gap: 0.75, borderRadius: 3, py: 0.5 }}
              >
                <Box
                  sx={{
                    width: 48,
                    height: 48,
                    borderRadius: "50%",
                    background: `radial-gradient(circle at 32% 28%, rgba(255,255,255,.7), transparent 40%), ${a.gradient}`,
                    outline: "3px solid",
                    outlineColor: selected ? "text.primary" : "transparent",
                    outlineOffset: 3,
                    transition: "outline-color .2s, transform .15s",
                    "&:active": { transform: "scale(.94)" },
                  }}
                />
                <Typography variant="caption" fontWeight={selected ? 700 : 500}>
                  {a.label}
                </Typography>
              </ButtonBase>
            );
          })}
        </Box>
      </Section>

      {/* voice */}
      <Section title="Voice">
        <TextField
          select
          fullWidth
          size="small"
          label="I speak"
          helperText="Used for voice notes, the mics and the assistant's voice"
          value={speechLang}
          onChange={(e) => setSpeechLang(e.target.value)}
        >
          {SPEECH_LANGS.map((l) => (
            <MenuItem key={l.value} value={l.value}>
              {l.label}
            </MenuItem>
          ))}
        </TextField>
        <VoiceSettings lang={speechLang} />
      </Section>

      <Button
        variant="outlined"
        color="error"
        size="large"
        startIcon={<LogoutIcon />}
        onClick={() => setConfirmLogout(true)}
        sx={{ py: 1.25 }}
      >
        Log out
      </Button>

      <Typography variant="caption" color="text.secondary" align="center">
        {APP_NAME} · your personal life vault
      </Typography>

      <Dialog open={confirmLogout} onClose={() => setConfirmLogout(false)}>
        <DialogTitle>Log out?</DialogTitle>
        <DialogContent>You'll need to sign in again to see your notes.</DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmLogout(false)}>Cancel</Button>
          <Button color="error" variant="contained" onClick={() => void signOut(getAuth())}>
            Log out
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
