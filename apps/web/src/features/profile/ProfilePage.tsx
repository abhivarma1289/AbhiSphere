import { useState } from "react";
import {
  Avatar,
  Box,
  Button,
  ButtonBase,
  Dialog,
  IconButton,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import LogoutIcon from "@mui/icons-material/Logout";
import { getAuth, signOut, updateProfile } from "firebase/auth";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import { useAppTheme } from "../../theme/ThemeProvider";
import NotificationsCard from "../notifications/NotificationsCard";
import PhoneCallsCard from "../notifications/PhoneCallsCard";
import AppLockSettings from "../applock/AppLockSettings";
import type { ThemePreference } from "../../theme/ThemeProvider";
import { ACCENTS, type Accent } from "../../theme/themes";
import { SPEECH_LANGS, useSpeechLang } from "../voice/speech-langs";
import VoiceSettings from "../voice/VoiceSettings";
import { phoneReducesMotion, useMotionPref, type MotionPref } from "../../lib/motion";
import { displayNameOf } from "../../lib/userName";
import BrandWordmark from "../../components/BrandWordmark";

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
  const [motion, setMotion] = useMotionPref();
  const [speechLang, setSpeechLang] = useSpeechLang();
  const [confirmLogout, setConfirmLogout] = useState(false);

  // ✏️ your name — shown in greetings, and the AI uses it ("Hey Abhi")
  // Google → Google name · email login → from the email · ✏️ to change it
  const [displayName, setDisplayName] = useState(displayNameOf(user));
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(displayNameOf(user));
  const [savingName, setSavingName] = useState(false);
  async function saveName() {
    const clean = nameDraft.replace(/\s+/g, " ").trim().slice(0, 60);
    if (!user || !clean) return;
    setSavingName(true);
    try {
      await updateProfile(user, { displayName: clean });
      await user.getIdToken(true); // fresh token → the API (and the AI) sees the new name right away
      setDisplayName(clean);
      setEditingName(false);
    } finally {
      setSavingName(false);
    }
  }

  const name = displayName || "You";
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
        {editingName ? (
          <Stack direction="row" spacing={1} alignItems="center" sx={{ width: "100%", maxWidth: 360 }}>
            <TextField
              fullWidth
              size="small"
              label="Your name"
              placeholder="e.g. Abhi"
              value={nameDraft}
              autoFocus
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={() => !savingName && setEditingName(false)}
              onKeyDown={(e) => e.key === "Enter" && void saveName()}
              helperText="Used in greetings — the AI will call you by this name"
              slotProps={{ htmlInput: { maxLength: 60 } }}
            />
            <Button variant="contained" onClick={() => void saveName()} disabled={!nameDraft.trim() || savingName} sx={{ alignSelf: "flex-start", mt: 0.25 }}>
              {savingName ? "…" : "Save"}
            </Button>
          </Stack>
        ) : (
          <Stack direction="row" alignItems="center" spacing={0.5}>
            <Typography variant="h6" fontWeight={700} sx={{ wordBreak: "break-word", textAlign: "center" }}>
              {name}
            </Typography>
            <IconButton size="small" aria-label="edit name" onClick={() => setEditingName(true)}>
              <EditOutlinedIcon fontSize="small" />
            </IconButton>
          </Stack>
        )}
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

      {/* 🔒 App Lock (Wave 7) */}
      <Section title="App Lock">
        <AppLockSettings />
      </Section>

      {/* 🔔 reminders as phone notifications (Wave 5) */}
      <Section title="Notifications">
        <NotificationsCard />
      </Section>

      {/* 📞 real phone calls to your mobile (Twilio) */}
      <Section title="Phone-call reminders">
        <PhoneCallsCard />
      </Section>

      {/* animations — one switch for every transition in the app */}
      <Section title="Animations">
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          value={motion}
          onChange={(_, v: MotionPref | null) => v && setMotion(v)}
          sx={{ gap: 1, "& .MuiToggleButton-root": { textTransform: "none", py: 0.9 }, "& .MuiToggleButtonGroup-grouped": { border: 1, borderColor: "divider", borderRadius: "999px !important" } }}
        >
          <ToggleButton value="full">Full</ToggleButton>
          <ToggleButton value="system">Follow phone</ToggleButton>
          <ToggleButton value="off">Off</ToggleButton>
        </ToggleButtonGroup>
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5 }}>
          {motion === "system" && phoneReducesMotion()
            ? "⚠️ Your phone's “Remove animations” setting is ON, so the app won't animate. Choose Full to see the transitions."
            : "Page transitions, sliding screens and the little entrance effects."}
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
        <BrandWordmark size={12} sx={{ verticalAlign: "baseline" }} /> · your personal life vault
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
