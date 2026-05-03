import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Send, Info, ChevronDown, Plus, Trash2, Sparkles, Pencil, Check, X } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import MobileShell from "@/components/MobileShell";
import BottomNav from "@/components/BottomNav";
import DishHarmonyLogo from "@/components/brand/DishHarmonyLogo";
import { useAppState } from "@/state/AppState";
import { streamAssistantReply } from "@/services/aiService";
import {
  createConversation,
  deleteConversation,
  getHealthProfile,
  listChatMessages,
  listConversations,
  renameConversation,
  saveChatMessage,
} from "@/services/storageService";
import type { Conversation, HealthProfile } from "@/types/domain";
import { toast } from "@/hooks/use-toast";

interface Msg { role: "user" | "assistant"; content: string; }

const starterPrompts = [
  "What should I order if I want something filling?",
  "Re-rank these with lower sodium in mind",
  "What's a good wine pairing for grilled salmon?",
  "Any healthy late-night snack ideas?",
];

const AssistantPage = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { restaurant, recommendations } = useAppState();

  const [profile, setProfile] = useState<HealthProfile | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [showSwitcher, setShowSwitcher] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [bootstrapping, setBootstrapping] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);

  const fromParam = searchParams.get("from");
  const sourceParam = (searchParams.get("source") as Conversation["source"]) || "home";

  const activeConversation = useMemo(
    () => conversations.find(c => c.id === activeId) ?? null,
    [conversations, activeId],
  );

  const handleBack = () => {
    if (fromParam === "recommendations") navigate("/recommendations");
    else if (fromParam === "saved" && activeConversation?.savedRestaurantId) navigate(`/saved/${activeConversation.savedRestaurantId}`);
    else if (fromParam === "saved") navigate("/saved");
    else navigate("/home");
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [p, convs] = await Promise.all([getHealthProfile(), listConversations()]);
      if (cancelled) return;
      setProfile(p);
      setConversations(convs);

      const requestedId = searchParams.get("c");
      if (requestedId && convs.find(c => c.id === requestedId)) {
        setActiveId(requestedId);
        setBootstrapping(false);
        return;
      }

      if (sourceParam === "recommendations" && restaurant?.name) {
        const existing = convs.find(c => c.source === "recommendations" && c.restaurantPlaceId === restaurant.placeId && c.restaurantName === restaurant.name);
        if (existing) { setActiveId(existing.id); }
        else {
          const c = await createConversation({
            source: "recommendations",
            restaurantName: restaurant.name,
            restaurantPlaceId: restaurant.placeId,
            restaurantAddress: restaurant.address,
            title: `${restaurant.name} chat`,
          });
          setConversations((prev) => [c, ...prev]);
          setActiveId(c.id);
        }
        setBootstrapping(false);
        return;
      }

      if (sourceParam === "saved") {
        const savedId = searchParams.get("savedId") ?? undefined;
        const restName = searchParams.get("restaurant") ?? undefined;
        const existing = convs.find(c => c.source === "saved" && c.savedRestaurantId === savedId);
        if (existing) { setActiveId(existing.id); }
        else if (restName) {
          const c = await createConversation({
            source: "saved",
            savedRestaurantId: savedId,
            restaurantName: restName,
            title: `${restName} chat`,
          });
          setConversations((prev) => [c, ...prev]);
          setActiveId(c.id);
        }
        setBootstrapping(false);
        return;
      }

      const homeConv = convs.find(c => c.source === "home");
      if (homeConv) setActiveId(homeConv.id);
      else {
        const c = await createConversation({ source: "home", title: "General chat" });
        setConversations([c]);
        setActiveId(c.id);
      }
      setBootstrapping(false);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!activeId) return;
    setMessages([]);
    listChatMessages(activeId).then((history) => {
      const msgs = history
        .filter(m => m.role !== "system")
        .map(m => ({ role: m.role as "user" | "assistant", content: m.content }));
      if (msgs.length === 0) {
        setMessages([{
          role: "assistant",
          content: activeConversation?.restaurantName
            ? `Hey, I'm **Sage** 🌿 — your Dish Harmony sidekick. I can help you pick the best dish at **${activeConversation.restaurantName}** for your goals, or chat about pretty much anything else. What's up?`
            : "Hey, I'm **Sage** 🌿 — your Dish Harmony sidekick. Ask me anything: food, nutrition, travel, current events, random trivia… I've got you.",
        }]);
      } else {
        setMessages(msgs);
      }
    });
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("c", activeId);
      return next;
    }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const send = async (text: string) => {
    if (!text.trim() || streaming || !activeId) return;
    const userMsg: Msg = { role: "user", content: text };
    setMessages((p) => [...p, userMsg, { role: "assistant", content: "" }]);
    setInput("");
    setStreaming(true);
    saveChatMessage(activeId, "user", text).catch(console.error);

    let acc = "";
    try {
      const ctxRestaurant = activeConversation?.restaurantName
        ? { name: activeConversation.restaurantName, address: activeConversation.restaurantAddress }
        : undefined;
      const ctxRecs = activeConversation?.source === "recommendations" ? recommendations : undefined;

      await streamAssistantReply({
        messages: [...messages.filter(m => m.content), userMsg],
        context: { profile, restaurant: ctxRestaurant, recommendations: ctxRecs },
        onDelta: (chunk) => {
          acc += chunk;
          setMessages((p) => {
            const copy = [...p];
            copy[copy.length - 1] = { role: "assistant", content: acc };
            return copy;
          });
        },
        onDone: () => {
          if (acc) saveChatMessage(activeId, "assistant", acc).catch(console.error);
          setStreaming(false);
        },
      });
    } catch (e: any) {
      toast({ title: "Sage error", description: e.message, variant: "destructive" });
      setStreaming(false);
    }
  };

  const handleNewChat = async () => {
    const c = await createConversation({ source: "home", title: "New chat" });
    setConversations((prev) => [c, ...prev]);
    setActiveId(c.id);
    setShowSwitcher(false);
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("Delete this chat?")) return;
    await deleteConversation(id);
    const remaining = conversations.filter(c => c.id !== id);
    setConversations(remaining);
    if (activeId === id) {
      if (remaining[0]) setActiveId(remaining[0].id);
      else handleNewChat();
    }
  };

  const startRename = (c: Conversation, e: React.MouseEvent) => {
    e.stopPropagation();
    setRenamingId(c.id);
    setRenameDraft(c.title);
  };

  const cancelRename = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setRenamingId(null);
    setRenameDraft("");
  };

  const commitRename = async (id: string, e?: React.MouseEvent | React.FormEvent) => {
    e?.stopPropagation();
    const next = renameDraft.trim();
    if (!next) { cancelRename(); return; }
    const current = conversations.find(c => c.id === id);
    if (current && current.title !== next) {
      setConversations(prev => prev.map(c => c.id === id ? { ...c, title: next } : c));
      try {
        await renameConversation(id, next);
      } catch {
        toast({ title: "Couldn't rename chat", description: "Please try again." });
      }
    }
    setRenamingId(null);
    setRenameDraft("");
  };

  const subtitle = activeConversation?.restaurantName
    ? `Context: ${activeConversation.restaurantName}`
    : "Ask me anything — food, restaurants, travel, or everyday questions.";

  return (
    <MobileShell withNav>
      <div className="flex flex-col h-screen max-h-screen">
        {/* Header — same dark-green hero treatment as Home/Saved */}
        <div className="relative overflow-hidden bg-gradient-forest text-white px-5 pt-5 pb-6 rounded-b-3xl shadow-wellness">
          <div className="flex items-center gap-3 relative z-10">
            <button onClick={handleBack} className="p-1.5 rounded-xl hover:bg-white/15 active:scale-95 transition">
              <ArrowLeft className="w-5 h-5 text-white" />
            </button>
            <button
              onClick={() => setShowSwitcher((s) => !s)}
              className="flex-1 min-w-0 text-left flex items-center justify-between gap-2 hover:opacity-90 transition"
            >
              <div className="min-w-0">
                <h1 className="font-display text-2xl text-brand-orange tracking-wider truncate flex items-center gap-2">
                  SAGE <Sparkles className="w-4 h-4 opacity-80" />
                </h1>
                <p className="text-xs leading-snug text-white/80 whitespace-normal">{subtitle}</p>
              </div>
              <ChevronDown className={`w-4 h-4 text-white/80 shrink-0 transition-transform ${showSwitcher ? "rotate-180" : ""}`} />
            </button>
          </div>

          <AnimatePresence>
            {showSwitcher && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-3 max-h-72 overflow-y-auto rounded-2xl border border-white/20 bg-card text-foreground relative z-10"
              >
                <button
                  onClick={handleNewChat}
                  className="w-full flex items-center gap-2 px-3 py-2.5 text-sm font-semibold text-brand-forest hover:bg-secondary/40 border-b border-border"
                >
                  <Plus className="w-4 h-4" /> New chat
                </button>
                {conversations.map((c) => {
                  const isRenaming = renamingId === c.id;
                  return (
                    <div
                      key={c.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => { if (!isRenaming) { setActiveId(c.id); setShowSwitcher(false); } }}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-secondary/40 border-b border-border last:border-b-0 cursor-pointer ${c.id === activeId ? "bg-secondary/30" : ""}`}
                    >
                      <div className="min-w-0 flex-1">
                        {isRenaming ? (
                          <form
                            onSubmit={(e) => { e.preventDefault(); commitRename(c.id, e); }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              autoFocus
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onKeyDown={(e) => { if (e.key === "Escape") cancelRename(); }}
                              onBlur={() => commitRename(c.id)}
                              className="w-full text-sm font-medium text-foreground bg-background border border-border rounded-md px-2 py-1 outline-none focus:ring-2 focus:ring-brand-forest/40"
                              placeholder="Chat name"
                            />
                          </form>
                        ) : (
                          <>
                            <p className="text-sm font-medium text-foreground truncate">{c.title}</p>
                            <p className="text-[11px] text-muted-foreground truncate">
                              {c.restaurantName ? c.restaurantName : "General"} · {new Date(c.updatedAt).toLocaleDateString()}
                            </p>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {isRenaming ? (
                          <>
                            <span
                              role="button"
                              aria-label="Save name"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={(e) => commitRename(c.id, e)}
                              className="p-1.5 rounded-lg text-brand-forest hover:bg-brand-forest/10 transition-colors cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </span>
                            <span
                              role="button"
                              aria-label="Cancel rename"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={cancelRename}
                              className="p-1.5 rounded-lg text-muted-foreground hover:bg-secondary transition-colors cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </span>
                          </>
                        ) : (
                          <>
                            <span
                              role="button"
                              aria-label="Rename chat"
                              onClick={(e) => startRename(c, e)}
                              className="p-1.5 rounded-lg text-muted-foreground hover:text-brand-forest hover:bg-brand-forest/10 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </span>
                            <span
                              role="button"
                              aria-label="Delete chat"
                              onClick={(e) => handleDelete(c.id, e)}
                              className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>

          <div className="flex items-start gap-1.5 mt-3 text-[11px] leading-snug text-white/90 bg-white/15 backdrop-blur-sm rounded-xl px-3 py-2 relative z-10">
            <Info className="w-3.5 h-3.5 shrink-0" />
            <span className="min-w-0">Ask me anything — food, restaurants, travel, or everyday questions. Sage can't edit your saved health profile.</span>
          </div>

          <div className="absolute -right-8 -bottom-8 w-40 h-40 rounded-full bg-brand-soft/15 blur-3xl pointer-events-none" />
        </div>

        {/* Messages */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-4 space-y-3 pb-48 bg-background">
          {bootstrapping ? (
            <div className="flex justify-center pt-10">
              <div className="w-8 h-8 rounded-full border-2 border-border border-t-brand-purple animate-spin-slow" />
            </div>
          ) : (
            <>
              {messages.map((msg, i) => {
                const isUser = msg.role === "user";
                return (
                  <motion.div
                    key={i}
                    initial={{ opacity: 0, y: 8, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.25 }}
                    className={`flex ${isUser ? "justify-end" : "justify-start"} items-end gap-2`}
                  >
                    {!isUser && (
                      <div className="shrink-0 w-10 h-10 rounded-full bg-gradient-forest flex items-center justify-center shadow-sm p-1.5">
                        <DishHarmonyLogo size={22} className="w-full h-full" />
                      </div>
                    )}
                    <div className={`max-w-[80%] px-4 py-2.5 rounded-2xl text-sm shadow-sm ${
                      isUser
                        ? "bg-gradient-orange text-brand-forest rounded-br-md whitespace-pre-line"
                        : "bg-card border border-border text-foreground rounded-bl-md"
                    }`}>
                      {msg.role === "assistant" ? (
                        msg.content ? (
                          <div className="prose prose-sm max-w-none prose-headings:text-foreground prose-p:text-foreground prose-li:text-foreground prose-strong:text-foreground prose-p:my-2 prose-ul:my-2 prose-ol:my-2">
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                          </div>
                        ) : (
                          <span className="inline-flex gap-1 items-center text-muted-foreground">
                            <span className="w-1.5 h-1.5 rounded-full bg-brand-purple animate-typing" />
                            <span className="w-1.5 h-1.5 rounded-full bg-brand-purple animate-typing" style={{ animationDelay: "0.15s" }} />
                            <span className="w-1.5 h-1.5 rounded-full bg-brand-purple animate-typing" style={{ animationDelay: "0.3s" }} />
                          </span>
                        )
                      ) : msg.content}
                    </div>
                  </motion.div>
                );
              })}
              {messages.length <= 1 && !streaming && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2 }}
                  className="space-y-2 mt-4"
                >
                  <p className="text-xs text-brand-purple font-bold uppercase tracking-wide">Try asking</p>
                  {starterPrompts.map((p, i) => (
                    <motion.button
                      key={p}
                      onClick={() => send(p)}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.25 + i * 0.05 }}
                      whileTap={{ scale: 0.98 }}
                      className="w-full text-left px-4 py-3 rounded-2xl border border-border bg-card text-sm text-foreground hover:bg-brand-purple/5 hover:border-brand-purple/40 transition-colors"
                    >
                      {p}
                    </motion.button>
                  ))}
                </motion.div>
              )}
            </>
          )}
        </div>

        {/* Input */}
        <div className="fixed bottom-16 left-0 right-0 z-40">
          <div className="max-w-md mx-auto bg-card/95 backdrop-blur-xl border-t border-border px-4 py-3 flex items-center gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && send(input)}
              placeholder="Ask Sage anything..."
              disabled={streaming || bootstrapping}
              className="flex-1 px-4 py-2.5 rounded-2xl bg-brand-orange/10 border border-brand-orange/35 text-foreground text-sm placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-brand-orange/40 focus:border-brand-orange/60 disabled:opacity-50 transition"
            />
            <motion.button
              whileTap={{ scale: 0.92 }}
              onClick={() => send(input)}
              disabled={streaming || !input.trim() || bootstrapping}
              className="p-3 rounded-2xl bg-gradient-orange text-brand-forest shadow-glow-orange disabled:opacity-40 transition"
            >
              <Send className="w-4 h-4" />
            </motion.button>
          </div>
        </div>
      </div>
      <BottomNav />
    </MobileShell>
  );
};

export default AssistantPage;
