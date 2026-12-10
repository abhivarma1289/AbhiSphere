import { Box } from "@mui/material";
import BrandLogo from "./BrandLogo";

/** Shown for a moment while we check if you're logged in — the planet gently breathes. */
export default function SplashScreen() {
  return (
    <Box sx={{ position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", bgcolor: "background.default" }}>
      <Box
        sx={{
          animation: "splash 1.6s ease-in-out infinite",
          "@keyframes splash": {
            "0%, 100%": { transform: "scale(.94)", opacity: 0.75 },
            "50%": { transform: "scale(1)", opacity: 1 },
          },
          "html[data-motion='reduced'] &": { animation: "none" },
        }}
      >
        <BrandLogo size={64} />
      </Box>
    </Box>
  );
}
