"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { backend } from "@/lib/backend";

type Message = {
  role: "user" | "assistant";
  text: string;
  tool?: { name: string; done: boolean };
};

// ツール名を、画面に出す日本語の表示名に変換する
function toolLabel(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("browser")) return "KDDI ニュースルームを閲覧";
  if (n.includes("issue")) return "GitHub の Issue を作成";
  if (n.includes("get_me")) return "GitHub のアカウントを確認";
  return name;
}

export default function Page() {
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    backend.auth.getSession().then(({ data }) => {
      setEmail(data?.session?.user?.email ?? null);
      setChecking(false);
    });
  }, []);

  if (checking) return null;
  if (!email) return <SignIn />;
  return (
    <Chat
      email={email}
      onSignOut={async () => {
        await backend.auth.signOut();
        setEmail(null);
      }}
    />
  );
}

// Amplify のログインページへ移動する。ログインが終わるとトップページに戻ってくる
function goToSignIn(page?: "sign-up") {
  location.assign(
    backend.auth.hostedSignInUrl({
      redirectUri: `${location.origin}/`,
      page,
    }),
  );
}

function SignIn() {
  return (
    <div style={{ maxWidth: 360, margin: "80px auto", padding: 24, background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, textAlign: "center" }}>
      <h1 style={{ fontSize: 18, marginTop: 0 }}>KDDI ニュースリリースチェッカー</h1>
      <button onClick={() => goToSignIn()} style={{ ...buttonStyle, width: "100%" }}>
        ログイン
      </button>
      <button
        onClick={() => goToSignIn("sign-up")}
        style={{ marginTop: 12, background: "none", border: "none", color: "#2563eb", cursor: "pointer", fontSize: 13 }}
      >
        アカウントを作成する
      </button>
    </div>
  );
}

function Chat({ email, onSignOut }: { email: string; onSignOut: () => void }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const sessionId = useRef(`session-${crypto.randomUUID()}`);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const send = async () => {
    if (!prompt || loading) return;
    const text = prompt;
    setMessages((m) => [...m, { role: "user", text }, { role: "assistant", text: "" }]);
    setPrompt("");
    setLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, sessionId: sessionId.current }),
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let fullText = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // 改行までを 1 件の JSON として取り出す
        const lines = buffer.split("\n");
        buffer = lines.pop()!;
        for (const line of lines) {
          if (!line) continue;
          const data = JSON.parse(line);

          // ツールの呼び出しが始まったら、状況バッジを追加する
          if (data.type === "tool") {
            fullText = "";
            setMessages((m) => [
              // まだ中身のない「考え中…」の吹き出しは取り除く
              ...m.filter((x) => !(x.role === "assistant" && !x.tool && !x.text)),
              { role: "assistant", text: "", tool: { name: data.name, done: false } },
              { role: "assistant", text: "" },
            ]);
            continue;
          }

          // テキストが流れてきたら、直前のツールを完了にして、末尾の吹き出しを更新する
          fullText += data.text;
          setMessages((m) => {
            const done = m.map((x) =>
              x.tool && !x.tool.done ? { ...x, tool: { ...x.tool, done: true } } : x,
            );
            const last = done[done.length - 1];
            if (last?.role !== "assistant" || last.tool) return done;
            return [...done.slice(0, -1), { role: "assistant", text: fullText }];
          });
        }
      }
    } catch (e) {
      setMessages((m) => [...m, { role: "assistant", text: `エラーが発生しました（${(e as Error).message}）` }]);
    } finally {
      setLoading(false);
      // 後片付け: 実行中のまま残ったツールを完了にし、空の吹き出しを消す
      setMessages((m) =>
        m
          .map((x) =>
            x.tool && !x.tool.done ? { ...x, tool: { ...x.tool, done: true } } : x,
          )
          .filter((x) => x.role !== "assistant" || x.tool || x.text),
      );
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh" }}>
      <header style={{ borderBottom: "1px solid #e5e7eb" }}>
        <div style={{ maxWidth: 760, margin: "0 auto", padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h1 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>KDDI ニュースリリースチェッカー</h1>
          <div style={{ display: "flex", gap: 12, alignItems: "center", fontSize: 13, color: "#6b7280" }}>
            {email}
            <button onClick={onSignOut} style={{ fontSize: 13, cursor: "pointer", background: "none", border: "1px solid #d1d5db", borderRadius: 6, padding: "4px 10px" }}>
              サインアウト
            </button>
          </div>
        </div>
      </header>

      <main style={{ flex: 1, overflowY: "auto" }}>
        <div style={{ maxWidth: 760, margin: "0 auto", padding: 16 }}>
          {messages.length === 0 && (
            <div style={{ color: "#9ca3af", textAlign: "center", marginTop: 40 }}>
              気になるニュースリリースのカテゴリや、まとめてほしいテーマを教えてください。
            </div>
          )}
          {messages.map((m, i) => {
            // ツールの実行状況バッジ
            if (m.tool) {
              return (
                <div key={i} style={{ margin: "6px 0", fontSize: 13, color: m.tool.done ? "#9ca3af" : "#6b7280" }}>
                  {m.tool.done ? "✓ " : "⏳ "}
                  {toolLabel(m.tool.name)}
                  {m.tool.done ? "（完了）" : "を実行中…"}
                </div>
              );
            }
            return (
              <div key={i} style={{ display: "flex", justifyContent: m.role === "user" ? "flex-end" : "flex-start", margin: "10px 0" }}>
                <div
                  style={{
                    maxWidth: "85%",
                    padding: "10px 14px",
                    borderRadius: 14,
                    background: m.role === "user" ? "#2563eb" : "#fff",
                    color: m.role === "user" ? "#fff" : "#111",
                    border: m.role === "user" ? "none" : "1px solid #e5e7eb",
                    lineHeight: 1.7,
                    fontSize: 15,
                    wordBreak: "break-word",
                  }}
                >
                  {m.role === "user" ? (
                    <span style={{ whiteSpace: "pre-wrap" }}>{m.text}</span>
                  ) : m.text ? (
                    <ReactMarkdown>{m.text}</ReactMarkdown>
                  ) : (
                    <span style={{ color: "#9ca3af", fontSize: 14 }}>考え中…</span>
                  )}
                </div>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>
      </main>

      <footer style={{ borderTop: "1px solid #e5e7eb" }}>
        <div style={{ maxWidth: 760, margin: "0 auto", padding: 12, display: "flex", gap: 8, alignItems: "flex-end" }}>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="メッセージを入力（Enter で送信、Shift+Enter で改行）"
            rows={2}
            style={{ ...inputStyle, flex: 1, resize: "none" }}
          />
          <button onClick={send} disabled={loading || !prompt} style={{ ...buttonStyle, opacity: loading || !prompt ? 0.5 : 1 }}>
            送信
          </button>
        </div>
      </footer>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  padding: 10,
  fontSize: 15,
  border: "1px solid #d1d5db",
  borderRadius: 10,
  fontFamily: "inherit",
  outline: "none",
};

const buttonStyle: React.CSSProperties = {
  padding: "10px 18px",
  border: "none",
  borderRadius: 10,
  background: "#2563eb",
  color: "#fff",
  fontSize: 15,
  cursor: "pointer",
};
