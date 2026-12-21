import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.collegetimepass.app",
  appName: "College TimePass",
  webDir: "dist",
  server: {
    androidScheme: "https",
  },
};

export default config;
