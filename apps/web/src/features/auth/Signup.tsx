import { useSmoothNavigate } from "../../lib/useSmoothNavigate";
import { useState } from "react";
import { Alert, Box, Button, Divider, Stack, TextField, Typography } from "@mui/material";
import { getAuth, createUserWithEmailAndPassword, signInWithPopup, GoogleAuthProvider } from "firebase/auth";
import { Link } from "react-router-dom";
import AuthShell from "./AuthShell";
import GoogleButton from "./GoogleButton";
import PasswordField from "./PasswordField";
import { friendlyAuthError } from "./authErrors";

/** 0–3 → weak · ok · strong (length + mix of letters/numbers/symbols) */
function strength(p: string): number {
  if (p.length < 6) return 0;
  let s = 1;
  if (p.length >= 10) s++;
  if (/[A-Za-z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p)) s++;
  return s;
}
const STRENGTH = [
  { label: "Too short", color: "error.main" },
  { label: "Okay", color: "warning.main" },
  { label: "Good", color: "success.main" },
  { label: "Strong", color: "success.main" },
];

export default function Signup() {
  const auth = getAuth();
  const navigate = useSmoothNavigate(); // page changes cross-fade
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const level = strength(pass);

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await createUserWithEmailAndPassword(auth, email.trim(), pass);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(friendlyAuthError(err, "Couldn't create the account. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogle() {
    setError(null);
    setLoading(true);
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(friendlyAuthError(err, "Google sign-in didn't work. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell title="Create your vault" subtitle="Notes, documents, voice — and an AI that knows them">
      {error && <Alert severity="error">{error}</Alert>}
      <GoogleButton onClick={() => void handleGoogle()} disabled={loading} />
      <Divider sx={{ color: "text.secondary", fontSize: 13 }}>or</Divider>
      <Stack component="form" onSubmit={handleSignup} spacing={2}>
        <TextField
          label="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          type="email"
          required
          autoComplete="email"
          slotProps={{ htmlInput: { inputMode: "email", autoCapitalize: "none" } }}
        />
        <Box>
          <PasswordField label="Password" value={pass} onChange={(e) => setPass(e.target.value)} required autoComplete="new-password" fullWidth />
          {pass && (
            <Stack direction="row" alignItems="center" spacing={1} sx={{ mt: 1, px: 0.5 }}>
              <Stack direction="row" spacing={0.5} sx={{ flex: 1 }}>
                {[1, 2, 3].map((i) => (
                  <Box key={i} sx={{ flex: 1, height: 4, borderRadius: 2, bgcolor: level >= i ? STRENGTH[level].color : "divider", transition: "background-color .2s" }} />
                ))}
              </Stack>
              <Typography variant="caption" sx={{ color: STRENGTH[level].color, fontWeight: 600, minWidth: 56, textAlign: "right" }}>
                {STRENGTH[level].label}
              </Typography>
            </Stack>
          )}
        </Box>
        <Button type="submit" variant="contained" size="large" disabled={loading || level === 0} sx={{ py: 1.25 }}>
          {loading ? "Creating…" : "Create account"}
        </Button>
      </Stack>
      <Box sx={{ textAlign: "center" }}>
        <Typography variant="body2" color="text.secondary">
          Already have an account?{" "}
          <Box component={Link} viewTransition to="/login" sx={{ color: "primary.main", fontWeight: 600, textDecoration: "none" }}>
            Log in
          </Box>
        </Typography>
      </Box>
    </AuthShell>
  );
}
