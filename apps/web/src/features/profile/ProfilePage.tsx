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
import type { ThemeName } from "../../theme/themes";
import { SPEECH_LANGS, useSpeechLang } from "../voice/speech-langs";

/** Each theme as a little preview: page colour + card colour + accent dot. */
const THEMES: { name: ThemeName; label: string; bg: string; card: string; accent: string }[] = [
  { name: "light", label: "Light", bg: "#f5f5f5", card: "#ffffff", accent: "#1976d2" },
  { name: "dark", label: "Dark", bg: "#0b0f19", card: "#111827", accent: "#90caf9" },
  { name: "ocean", label: "Ocean", bg: "#f6fbff", card: "#ffffff", accent: "#1479FF" },
  { name: "emerald", label: "Emerald", bg: "#f4fbf7", card: "#ffffff", accent: "#0FA36B" },
  { name: "plum", label: "Plum", bg: "#fbf7ff", card: "#ffffff", accent: "#8E5AF7" },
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
  const { themeName, setThemeName } = useAppTheme();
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
          sx={{ width: 88, height: 88, fontSize: 36, bgcolor: "primary.main" }}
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
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "repeat(3, 1fr)", sm: "repeat(5, 1fr)" },
            gap: 1.5,
          }}
        >
          {THEMES.map((t) => {
            const selected = t.name === themeName;
            return (
              <ButtonBase
                key={t.name}
                onClick={() => setThemeName(t.name)}
                aria-pressed={selected}
                sx={{ flexDirection: "column", borderRadius: 2, p: 0.5, gap: 0.75 }}
              >
                {/* mini preview of the theme */}
                <Box
                  sx={{
                    position: "relative",
                    width: "100%",
                    aspectRatio: "1 / 1",
                    borderRadius: 2,
                    bgcolor: t.bg,
                    border: 2,
                    borderColor: selected ? "primary.main" : "divider",
                    p: 1,
                    display: "flex",
                    flexDirection: "column",
                    gap: 0.5,
                  }}
                >
                  <Box sx={{ height: 8, width: "60%", borderRadius: 1, bgcolor: t.accent }} />
                  <Box sx={{ flex: 1, borderRadius: 1, bgcolor: t.card, boxShadow: "0 1px 2px rgba(0,0,0,.15)" }} />
                  {selected && (
                    <CheckCircleIcon
                      color="primary"
                      sx={{ position: "absolute", top: -8, right: -8, bgcolor: "background.paper", borderRadius: "50%" }}
                    />
                  )}
                </Box>
                <Typography variant="caption" fontWeight={selected ? 700 : 400}>
                  {t.label}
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
          helperText="Used for voice notes and the search mic"
          value={speechLang}
          onChange={(e) => setSpeechLang(e.target.value)}
        >
          {SPEECH_LANGS.map((l) => (
            <MenuItem key={l.value} value={l.value}>
              {l.label}
            </MenuItem>
          ))}
        </TextField>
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
        AbhiSphere · your personal life vault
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
