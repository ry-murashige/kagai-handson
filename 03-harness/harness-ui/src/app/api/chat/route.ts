import { cookies } from "next/headers";
import { createServerAuth } from "@aws-amplifygen3/auth-js/server";
import {
  BedrockAgentCoreClient,
  InvokeHarnessCommand,
} from "@aws-sdk/client-bedrock-agentcore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const client = new BedrockAgentCoreClient({ region: "us-east-1" });

export async function POST(req: Request) {
  // ログイン中のユーザーを確認する
  try {
    const auth = createServerAuth({
      baseUrl: `${process.env.AMPLIFY_BACKEND_URL}/auth`,
      publishableKey: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!,
      cookies: await cookies(),
    });
    const { data: user } = await auth.getUser();
    if (!user) throw new Error("not signed in");
  } catch (e) {
    console.error("auth error", e);
    return new Response("ログインしていません", { status: 401 });
  }

  const { text, sessionId } = await req.json();

  // 環境の IAM ロールの権限でハーネスを呼ぶ
  const res = await client.send(
    new InvokeHarnessCommand({
      harnessArn: process.env.HARNESS_ARN,
      runtimeSessionId: sessionId,
      messages: [{ role: "user", content: [{ text }] }],
    }),
  );

  // 回答テキストだけを取り出して、そのままブラウザへ流す
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of res.stream!) {
          const chunk = event.contentBlockDelta?.delta?.text;
          if (chunk) controller.enqueue(encoder.encode(chunk));
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
