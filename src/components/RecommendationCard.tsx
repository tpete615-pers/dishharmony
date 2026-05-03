import { ChevronDown, ChevronUp, Quote } from "lucide-react";
import { useState, type ReactNode } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { type Recommendation } from "@/types/domain";
import { RANK_LABEL_BY_RANK } from "@/data/recommendationPhrases";

const rankStyles = [
  { bg: "bg-gradient-orange shadow-glow-orange", text: "text-white" },
  { bg: "bg-gradient-soft shadow-glow-soft",     text: "text-white" },
  { bg: "bg-gradient-purple shadow-glow-purple", text: "text-white" },
];

/**
 * Render plain text that may contain Markdown-style emphasis from the model:
 *   **bold**  → <strong>
 *   *italic*  → <em>     (only when surrounding chars aren't whitespace)
 * Anything else passes through as-is. Avoids pulling in a full md library.
 */
function renderInlineMd(text: string): React.ReactNode {
  if (!text) return text;
  // Tokenize on **...** first, then *...* on the leftover string segments.
  const nodes: React.ReactNode[] = [];
  const boldRe = /\*\*([^*]+?)\*\*/g;
  let lastIndex = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = boldRe.exec(text)) !== null) {
    if (m.index > lastIndex) nodes.push(...splitItalic(text.slice(lastIndex, m.index), key++));
    nodes.push(<strong key={`b-${key++}`} className="font-semibold text-brand-forest">{m[1]}</strong>);
    lastIndex = m.index + m[0].length;
  }
  if (lastIndex < text.length) nodes.push(...splitItalic(text.slice(lastIndex), key++));
  return nodes;
}

function splitItalic(segment: string, baseKey: number): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const italRe = /(?:^|[\s(])\*([^*\s][^*]*?)\*(?=[\s.,;:!?)]|$)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = italRe.exec(segment)) !== null) {
    // Preserve the leading whitespace/punct that the regex consumed.
    const leadLen = m[0].length - m[1].length - 2; // -2 for the two * chars
    const start = m.index + leadLen;
    if (start > last) out.push(segment.slice(last, start));
    out.push(<em key={`i-${baseKey}-${k++}`}>{m[1]}</em>);
    last = m.index + m[0].length;
  }
  if (last < segment.length) out.push(segment.slice(last));
  return out.length ? out : [segment];
}


const RecommendationCard = ({ rec }: { rec: Recommendation }) => {
  const [expanded, setExpanded] = useState(rec.rank === 1);
  const whyWorks = rec.whyWorks ?? [];
  const headsUp = rec.headsUp ?? [];
  const healthierTwist = rec.healthierTwist ?? [];
  const reviewQuotes = rec.reviewQuotes ?? [];
  const tags = rec.tags ?? [];
  const rankLabel = RANK_LABEL_BY_RANK[rec.rank] ?? null;
  const greyPhrase = (rec as Recommendation & { greyPhrase?: string }).greyPhrase;
  const style = rankStyles[rec.rank - 1] ?? rankStyles[2];

  return (
    <motion.div
      whileHover={{ y: -2 }}
      transition={{ type: "spring", stiffness: 300, damping: 24 }}
      className="brand-card !p-5"
    >
      <div className="flex items-start justify-between mb-2 cursor-pointer" onClick={() => setExpanded(!expanded)}>
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <span className={`w-9 h-9 rounded-2xl flex items-center justify-center text-sm font-bold shrink-0 ${style.bg} ${style.text}`}>
            #{rec.rank}
          </span>
          <div className="min-w-0">
            <h3 className="font-bold text-brand-forest break-words leading-tight">{rec.itemName}</h3>
            {rankLabel && (
              <span className="text-xs text-brand-soft font-semibold">{rankLabel}</span>
            )}
          </div>
        </div>
        {expanded ? <ChevronUp className="w-4 h-4 text-muted-foreground mt-1.5 shrink-0" /> : <ChevronDown className="w-4 h-4 text-muted-foreground mt-1.5 shrink-0" />}
      </div>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="content"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: "easeOut" }}
            className="overflow-hidden"
          >
            <div className="space-y-3 pt-2">
              {rec.pitch && (
                <p className="text-sm text-foreground leading-relaxed italic">{renderInlineMd(rec.pitch)}</p>
              )}
              {(greyPhrase || rec.popularityNote) && (
                <p className="text-xs text-muted-foreground">{greyPhrase ?? rec.popularityNote}</p>
              )}
              {whyWorks.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-brand-soft mb-1.5 uppercase tracking-wide">Why this works</p>
                  <ul className="space-y-1">
                    {whyWorks.map((r, i) => (
                      <li key={i} className="text-sm text-foreground/85 flex items-start gap-2">
                        <span className="text-brand-soft mt-0.5">•</span><span>{renderInlineMd(r)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {headsUp.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-brand-orange mb-1.5 uppercase tracking-wide">Heads up</p>
                  <ul className="space-y-1">
                    {headsUp.map((r, i) => (
                      <li key={i} className="text-sm text-foreground/85 flex items-start gap-2">
                        <span className="text-brand-orange mt-0.5">·</span><span>{renderInlineMd(r)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {healthierTwist.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-brand-purple mb-1.5 uppercase tracking-wide">Make it even better</p>
                  <ul className="space-y-1">
                    {healthierTwist.map((r, i) => (
                      <li key={i} className="text-sm text-foreground/85 flex items-start gap-2">
                        <span className="text-brand-purple mt-0.5">✦</span><span>{renderInlineMd(r)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {reviewQuotes.length > 0 && (
                <div className="border-t border-border pt-3">
                  <p className="text-xs font-bold text-brand-forest mb-1.5 flex items-center gap-1 uppercase tracking-wide">
                    <Quote className="w-3 h-3" /> What diners say
                  </p>
                  <ul className="space-y-2">
                    {reviewQuotes.slice(0, 2).map((q, i) => (
                      <li key={i} className="text-xs text-muted-foreground italic leading-relaxed">"{q}"</li>
                    ))}
                  </ul>
                </div>
              )}
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {tags.map((tag, i) => (
                    <motion.span
                      key={i}
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ delay: i * 0.04 }}
                      className="wellness-tag bg-brand-soft/15 text-brand-forest border border-brand-soft/30"
                    >
                      {tag}
                    </motion.span>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export default RecommendationCard;
