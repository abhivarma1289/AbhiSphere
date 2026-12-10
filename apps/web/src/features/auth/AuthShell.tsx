import type { ReactNode } from "react";
import { Box, Stack, Typography } from "@mui/material";
import AmbientBackground from "../../theme/ambient";
import BrandLogo from "../../components/BrandLogo";
import { APP_NAME } from "../../config/brand";

/** The look shared by Login and Sign up: ambient glow · logo · a clean card in the middle. */
export default function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <Box sx={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", px: 2, py: 4, bgcolor: "background.default", position: "relative" }}>
      <AmbientBackground />
      <Stack
        spacing={3}
        sx={{
          position: "relative",
          width: "100%",
          maxWidth: 400,
          animation: "authIn .7s cubic-bezier(.16,1,.3,1) backwards",
          "@keyframes authIn": { from: { opacity: 0, transform: "translateY(20px)", filter: "blur(6px)" }, to: { opacity: 1, transform: "none", filter: "none" } },
          "html[data-motion='reduced'] &": { animation: "none" },
        }}
      >
        <Stack alignItems="center" spacing={1.5}>
          <Box sx={{ borderRadius: "24px", boxShadow: "0 10px 30px rgba(0,0,0,.25)" }}>
            <BrandLogo size={72} variant="icon" />
          </Box>
          <Typography sx={{ fontSize: 15, fontWeight: 600, letterSpacing: 0.2, color: "text.secondary" }}>{APP_NAME}</Typography>
        </Stack>
        <Box sx={{ textAlign: "center" }}>
          <Typography sx={{ fontSize: 28, fontWeight: 600, letterSpacing: "-0.02em" }}>{title}</Typography>
          <Typography color="text.secondary" sx={{ mt: 0.5 }}>
            {subtitle}
          </Typography>
        </Box>
        <Stack spacing={2} sx={{ bgcolor: "surface.main", borderRadius: 6, p: { xs: 2.5, sm: 3 } }}>
          {children}
        </Stack>
      </Stack>
    </Box>
  );
}
