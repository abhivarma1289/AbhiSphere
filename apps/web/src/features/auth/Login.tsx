import { useSmoothNavigate } from "../../lib/useSmoothNavigate";
import { useState } from "react";
import { Alert, Box, Button, Divider, Stack, TextField, Typography } from "@mui/material";
import { getAuth, signInWithEmailAndPassword, signInWithPopup, GoogleAuthProvider } from "firebase/auth";
import { Link } from "react-router-dom";
import AuthShell from "./AuthShell";
import GoogleButton from "./GoogleButton";
import PasswordField from "./PasswordField";
import { friendlyAuthError } from "./authErrors";

export default function Login() {
  const auth = getAuth();
  const navigate = useSmoothNavigate(); // page changes cross-fade
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleEmailLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), pass);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(friendlyAuthError(err, "Couldn't log in. Please try again."));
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
    <AuthShell title="Welcome back" subtitle="Log in to your life vault">
      {error && <Alert severity="error">{error}</Alert>}
      <GoogleButton onClick={() => void handleGoogle()} disabled={loading} />
      <Divider sx={{ color: "text.secondary", fontSize: 13 }}>or</Divider>
      <Stack component="form" onSubmit={handleEmailLogin} spacing={2}>
        <TextField
          label="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          type="email"
          required
          autoComplete="email"
          slotProps={{ htmlInput: { inputMode: "email", autoCapitalize: "none" } }}
        />
        <PasswordField label="Password" value={pass} onChange={(e) => setPass(e.target.value)} required autoComplete="current-password" />
        <Button type="submit" variant="contained" size="large" disabled={loading} sx={{ py: 1.25 }}>
          {loading ? "Logging in…" : "Log in"}
        </Button>
      </Stack>
      <Box sx={{ textAlign: "center" }}>
        <Typography variant="body2" color="text.secondary">
          New here?{" "}
          <Box component={Link} viewTransition to="/signup" sx={{ color: "primary.main", fontWeight: 600, textDecoration: "none" }}>
            Create an account
          </Box>
        </Typography>
      </Box>
    </AuthShell>
  );
}
