import { useEffect, useRef, useState } from "react";
import { Sparkles, Send, X } from "lucide-react";
import { api, type Board } from "./model";
import "./chat.css";

type Target = { room: number; task: number; version: number };
type Turn = {
  targets?: Target[];
  receipts?: string[];
  question: string;
  answer?: string;
  time?: string;
  error?: string;
};
const examples = [
  "Which rooms need cleaning?",
  "Who has the fewest open jobs?",
  "Which guest requests are still unresolved?",
  "What are guests requesting most frequently?",
];

export function ManagerChat({
  board,
  refresh,
}: {
  board?: Board;
  refresh: () => Promise<void>;
}) {
  function available(target: Target) {
    const room = board?.rooms.find((r) => r.number === target.room);
    return (
      room?.status === "dirty" &&
      room.version === target.version &&
      room.tasks.some(
        (t) =>
          t.id === target.task &&
          t.kind === "turnover" &&
          !t.priority &&
          !t.started,
      )
    );
  }
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [turns]);
  async function ask(value: string) {
    const question = value.trim();
    if (!question || busy) return;
    setText("");
    setBusy(true);
    const previous = turns
      .filter((t) => t.answer)
      .slice(-2)
      .map((t) => t.question);
    const recent = turns.slice(-19);
    setTurns([...recent, { question }]);
    try {
      const { answer, time, targets } = await api("manager/chat", {
        question,
        previous,
      });
      setTurns([...recent, { question, answer, time, targets }]);
    } catch (err) {
      setTurns([
        ...recent,
        {
          question,
          error:
            err instanceof Error && err.name === "Error"
              ? err.message
              : "Connection interrupted. Please try again.",
        },
      ]);
    } finally {
      setBusy(false);
    }
  }
  async function dispatch(turn: Turn, targets: Target[]) {
    if (busy) return;
    setBusy(true);
    try {
      const {
        assignments,
      }: { assignments: { room: number; cleaner: string }[] } = await api(
        "manager/dispatch",
        { targets },
      );
      const receipt = assignments
        .map((a) => "Room " + a.room + " is a priority for " + a.cleaner + ".")
        .join(" ");
      setTurns((old) =>
        old.map((t) => ({
          ...t,
          targets: t.targets?.filter(
            (x) => !targets.some((y) => x.task === y.task),
          ),
          receipts: t === turn ? [...(t.receipts ?? []), receipt] : t.receipts,
        })),
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Please check the board.";
      setTurns((old) =>
        old.map((t) =>
          t === turn
            ? {
                ...t,
                targets: [],
                receipts: [
                  ...(t.receipts ?? []),
                  message + " Ask again for the latest rooms.",
                ],
              }
            : t,
        ),
      );
    } finally {
      await refresh();
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="ask-ai"
        onClick={() => dialog.current?.showModal()}
        aria-haspopup="dialog"
      >
        <Sparkles /> Ask AI
      </button>
      <dialog
        className="manager-chat"
        aria-labelledby="chat-heading"
        ref={dialog}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <div className="conversation">
          <div className="chat-heading">
            <Sparkles />
            <h2 id="chat-heading">Ask Butler</h2>
            {turns.length > 0 && (
              <button
                disabled={busy}
                onClick={() => {
                  setTurns([]);
                  setText("");
                }}
              >
                Clear
              </button>
            )}
            <button
              aria-label="Close chat"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </div>
          <div
            className="chat-scroll"
            ref={list}
            role="log"
            aria-label="Conversation"
          >
            {!turns.length && (
              <div className="prompts">
                <strong>What’s happening at the hotel?</strong>
                <p>
                  Ask about rooms, arrivals, jobs or approvals. You can
                  prioritize cleaning directly from a reply.
                </p>
                {examples.map((q) => (
                  <button key={q} onClick={() => ask(q)}>
                    {q}
                  </button>
                ))}
              </div>
            )}
            {turns.map((turn, i) => {
              const actions =
                i === turns.length - 1
                  ? (turn.targets?.filter(available) ?? [])
                  : [];
              return (
                <div key={i}>
                  <div className="question">{turn.question}</div>
                  {turn.error ? (
                    <div className="reply" role="alert">
                      {turn.error}
                      <button
                        disabled={busy}
                        onClick={() => setText(turn.question)}
                      >
                        Edit question
                      </button>
                    </div>
                  ) : (
                    <div className="reply">
                      {turn.answer ?? "Checking the board…"}
                      {!!actions.length && (
                        <div className="clean-actions">
                          <p>
                            Move pending cleaning to the top of each housekeeper’s
                            list.
                          </p>
                          {actions.map((target) => (
                            <button
                              key={target.task}
                              disabled={busy}
                              onClick={() => dispatch(turn, [target])}
                            >
                              Clean {target.room} next
                            </button>
                          ))}
                          {actions.length > 1 && (
                            <button
                              className="bulk"
                              disabled={busy}
                              onClick={() => dispatch(turn, actions)}
                            >
                              Prioritize all {actions.length} rooms
                            </button>
                          )}
                        </div>
                      )}
                      {turn.receipts?.map((receipt, index) => (
                        <p role="status" key={index}>
                          {receipt}
                        </p>
                      ))}
                      {turn.time && <small>Hotel time · {turn.time}</small>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="chat-compose">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                ask(text);
              }}
            >
              <input
                aria-label="Ask a housekeeping question"
                placeholder="Ask about the board…"
                maxLength={400}
                autoComplete="off"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <button
                aria-label="Send question"
                disabled={busy || !text.trim()}
              >
                <Send />
              </button>
            </form>
            <small>
              Questions go to the AI provider. Use fictional details only.
            </small>
          </div>
        </div>
      </dialog>
    </>
  );
}
