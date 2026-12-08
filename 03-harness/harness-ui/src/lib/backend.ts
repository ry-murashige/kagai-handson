import { createClient } from "@aws-amplifygen3/backend-client-js";

export const backend = createClient(
  process.env.AMPLIFY_BACKEND_URL!,
  process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!,
  {
    auth: { sessionStore: "cookie" },
  },
);
