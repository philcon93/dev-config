export default {
  webServer: {
    command: "pnpm start",
    reuseExistingServer: !process.env.CI,
  },
};
